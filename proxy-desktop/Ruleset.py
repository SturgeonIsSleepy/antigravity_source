"""Read, validate, and match version 1 routing rulesets."""
from __future__ import annotations

import io
import ipaddress
import json
from pathlib import Path
import re
import sys
import time
import unicodedata
from urllib.parse import urlsplit

import TytyClient

ROOT = Path(__file__).resolve().parent
SCHEMA_VERSION = 1
ALLOWED_OUTBOUNDS = ("chain", "tyty", "direct", "reject")
ALLOWED_DEFAULTS = ("tyty", "chain", "direct")
RULE_TYPES = ("domain", "domain_suffix", "domain_keyword", "ip_cidr")
SHORTHAND_MAP = {
    "domain": "domain", "domain-suffix": "domain_suffix", "domain_suffix": "domain_suffix",
    "domain-keyword": "domain_keyword", "domain_keyword": "domain_keyword",
    "ip-cidr": "ip_cidr", "ip-cidr6": "ip_cidr", "ip_cidr": "ip_cidr",
}
EXAMPLE_PATH = ROOT / "rules" / "example-ruleset.yaml"
STATE_PATH = ROOT / "state" / "ruleset.json"
MAX_BYTES = 2 * 1024 * 1024
_FIELDS = {"version", "name", "description", "default_outbound", "groups"}
_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")

sys.path.insert(0, str(TytyClient.SDK / "lib" / "third_party"))
try:
    from ruamel.yaml import YAML
    from ruamel.yaml.error import YAMLError
except ImportError:
    YAML = None
    YAMLError = ValueError
finally:
    sys.path.pop(0)


def _ip(value):
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return None
    return getattr(address, "ipv4_mapped", None) or address


def _hostname(value):
    try:
        host = value.removesuffix(".").encode("idna").decode("ascii").lower()
    except UnicodeError:
        return ""
    if len(host) <= 253 and all(_LABEL.fullmatch(label) for label in host.split(".")):
        return host
    return ""


def normalize_domain(value):
    value = value.strip().removeprefix("*.").lstrip(".")
    try:
        return _hostname(urlsplit(value if "://" in value else "//" + value).hostname or "")
    except ValueError:
        return ""


def normalize_target(value):
    value = value.strip()
    address = _ip(value)
    if address is not None:
        return str(address)
    try:
        host = urlsplit(value if "://" in value else "//" + value).hostname or ""
    except ValueError:
        return ""
    address = _ip(host.rstrip("."))
    return str(address) if address is not None else normalize_domain(value)


def _object(value, fields, context):
    if not isinstance(value, dict) or value.keys() - fields:
        raise ValueError(f"{context}必须是对象，且只能包含规范定义的字段")


def _string(value, context, optional=False):
    if not isinstance(value, str) or (not optional and not value.strip()):
        raise ValueError(f"{context}必须是{'字符串' if optional else '非空字符串'}")
    return value.strip()


def _normalize_rule(rule, context):
    shorthand = isinstance(rule, str)
    if shorthand:
        key, separator, value = rule.partition(",")
        kind = SHORTHAND_MAP.get(key.strip().lower()) if separator else None
    else:
        _object(rule, {"type", "value"}, context)
        kind, value = rule.get("type"), rule.get("value")
    if kind not in RULE_TYPES:
        raise ValueError(f"{context}的规则类型无效")
    value = _string(value, context + "的值")
    if kind == "ip_cidr":
        try:
            if not re.search(r"/[0-9]+$", value):
                raise ValueError
            value = str(ipaddress.ip_network(value, strict=False))
        except ValueError:
            raise ValueError(f"{context}的 CIDR 无效") from None
    elif kind == "domain_keyword":
        if any(char.isspace() or unicodedata.category(char).startswith("C") for char in value):
            raise ValueError(f"{context}的域名关键词不能包含空白或控制字符")
        value = value.lower()
    else:
        value = _hostname(value)
        if not value:
            raise ValueError(f"{context}的域名无效")
    return kind, value


def _guard_direct(kind, value, address, context):
    if kind == "ip_cidr":
        network = ipaddress.ip_network(value)
        if network.prefixlen == 0:
            raise ValueError(f"{context}禁止使用全地址直连规则，请使用 default_outbound")
        if address and (address in network or ipaddress.IPv6Address(f"::ffff:{address}") in network):
            raise ValueError(f"{context}包含 GCP 地址，禁止直连")
    elif kind in ("domain", "domain_suffix") and address and _ip(value) == address:
        raise ValueError(f"{context}包含 GCP 地址，禁止直连")


def validate_ruleset(data, gcp_ip=None, *, source="", imported_at=0.0):
    _object(data, _FIELDS, "规则组文件")
    if type(data.get("version")) is not int or data["version"] != SCHEMA_VERSION:
        raise ValueError("规则组文件的 version 必须为 1")
    name = _string(data.get("name"), "规则组文件名称")
    description = _string(data.get("description", ""), "规则组说明", optional=True)
    default = data.get("default_outbound", "tyty")
    if default not in ALLOWED_DEFAULTS:
        raise ValueError("default_outbound 必须为 tyty、chain 或 direct")
    groups = data.get("groups")
    if not isinstance(groups, list) or len(groups) > 64:
        raise ValueError("groups 必须是列表，最多 64 组")
    address = ipaddress.IPv4Address(gcp_ip) if gcp_ip is not None else None
    normalized = []
    total = 0
    for number, group in enumerate(groups, 1):
        context = f"第 {number} 组"
        _object(group, {"name", "outbound", "enabled", "rules"}, context)
        group_name = _string(group.get("name"), context + "的名称")
        enabled = group.get("enabled", True)
        outbound = group.get("outbound")
        rules = group.get("rules")
        if outbound not in ALLOWED_OUTBOUNDS or type(enabled) is not bool:
            raise ValueError(f"{context}的 outbound 或 enabled 无效")
        if not isinstance(rules, list):
            raise ValueError(f"{context}的 rules 必须是列表")
        total += len(rules)
        if total > 5000:
            raise ValueError("规则组文件最多允许 5000 条规则")
        unique = {}
        for index, rule in enumerate(rules, 1):
            location = f"{context}第 {index} 条规则"
            kind, value = _normalize_rule(rule, location)
            if outbound == "direct" and enabled:
                _guard_direct(kind, value, address, location)
            unique[kind, value] = {"type": kind, "value": value}
        normalized.append(dict(name=group_name, outbound=outbound, enabled=enabled,
                               rules=list(unique.values())))
    return dict(version=SCHEMA_VERSION, name=name, description=description,
                default_outbound=default, source=source, imported_at=imported_at, groups=normalized)


def _json_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("JSON 规则组包含重复字段")
    return result


def parse_ruleset_text(text: str, source_name: str = "", gcp_ip: str | None = None) -> dict:
    if len(text.encode("utf-8")) > MAX_BYTES:
        raise ValueError("规则组文件不能超过 2 MiB")
    text = text.removeprefix("\ufeff")
    try:
        if Path(source_name).suffix.lower() == ".json" or YAML is None:
            data = json.loads(text, object_pairs_hook=_json_object)
        else:
            data = YAML(typ="safe").load(text)
    except (json.JSONDecodeError, YAMLError, RecursionError) as error:
        raise ValueError("无法解析规则组文件，请检查 YAML 或 JSON 格式及重复字段") from error
    return validate_ruleset(data, gcp_ip, source=source_name, imported_at=time.time())


def _read_file(path, gcp_ip):
    if path.suffix.lower() not in (".yaml", ".yml", ".json"):
        raise ValueError("请选择 .yaml、.yml 或 .json 规则组文件")
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("规则组文件不能超过 2 MiB")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeError as error:
        raise ValueError("规则组文件必须使用 UTF-8 编码") from error
    return parse_ruleset_text(text, path.name, gcp_ip)


def normalize_ruleset(ruleset, gcp_ip=None):
    _object(ruleset, _FIELDS | {"source", "imported_at"}, "规则组")
    source = _string(ruleset.get("source", ""), "规则组来源", optional=True)
    timestamp = ruleset.get("imported_at", 0.0)
    if type(timestamp) not in (int, float) or not 0 <= timestamp < float("inf"):
        raise ValueError("规则组导入时间无效")
    return validate_ruleset({key: value for key, value in ruleset.items() if key in _FIELDS},
                            gcp_ip, source=source, imported_at=timestamp)


def load_ruleset(gcp_ip: str | None = None, state_path: Path | None = None,
                 example_path: Path | None = None) -> dict:
    try:
        with (state_path or STATE_PATH).open(encoding="utf-8-sig") as stream:
            data = json.load(stream, object_pairs_hook=_json_object)
    except FileNotFoundError:
        return dict(_read_file(example_path or EXAMPLE_PATH, gcp_ip), imported_at=0.0)
    return normalize_ruleset(data, gcp_ip)


def save_ruleset(ruleset: dict, state_path: Path | None = None, *, gcp_ip=None) -> dict:
    path = state_path or STATE_PATH
    canonical = normalize_ruleset(ruleset, gcp_ip)
    with TytyClient.locked_state(path):
        TytyClient.atomic_json(path, canonical)
    return canonical


def import_ruleset_file(file_path: Path | str, gcp_ip: str | None = None,
                        state_path: Path | None = None) -> dict:
    return save_ruleset(_read_file(Path(file_path), gcp_ip), state_path, gcp_ip=gcp_ip)


def export_ruleset_yaml(ruleset: dict) -> str:
    canonical = normalize_ruleset(ruleset)
    payload = {key: value for key, value in canonical.items() if key in _FIELDS}
    for group in payload["groups"]:
        group["rules"] = [f"{rule['type'].replace('_', '-').upper()},{rule['value']}"
                          for rule in group["rules"]]
    if YAML is None:
        # JSON is also valid YAML 1.2.
        return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    yaml = YAML()
    yaml.indent(mapping=2, sequence=4, offset=2)
    yaml.allow_unicode = True
    stream = io.StringIO()
    yaml.dump(payload, stream)
    return stream.getvalue()


def summarize_ruleset(ruleset: dict) -> dict:
    counts = dict.fromkeys(ALLOWED_OUTBOUNDS, 0)
    groups = []
    for group in ruleset["groups"]:
        count = len(group["rules"])
        groups.append(dict(name=group["name"], outbound=group["outbound"],
                           enabled=group["enabled"], rule_count=count))
        if group["enabled"]:
            counts[group["outbound"]] += count
    summary = {key: ruleset[key] for key in
               ("name", "description", "version", "source", "imported_at", "default_outbound")}
    return dict(summary, counts=counts, groups=groups, group_count=len(groups),
                enabled_group_count=sum(group["enabled"] for group in groups))


def _matches(target, address, kind, value):
    if address is not None:
        return kind == "ip_cidr" and address in ipaddress.ip_network(value)
    if kind == "domain":
        return target == value
    if kind == "domain_suffix":
        return target == value or target.endswith("." + value)
    return kind == "domain_keyword" and value in target


def match_target(target: str, ruleset: dict) -> dict:
    target = normalize_target(target)
    address = _ip(target)
    if target:
        for group in ruleset["groups"]:
            if group["enabled"]:
                for rule in group["rules"]:
                    kind, value = rule["type"], rule["value"]
                    if _matches(target, address, kind, value):
                        return dict(outbound=group["outbound"], group=group["name"], rule=f"{kind}:{value}")
    return dict(outbound=ruleset["default_outbound"], group="默认兜底", rule="default_outbound")
