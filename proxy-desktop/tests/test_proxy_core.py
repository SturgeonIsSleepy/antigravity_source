
import base64
import copy
from contextlib import contextmanager
from email.message import Message
import io
import json
import os
from pathlib import Path
import socket
import socketserver
import tempfile
from types import SimpleNamespace
import threading
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import ProxyCore as core
import Ruleset
import TytyClient as tyty


NODE = dict(name="A美国 fixture", server="example.com", port=443,
            password="fixture-trojan-password", sni="example.com", udp=True)
GCP_IP = "203.0.113.154"
SSH = dict(type="ssh", tag="gcp", server=GCP_IP, server_port=443,
           user="fixture", password="fixture")


class TytyProtocolTests(unittest.TestCase):
    def setUp(self):
        bases = ("https://api1.example.invalid", "https://api2.example.invalid")
        patcher = patch.object(tyty, "BASES", bases)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_encoding(self):
        self.assertEqual(tyty.xor_utf16("ABC", "XY"), "\x19\x1b\x1b")
        self.assertEqual(tyty.to_unicode('A中😀"'), r"\u0041\u4e2d\ud83d\ude00\u0022")
        self.assertEqual(tyty.xor_utf16(tyty.xor_utf16("A中😀")), "A中😀")
        payload = {"data": {"example": "Tyty 中文"}}
        self.assertEqual(tyty.decode_response(tyty.encode_param(json.dumps(payload))), payload)
        self.assertEqual(tyty.xor_bytes(b"\x10\x20\x30", b"\x01\x02"), b"\x11\x22\x31")

    def test_login_request_and_base_fallback(self):
        raw = tyty.encode_param('{"data":{"auth_data":"fixture-token"}}').encode()
        with patch.object(tyty.OPENER, "open", side_effect=[OSError(), io.BytesIO(raw)]) as request:
            self.assertEqual(tyty.login("中@example.com", 'quoted"😀')["auth_data"], "fixture-token")
        requests = [call.args[0] for call in request.call_args_list]
        self.assertTrue(requests[1].full_url.startswith(tyty.BASES[1]))
        self.assertEqual(requests[1].get_method(), "GET")
        params = parse_qs(urlsplit(requests[1].full_url).query)
        self.assertEqual(params["method"], ["post"])
        self.assertEqual(params["api_name"], [tyty.encode_param("/passport/auth/login")])
        self.assertEqual(tyty.decode_response(params["options"][0]),
                         {"email": "中@example.com", "password": 'quoted"😀'})

    def test_subscription_request_and_node_decryption(self):
        subscription = {"u": 3, "d": 4, "transfer_enable": 99}
        body = tyty.encode_param(json.dumps({"data": subscription})).encode()
        raw_yaml = "proxies: [] # 中文"
        response = io.BytesIO(base64.b64encode(tyty.xor_bytes(raw_yaml.encode(), b"key")))
        response.headers = Message()
        response.headers["XY-Internal-CKey"] = "key"
        with patch.object(tyty.OPENER, "open", side_effect=[io.BytesIO(body), response]) as request:
            self.assertEqual(tyty.get_subscribe("fixture-token"), subscription)
            self.assertEqual(tyty.fetch_node_yaml("https://example.com/sub", "fixture-token"), raw_yaml)
        api, node = [call.args[0] for call in request.call_args_list]
        params = parse_qs(urlsplit(api.full_url).query)
        self.assertEqual(params["api_name"], [tyty.encode_param("/user/getXorSubscribe")])
        self.assertEqual(json.loads(params["header"][0]), {"Authorization": "fixture-token"})
        headers = {key.lower(): value for key, value in node.header_items()}
        self.assertEqual(headers["authorization"], "fixture-token")
        self.assertEqual(headers["xy-internal-sub"], "d")
        self.assertEqual(headers["user-agent"], tyty.UA)
        self.assertEqual(headers["plaform"], tyty.PLAFORM)

    def test_block_and_flow_yaml(self):
        nodes = tyty.parse_trojan_nodes("""
proxies:
  - name: 'A美国: 1'
    type: trojan
    server: first.example.com
    port: 443
    password: good
    server-name: sni.example.com
    skip-cert-verify: true
    udp: false
  - {name: 'US, West', type: trojan, network: raw, server: second.example.com, port: '8443', password: 'p, ab:c'}
  - {type: trojan, network: ws, server: ignored, port: 443, password: bad}
  - {type: trojan, server: ignored, port: 65536, password: bad}
  - {type: ss, server: ignored, port: 443, password: bad}
  - {type: trojan, server: ignored, port: 443, password: ''}
proxy-groups: []
""")
        self.assertEqual(nodes, [
            dict(name="A美国: 1", server="first.example.com", port=443, password="good",
                 sni="sni.example.com", skip_cert_verify=True, udp=False),
            dict(name="US, West", server="second.example.com", port=8443, password="p, ab:c",
                 sni="second.example.com", skip_cert_verify=False, udp=True),
        ])

    def test_preferred_and_us_default(self):
        nodes = [{"name": name} for name in ("JP", "AUS", "USA-3", "B美国0", "a美国1")]
        self.assertEqual(tyty.pick_default_node_index(nodes), 4)
        self.assertEqual(tyty.pick_default_node_index(nodes[:-1]), 3)
        self.assertEqual(tyty.pick_default_node_index(nodes[:3]), 2)
        self.assertEqual(tyty.pick_default_node_index(nodes[:2]), 0)
        self.assertEqual(tyty.pick_default_node_index(nodes, "AUS"), 1)
        self.assertEqual(tyty.pick_default_node_index([{"name": "EU"}, {"name": "United States"}]), 1)
        self.assertEqual(tyty.pick_default_node_index([]), -1)

    @unittest.skipUnless(os.name == "nt", "Windows DPAPI")
    def test_dpapi_session(self):
        with tempfile.TemporaryDirectory(dir=core.ROOT) as temporary:
            directory = Path(temporary)
            session = dict(email="test@example.com", auth_data="secret-fixture-token",
                           nodes=[NODE], quota=dict(used=3, left=4))
            self.assertIsNone(tyty.load_session(directory))
            tyty.save_session(session, directory)
            data = (directory / "tyty_session.json").read_text(encoding="utf-8")
            self.assertNotIn(session["auth_data"], data)
            self.assertNotIn(NODE["password"], data)
            self.assertNotIn("auth_data", json.loads(data))
            self.assertEqual(tyty.load_session(directory), session)
            tyty.clear_session(directory)
            self.assertIsNone(tyty.load_session(directory))



    @unittest.skipUnless(os.name == "nt", "Windows DPAPI")
    def test_refresh_does_not_restore_logged_out_session(self):
        with tempfile.TemporaryDirectory(dir=core.ROOT) as temporary:
            directory = Path(temporary)
            session = dict(email="test@example.com", auth_data="fixture-token", nodes=[NODE],
                           quota=dict(updated=1))
            tyty.save_session(session, directory)

            def fetch(_email, _auth):
                tyty.clear_session(directory)
                return dict(session, quota=dict(updated=2))

            with patch.object(tyty, "_fetch_session", side_effect=fetch):
                with self.assertRaises(RuntimeError):
                    tyty.refresh_session(directory)
            self.assertIsNone(tyty.load_session(directory))


class RulesetTests(unittest.TestCase):
    def test_example_is_valid_and_contains_three_routes(self):
        ruleset = Ruleset.load_ruleset(GCP_IP, state_path=Ruleset.EXAMPLE_PATH.with_name("missing.json"))
        summary = Ruleset.summarize_ruleset(ruleset)
        self.assertEqual(summary["default_outbound"], "tyty")
        self.assertEqual({group["outbound"] for group in summary["groups"]}, {"chain", "tyty", "direct"})
        self.assertEqual(summary["group_count"], 3)
        self.assertTrue(all(summary["counts"][tag] for tag in ("chain", "tyty", "direct")))

    def test_yaml_json_import_and_export_roundtrip(self):
        yaml = """
version: 1
name: 自定义规则
groups:
  - name: 主规则
    outbound: direct
    rules:
      - {type: domain, value: 例子.example.com.}
      - "dOmAiN,例子.example.com"
      - "IP-CIDR,192.0.2.4/24"
      - "IP-CIDR6,2001:db8:1::/32"
  - name: 已停用
    outbound: chain
    enabled: false
    rules: ["DOMAIN-SUFFIX,example.com"]
"""
        with tempfile.TemporaryDirectory(dir=core.ROOT) as temporary:
            directory = Path(temporary)
            state = directory / "ruleset.json"
            source = directory / "导入.yml"
            source.write_text(yaml, encoding="utf-8-sig")
            ruleset = Ruleset.import_ruleset_file(source, GCP_IP, state)
            direct = ruleset["groups"][0]["rules"]
            self.assertEqual(direct, [
                {"type": "domain", "value": "xn--fsqu00a.example.com"},
                {"type": "ip_cidr", "value": "192.0.2.0/24"},
                {"type": "ip_cidr", "value": "2001:db8::/32"},
            ])
            self.assertEqual(Ruleset.load_ruleset(GCP_IP, state), ruleset)
            summary = Ruleset.summarize_ruleset(ruleset)
            self.assertEqual(summary["source"], source.name)
            self.assertEqual(summary["enabled_group_count"], 1)
            self.assertEqual(summary["counts"], dict(chain=0, tyty=0, direct=3, reject=0))
            exported = Ruleset.export_ruleset_yaml(ruleset)
            self.assertNotIn("imported_at", exported)
            self.assertNotIn("source:", exported)
            restored = Ruleset.parse_ruleset_text(exported, "export.yaml", GCP_IP)
            self.assertEqual(restored["groups"], ruleset["groups"])
            source = directory / "export.json"
            data = {key: value for key, value in restored.items() if key not in {"source", "imported_at"}}
            source.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            self.assertEqual(Ruleset.import_ruleset_file(source, GCP_IP, state)["groups"], ruleset["groups"])
            source.write_text('{"version":2}', encoding="utf-8")
            with self.assertRaises(ValueError):
                Ruleset.import_ruleset_file(source, GCP_IP, state)
            self.assertEqual(Ruleset.load_ruleset(GCP_IP, state)["source"], "export.json")

    def test_rejects_invalid_schema_and_unsafe_direct_rules(self):
        group = dict(name="直连", outbound="direct", rules=[])
        data = dict(version=1, name="测试", groups=[group])
        for override in (dict(version=True), dict(version=2), dict(default_outbound="reject"),
                         dict(groups=[dict(group, outbound="gcp")]),
                         dict(groups=[dict(group, enabled="false")]), dict(extra=True),
                         dict(groups=[dict(group, rules=["IP-CIDR,foo/24"])]),
                         dict(groups=[dict(group, rules=["DOMAIN-KEYWORD,one two"])])):
            with self.subTest(override=override), self.assertRaises(ValueError):
                Ruleset.parse_ruleset_text(json.dumps(dict(data, **override)), "input.json", GCP_IP)
        for rule in ("IP-CIDR,0.0.0.0/0", "IP-CIDR6,::/0", f"IP-CIDR,{GCP_IP}/32",
                     "IP-CIDR,203.0.113.0/24", f"DOMAIN,{GCP_IP}", f"DOMAIN-SUFFIX,{GCP_IP}",
                     "IP-CIDR6,::ffff:203.0.113.0/120"):
            group["rules"] = [rule]
            with self.subTest(rule=rule), self.assertRaises(ValueError):
                Ruleset.validate_ruleset(data, GCP_IP)
        with self.assertRaises(ValueError):
            Ruleset.parse_ruleset_text('{"version": 1, "version": 1}', "duplicate.json")
        with self.assertRaises(ValueError):
            Ruleset.parse_ruleset_text("x" * (Ruleset.MAX_BYTES + 1))

    def test_first_enabled_match_and_fallback(self):
        data = dict(version=1, name="测试", default_outbound="direct", groups=[
            dict(name="停用", outbound="chain", enabled=False, rules=["DOMAIN,one.example.com"]),
            dict(name="优先组", outbound="reject", rules=["DOMAIN-KEYWORD,ONE", "DOMAIN,one.example.com"]),
            dict(name="下一组", outbound="tyty", rules=["DOMAIN-SUFFIX,example.com", "IP-CIDR6,2001:db8::/32"]),
        ])
        ruleset = Ruleset.validate_ruleset(data, GCP_IP)
        for target, expected in (("https://ONE.example.com./path", ("reject", "优先组", "domain_keyword:one")),
                                 ("example.com", ("tyty", "下一组", "domain_suffix:example.com")),
                                 ("https://[2001:db8::1]/", ("tyty", "下一组", "ip_cidr:2001:db8::/32")),
                                 ("elsewhere.example.invalid", ("direct", "默认兜底", "default_outbound"))):
            self.assertEqual(Ruleset.match_target(target, ruleset),
                             dict(zip(("outbound", "group", "rule"), expected)))

    def test_ruleset_commands_import_export_reset_and_inventory(self):
        with tempfile.TemporaryDirectory(dir=core.ROOT) as directory:
            state = Path(directory) / "ruleset.json"
            exported = Path(directory) / "export.yaml"
            inline = dict(version=1, name="内联规则组", default_outbound="direct", groups=[])
            with (patch.object(Ruleset, "STATE_PATH", state),
                  patch.object(core, "_safe_gcp_ip", return_value=GCP_IP),
                  patch.object(core, "_read_json_command") as payload, patch.object(core, "emit") as emit):
                payload.return_value = {"content": json.dumps(inline), "source": "inline.json"}
                core._ruleset_command("import-ruleset")
                self.assertEqual(emit.call_args.kwargs["kind"], "ruleset_imported")
                self.assertEqual(emit.call_args.kwargs["ruleset"]["source"], "inline.json")
                payload.return_value = {"path": str(exported)}
                core._ruleset_command("export-ruleset")
                self.assertEqual(emit.call_args.kwargs, {"kind": "ruleset_exported", "path": str(exported)})
                self.assertEqual(Ruleset.parse_ruleset_text(exported.read_text(encoding="utf-8"))["name"],
                                 inline["name"])
                core._ruleset_command("import-ruleset")
                self.assertEqual(emit.call_args.kwargs["ruleset"]["source"], exported.name)
                core._ruleset_command("reset-ruleset")
                core._emit_inventory(core.DEFAULTS, None)
                result = emit.call_args.kwargs
                self.assertEqual(result["kind"], "inventory")
                self.assertTrue(result["gcp_guard"])
                self.assertEqual(result["ruleset"]["source"], Ruleset.EXAMPLE_PATH.name)


class ProxyConfigTests(unittest.TestCase):
    def setUp(self):
        for replacement in (patch.object(core, "_safe_gcp_ip", return_value=GCP_IP),
                            patch.object(core, "gcp_ssh_profile", return_value=SSH)):
            replacement.start()
            self.addCleanup(replacement.stop)

    def assert_config_valid(self, config):
        result = core.run_capture([core.CORE, "check", "-c", "stdin"],
                                  input=json.dumps(config).encode())
        self.assertEqual(result.returncode, 0, result.stderr.decode(errors="replace"))

    @unittest.skipUnless(core.CORE.is_file(), "sing-box.exe not present")
    def test_all_access_and_policy_combinations_with_real_sing_box(self):
        ruleset = Ruleset.parse_ruleset_text(Ruleset.EXAMPLE_PATH.read_text(encoding="utf-8"))
        ruleset["groups"].append(dict(name="拦截", outbound="reject", enabled=True, rules=[
            dict(type="domain", value="example.invalid"),
            dict(type="domain_keyword", value="tracker"),
        ]))
        for access in core.ACCESS_MODES:
            for policy in core.POLICIES:
                with self.subTest(access=access, policy=policy):
                    probes = {"direct": 10809}
                    if policy != "direct":
                        probes["tyty"] = 10810
                    if policy in ("split", "chain"):
                        probes["gcp"] = 10811
                    config = core.build_config(access, policy, 10808, NODE, ruleset,
                                               probe_ports=probes, upstream_port=10812)
                    self.assert_config_valid(config)
                    tags = {item["tag"]: item for item in config["outbounds"]}
                    self.assertEqual(set(tags), set(probes))
                    self.assertEqual(config["route"]["final"], core.FINAL_OUTBOUND[policy])
                    self.assertEqual(config["route"]["rules"][:2], [
                        {"domain_suffix": list(core.BLOCKED_DOMAINS), "action": "reject"},
                        {"ip_cidr": [f"{GCP_IP}/32"], "action": "reject"},
                    ])
                    probes_by_inbound = {rule["inbound"][0]: rule for rule in config["route"]["rules"]
                                         if rule.get("outbound") and len(rule.get("inbound", [])) == 1
                                         and rule["inbound"][0].startswith("probe-")}
                    for tag in probes:
                        self.assertEqual(probes_by_inbound[f"probe-{tag}"],
                                         {"inbound": [f"probe-{tag}"], "outbound": tag})
                    if "tyty" in tags:
                        self.assertEqual(tags["tyty"], {"type":"socks", "tag":"tyty", "server":"127.0.0.1",
                                                        "server_port":10812, "version":"5"})
                    if "gcp" in tags:
                        self.assertEqual(tags["gcp"]["detour"], "tyty")
                        dns_tag = "dns-gcp" if policy == "split" else "dns-remote"
                        dns = {server["tag"]: server for server in config["dns"]["servers"]}
                        self.assertEqual(dns[dns_tag]["detour"], "gcp")
                    if policy == "split":
                        self.assertEqual(config["dns"]["rules"][-2:],
                                         [{"domain": ["example.invalid"], "action": "reject"},
                                          {"domain_keyword": ["tracker"], "action": "reject"}])
                        for match in ("domain", "domain_suffix", "domain_keyword", "ip_cidr"):
                            self.assertTrue(any(match in rule for rule in config["route"]["rules"]))

    @unittest.skipUnless(core.CORE.is_file(), "sing-box.exe not present")
    def test_empty_split_rules_and_allowlist(self):
        config = core.build_config("per_app", "split", 10808, NODE, [], [])
        self.assert_config_valid(config)
        self.assertEqual(config["route"]["final"], "tyty")
        self.assertIn({"inbound": ["tun"], "outbound": "direct"}, config["route"]["rules"])
        self.assertEqual(config["dns"]["rules"], [{"domain_suffix": list(core.BLOCKED_DOMAINS), "action": "reject"}])
        self.assertNotIn("gcp", {outbound["tag"] for outbound in config["outbounds"]})

    @unittest.skipUnless(core.CORE.is_file(), "sing-box.exe not present")
    def test_case_insensitive_executable_basename_rule(self):
        config = core.build_config("per_app", "chain", 10808, NODE, app_processes=["Some App.exe"])
        self.assert_config_valid(config)
        rules = [rule for rule in config["route"]["rules"] if rule.get("process_path_regex")]
        self.assertTrue(rules)
        self.assertEqual(rules[0]["network"], "udp")
        self.assertEqual(rules[-1]["outbound"], "gcp")

    def test_verified_gcp_skips_cloud_firewall_lookup(self):
        from types import SimpleNamespace
        expected = "203.0.113.1"
        report = {"outbounds": {"gcp": {"ip": expected}}}
        args = SimpleNamespace(route_policy="chain")
        with patch.object(core, "probe_exits", return_value=report), patch.object(core, "sync_firewall") as sync:
            result = core._probe_with_ingress_repair({}, args, core.DEFAULTS, None, expected, 10812, NODE, True)
            self.assertEqual(result, report)
            sync.assert_not_called()

    def test_unreachable_gcp_reprobes_after_sync(self):
        from types import SimpleNamespace
        expected = "203.0.113.1"
        failed = {"outbounds": {"gcp": {"ip": ""}}}
        verified = {"outbounds": {"gcp": {"ip": expected}}}
        args = SimpleNamespace(route_policy="chain")
        with patch.object(core, "probe_exits", side_effect=[failed, verified]) as probe, \
                patch.object(core, "emit"), patch.object(core, "sync_firewall", return_value={"changed": True}) as sync:
            result = core._probe_with_ingress_repair({"direct": 10809}, args, core.DEFAULTS, None,
                                                    expected, 10812, NODE, True)
            self.assertEqual(result, verified)
            sync.assert_called_once_with(NODE, None, 10812, direct_probe_port=10809)
            self.assertEqual(probe.call_count, 2)

    def test_settings_merge_and_sanitization(self):
        with tempfile.TemporaryDirectory(dir=core.ROOT) as temporary, patch.object(core, "STATE", Path(temporary)):
            core.save_settings(dict(access_mode="tun"))
            result = core.save_settings(dict(chain_domains=[" .EXAMPLE.com ", "https://example.com/a",
                                                          "HTTPS://Foo.EXAMPLE.com."],
                                             app_processes=[" Chrome.exe ", "chrome.exe"]))
            self.assertEqual(result["chain_domains"], ["example.com", "foo.example.com"])
            self.assertEqual(result["app_processes"], ["Chrome.exe"])
            self.assertEqual(result["access_mode"], "tun")
            self.assertEqual(core.load_settings(), result)
            with self.assertRaises(ValueError):
                core.save_settings(dict(access_mode="invalid"))
            self.assertEqual(core.load_settings(), result)

    def test_domain_match(self):
        cases = ((" EXAMPLE.com. ", "chain"), ("https://foo.Example.com/path", "chain"),
                 ("notexample.com", "tyty"), ("example.com.example.invalid", "tyty"))
        for domain, expected in cases:
            self.assertEqual(core.match_domain_route(domain, "split", [".Example.com"])["outbound"], expected)
        for policy in ("chain", "tyty", "direct"):
            self.assertEqual(core.match_domain_route("example.com", policy)["outbound"], policy)

    @unittest.skipUnless(core.CORE.is_file(), "sing-box.exe not present")
    def test_split_default_outbounds_and_probe_ports(self):
        for default, dns in core.DNS_OUTBOUND.items():
            with self.subTest(default=default):
                ruleset = Ruleset.validate_ruleset(dict(version=1, name="测试", default_outbound=default, groups=[]))
                probes = core._probe_ports(10808, "split", ruleset)
                self.assertEqual("gcp" in probes, default == "chain")
                config = core.build_config("per_app", "split", 10808, NODE, ruleset, probe_ports=probes)
                self.assert_config_valid(config)
                self.assertEqual(config["route"]["final"], core.FINAL_OUTBOUND[default])
                self.assertEqual(config["dns"]["final"], dns)

    def routing_fixture(self):
        return Ruleset.validate_ruleset(dict(version=1, name="测试规则组", groups=[
            dict(name="链式", outbound="chain", rules=["DOMAIN-SUFFIX,chain.example.com"]),
            dict(name="Tyty", outbound="tyty", rules=["DOMAIN-SUFFIX,tyty.example.com"]),
            dict(name="直连", outbound="direct", rules=["DOMAIN-SUFFIX,direct.example.com", "IP-CIDR,192.0.2.0/24"]),
        ]), GCP_IP)

    def test_preview_rules_and_system_precedence(self):
        ruleset = self.routing_fixture()
        with patch.object(Ruleset, "load_ruleset", return_value=ruleset):
            for domain, label, rule in (
                ("chain.example.com", "Tyty → GCP", "domain_suffix:chain.example.com"),
                ("tyty.example.com", "仅 Tyty", "domain_suffix:tyty.example.com"),
                ("192.0.2.1", "本机直连", "ip_cidr:192.0.2.0/24"),
                (f"sub.{core.BLOCKED_DOMAINS[0]}", "拦截", f"domain_suffix:{core.BLOCKED_DOMAINS[0]}"),
                (f"http://[::ffff:{GCP_IP}]/", "拦截（防直连 GCP）", f"ip_cidr:{GCP_IP}/32"),
            ):
                row = core.preview_route(dict(domain=domain, settings={}))
                self.assertEqual((row["route"], row["rule"]), (label, rule))
            settings = dict(access_mode="per_app")
            for domain, label in (("chain.example.com", "本机直连"), (GCP_IP, "拦截（防直连 GCP）")):
                row = core.preview_route(dict(domain=domain, settings=settings, process="unlisted.exe"))
                self.assertEqual(row["route"], label)

    def test_gcp_outbound_requires_tyty_detour(self):
        self.assertEqual(core.gcp_outbound()["detour"], "tyty")
        for detour in (None, "", "direct", "gcp"):
            with self.subTest(detour=detour), self.assertRaisesRegex(ValueError, "必须经由 Tyty"):
                core.gcp_outbound(detour)

    def test_config_guard_rejects_tampering_at_check_and_launch(self):
        config = core.build_config("global", "chain", 10808, NODE)
        for edit in (
            lambda cfg: cfg["outbounds"][2].pop("detour"),
            lambda cfg: cfg["outbounds"][1].update(server="192.0.2.1"),
            lambda cfg: cfg["outbounds"][1].update(server_port=65536),
            lambda cfg: cfg["route"]["rules"].pop(1),
            lambda cfg: cfg["route"]["rules"].insert(1, {"outbound": "direct"}),
        ):
            tampered = copy.deepcopy(config)
            edit(tampered)
            with self.assertRaisesRegex(RuntimeError, "安全校验失败"):
                core.assert_no_direct_gcp(tampered, GCP_IP)
            with patch.object(core, "run_capture") as runner, patch.object(core.subprocess, "Popen") as spawner:
                with self.assertRaises(RuntimeError):
                    core.check_config(tampered)
                with self.assertRaises(RuntimeError):
                    core.process_with_input(tampered)
                runner.assert_not_called()
                spawner.assert_not_called()

    def test_classify_ippure(self):
        for score, tier in ((0, "极佳"), (20, "极佳"), (21, "良好"), (40, "良好"),
                            (41, "一般"), (70, "一般"), (71, "高风险")):
            actual = core.classify_ippure(dict(ip="203.0.113.1", countryCode="US", asn=64496,
                                               isResidential=True, isBroadcast=False, fraudScore=score))
            self.assertEqual(actual["ip_type"], "住宅 · 原生")
            self.assertEqual(actual["fraud_score"], score)
            self.assertEqual(actual["purity_level"], tier)
            self.assertEqual(actual["asn"], "64496")
        self.assertEqual(core.classify_ippure(dict(isResidential=False, isBroadcast=True))["ip_type"], "机房 · 广播")
        self.assertEqual(core.classify_ippure(dict(fraudScore=None))["purity_text"], "未知")

    def test_probe_maps_each_domain_and_checks_gcp_identity(self):
        def response(url, port, cancel):
            if port == 2 and "ippure" in url:
                raise RuntimeError("fixture IPPure failure")
            return json.dumps({"ip": f"203.0.113.{port}", "fraudScore": 30}).encode()
        ports = {"gcp": 1, "tyty": 2, "direct": 3}
        domains = ["chain.example.com", "tyty.example.com", "direct.example.com", core.BLOCKED_DOMAINS[0], "203.0.113.1"]
        ruleset = self.routing_fixture()
        with patch.object(core, "_curl", side_effect=response):
            report = core.probe_exits(ports, "split", ruleset, domains, expected_gcp_ip="203.0.113.1")
            self.assertEqual([(row["route_label"], row["ip"]) for row in report["domains"]],
                             [("Tyty → GCP", "203.0.113.1"), ("仅 Tyty", "203.0.113.2"),
                              ("本机直连", "203.0.113.3"), ("拦截", ""), ("拦截（防直连 GCP）", "")])
            self.assertEqual(report["outbounds"]["tyty"]["source"], "IPify")
            with self.assertRaises(core.ExitMismatch):
                core.probe_exits(ports, "split", [], [], expected_gcp_ip="203.0.113.5")

    def test_runtime_guard_rejects_same_tyty_and_direct_ipv4(self):
        ports = {"direct": 1, "tyty": 2, "gcp": 3}
        observed = {1: "203.0.113.1", 2: "203.0.113.1", 3: GCP_IP}
        with patch.object(core, "_probe_exit", side_effect=lambda port, *_: {"ip": observed[port]}):
            with self.assertRaisesRegex(core.ExitMismatch, "Tyty 出口与本机直连"):
                core.probe_exits(ports, "chain", None, [], expected_gcp_ip=GCP_IP)
            self.assertIn("outbounds", core.probe_exits(ports, "tyty", None, []))

    @unittest.skipUnless(core.CORE.is_file(), "sing-box.exe not present")
    def test_real_sing_box_blocks_direct_ip_and_resolved_alias(self):
        with socket.socket() as service, tempfile.TemporaryDirectory(dir=core.ROOT) as directory:
            service.bind(("127.0.0.1", 0))
            service.listen()
            service.settimeout(.5)
            service_port = service.getsockname()[1]
            port = core.free_port()
            with (patch.object(core, "_safe_gcp_ip", return_value="127.0.0.1"),
                  patch.object(core, "TRAFFIC_LOG", Path(directory))):
                config = core.build_config("global", "direct", port)
                config["dns"]["servers"] = [
                    {"type": "hosts", "tag": "dns-direct", "predefined": {"gcp-alias.example.invalid": "127.0.0.1"}}
                ]
                core.check_config(config)
                process = core.process_with_input(config)
                try:
                    core.wait_port(process, port)
                    domain = b"gcp-alias.example.invalid"
                    for destination in (b"\x01" + socket.inet_aton("127.0.0.1"),
                                        b"\x04" + socket.inet_pton(socket.AF_INET6, "::ffff:127.0.0.1"),
                                        b"\x03" + bytes([len(domain)]) + domain):
                        with socket.create_connection(("127.0.0.1", port), timeout=3) as conn:
                            conn.sendall(b"\x05\x01\x00")
                            self.assertEqual(core._read_exact(conn, 2), b"\x05\x00")
                            conn.sendall(b"\x05\x01\x00" + destination + service_port.to_bytes(2, "big"))
                            try:
                                reply = conn.recv(16)
                            except ConnectionResetError:
                                reply = b""
                            self.assertFalse(reply.startswith(b"\x05\x00"))
                    with self.assertRaises(socket.timeout):
                        service.accept()
                finally:
                    core.stop_core(process)
                logs = "".join(path.read_text(encoding="utf-8") for path in Path(directory).glob("*.log"))
                self.assertIn("gcp-alias.example.invalid", logs)
                self.assertGreaterEqual(logs.count("=> reject"), 3, logs)
                self.assertGreaterEqual(logs.count("ip_cidr=127.0.0.1/32 => reject"), 2, logs)


class GcpWorkflowTests(unittest.TestCase):
    def setUp(self):
        replacement = patch.object(core, "_local_direct_ipv4", return_value="192.0.2.10")
        replacement.start()
        self.addCleanup(replacement.stop)

    def test_firewall_uses_one_ipv4_and_updates_only_when_needed(self):
        rule = dict(name=core.FIREWALL,
                    network=f"https://example.invalid/compute/v1/projects/{core.PROJECT}/global/networks/{core.FIREWALL_NETWORK}",
                    direction="INGRESS", targetTags=[core.FIREWALL_TAG],
                    allowed=[dict(IPProtocol="tcp", ports=["443"])], sourceRanges=["203.0.113.1/32"])
        result = SimpleNamespace(returncode=0, stdout=json.dumps(rule).encode())
        with patch.object(core, "_curl", return_value=b"203.0.113.1\n"), \
                patch.object(core, "run_capture", return_value=result) as cloud:
            self.assertEqual(core.sync_firewall(NODE, upstream_port=10809),
                             dict(source="203.0.113.1/32", changed=False))
            self.assertEqual(cloud.call_count, 1)
        with patch.object(core, "_curl", return_value=b"203.0.113.2\n"), \
                patch.object(core, "run_capture", return_value=result) as cloud:
            self.assertTrue(core.sync_firewall(NODE, upstream_port=10809)["changed"])
            self.assertIn("--source-ranges=203.0.113.2/32", cloud.call_args.args[0])
            self.assertEqual(cloud.call_count, 2)
        rule["sourceRanges"] = ["0.0.0.0/0"]
        result.stdout = json.dumps(rule).encode()
        with patch.object(core, "_curl", return_value=b"203.0.113.2\n"), \
                patch.object(core, "run_capture", return_value=result) as cloud:
            with self.assertRaises(RuntimeError):
                core.sync_firewall(NODE, upstream_port=10809)
            self.assertEqual(cloud.call_count, 1)

    def test_firewall_guard_blocks_equal_or_unverified_local_ipv4_before_gcloud(self):
        with patch.object(core, "_curl", return_value=b"203.0.113.1"), patch.object(core, "run_capture") as cloud:
            for local in ("203.0.113.1", None):
                with self.subTest(local=local), patch.object(core, "_local_direct_ipv4", return_value=local):
                    with self.assertRaisesRegex(RuntimeError, "安全拦截"):
                        core.sync_firewall(NODE, upstream_port=10809)
            cloud.assert_not_called()

    def test_cloud_environment_overrides_proxy_properties_and_no_proxy(self):
        inherited = dict(https_proxy="http://external.example.invalid", NO_PROXY="*", ALL_PROXY="external.example.invalid",
                         CLOUDSDK_PROXY_TYPE="socks5", CLOUDSDK_PROXY_ADDRESS="external.example.invalid",
                         CLOUDSDK_PROXY_USERNAME="external")
        with patch.dict(os.environ, inherited, clear=True):
            env = core.cloud_environment(10809)
        self.assertEqual(env["HTTPS_PROXY"], "http://127.0.0.1:10809")
        self.assertEqual((env["CLOUDSDK_PROXY_TYPE"], env["CLOUDSDK_PROXY_ADDRESS"], env["CLOUDSDK_PROXY_PORT"]),
                         ("http", "127.0.0.1", "10809"))
        for key in ("NO_PROXY", "ALL_PROXY", "https_proxy", "CLOUDSDK_PROXY_USERNAME"):
            self.assertNotIn(key, env)
        with self.assertRaises(ValueError):
            core.cloud_environment(0)

    def test_mihomo_uses_only_physical_upstream(self):
        def spawn(command, **_):
            config = Path(command[command.index("--xor-config") + 1]).read_bytes()
            key = command[command.index("--xor-key") + 1].encode("ascii")
            settings = json.loads(tyty.xor_bytes(base64.b64decode(config), key))
            self.assertEqual(settings["rules"], ["MATCH,UPSTREAM"])
            self.assertEqual(settings["interface-name"], "Ethernet Fixture")
            self.assertEqual(settings["bind-address"], "127.0.0.1")
            self.assertEqual(settings["proxies"][0]["server"], NODE["server"])
            return object()
        # Keep Mihomo's temporary configuration inside the project in this test.
        original = tempfile.TemporaryDirectory
        with patch.object(core, "_safe_gcp_ip", return_value=GCP_IP), \
                patch.object(core, "TYTY_CORE", Path(__file__)), \
                patch.object(core, "physical_ipv4_interface", return_value="Ethernet Fixture"), \
                patch.object(core.tempfile, "TemporaryDirectory", side_effect=lambda **kw: original(dir=core.ROOT, **kw)), \
                patch.object(core.subprocess, "Popen", side_effect=spawn), \
                patch.object(core, "wait_port"), patch.object(core, "stop_core"):
            with core.tyty_upstream(NODE):
                pass
            with self.assertRaisesRegex(ValueError, "Tyty 节点地址不能是 GCP"):
                with core.tyty_upstream(dict(NODE, server=GCP_IP)):
                    pass

    def test_gcp_quota_only_ssh_to_local_socks_relay(self):
        @contextmanager
        def relay(port, target, target_port):
            self.assertEqual((port, target, target_port), (10809, GCP_IP, 443))
            yield 10810
        output = SimpleNamespace(returncode=0, stdout=b'{"bytes":12,"level":0,"month_utc":"fixture"}')
        with patch.object(core, "gcp_ssh_profile", return_value=dict(SSH, private_key_path="key")), \
                patch.object(core, "socks5_tcp_relay", side_effect=relay), \
                patch.object(core, "run_capture", return_value=output) as ssh:
            self.assertEqual(core.gcp_quota(NODE, upstream_port=10809)["used"], 12)
            command = ssh.call_args.args[0]
            self.assertIn("fixture@127.0.0.1", command)
            self.assertEqual(command[command.index("-p") + 1], "10810")
            self.assertNotIn(GCP_IP, " ".join(command))

    def test_quota_actions_are_independent(self):
        args = SimpleNamespace(gcp_only=False, upstream_port=10809)
        with patch.object(tyty, "refresh_session", side_effect=RuntimeError("Tyty 登录失败")), \
                patch.object(core, "gcp_quota", return_value={"used": 20}) as gcp, \
                patch.object(core, "emit") as emit:
            core._quota(args, core.DEFAULTS)
        gcp.assert_called_once_with(None, 10809)
        self.assertCountEqual([call.kwargs["kind"] for call in emit.call_args_list], ["quota_error", "quota"])


class RelayTests(unittest.TestCase):
    def test_tcp_relay_socks_handshake_full_duplex_and_half_close(self):
        payloads = []

        class MockSocks(socketserver.BaseRequestHandler):
            def handle(self):
                self.request.settimeout(3)
                payloads.append(core._read_exact(self.request, 3))
                self.request.sendall(b"\x05\x00")
                payloads.append(core._read_exact(self.request, 10))
                self.request.sendall(b"\x05\x00\x00\x03\x04mock\x00\x00hello")
                payloads.append(core._read_exact(self.request, 4))
                payloads.append(self.request.recv(1))
                self.request.sendall(b"done")

        with socketserver.TCPServer(("127.0.0.1", 0), MockSocks) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with core.socks5_tcp_relay(server.server_address[1], "203.0.113.8", 443) as relay:
                    with socket.create_connection(("127.0.0.1", relay), timeout=3) as client:
                        self.assertEqual(core._read_exact(client, 5), b"hello")
                        client.sendall(b"ping")
                        client.shutdown(socket.SHUT_WR)
                        self.assertEqual(core._read_exact(client, 4), b"done")
                        self.assertEqual(client.recv(1), b"")
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual(payloads, [b"\x05\x01\x00", b"\x05\x01\x00\x01\xcb\x00\x71\x08\x01\xbb",
                                    b"ping", b""])


if __name__ == "__main__":
    unittest.main()
