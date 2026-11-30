import argparse
import ipaddress
import json
import os
import subprocess
import sys
import time

import ProxyCore as proxy
from TytyClient import atomic_json

INSTANCE = os.environ.get("PROXY_DESKTOP_GCP_INSTANCE", "your-proxy-vm")
ZONE = os.environ.get("PROXY_DESKTOP_GCP_ZONE", "us-west1-b")
REGION = os.environ.get("PROXY_DESKTOP_GCP_REGION", "us-west1")
NETWORK = os.environ.get("PROXY_DESKTOP_GCP_VPC", "your-proxy-vpc")
NODE = os.environ.get("PROXY_DESKTOP_DEFAULT_NODE", "")
RECEIPT = proxy.ROOT / "last-gcp-ip-rotation.json"


class CloudError(RuntimeError):
    pass


def cloud_client(port):
    env = proxy.cloud_environment(port)
    cli = [sys.executable, "-S", str(proxy.SDK / "lib/gcloud.py"), "compute"]

    def run(*args, timeout=40):
        result = proxy.run_capture([*cli, *args, f"--project={proxy.PROJECT}", "--quiet",
                                    "--format=json"], timeout=timeout, env=env)
        if result.returncode:
            raise CloudError("Google Cloud 操作失败：" + " ".join(args[:2]))
        return json.loads(result.stdout or "null")
    return run


def describe(run):
    instance = run("instances", "describe", INSTANCE, f"--zone={ZONE}")
    interfaces = instance.get("networkInterfaces", [])
    if (instance.get("name") != INSTANCE or instance.get("status") != "RUNNING"
            or not instance.get("machineType", "").endswith("/e2-micro") or len(interfaces) != 1):
        raise CloudError("目标不是运行中的专用 e2-micro 代理机")
    nic = interfaces[0]
    if nic.get("name") != "nic0" or not nic["network"].endswith("/networks/" + NETWORK):
        raise CloudError("专用网卡和 VPC 校验失败")
    configs = nic.get("accessConfigs", [])
    if not configs:
        return None
    if len(configs) != 1 or configs[0].get("networkTier") != "STANDARD":
        raise CloudError("目标公网网卡不是单一 Standard Tier IPv4")
    config = configs[0]
    ipaddress.IPv4Address(config["natIP"])
    if not config["name"]:
        raise CloudError("公网接入配置名称无效")
    return config


def verify_proxy(node, address, upstream_port):
    listen = proxy.free_port()
    cfg = proxy.build_config("global", "chain", listen, node, upstream_port=upstream_port)
    gcp = next(item for item in cfg["outbounds"] if item["tag"] == "gcp")
    gcp["server"] = address
    core = proxy.process_with_input(cfg)
    try:
        proxy.wait_port(core, listen)
        return proxy.probe_exits({"gcp": listen}, "chain", [], [], expected_gcp_ip=address)["outbounds"]["gcp"]["ip"]
    finally:
        proxy.stop_core(core)


def wait_for_config(run, attempts=6):
    for _ in range(attempts):
        config = describe(run)
        if config:
            return config
        time.sleep(2)
    return None


def rotate(run, before):
    name = before["name"]
    flags = (INSTANCE, f"--zone={ZONE}", "--network-interface=nic0", f"--access-config-name={name}")
    current = describe(run)
    if current != before:
        raise CloudError("操作前公网配置发生变化，已停止")
    try:
        run("instances", "delete-access-config", *flags, timeout=55)
    except (CloudError, subprocess.TimeoutExpired):
        current = describe(run)
        if current is not None:
            raise CloudError("删除结果未确认，当前仍有公网配置；未继续修改")
    for _ in range(3):
        current = describe(run)
        if current is not None:
            return current["natIP"]
        try:
            run("instances", "add-access-config", *flags, "--network-tier=STANDARD", timeout=55)
        except (CloudError, subprocess.TimeoutExpired):
            pass
        current = wait_for_config(run, attempts=2)
        if current is not None:
            return current["natIP"]
    raise CloudError("GCP 尚未重新分配公网地址，请在控制台为同一网卡补回 Standard 临时 IPv4；不要重建实例")


def proceed(apply):
    settings = proxy.load_settings()
    node = proxy.select_node(proxy.inventory(), preferred_name=settings["selected_node"] or NODE)
    with proxy.tyty_upstream(node) as port:
        run = cloud_client(port)
        before = describe(run)
        if before is None:
            raise CloudError("实例当前没有公网地址，先恢复 Standard Tier 临时 IPv4")
        prior = before["natIP"]
        addresses = run("addresses", "list", f"--filter=address={prior}") or []
        if addresses:
            raise CloudError("当前 IPv4 是预留地址，未执行替换")
        actual = verify_proxy(node, prior, port)
        if actual != prior:
            raise CloudError("独立的 Tyty 管理路径没有通过 IPPure 验证")
        print(json.dumps({"phase":"ready","instance":INSTANCE,"tier":"STANDARD","previous_ip":prior,
                          "control":"independent Tyty"}, ensure_ascii=False), flush=True)
        if not apply:
            return
        atomic_json(RECEIPT, {"state":"changing","old":prior,"new":None})
        try:
            address = rotate(run, before)
        except (CloudError, subprocess.TimeoutExpired) as error:
            atomic_json(RECEIPT, {"state":"incomplete","old":prior,"error":str(error)})
            raise
        atomic_json(proxy.ENDPOINT, {"address": address})
        atomic_json(RECEIPT, {"state":"assigned","old":prior,"new":address})
        try:
            result = verify_proxy(node, address, port)
        except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired):
            result = None
        final = {"state":"verified" if result == address else "assigned_not_verified",
                 "old":prior,"new":address,"changed":prior != address,"ippure":result}
        atomic_json(RECEIPT, final)
        print(json.dumps(final, ensure_ascii=False), flush=True)
        if result != address or address == prior:
            sys.exit(2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="replace the ephemeral public IPv4")
    args = parser.parse_args()
    try:
        proceed(args.apply)
    except (CloudError, OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
