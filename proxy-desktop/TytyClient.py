
from __future__ import annotations

import base64
from contextlib import contextmanager
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parent
SDK = Path(os.environ.get("PROXY_DESKTOP_GCP_SDK", str(ROOT.parent.parent / ".gcp-cli" / "google-cloud-sdk")))
XOR_KEY = os.environ.get("PROXY_DESKTOP_TYTY_XOR_KEY", "REPLACE_WITH_TYTY_XOR_KEY")
UA = os.environ.get("PROXY_DESKTOP_TYTY_UA", "REPLACE_WITH_TYTY_UA")
PLAFORM = os.environ.get("PROXY_DESKTOP_TYTY_PLATFORM", "REPLACE_WITH_TYTY_PLATFORM")
BASES = tuple(
    item.strip()
    for item in os.environ.get(
        "PROXY_DESKTOP_TYTY_BASES",
        "https://tyty-api-1.example.invalid,https://tyty-api-2.example.invalid",
    ).split(",")
    if item.strip()
)
OPENER = build_opener(ProxyHandler({}))


def _units(text):
    raw = text.encode("utf-16-le", "surrogatepass")
    return [raw[i] | raw[i + 1] << 8 for i in range(0, len(raw), 2)]


def xor_utf16(text: str, key: str = XOR_KEY) -> str:
    key_units = _units(key)
    raw = b"".join((unit ^ key_units[i % len(key_units)]).to_bytes(2, "little")
                   for i, unit in enumerate(_units(text)))
    return raw.decode("utf-16-le", "surrogatepass")


def to_unicode(text: str) -> str:
    return "".join(f"\\u{unit:04x}" for unit in _units(text))


def encode_param(plain: str) -> str:
    return base64.b64encode(xor_utf16(plain).encode("utf-8", errors="replace")).decode("ascii")


def decode_response(body: str) -> dict:
    return json.loads(xor_utf16(base64.b64decode(body.strip(), validate=True).decode("utf-8")))


def xor_bytes(data: bytes, key: bytes) -> bytes:
    return bytes(value ^ key[i % len(key)] for i, value in enumerate(data))


def _api(path, method, timeout, failure, required=None, **params):
    query = urlencode(dict(api_name=encode_param(path), method=method, **params))
    message = failure
    for base in BASES:
        try:
            try:
                response = OPENER.open(Request(f"{base}/api/v1?{query}", headers={"Accept": "*/*"}),
                                       timeout=timeout)
            except HTTPError as error:
                response = error
            with response:
                payload = decode_response(response.read().decode("utf-8"))
            if not isinstance(payload, dict):
                continue
            data = payload.get("data")
            if isinstance(data, dict) and (required is None or data.get(required)):
                return data
            message = str(payload.get("message") or failure)
        except (OSError, ValueError):
            continue
    raise RuntimeError(f"{failure}：{message}" if message != failure else failure)


def login(email: str, password: str, timeout: int = 12) -> dict:
    options = '{"email":"' + to_unicode(email) + '","password":"' + to_unicode(password) + '"}'
    return _api("/passport/auth/login", "post", timeout, "Tyty 登录失败",
                required="auth_data", options=encode_param(options))


def get_subscribe(auth_data: str, timeout: int = 12) -> dict:
    return _api("/user/getXorSubscribe", "get", timeout, "无法获取 Tyty 订阅",
                header=json.dumps({"Authorization": auth_data}, separators=(",", ":")))


def fetch_node_yaml(sub_url: str, auth_data: str, timeout: int = 15) -> str:
    if not sub_url.startswith(("https://", "http://")):
        raise RuntimeError("Tyty 节点订阅地址无效")
    headers = {"Authorization": auth_data, "User-Agent": UA,
               "plaform": PLAFORM, "XY-Internal-Sub": "d"}
    try:
        with OPENER.open(Request(sub_url, headers=headers), timeout=timeout) as response:
            key = response.headers.get("xy-internal-ckey")
            if not key:
                raise RuntimeError("Tyty 节点配置缺少解密密钥")
            return xor_bytes(base64.b64decode(response.read().strip(), validate=True),
                             key.encode()).decode("utf-8")
    except HTTPError as error:
        error.close()
        raise RuntimeError(f"Tyty 节点配置拉取失败（HTTP {error.code}）") from None
    except (URLError, OSError, ValueError):
        raise RuntimeError("Tyty 节点配置拉取或解码失败") from None


def _fallback_proxies(text):
    entries = []
    active = False
    current = None
    for line in text.splitlines():
        if re.match(r"^proxies:\s*(?:#.*)?$", line):
            active = True
            continue
        if not active or not line.strip() or line.lstrip().startswith("#"):
            continue
        item = re.match(r"^\s*-\s+(.*)$", line)
        if item:
            current = {}
            entries.append(current)
            body = item[1].strip()
            if body.startswith("{") and body.endswith("}"):
                # Split flow entries at the start of the next key.
                fields = re.split(r",\s*(?=[\w-]+\s*:)", body[1:-1])
            else:
                fields = [body]
        elif line[0].isspace() and current is not None:
            fields = [line.strip()]
        else:
            break
        for field in fields:
            key, separator, value = field.partition(":")
            if separator:
                current[key.strip()] = value.strip().strip("'\"")
    return entries


def parse_trojan_nodes(yaml_text: str) -> list[dict]:
    try:
        sys.path.insert(0, str(SDK / "lib" / "third_party"))
        try:
            from ruamel.yaml import YAML
            from ruamel.yaml.error import YAMLError
        finally:
            sys.path.pop(0)
    except ImportError:
        entries = _fallback_proxies(yaml_text)
    else:
        try:
            data = YAML(typ="safe").load(yaml_text)
            entries = data.get("proxies", []) if isinstance(data, dict) else []
        except YAMLError:
            entries = _fallback_proxies(yaml_text)

    def flag(value):
        return value is True or isinstance(value, str) and value.lower() == "true"

    nodes = []
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or str(entry.get("type", "")).lower() != "trojan":
            continue
        if str(entry.get("network") or "").lower() not in {"", "tcp", "raw"}:
            continue
        raw_port = str(entry.get("port", "")).strip()
        server = str(entry.get("server") or "").strip()
        password = entry.get("password")
        if not raw_port.isascii() or not raw_port.isdecimal() or len(raw_port) > 5:
            continue
        port = int(raw_port)
        if not 1 <= port <= 65535 or not server or not isinstance(password, (int, str)) or not str(password).strip():
            continue
        nodes.append(dict(name=str(entry.get("name") or f"{server}:{port}"), server=server,
                          port=port, password=str(password), sni=str(entry.get("sni") or
                          entry.get("servername") or entry.get("server-name") or server),
                          skip_cert_verify=flag(entry.get("skip-cert-verify")),
                          udp=flag(entry.get("udp", True))))
    return nodes


class _Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]


def _dpapi(raw, protect):
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    function = crypt.CryptProtectData if protect else crypt.CryptUnprotectData
    function.argtypes = [ctypes.POINTER(_Blob), ctypes.c_void_p, ctypes.c_void_p,
                         ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_Blob)]
    function.restype = wintypes.BOOL
    buffer = ctypes.create_string_buffer(raw)
    source = _Blob(len(raw), ctypes.addressof(buffer))
    output = _Blob()
    if not function(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(output.data, output.size)
    finally:
        kernel.LocalFree(output.data)


def _dpapi_protect(text: str) -> str:
    return base64.b64encode(_dpapi(text.encode(), True)).decode("ascii")


def _dpapi_unprotect(token_b64: str) -> str:
    return _dpapi(base64.b64decode(token_b64, validate=True), False).decode()


def atomic_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                     prefix=path.stem + "-", suffix=".tmp", delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(payload, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
            stream.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


@contextmanager
def locked_state(path, immediate=False):
    import msvcrt

    lock_path = path.with_suffix(".lock")
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with lock_path.open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK if immediate else msvcrt.LK_LOCK, 1)
        except OSError as error:
            message = "代理连接已在本客户端中运行" if immediate else "本地状态正在使用，请重试"
            raise RuntimeError(message) from error
        try:
            yield
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def _session_path(state_dir):
    return (state_dir if state_dir is not None else ROOT / "state") / "tyty_session.json"


def load_session(state_dir: Path | None = None) -> dict | None:
    try:
        data = json.loads(_session_path(state_dir).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return None
    data["auth_data"] = _dpapi_unprotect(data.pop("auth_data_dpapi"))
    if data.pop("node_passwords_dpapi", False):
        for node in data["nodes"]:
            node["password"] = _dpapi_unprotect(node["password"])
    return data


def save_session(session: dict, state_dir: Path | None = None) -> None:
    path = _session_path(state_dir)
    with locked_state(path):
        _write_session(path, session)


def _write_session(path, session):
    stored = {key: session[key] for key in ("email", "quota", "nodes")}
    stored["auth_data_dpapi"] = _dpapi_protect(session["auth_data"])
    # Node metadata stays readable, while each subscription credential is user-bound.
    stored["nodes"] = [{**node, "password": _dpapi_protect(node["password"])}
                       for node in stored["nodes"]]
    stored["node_passwords_dpapi"] = True
    atomic_json(path, stored)


def clear_session(state_dir: Path | None = None) -> None:
    path = _session_path(state_dir)
    with locked_state(path):
        path.unlink(missing_ok=True)


def _fetch_session(email, auth_data):
    subscription = get_subscribe(auth_data)
    updated = time.time()
    up, down, total, expires = (max(0, int(subscription.get(field) or 0))
                                for field in ("u", "d", "transfer_enable", "expired_at"))
    sub_url = subscription.get("n_encry_subscribe_yaml")
    nodes = parse_trojan_nodes(fetch_node_yaml(sub_url, auth_data)) if sub_url else []
    return dict(email=email, auth_data=auth_data, nodes=nodes,
                   quota=dict(u=up, d=down, used=up+down, total=total,
                              left=max(0, total-up-down), expires=expires, updated=updated))


def login_and_sync(email: str, password: str, state_dir: Path | None = None) -> dict:
    session = _fetch_session(email, login(email, password)["auth_data"])
    save_session(session, state_dir)
    return session


def refresh_session(state_dir: Path | None = None) -> dict:
    session = load_session(state_dir)
    if not session:
        raise RuntimeError("请先登录 Tyty")
    updated = _fetch_session(session["email"], session["auth_data"])
    path = _session_path(state_dir)
    with locked_state(path):
        latest = load_session(state_dir)
        if latest is None or latest["auth_data"] != session["auth_data"] or latest["email"] != session["email"]:
            raise RuntimeError("Tyty 会话在刷新期间已更改")
        if latest["quota"]["updated"] >= updated["quota"]["updated"]:
            return latest
        _write_session(path, updated)
    return updated


def pick_default_node_index(nodes: list[dict], preferred_name: str | None = None) -> int:
    for matches in (lambda name: name == preferred_name,
                    lambda name: name.lower().startswith("a") and "美国" in name,
                    lambda name: "美国" in name,
                    lambda name: re.search(r"(^|[^a-z])(us|usa|united\s*states)([^a-z]|$)", name, re.I)):
        index = next((i for i, node in enumerate(nodes) if matches(node["name"])), -1)
        if index >= 0:
            return index
    return 0 if nodes else -1
