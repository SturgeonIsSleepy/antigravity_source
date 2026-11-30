
from __future__ import annotations

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor, as_completed
import contextlib
from datetime import datetime, timedelta, timezone
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import selectors
import signal
import socket
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time

import Ruleset
import TytyClient
from Ruleset import normalize_domain

ROOT = Path(__file__).resolve().parent
SHARED = ROOT.parent
SDK = TytyClient.SDK
CORE = Path(os.environ.get("PROXY_DESKTOP_SING_BOX", str(ROOT / "sing-box.exe")))
TYTY_CORE = Path(os.environ.get("PROXY_DESKTOP_TYTY_CORE", str(ROOT / "mihomo.exe")))
STATE = ROOT / "state"
TRAFFIC_LOG = STATE / "traffic"
BLOCKED_DOMAINS = ("play.googleapis.com",)
PROFILE = Path(os.environ.get("PROXY_DESKTOP_GCP_PROFILE", str(SHARED / "Direct-GCP-sing-box.json")))
ENDPOINT = ROOT / "endpoint.json"
PROJECT = os.environ.get("PROXY_DESKTOP_GCP_PROJECT", "your-gcp-project-id")
FIREWALL = os.environ.get("PROXY_DESKTOP_GCP_FIREWALL", "your-gcp-ssh-firewall")
FIREWALL_NETWORK = os.environ.get("PROXY_DESKTOP_GCP_NETWORK", "default")
FIREWALL_TAG = os.environ.get("PROXY_DESKTOP_GCP_TAG", "your-proxy-tag")
GCP_HOST_ALIAS = os.environ.get("PROXY_DESKTOP_GCP_HOST_ALIAS", "your-gcp-proxy-vm")
GCP_WARN_GIB = 150
GCP_STOP_GIB = 170
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
GIB = 1024**3
OUTPUT_LOCK = threading.Lock()
ACCESS_MODES = ("global", "per_app", "tun")
POLICIES = ("split", "chain", "tyty", "direct")
FINAL_OUTBOUND = {"split": "tyty", "chain": "gcp", "tyty": "tyty", "direct": "direct"}
ROUTE_LABELS = {"chain": "Tyty → GCP", "tyty": "仅 Tyty", "direct": "本机直连", "reject": "拦截"}
DNS_OUTBOUND = {"chain": "dns-gcp", "tyty": "dns-remote", "direct": "dns-direct"}
DEFAULTS = dict(
    access_mode="global", route_policy="split", selected_node="", auto_sync_gcp=True,
    chain_domains=["openai.com", "chatgpt.com", "oaistatic.com", "oaiusercontent.com",
                   "anthropic.com", "claude.ai", "gemini.google.com", "aistudio.google.com",
                   "generativelanguage.googleapis.com", "labs.google", "ippure.com"],
    app_processes=["chrome.exe", "msedge.exe", "codex.exe", "Antigravity.exe", "pwsh.exe"],
    probe_domains=["chatgpt.com", "claude.ai", "google.com", "youtube.com", "github.com"],
)


def emit(**data):
    with OUTPUT_LOCK:
        print(json.dumps(data, ensure_ascii=True), flush=True)


def _process_name(value):
    value = value.strip()
    return value if re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]+\.exe', value, re.I) else ""


def _list_setting(values, normalize):
    if not isinstance(values, list) or any(not isinstance(value, str) for value in values):
        raise ValueError("规则必须是字符串列表")
    seen = {}
    for line_number, line in enumerate(values, 1):
        for value in re.split(r"[,;，；\r\n]+", line):
            sanitized = normalize(value)
            if value.strip() and not sanitized:
                raise ValueError(f"第 {line_number} 行规则格式无效")
            if sanitized:
                seen.setdefault(sanitized.casefold(), sanitized)
    return list(seen.values())


def _settings(data):
    if not isinstance(data, dict):
        raise ValueError("设置必须是 JSON 对象")
    result = {**DEFAULTS, **data}
    if result["access_mode"] not in ACCESS_MODES or result["route_policy"] not in POLICIES:
        raise ValueError("接入模式或分流策略无效")
    if not isinstance(result["selected_node"], str) or not isinstance(result["auto_sync_gcp"], bool):
        raise ValueError("节点或入口同步设置无效")
    result["selected_node"] = result["selected_node"].strip()
    for key, normalize in (("chain_domains", normalize_domain), ("probe_domains", Ruleset.normalize_target),
                           ("app_processes", _process_name)):
        result[key] = _list_setting(result[key], normalize)
    return {key: result[key] for key in DEFAULTS}


def load_settings():
    try:
        data = json.loads((STATE / "settings.json").read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        data = {}
    return _settings(data)


def save_settings(patch):
    if not isinstance(patch, dict) or patch.keys() - DEFAULTS.keys():
        raise ValueError("包含未知设置项")
    path = STATE / "settings.json"
    with TytyClient.locked_state(path):
        settings = _settings({**load_settings(), **patch})
        TytyClient.atomic_json(path, settings)
    return settings


def inventory():
    session = TytyClient.load_session()
    return session["nodes"] if session else []


def select_node(nodes, name=None, index=None, preferred_name=None):
    if name is not None:
        for node in nodes:
            if node["name"] == name:
                return node
        raise ValueError("所选 Tyty 节点已不在订阅中，请重新选择")
    if index is None:
        index = TytyClient.pick_default_node_index(nodes, preferred_name)
    if not 0 <= index < len(nodes):
        raise ValueError("请先登录 Tyty 并选择一个可用节点")
    return nodes[index]


def tyty_outbound(upstream_port):
    return dict(type="socks", tag="tyty", server="127.0.0.1",
                server_port=upstream_port, version="5")


def gcp_ssh_profile():
    profile = json.loads(PROFILE.read_text(encoding="utf-8-sig"))
    ssh = next(item.copy() for item in profile["outbounds"] if item["tag"] == "gcp" and item["type"] == "ssh")
    private_key = Path(ssh["private_key_path"])
    if not private_key.is_absolute():
        private_key = PROFILE.parent / private_key
    host_keys = ssh.get("host_key")
    if not isinstance(host_keys, list) or not host_keys or not all(
            isinstance(key, str) and key.strip() for key in host_keys) or not private_key.is_file():
        raise ValueError("GCP 密钥或已固定的主机公钥不存在")
    ssh["private_key_path"] = str(private_key)
    ssh["server"] = _address(ssh["server"])
    ssh.pop("detour", None)
    return ssh


def gcp_outbound(detour="tyty"):
    if detour != "tyty":
        raise ValueError("安全限制：GCP 出站必须经由 Tyty（detour=tyty），禁止直连 GCP")
    return dict(gcp_ssh_profile(), detour=detour)


def _gcp_guard_rules(addresses):
    return [dict(ip_cidr=[network], action="reject") for address in addresses
            for network in (f"{address}/32", f"::ffff:{address}/128")]


def _safety_rules(addresses):
    return [dict(domain_suffix=list(BLOCKED_DOMAINS), action="reject"), *_gcp_guard_rules(addresses)]


def assert_no_direct_gcp(config, gcp_ip):
    failure = "安全校验失败：检测到可能绕过 Tyty 直连 GCP 的配置，已阻止启动"
    outbounds = config.get("outbounds", [])
    tags = {item.get("tag"): item for item in outbounds}
    ssh = [item for item in outbounds if item.get("type") == "ssh" or item.get("tag") == "gcp"]
    tyty = tags.get("tyty", {})
    port = tyty.get("server_port")
    valid_tyty = (tyty.get("type") == "socks" and tyty.get("server") == "127.0.0.1"
                  and not tyty.get("detour") and type(port) is int and 1 <= port <= 65535)
    if (len(tags) != len(outbounds)
            or any((item.get("tag") == "direct") != (item.get("type") == "direct") for item in outbounds)
            or (ssh and not valid_tyty)
            or any(item.get("type") != "ssh" or item.get("detour") != "tyty" for item in ssh)):
        raise RuntimeError(failure)
    try:
        addresses = ([str(ipaddress.IPv4Address(gcp_ip))] if gcp_ip else [])
        for item in ssh:
            address = str(ipaddress.IPv4Address(item["server"]))
            if address not in addresses:
                addresses.append(address)
    except (KeyError, ValueError) as error:
        raise RuntimeError(failure) from error
    rules = config.get("route", {}).get("rules", [])
    required = _safety_rules(addresses)
    if rules[:len(required)] != required:
        raise RuntimeError(failure)
    if addresses:
        # Only the dedicated SSH transport may address the GCP endpoint.
        servers = [*outbounds, *config.get("dns", {}).get("servers", [])]
        if (any(item not in ssh and Ruleset.normalize_target(str(item.get("server", ""))) in addresses
                for item in servers)
                or any(rule.get("override_address") for rule in rules)):
            raise RuntimeError(failure)
        guards = required[1:]
        for index, rule in enumerate(rules):
            if rule.get("outbound") == "direct":
                scope = {key: value for key, value in rule.items() if key != "outbound"}
                if rules[max(0, index - len(guards) - 1):index] != [
                        dict(scope, action="resolve", server="dns-direct"), *guards]:
                    raise RuntimeError(failure)
        if config["route"].get("final") == "direct":
            direct_scopes = {tuple(rule.get("inbound", [])) for rule in rules
                             if rule.get("outbound") == "direct" and rule.keys() <= {"inbound", "outbound"}}
            if () not in direct_scopes and not all((inbound["tag"],) in direct_scopes
                                                  for inbound in config.get("inbounds", [])
                                                  if not inbound["tag"].startswith("probe-")):
                raise RuntimeError(failure)


def _inbound(protocol, tag, port):
    return dict(type=protocol, tag=tag, listen="127.0.0.1", listen_port=port)


def _doh(tag, detour):
    return dict(type="https", tag=tag, server="1.1.1.1", path="/dns-query", detour=detour)


def _ruleset(ruleset, gcp_ip, chain_domains=None):
    if ruleset is not None:
        return Ruleset.normalize_ruleset(ruleset, gcp_ip)
    if chain_domains is None:
        return Ruleset.load_ruleset(gcp_ip)
    domains = _list_setting(chain_domains, normalize_domain)
    groups = [dict(name="链式域名", outbound="chain",
                   rules=[dict(type="domain_suffix", value=value) for value in domains])] if domains else []
    return Ruleset.validate_ruleset(dict(version=1, name="链式域名", groups=groups), gcp_ip)


def _uses_gcp(policy, ruleset):
    if policy != "split":
        return policy == "chain"
    return ruleset["default_outbound"] == "chain" or any(
        group["enabled"] and group["outbound"] == "chain" for group in ruleset["groups"])


def _group_matchers(ruleset):
    for group in ruleset["groups"]:
        if group["enabled"]:
            fields = {}
            for rule in group["rules"]:
                fields.setdefault(rule["type"], []).append(rule["value"])
            for kind, values in fields.items():
                yield group["outbound"], kind, values


def _outbound_rules(outbound, scope, guards, chain_dns="dns-gcp"):
    if outbound == "chain":
        return [dict(scope, network="udp", action="reject", method="drop"),
                dict(scope, action="resolve", server=chain_dns), dict(scope, outbound="gcp")]
    if outbound == "reject":
        return [dict(scope, action="reject")]
    if outbound == "direct" and guards:
        # Resolve names before a direct dial so aliases of the protected IP are also rejected.
        return [dict(scope, action="resolve", server="dns-direct"), *guards, dict(scope, outbound="direct")]
    return [dict(scope, outbound=outbound)]


def _compile_ruleset_rules(ruleset, scope, guards=()):
    return [rule for outbound, kind, values in _group_matchers(ruleset)
            for rule in _outbound_rules(outbound, dict(scope, **{kind: values}), guards)]


def _policy_rules(policy, ruleset, scope, guards):
    if policy == "split":
        return [*_compile_ruleset_rules(ruleset, scope, guards),
                *_outbound_rules(ruleset["default_outbound"], scope, guards)]
    return _outbound_rules(policy, scope, guards, "dns-remote")


def build_config(access_mode, route_policy, port, node=None, ruleset=None,
                 app_processes=None, probe_ports=None, upstream_port=1, chain_domains=None):
    if access_mode not in ACCESS_MODES or route_policy not in POLICIES:
        raise ValueError("接入模式或分流策略无效")
    gcp_ip = _safe_gcp_ip()
    if isinstance(ruleset, list):  # Legacy positional chain_domains.
        chain_domains, ruleset = ruleset, None
    if route_policy == "split":
        ruleset = _ruleset(ruleset, gcp_ip, chain_domains)
    apps = DEFAULTS["app_processes"] if app_processes is None else app_processes
    tun = access_mode != "global"
    final = FINAL_OUTBOUND[route_policy]
    if route_policy == "split":
        final = FINAL_OUTBOUND[ruleset["default_outbound"]]
    inbounds = [_inbound("mixed", "local", port)]
    outbounds = [dict(type="direct", tag="direct")]
    if route_policy != "direct":
        if not node:
            raise ValueError("请选择一个可用的 Tyty 节点")
        outbounds.append(tyty_outbound(upstream_port))
    if _uses_gcp(route_policy, ruleset):
        ssh = gcp_outbound()
        outbounds.append(ssh)
        if gcp_ip is None:
            gcp_ip = ssh["server"]

    addresses = [gcp_ip] if gcp_ip else []
    guards = _gcp_guard_rules(addresses)
    rules = _safety_rules(addresses)
    for tag, probe_port in (probe_ports or {}).items():
        if tag not in {item["tag"] for item in outbounds}:
            raise ValueError(f"出口检测路由无效：{tag}")
        inbound_tag = f"probe-{tag}"
        inbounds.append(_inbound("socks", inbound_tag, probe_port))
        scope = dict(inbound=[inbound_tag])
        if tag == "direct":
            rules.extend(_outbound_rules("direct", scope, guards))
        else:
            rules.append(dict(scope, outbound=tag))

    servers = [dict(type="udp", tag="dns-direct", server="223.5.5.5")]
    dns = dict(servers=servers, final="dns-direct", independent_cache=True)
    if route_policy != "direct":
        servers.append(_doh("dns-remote", "gcp" if route_policy == "chain" else "tyty"))
        dns["final"] = "dns-remote"
    dns_rules = [dict(domain_suffix=list(BLOCKED_DOMAINS), action="reject")]
    if route_policy == "split":
        if any(item["tag"] == "gcp" for item in outbounds):
            servers.append(_doh("dns-gcp", "gcp"))
        for outbound, kind, values in _group_matchers(ruleset):
            if kind == "ip_cidr":
                continue
            if outbound == "reject":
                dns_rules.append({kind: values, "action": "reject"})
            else:
                dns_rules.append({kind: values, "action": "route", "server": DNS_OUTBOUND[outbound]})
        dns["final"] = DNS_OUTBOUND[ruleset["default_outbound"]]
    dns["rules"] = dns_rules

    if tun:
        inbounds.append(dict(type="tun", tag="tun", interface_name="GcpTytyTunnel",
                             address=["172.25.241.1/30", "fd73:af15:15c0::1/126"],
                             mtu=1400, auto_route=True, strict_route=True, stack="mixed"))
        rules.extend([dict(inbound=["tun"], action="sniff"), *rules[:1],
                      dict(inbound=["tun"], protocol="dns", action="hijack-dns")])
    if access_mode == "per_app":
        # Windows process basenames can differ in capitalization.
        if apps:
            scope = dict(inbound=["tun"], process_path_regex=[
                r"(?i)(?:^|[\\/])(?:" + "|".join(re.escape(name) for name in apps) + r")$"])
            rules.extend(_policy_rules(route_policy, ruleset, scope, guards))
        rules.extend(_outbound_rules("direct", dict(inbound=["tun"]), guards))
        rules.extend(_policy_rules(route_policy, ruleset, dict(inbound=["local"]), guards))
    else:
        rules.extend(_policy_rules(route_policy, ruleset, {}, guards))

    config = dict(log=dict(level="debug"), inbounds=inbounds, outbounds=outbounds, dns=dns,
                  route=dict(rules=rules, final=final, default_domain_resolver="dns-direct",
                             auto_detect_interface=tun))
    assert_no_direct_gcp(config, gcp_ip)
    return config



def run_capture(cmd, timeout=12, **kwargs):
    return subprocess.run(cmd, capture_output=True, timeout=timeout, creationflags=NO_WINDOW, **kwargs)

def _traffic_log_name(when):
    return when.strftime("%Y%m%d-%H%M")


def prune_traffic_log(now):
    # The minute containing the cutoff can still have valid entries.
    oldest = _traffic_log_name(now - timedelta(minutes=5))
    for path in TRAFFIC_LOG.glob("????????-????.log"):
        if path.stem < oldest:
            path.unlink(missing_ok=True)


_ANSI = re.compile(r"\x1b\[[0-9;]*m")
_TRAFFIC_EVENT = re.compile(
    r"(?:inbound/|outbound/|(?:router|connection): .*?(?:match\[|found process|"
    r"rejected|connection|packet|sniff)|dns: .*?(?:exchange|cached))"
)


def collect_traffic(stream):
    next_prune = 0.0
    try:
        TRAFFIC_LOG.mkdir(parents=True, exist_ok=True)
        for raw in stream:
            line = _ANSI.sub("", raw.decode("utf-8", errors="replace")).strip()
            if not _TRAFFIC_EVENT.search(line):
                continue
            now = datetime.now(timezone.utc)
            if time.monotonic() >= next_prune:
                prune_traffic_log(now)
                next_prune = time.monotonic() + 300
            with (TRAFFIC_LOG / (_traffic_log_name(now) + ".log")).open("a", encoding="utf-8") as log:
                log.write(now.strftime("%Y-%m-%dT%H:%M:%SZ") + " " + line + "\n")
    except OSError:
        emit(kind="status", message="流量日志无法写入，请检查项目目录权限")
        for _ in stream:
            pass


def process_with_input(data):
    assert_no_direct_gcp(data, _safe_gcp_ip())
    if not CORE.is_file():
        raise FileNotFoundError("未找到本机 sing-box")
    for entry in data["inbounds"]:
        if entry.get("listen") == "127.0.0.1":
            port = entry["listen_port"]
            try:
                with socket.socket() as listener:
                    listener.bind(("127.0.0.1", port))
            except OSError as error:
                raise RuntimeError(f"本地端口 {port} 已被占用或无法绑定") from error
    process = subprocess.Popen([CORE, "run", "-c", "stdin"], stdin=subprocess.PIPE,
                               stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                               creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
    process.traffic_reader = threading.Thread(target=collect_traffic, args=(process.stderr,), daemon=True)
    process.traffic_reader.start()
    try:
        process.stdin.write(json.dumps(data).encode())
        process.stdin.close()
    except BaseException:
        stop_core(process)
        raise
    return process

def stop_core(process):
    try:
        if process.poll() is None:
            process.send_signal(signal.CTRL_BREAK_EVENT)
            process.wait(timeout=3)
    except (OSError, subprocess.TimeoutExpired):
        process.terminate()
        process.wait(timeout=5)
    finally:
        reader = getattr(process, "traffic_reader", None)
        if reader:
            reader.join(timeout=1)
            if not reader.is_alive():
                process.stderr.close()


class ConnectionCancelled(Exception):
    pass

def check_cancel(cancel):
    if cancel is not None and cancel.is_set():
        raise ConnectionCancelled()

def wait_port(process, port, cancel=None):
    for _ in range(65):
        check_cancel(cancel)
        if process.poll() is not None:
            raise RuntimeError("代理内核启动失败，请检查端口或 TUN 权限")
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=.12):
                return
        except OSError:
            if cancel is None:
                time.sleep(.08)
            else:
                cancel.wait(.08)
    raise RuntimeError("本地代理端口未就绪")

def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]

class SystemProxy:
    path = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings"

    def __init__(self, port):
        import winreg
        self.registry = winreg
        self.desired = {
            "ProxyEnable": (1, winreg.REG_DWORD),
            "ProxyServer": (f"127.0.0.1:{port}", winreg.REG_SZ),
            "ProxyOverride": ("<local>;localhost;127.*;10.*;192.168.*", winreg.REG_SZ),
        }
        self.previous = {}

    def read(self, key, name):
        try:
            return self.registry.QueryValueEx(key, name)
        except FileNotFoundError:
            return None

    def notify(self):
        import ctypes
        wininet = ctypes.windll.wininet
        for option in (39, 37):
            wininet.InternetSetOptionW(None, option, None, 0)

    def restore(self, key):
        for name, value in self.previous.items():
            if value is None:
                try:
                    self.registry.DeleteValue(key, name)
                except FileNotFoundError:
                    pass
            else:
                self.registry.SetValueEx(key, name, 0, value[1], value[0])
        self.notify()

    def __enter__(self):
        r = self.registry
        with r.OpenKey(r.HKEY_CURRENT_USER, self.path, 0, r.KEY_READ | r.KEY_SET_VALUE) as key:
            if self.read(key, "AutoConfigURL"):
                raise RuntimeError("Windows 已配置 PAC，请取消勾选系统代理并手动指定本地代理")
            self.previous = {name: self.read(key, name) for name in self.desired}
            try:
                for name in ("ProxyServer", "ProxyOverride", "ProxyEnable"):
                    value, kind = self.desired[name]
                    r.SetValueEx(key, name, 0, kind, value)
                self.notify()
            except OSError:
                self.restore(key)
                raise
        return self

    def owned(self, key):
        return all(self.read(key, name) == value for name, value in self.desired.items())

    def still_active(self):
        r = self.registry
        with r.OpenKey(r.HKEY_CURRENT_USER, self.path) as key:
            return self.owned(key)

    def __exit__(self, exc_type, exc_value, traceback):
        r = self.registry
        with r.OpenKey(r.HKEY_CURRENT_USER, self.path, 0, r.KEY_READ | r.KEY_SET_VALUE) as key:
            if self.owned(key):
                self.restore(key)



def physical_ipv4_interface():
    command = ("$interfaces=(Get-NetAdapter -Physical | Where-Object Status -eq Up).InterfaceIndex; "
               "Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | "
               "Where-Object {$_.InterfaceIndex -in $interfaces} | Sort-Object RouteMetric | "
               "Select-Object -First 1 -ExpandProperty InterfaceAlias")
    shell = os.environ.get("PROXY_DESKTOP_PWSH")
    if not shell or not Path(shell).is_file():
        shell = "pwsh.exe"
    result = run_capture([shell, "-NoProfile", "-Command", command], timeout=8)
    name = result.stdout.decode("utf8", errors="replace").strip()
    if result.returncode or not name:
        raise RuntimeError("找不到可供 Tyty 使用的活动物理网卡")
    return name


@contextlib.contextmanager
def tyty_upstream(node, cancel=None):
    check_cancel(cancel)
    if not TYTY_CORE.is_file():
        raise FileNotFoundError("未找到 Tyty 自带的 Mihomo 内核")
    if not node:
        raise ValueError("请选择一个可用的 Tyty 节点")
    if Ruleset.normalize_target(node["server"]) == _safe_gcp_ip():
        raise ValueError("安全限制：Tyty 节点地址不能是 GCP 端点")
    interface = physical_ipv4_interface()
    check_cancel(cancel)
    port = free_port()
    settings = {"mixed-port": port, "allow-lan": False, "bind-address": "127.0.0.1",
                "interface-name": interface, "mode": "rule", "log-level": "error",
                "tun": {"enable": False}, "rules": ["MATCH,UPSTREAM"],
                "proxies": [{"name": "UPSTREAM", "type": "trojan", "server": node["server"],
                             "port": int(node["port"]), "password": node["password"],
                             "sni": node.get("sni") or node["server"], "udp": bool(node.get("udp", True)),
                             "skip-cert-verify": bool(node.get("skip_cert_verify", False))}]}
    key = secrets.token_hex(16)
    raw = json.dumps(settings, ensure_ascii=False).encode("utf8")
    encrypted = base64.b64encode(TytyClient.xor_bytes(raw, key.encode("ascii")))
    with tempfile.TemporaryDirectory(prefix="proxy-tyty-") as folder:
        path = Path(folder) / "route.conf"
        path.write_bytes(encrypted)
        process = subprocess.Popen([TYTY_CORE, "-d", folder, "--xor-config", path, "--xor-key", key],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                   creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
        try:
            wait_port(process, port, cancel)
            yield port
        finally:
            stop_core(process)


def _read_exact(connection, size):
    data = bytearray()
    while len(data) < size:
        chunk = connection.recv(size - len(data))
        if not chunk:
            raise ConnectionError("SOCKS5 响应提前结束")
        data.extend(chunk)
    return bytes(data)


def _socks_connect(connection, destination):
    connection.sendall(b"\x05\x01\x00")
    if _read_exact(connection, 2) != b"\x05\x00":
        raise ConnectionError("SOCKS5 不支持无认证连接")
    connection.sendall(b"\x05\x01\x00\x01" + destination)
    version, status, reserved, address_type = _read_exact(connection, 4)
    if (version, status, reserved) != (5, 0, 0):
        raise ConnectionError("SOCKS5 无法连接 GCP")
    length = {1: 4, 4: 16}.get(address_type)
    if address_type == 3:
        length = _read_exact(connection, 1)[0]
    if length is None:
        raise ConnectionError("SOCKS5 响应地址格式错误")
    _read_exact(connection, length + 2)


@contextlib.contextmanager
def socks5_tcp_relay(socks_port, target_ip, target_port=443):
    destination = ipaddress.IPv4Address(target_ip).packed + struct.pack("!H", target_port)
    closing = threading.Event()

    class Relay(socketserver.BaseRequestHandler):
        def handle(self):
            try:
                with socket.create_connection(("127.0.0.1", socks_port), timeout=5) as upstream:
                    self.request.settimeout(5)
                    _socks_connect(upstream, destination)
                    with selectors.DefaultSelector() as ready:
                        ready.register(self.request, selectors.EVENT_READ, upstream)
                        ready.register(upstream, selectors.EVENT_READ, self.request)
                        while ready.get_map() and not closing.is_set():
                            for key, _ in ready.select(timeout=.2):
                                chunk = key.fileobj.recv(65536)
                                if chunk:
                                    key.data.sendall(chunk)
                                else:
                                    ready.unregister(key.fileobj)
                                    key.data.shutdown(socket.SHUT_WR)
            except OSError:
                pass

    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Relay) as server:
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": .1})
        thread.start()
        try:
            yield server.server_address[1]
        finally:
            closing.set()
            server.shutdown()
            thread.join()


def gcp_quota(node, upstream_port=None):
    ssh = gcp_ssh_profile()
    with contextlib.ExitStack() as stack:
        port = upstream_port or stack.enter_context(tyty_upstream(node))
        relay = stack.enter_context(socks5_tcp_relay(port, ssh["server"], ssh["server_port"]))
        result = run_capture(
            ["ssh.exe", "-F", "none", "-p", str(relay), "-i", ssh["private_key_path"],
             "-o", f"UserKnownHostsFile={(SHARED / 'known_hosts').as_posix()}",
             "-o", f"HostKeyAlias={GCP_HOST_ALIAS}", "-o", "StrictHostKeyChecking=yes",
             "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=7",
             f"{ssh['user']}@127.0.0.1", "status"], timeout=12)
    if result.returncode:
        raise RuntimeError("GCP 用量入口不可达，请检查白名单或本月额度")
    raw = json.loads(result.stdout)
    used = int(raw["bytes"])
    return dict(used=used, remaining=max(0, GCP_STOP_GIB * GIB - used), tip=max(0, GCP_WARN_GIB * GIB - used),
                level=int(raw["level"]), month=raw["month_utc"])


def cloud_environment(port):
    if type(port) is not int or not 1 <= port <= 65535:
        raise ValueError("GCP 管理只能使用有效的 Tyty 回环端口")
    env = {key: value for key, value in os.environ.items()
           if key.upper() not in {"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"}
           and not key.upper().startswith("CLOUDSDK_PROXY_")}
    env["CLOUDSDK_CONFIG"] = str(SDK.parent / "config")
    env["CLOUDSDK_CORE_HTTP_TIMEOUT"] = "12"
    env["HTTPS_PROXY"] = env["HTTP_PROXY"] = f"http://127.0.0.1:{port}"
    env.update(CLOUDSDK_PROXY_TYPE="http", CLOUDSDK_PROXY_ADDRESS="127.0.0.1",
               CLOUDSDK_PROXY_PORT=str(port), CLOUDSDK_PROXY_RDNS="true")
    return env


def _curl(url, port, cancel=None):
    check_cancel(cancel)
    command = ["curl.exe", "--disable", "-fsS", "--noproxy", "", "--connect-timeout", "6", "--max-time", "10",
               "--proxy", f"socks5h://127.0.0.1:{port}", url]
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          creationflags=NO_WINDOW) as process:
        try:
            deadline = time.monotonic() + 12
            while True:
                check_cancel(cancel)
                if time.monotonic() >= deadline:
                    raise subprocess.TimeoutExpired("curl.exe", 12)
                try:
                    data, _ = process.communicate(timeout=.2)
                    break
                except subprocess.TimeoutExpired:
                    continue
            if process.returncode:
                raise RuntimeError("无法通过所选路由访问出口检测服务")
            return data
        finally:
            if process.poll() is None:
                process.kill()


def _local_direct_ipv4(cancel=None, probe_port=None) -> str | None:
    for url in ("https://api.ipify.org", "https://ipv4.icanhazip.com"):
        check_cancel(cancel)
        try:
            if probe_port is None:
                result = run_capture(["curl.exe", "--disable", "-4", "-fsS", "--noproxy", "*",
                                      "--connect-timeout", "4", "--max-time", "6", url], timeout=7)
                if result.returncode:
                    continue
                data = result.stdout
            else:
                # A raw curl would enter our TUN again while background repair runs.
                data = _curl(url, probe_port, cancel)
            check_cancel(cancel)
            return str(ipaddress.IPv4Address(data.decode().strip()))
        except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired):
            continue
    return None


def sync_firewall(node, cancel=None, upstream_port=None, *, direct_probe_port=None):
    with contextlib.ExitStack() as stack:
        port = upstream_port or stack.enter_context(tyty_upstream(node, cancel))
        ip = ipaddress.IPv4Address(_curl("https://api.ipify.org", port, cancel).decode().strip())
        other = ipaddress.IPv4Address(_curl("https://ipv4.icanhazip.com", port, cancel).decode().strip())
        if ip != other:
            raise RuntimeError("两个公网 IPv4 检测结果不一致")
        local_ip = _local_direct_ipv4(cancel, direct_probe_port)
        if str(ip) == local_ip:
            raise RuntimeError("安全拦截：当前 Tyty 出口 IP 与本机直连公网 IP 相同，"
                               "已禁止写入 GCP 防火墙白名单，防止直连 GCP 产生高额费用")
        if local_ip is None:
            raise RuntimeError("安全拦截：未能验证本机直连公网 IPv4，已阻止 GCP 防火墙同步")
        env = cloud_environment(port)
        cli = [sys.executable, "-S", str(SDK / "lib/gcloud.py"), "compute", "firewall-rules"]
        flags = [f"--project={PROJECT}", "--quiet"]
        check_cancel(cancel)
        result = run_capture([*cli, "describe", FIREWALL, *flags, "--format=json"], timeout=19, env=env)
        if result.returncode:
            raise RuntimeError("Google Cloud 防火墙查询失败")
        rule = json.loads(result.stdout)
        ranges = rule.get("sourceRanges", [])
        expected = [{"IPProtocol": "tcp", "ports": ["443"]}]
        if (rule.get("name") != FIREWALL
                or not rule.get("network", "").endswith(f"/projects/{PROJECT}/global/networks/{FIREWALL_NETWORK}")
                or rule.get("direction") != "INGRESS" or rule.get("denied") or rule.get("disabled")
                or rule.get("allowed") != expected or rule.get("targetTags") != [FIREWALL_TAG]
                or any(rule.get(field) for field in ("sourceTags", "sourceServiceAccounts", "targetServiceAccounts"))
                or len(ranges) != 1 or ipaddress.IPv4Network(ranges[0]).prefixlen != 32):
            raise RuntimeError("GCP 防火墙不符合单个 IPv4 的原有范围")
        source = f"{ip}/32"
        changed = ranges[0] != source
        if changed:
            check_cancel(cancel)
            result = run_capture([*cli, "update", FIREWALL, *flags, f"--source-ranges={source}",
                                  "--format=value(name)"], timeout=25, env=env)
            if result.returncode:
                raise RuntimeError("未能同步 GCP 防火墙")
        return dict(source=source, changed=changed)


class ExitMismatch(RuntimeError):
    pass


def classify_ippure(data):
    residential = data.get("isResidential")
    broadcast = data.get("isBroadcast")
    ip_type = "未知"
    if isinstance(residential, bool) and isinstance(broadcast, bool):
        ip_type = ("住宅" if residential else "机房") + " · " + ("广播" if broadcast else "原生")
    try:
        raw_score = data.get("fraudScore")
        score = float(raw_score) if not isinstance(raw_score, bool) else -1
        if not 0 <= score <= 100:
            raise ValueError
        score = int(score) if score.is_integer() else score
    except (TypeError, ValueError, OverflowError):
        score = None
    level = "未知"
    if score is not None:
        level = next((label for maximum, label in ((20, "极佳"), (40, "良好"), (70, "一般"))
                      if score <= maximum), "高风险")
    return dict(ip=str(data.get("ip") or ""), country=str(data.get("country") or ""),
                country_code=str(data.get("countryCode") or ""), city=str(data.get("city") or ""),
                asn=str(data.get("asn") or ""), organization=str(data.get("asOrganization") or ""),
                is_residential=residential if isinstance(residential, bool) else None,
                is_broadcast=broadcast if isinstance(broadcast, bool) else None,
                ip_type=ip_type, fraud_score=score, purity_level=level,
                purity_text=f"{level} / {score:g}" if score is not None else level)


def _system_route(target, gcp_ip):
    for suffix in BLOCKED_DOMAINS:
        if target == suffix or target.endswith("." + suffix):
            return dict(outbound="reject", group="系统安全规则", rule=f"domain_suffix:{suffix}")
    if gcp_ip and target == gcp_ip:
        return dict(outbound="reject", group="防直连 GCP 保护", rule=f"ip_cidr:{gcp_ip}/32")
    return None


def _match_domain_route(target, route_policy, ruleset):
    if route_policy == "split":
        return Ruleset.match_target(target, ruleset)
    return dict(outbound=route_policy, group="全局策略", rule=f"route_policy:{route_policy}")


def match_domain_route(domain, route_policy, ruleset=None, gcp_ip=None):
    gcp_ip = gcp_ip or _safe_gcp_ip()
    target = Ruleset.normalize_target(domain)
    system = _system_route(target, gcp_ip)
    if system:
        return system
    if route_policy == "split":
        if isinstance(ruleset, list):
            ruleset = _ruleset(None, gcp_ip, ruleset)
        else:
            ruleset = _ruleset(ruleset, gcp_ip)
    return _match_domain_route(target, route_policy, ruleset)


def _route_label(match):
    if match["group"] == "防直连 GCP 保护" and match["outbound"] == "reject":
        return "拦截（防直连 GCP）"
    return ROUTE_LABELS[match["outbound"]]


def preview_route(data):
    settings = _settings(data["settings"])
    domain = Ruleset.normalize_target(data["domain"])
    if not domain:
        raise ValueError("请输入有效的域名、IP 或 URL")
    gcp_ip = _safe_gcp_ip()
    match = _system_route(domain, gcp_ip)
    process = data.get("process", "").strip()
    if match is None and settings["access_mode"] == "per_app" and process:
        if not _process_name(process):
            raise ValueError("进程名称应以 .exe 结尾")
        if process.casefold() not in {name.casefold() for name in settings["app_processes"]}:
            match = dict(outbound="direct", group="应用白名单", rule="未列入白名单")
    if match is None:
        match = match_domain_route(domain, settings["route_policy"], gcp_ip=gcp_ip)
    return dict(match, domain=domain, route=_route_label(match))


def _probe_exit(port, cancel=None, ipv4_only=False):
    sources = (("IPPure", "https://my.ippure.com/v1/info"),
               ("IPify", "https://api.ipify.org?format=json"))
    for name, url in sources:
        try:
            data = json.loads(_curl(url, port, cancel))
            if not isinstance(data, dict):
                continue
            match_ip = ipaddress.IPv4Address if ipv4_only else ipaddress.ip_address
            data["ip"] = str(match_ip(data["ip"]))
            return dict(classify_ippure(data), source=name)
        except (OSError, RuntimeError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
            continue
    return dict(classify_ippure({}), error="出口检测暂不可用")


def probe_exits(probe_ports, route_policy, ruleset, probe_domains,
                cancel=None, expected_gcp_ip=None):
    with ThreadPoolExecutor(max_workers=max(1, len(probe_ports))) as pool:
        jobs = {pool.submit(_probe_exit, port, cancel, expected_gcp_ip is not None): tag
                for tag, port in probe_ports.items()}
        outbounds = {jobs[future]: future.result() for future in as_completed(jobs)}
    tyty_ip = outbounds.get("tyty", {}).get("ip")
    direct_ip = outbounds.get("direct", {}).get("ip")
    if expected_gcp_ip and tyty_ip and tyty_ip == direct_ip:
        raise ExitMismatch("安全拦截：检测到 Tyty 出口与本机直连 IP 相同，已自动断开代理以防直连 GCP")
    gcp_ip = outbounds.get("gcp", {}).get("ip")
    if expected_gcp_ip and gcp_ip and gcp_ip != expected_gcp_ip:
        raise ExitMismatch("GCP 出口与配置的 IPv4 不一致，已断开代理")
    domains = []
    protected_ip = expected_gcp_ip or _safe_gcp_ip()
    if route_policy == "split":
        ruleset = (_ruleset(None, protected_ip, ruleset) if isinstance(ruleset, list) else
                   _ruleset(ruleset, protected_ip))
    for domain in probe_domains:
        target = Ruleset.normalize_target(domain)
        match = _system_route(target, protected_ip) or _match_domain_route(target, route_policy, ruleset)
        tag = FINAL_OUTBOUND.get(match["outbound"], "reject")
        domains.append(dict(match, domain=domain, route=tag, route_label=_route_label(match),
                            **outbounds.get(tag, classify_ippure({}))))
    return dict(outbounds=outbounds, domains=domains)


def _probe_ports(port, policy, ruleset=None):
    allocated = {port}
    ports = {}
    for tag in ("direct", "tyty", "gcp"):
        if (tag == "tyty" and policy == "direct") or (tag == "gcp" and not _uses_gcp(policy, ruleset)):
            continue
        candidate = free_port()
        while candidate in allocated:
            candidate = free_port()
        allocated.add(candidate)
        ports[tag] = candidate
    return ports


def _read_commands(cancel, probe_requested):
    pending = b""
    try:
        while chunk := os.read(sys.stdin.fileno(), 4096):
            lines = (pending + chunk).split(b"\n")
            pending = lines.pop()
            for line in lines:
                command = line.strip().lower()
                if command == b"stop":
                    return
                if command == b"probe":
                    probe_requested.set()
    finally:
        cancel.set()


def _probe_with_ingress_repair(ports, args, settings, cancel, expected, upstream_port, node, auto_sync,
                               ruleset=None):
    def read_report():
        return probe_exits(ports, args.route_policy, ruleset,
                           settings["probe_domains"], cancel, expected)

    report = read_report()
    if not (auto_sync and expected and not report["outbounds"].get("gcp", {}).get("ip")):
        return report
    check_cancel(cancel)
    emit(kind="status", message="GCP 出口未验证，后台同步一次入口…")
    try:
        emit(kind="synced", **sync_firewall(node, cancel, upstream_port, direct_probe_port=ports.get("direct")))
    except (OSError, RuntimeError, ValueError, TypeError, LookupError, subprocess.TimeoutExpired) as error:
        emit(kind="status", message=f"GCP 入口同步失败：{_message(error)}。本地端口仍在运行，可手动重试。")
        return report
    check_cancel(cancel)
    return read_report()


def _run_probes(ports, args, settings, cancel, requested, fatal, expected, upstream_port, node, ruleset):
    auto_sync = args.auto_sync_gcp
    while not cancel.is_set():
        if not requested.wait(.2):
            continue
        requested.clear()
        try:
            report = _probe_with_ingress_repair(ports, args, settings, cancel, expected, upstream_port, node,
                                                auto_sync, ruleset)
            auto_sync = False
            check_cancel(cancel)
            emit(kind="exit_report", **report)
        except ExitMismatch as error:
            fatal.append(error)
            cancel.set()
        except ConnectionCancelled:
            return


def connection(args, settings, node):
    if args.access_mode != "global":
        import ctypes
        if not ctypes.windll.shell32.IsUserAnAdmin():
            raise PermissionError("TUN 和分应用接入需要管理员权限")

    ruleset = Ruleset.load_ruleset(_safe_gcp_ip()) if args.route_policy == "split" else None
    cancel = threading.Event()
    probe_requested = threading.Event()
    threading.Thread(target=_read_commands, args=(cancel, probe_requested), daemon=True).start()
    upstream = tyty_upstream(node, cancel) if args.route_policy != "direct" else contextlib.nullcontext()
    with upstream as upstream_port:
        ports = _probe_ports(args.port, args.route_policy, ruleset)
        config = build_config(args.access_mode, args.route_policy, args.port, node,
                              ruleset, settings["app_processes"], ports, upstream_port or 1)
        expected = next((out["server"] for out in config["outbounds"] if out["tag"] == "gcp"), None)
        check_cancel(cancel)

        process = process_with_input(config)
        try:
            for port in (args.port, *ports.values()):
                wait_port(process, port, cancel)
            check_cancel(cancel)
            lease = SystemProxy(args.port) if args.access_mode == "global" and not args.no_system_proxy else contextlib.nullcontext()
            with lease as system_proxy:
                emit(kind="connected", port=args.port, access_mode=args.access_mode, route_policy=args.route_policy,
                     system_proxy=bool(system_proxy), upstream_port=upstream_port, gcp_active=bool(expected))
                fatal = []
                probe_requested.set()
                probe_thread = threading.Thread(target=_run_probes, daemon=True,
                                                args=(ports, args, settings, cancel, probe_requested, fatal,
                                                      expected, upstream_port, node, ruleset))
                probe_thread.start()
                try:
                    while process.poll() is None and not cancel.wait(.2):
                        if system_proxy and not system_proxy.still_active():
                            emit(kind="proxy_changed", message="Windows 系统代理设置已被其他程序修改")
                            system_proxy = None
                    if fatal:
                        raise fatal[0]
                    if not cancel.is_set():
                        raise RuntimeError("sing-box 意外退出")
                finally:
                    cancel.set()
                    probe_thread.join(timeout=2)
        finally:
            stop_core(process)


def _address(address=None):
    if ENDPOINT.exists():
        address = json.loads(ENDPOINT.read_text(encoding="utf-8-sig"))["address"]
    elif address is None:
        profile = json.loads(PROFILE.read_text(encoding="utf-8-sig"))
        address = next(item["server"] for item in profile["outbounds"]
                       if item["tag"] == "gcp" and item["type"] == "ssh")
    return str(ipaddress.IPv4Address(address))


def _safe_gcp_ip():
    if not ENDPOINT.exists() and not PROFILE.exists():
        return None
    try:
        return _address()
    except (OSError, ValueError, TypeError, LookupError, StopIteration) as error:
        raise ValueError("无法验证 GCP IPv4，请修正 GCP 地址后重试") from error


def _emit_inventory(settings, session):
    nodes = session["nodes"] if session else []
    address, summary, error = None, None, ""
    guard = True
    try:
        address = _safe_gcp_ip()
    except ValueError as failure:
        guard, error = False, _message(failure)
    try:
        summary = Ruleset.summarize_ruleset(Ruleset.load_ruleset(address))
    except (OSError, ValueError) as failure:
        error = error or _message(failure)
    emit(kind="inventory", logged_in=bool(session), email=session["email"] if session else "",
         nodes=[item["name"] for item in nodes], tyty=session["quota"] if session else None,
         default_index=TytyClient.pick_default_node_index(nodes, settings["selected_node"]),
         address=address or "", settings=settings, ruleset=summary, gcp_guard=guard, ruleset_error=error)


def _message(error):
    if isinstance(error, subprocess.TimeoutExpired):
        return "网络操作超时"
    message = str(error)
    return message if re.search(r"[\u4e00-\u9fff]", message) else "无法读取配置或启动所需进程"


EXPECTED_ERRORS = (OSError, ValueError, TypeError, LookupError, RuntimeError,
                   StopIteration, subprocess.TimeoutExpired)


def _quota(args, settings):
    def query_tyty():
        emit(kind="tyty_quota", tyty=TytyClient.refresh_session()["quota"])

    def query_gcp():
        node = None
        if not args.upstream_port:
            node = select_node(inventory(), args.node_name, args.node, settings["selected_node"])
        emit(kind="quota", gcp=gcp_quota(node, args.upstream_port))

    def query(target, action):
        try:
            action()
        except EXPECTED_ERRORS as error:
            emit(kind="quota_error", target=target, message=_message(error))

    if args.gcp_only:
        query("gcp", query_gcp)
        return
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(query, target, action)
                for target, action in (("tyty", query_tyty), ("gcp", query_gcp))]
        for job in jobs:
            job.result()


def _read_json_command():
    return json.loads(sys.stdin.buffer.readline().decode("utf-8-sig"))


def _ruleset_command(action):
    address = _safe_gcp_ip()
    payload = {} if action == "reset-ruleset" else _read_json_command()
    if action == "export-ruleset":
        path = Path(payload["path"]).resolve()
        if path.suffix.lower() not in (".yaml", ".yml"):
            raise ValueError("规则组导出文件的扩展名须为 .yaml 或 .yml")
        data = Ruleset.export_ruleset_yaml(Ruleset.load_ruleset(address))
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                         suffix=".tmp", delete=False) as stream:
            temporary = Path(stream.name)
            try:
                stream.write(data)
                stream.close()
                os.replace(temporary, path)
            finally:
                temporary.unlink(missing_ok=True)
        emit(kind="ruleset_exported", path=str(path))
        return
    if action == "reset-ruleset":
        ruleset = Ruleset.import_ruleset_file(Ruleset.EXAMPLE_PATH, address)
    elif "path" in payload:
        ruleset = Ruleset.import_ruleset_file(payload["path"], address)
    else:
        ruleset = Ruleset.parse_ruleset_text(payload["content"], payload.get("source", ""), address)
        ruleset = Ruleset.save_ruleset(ruleset, gcp_ip=address)
    emit(kind="ruleset_imported", ruleset=Ruleset.summarize_ruleset(ruleset))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["info", "login", "logout", "save-settings", "save-endpoint",
                                           "run", "check", "quota", "sync", "preview-rules",
                                           "import-ruleset", "export-ruleset", "reset-ruleset"])
    parser.add_argument("--access-mode", choices=ACCESS_MODES)
    parser.add_argument("--route-policy", choices=POLICIES)
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--node", type=int)
    selection.add_argument("--node-name")
    parser.add_argument("--port", type=int, default=10808)
    parser.add_argument("--upstream-port", type=int)
    parser.add_argument("--auto-sync-gcp", action=argparse.BooleanOptionalAction, default=None)
    parser.add_argument("--no-system-proxy", action="store_true")
    parser.add_argument("--refresh-tyty", action="store_true")
    parser.add_argument("--gcp-only", action="store_true")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535 or (args.upstream_port is not None and not 1024 <= args.upstream_port <= 65535):
        raise ValueError("本地端口无效")
    if args.action == "preview-rules":
        emit(kind="rule_preview", **preview_route(_read_json_command()))
        return
    if args.action in ("import-ruleset", "export-ruleset", "reset-ruleset"):
        _ruleset_command(args.action)
        return
    if args.action == "save-settings":
        emit(kind="settings_saved", settings=save_settings(_read_json_command()))
        return
    if args.action == "save-endpoint":
        try:
            address = str(ipaddress.IPv4Address(_read_json_command()["address"].strip()))
        except (ValueError, KeyError, AttributeError):
            raise ValueError("请输入有效的 GCP IPv4 地址") from None
        with TytyClient.locked_state(STATE / "connection", immediate=True):
            Ruleset.load_ruleset(address)
            TytyClient.atomic_json(ENDPOINT, dict(address=address))
        emit(kind="endpoint_saved", address=address)
        return
    if args.action == "logout":
        TytyClient.clear_session()
        emit(kind="logged_out")
        return

    settings = load_settings()
    args.access_mode = args.access_mode or settings["access_mode"]
    args.route_policy = args.route_policy or settings["route_policy"]
    if args.auto_sync_gcp is None:
        args.auto_sync_gcp = settings["auto_sync_gcp"]

    if args.action == "info":
        if args.refresh_tyty:
            session = TytyClient.refresh_session()
        else:
            try:
                session = TytyClient.load_session()
            except EXPECTED_ERRORS:
                session = None
                emit(kind="status", message="无法读取保存的 Tyty 会话，请重新登录")
        _emit_inventory(settings, session)
        return
    if args.action == "login":
        credentials = _read_json_command()
        email = credentials["email"].strip()
        password = credentials["password"]
        if not email or not isinstance(password, str) or not password:
            raise ValueError("请输入 Tyty 邮箱和密码")
        session = TytyClient.login_and_sync(email, password)
        emit(kind="logged_in")
        _emit_inventory(settings, session)
        return
    if args.action == "quota":
        _quota(args, settings)
        return

    node = None
    if args.action == "sync" or args.route_policy != "direct":
        node = select_node(inventory(), args.node_name, args.node, settings["selected_node"])
    if args.action == "sync":
        emit(kind="synced", **sync_firewall(node))
    elif args.action == "check":
        ruleset = Ruleset.load_ruleset(_safe_gcp_ip()) if args.route_policy == "split" else None
        config = build_config(args.access_mode, args.route_policy, args.port, node,
                              ruleset, settings["app_processes"],
                              _probe_ports(args.port, args.route_policy, ruleset))
        check_config(config)
        emit(kind="checked", access_mode=args.access_mode, route_policy=args.route_policy)
    else:
        with TytyClient.locked_state(STATE / "connection", immediate=True):
            connection(args, settings, node)


def check_config(config):
    assert_no_direct_gcp(config, _safe_gcp_ip())
    result = run_capture([CORE, "check", "-c", "stdin"], input=json.dumps(config).encode())
    if result.returncode:
        raise RuntimeError("sing-box 配置检查失败")
    return result


if __name__ == "__main__":
    try:
        main()
    except ConnectionCancelled:
        pass
    except EXPECTED_ERRORS as error:
        emit(kind="error", message=_message(error))
        sys.exit(1)
