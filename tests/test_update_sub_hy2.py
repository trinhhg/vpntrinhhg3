import asyncio
import base64
import json
import sys
import types
import unittest
import urllib.parse
from unittest.mock import AsyncMock, patch

# Allow running unit tests even when PyYAML is not installed locally (GitHub Actions installs it via update.yml).
if "yaml" not in sys.modules:
    _yaml_stub = types.ModuleType("yaml")
    _yaml_stub.safe_load = lambda *_args, **_kwargs: {}
    sys.modules["yaml"] = _yaml_stub

import update_sub  # noqa: E402


SAMPLE_HEX = "2B:6C:9B:75:B2:EF:90:3F:BE:66:EE:91:D1:80:19:41:DE:A0:DD:B5:42:95:05:AE:3B:CE:65:E2:FB:17:AD:45"
NORM_HEX = "2b6c9b75b2ef903fbe66ee91d1801941dea0ddb5429505ae3bce65e2fb17ad45"
SECOND_HEX = "a" * 64


class TestUpdateSubHy2(unittest.TestCase):
    def test_normalize_hex_fp(self):
        self.assertEqual(update_sub.normalize_hex_fp(SAMPLE_HEX), NORM_HEX)
        self.assertEqual(update_sub.normalize_hex_fp("abcdef123456"), "")
        self.assertEqual(update_sub.normalize_hex_fp(""), "")

    def test_salamander_round_trip(self):
        payload = b"quic-initial-packet-data-12345"
        obfs = update_sub._salamander_obfs(payload, "s3cr3t", salt=b"\x01\x02\x03\x04\x05\x06\x07\x08")
        self.assertEqual(len(obfs), len(payload) + 8)
        self.assertNotEqual(obfs[8:], payload)
        self.assertEqual(update_sub._salamander_deobfs(obfs, "s3cr3t"), payload)

    def test_enrich_skips_pinned_and_caches_probed_and_handles_timeouts(self):
        proxies = [
            {
                "name": "Pinned-LX",
                "type": "hysteria2",
                "server": "lx.example.com",
                "port": 60000,
                "sni": "apple.com",
                "skip-cert-verify": True,
                "fingerprint": SAMPLE_HEX,
            },
            {
                "name": "Missing-DJ-1",
                "type": "hysteria2",
                "server": "dj1.example.com",
                "port": 443,
                "sni": "bing.com",
                "skip-cert-verify": True,
            },
            {
                "name": "Missing-DJ-Dup",
                "type": "hysteria2",
                "server": "dj1.example.com",
                "port": 443,
                "sni": "bing.com",
                "skip-cert-verify": True,
            },
            {
                "name": "Timeout-Node",
                "type": "hysteria2",
                "server": "dead.example.com",
                "port": 8443,
                "sni": "dead.com",
                "skip-cert-verify": True,
            },
        ]

        async def fake_probe(host, port, sni="", obfs="", obfs_password="", mport="", timeout=5.0):
            if host == "dj1.example.com":
                return SECOND_HEX
            return ""

        cache = {}
        with patch.object(update_sub, "probe_hy2_cert_sha256_async", side_effect=fake_probe) as mock_probe:
            count = update_sub.enrich_missing_hy2_fingerprints(proxies, cache=cache)
            self.assertEqual(count, 2)  # both Missing-DJ-1 and Missing-DJ-Dup updated
            self.assertEqual(mock_probe.call_count, 2)  # only unique missing targets (dj1 + dead)

            self.assertEqual(proxies[0]["fingerprint"], NORM_HEX)
            self.assertIs(proxies[0]["skip-cert-verify"], False)
            self.assertEqual(proxies[1]["fingerprint"], SECOND_HEX)
            self.assertIs(proxies[1]["skip-cert-verify"], False)
            self.assertEqual(proxies[2]["fingerprint"], SECOND_HEX)
            self.assertIs(proxies[2]["skip-cert-verify"], False)
            self.assertNotIn("fingerprint", proxies[3])
            self.assertIs(proxies[3]["skip-cert-verify"], True)

            # Second pass reuses cache without probing again
            dup_proxy = [{
                "name": "Missing-DJ-Again",
                "type": "hysteria2",
                "server": "dj1.example.com",
                "port": 443,
                "sni": "bing.com",
                "skip-cert-verify": True,
            }]
            count2 = update_sub.enrich_missing_hy2_fingerprints(dup_proxy, cache=cache)
            self.assertEqual(count2, 0)
            self.assertEqual(mock_probe.call_count, 2)
            self.assertEqual(dup_proxy[0]["fingerprint"], SECOND_HEX)
            self.assertIs(dup_proxy[0]["skip-cert-verify"], False)

    def test_process_b64_uri_input_enriches_hy2_b64_and_stays_compact(self):
        raw_uris = "\n".join([
            "hysteria2://pw@hy-missing.example.com:60000?sni=apple.com&insecure=1#SG01",
            "vless://11111111-1111-1111-1111-111111111111@vless.example.com:443?type=tcp&security=reality&pbk=pk1&sid=01&sni=hoyoverse.com#HK01",
        ])

        with patch.object(update_sub, "probe_hy2_cert_sha256_async", new=AsyncMock(return_value=NORM_HEX)):
            b64_out, yaml_out, sb_out = update_sub.process_b64(raw_uris, "DJJC", hy2_pin_cache={})

        decoded = base64.b64decode(b64_out + "=" * ((-len(b64_out)) % 4)).decode("utf-8")
        self.assertIn(f"hy-missing.example.com:60000?sni=apple.com&insecure=0&pinSHA256={NORM_HEX}", decoded)
        self.assertIn("vless.example.com:443", decoded)
        # Standard providers return empty yaml/singbox; worker.js renders them dynamically (Single Source of Truth)
        self.assertEqual(yaml_out, "")
        self.assertEqual(sb_out, "")

    def test_info_nodes_have_tls_and_hk_tw_flags_never_use_cn(self):
        import json as _json

        custom_sb_input = _json.dumps({
            "dns": {"servers": []},
            "inbounds": [],
            "outbounds": [
                {"type": "selector", "tag": "proxy", "outbounds": ["auto", "HK01"]},
                {"type": "urltest", "tag": "auto", "outbounds": ["HK01"]},
                {"type": "direct", "tag": "direct"},
                {"type": "block", "tag": "block"},
                {"type": "dns", "tag": "dns-out"},
                {
                    "type": "vless", "tag": "HK01",
                    "server": "hk.example.com", "server_port": 443,
                    "uuid": "11111111-1111-1111-1111-111111111111",
                    "tls": {"enabled": True, "server_name": "apple.com"},
                },
            ],
            "route": {"rules": [], "final": "proxy"},
        })
        _, yaml_out, sb_out = update_sub.process_b64(custom_sb_input, "custom_v7", hy2_pin_cache={})
        self.assertEqual(yaml_out, "")
        sb = _json.loads(sb_out)
        info_obs = [o for o in sb["outbounds"] if o.get("server") == "127.0.0.1"]
        self.assertGreaterEqual(len(info_obs), 2)
        for io in info_obs:
            self.assertEqual(io.get("tls"), {"enabled": True, "server_name": "vpntrinhhg.pages.dev"})

        self.assertIn("security=tls&sni=vpntrinhhg.pages.dev#", update_sub.INFO_VLESS_PREFIX)

        for raw in ["🇨🇳香港 01|CMCU", "🇨🇳 香港专线02", "中国香港 BGP 03", "香港 04", "🇨🇳Hong Kong 05"]:
            for fn in (update_sub.clean_liangxin_node, update_sub.clean_djjc_node, update_sub.clean_universal_node):
                out = fn(raw)
                self.assertNotIn("🇨🇳", out)
                self.assertNotIn("中国", out)
                self.assertIn("🇭🇰", out)

        for raw in ["🇨🇳台湾 01|CTCU", "🇨🇳 台灣专线02", "中国台湾 03", "台湾 04", "台北 05", "🇨🇳Taiwan 06"]:
            for fn in (update_sub.clean_liangxin_node, update_sub.clean_djjc_node, update_sub.clean_universal_node):
                out = fn(raw)
                self.assertNotIn("🇨🇳", out)
                self.assertNotIn("中国", out)
                self.assertIn("🇹🇼", out)

        self.assertEqual(update_sub.clean_kitty_node("🇨🇳Hong Kong 01"), "🇭🇰 VIP 香港 01 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_kitty_node("🇨🇳Taiwan 02"), "🇹🇼 VIP 台湾 02 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_kitty_node("🇧🇩Japan 01"), "🇯🇵 VIP 日本 01 - VPNTrinhHg")
        self.assertEqual(update_sub.normalize_region_flags("🇨🇳回国 01"), "🇨🇳回国 01")

    def test_flags_and_liangxin_strip_mult_and_pad_zero(self):
        # Taiwan & Japan wrong flags fixed even when glued to digits (TW01 / JP01)
        self.assertEqual(update_sub.normalize_region_flags("🇨🇳TW01"), "🇹🇼TW01")
        self.assertEqual(update_sub.normalize_region_flags("中国-台湾 02"), "🇹🇼 台湾 02")
        self.assertEqual(update_sub.normalize_region_flags("🇨🇳台中 03"), "🇹🇼台中 03")
        self.assertEqual(update_sub.normalize_region_flags("🇧🇩日本 01"), "🇯🇵日本 01")
        self.assertEqual(update_sub.normalize_region_flags("🇨🇳JP02"), "🇯🇵JP02")
        self.assertEqual(update_sub.normalize_region_flags("东京 03"), "🇯🇵 东京 03")

        # Liangxin: compact 1-line format keeping tier, 🎬 for streaming, dropping BGP/ISP/redundant city,
        # stripping multipliers ONLY on SG & JP, sequential 3-digit numbering per group, safe fallback for new nodes
        sg1 = update_sub.clean_liangxin_node("🇸🇬新加坡专线03|BGP|0.5x")
        self.assertEqual(sg1, "🇸🇬 新加坡专线 003 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node(sg1), sg1)

        jp1 = update_sub.clean_liangxin_node("🇧🇩日本高速02 1.5x|CUCM")
        self.assertEqual(jp1, "🇯🇵 日本高速 002 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node(jp1), jp1)

        jp2 = update_sub.clean_liangxin_node("🇯🇵东京[2x] 4")
        self.assertEqual(jp2, "🇯🇵 日本 004 - VPNTrinhHg")

        sg2 = update_sub.clean_liangxin_node("🇸🇬SG05|2倍|流媒体")
        self.assertEqual(sg2, "🇸🇬 新加坡 005 🎬 - VPNTrinhHg")

        # Other regions keep normalized multiplier and drop BGP/ISP/redundant city
        hk1 = update_sub.clean_liangxin_node("🇨🇳香港专线03|0.5x|CMCU")
        self.assertEqual(hk1, "🇭🇰 香港专线 003 0.5x - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node(hk1), hk1)

        tw1 = update_sub.clean_liangxin_node("🇨🇳台湾高速03|BGP|流媒体|2x|CTCU")
        self.assertEqual(tw1, "🇹🇼 台湾高速 003 🎬 2x - VPNTrinhHg")

        us1 = update_sub.clean_liangxin_node("🇺🇸美国洛杉矶01|流媒体|0.01x")
        self.assertEqual(us1, "🇺🇸 美国 001 🎬 0.01x - VPNTrinhHg")

        uk1 = update_sub.clean_liangxin_node("🇬🇧英国伦敦02|流媒体|0.1x")
        self.assertEqual(uk1, "🇬🇧 英国 002 🎬 0.1x - VPNTrinhHg")

        # New / unknown / unusual nodes stay clean and never get dropped
        self.assertEqual(update_sub.clean_liangxin_node("🇰🇷韩国IEPL01|BGP|CMCU"), "🇰🇷 韩国IEPL 001 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node("🇫🇷法国专线02|BGP|流媒体"), "🇫🇷 法国专线 002 🎬 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node("🇧🇷巴西高速01|BGP"), "🇧🇷 巴西高速 001 - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node("🇿🇦南非03|流媒体|0.5x"), "🇿🇦 南非 003 🎬 0.5x - VPNTrinhHg")
        self.assertEqual(update_sub.clean_liangxin_node("Special Edge Relay"), "Special Edge Relay - VPNTrinhHg")

    def test_liangxin_dynamic_list_sequential_and_idempotent(self):
        raw_names = [
            "🇯🇵日本高速01",
            "🇯🇵日本高速02",
            "🇯🇵日本高速01|BGP",
            "🇯🇵日本专线01|BGP|流媒体|1.5x",
            "🇸🇬新加坡专线01|BGP|流媒体|0.5x",
            "🇹🇼台湾高速01|BGP|流媒体",
            "🇺🇸美国高速01|0.1x",
            "🇺🇸美国洛杉矶01|流媒体|0.01x",
            "🇬🇧英国伦敦01|0.1x",
            "🇬🇧英国伦敦01|流媒体|0.1x",
            "🇰🇷韩国IEPL01|BGP|CMCU",
            "🇧🇷巴西高速01|BGP",
            "Special Edge Relay",
        ]
        raw_uris = "\n".join(
            f"vless://11111111-1111-1111-1111-111111111111@s{i}.example.com:443?type=tcp&security=tls#{urllib.parse.quote(n)}"
            for i, n in enumerate(raw_names)
        )
        b64_out, _, _ = update_sub.process_b64(raw_uris, "Liangxin", hy2_pin_cache={})
        dec_lines = base64.b64decode(b64_out + "=" * ((-len(b64_out)) % 4)).decode("utf-8").splitlines()
        out_names = [
            urllib.parse.unquote(l.split("#", 1)[1])
            for l in dec_lines if "127.0.0.1" not in l
        ]
        expected = [
            "🇯🇵 日本高速 001 - VPNTrinhHg",
            "🇯🇵 日本高速 002 - VPNTrinhHg",
            "🇯🇵 日本高速 003 - VPNTrinhHg",
            "🇯🇵 日本专线 001 🎬 - VPNTrinhHg",
            "🇸🇬 新加坡专线 001 🎬 - VPNTrinhHg",
            "🇹🇼 台湾高速 001 🎬 - VPNTrinhHg",
            "🇺🇸 美国高速 001 0.1x - VPNTrinhHg",
            "🇺🇸 美国 001 🎬 0.01x - VPNTrinhHg",
            "🇬🇧 英国 001 0.1x - VPNTrinhHg",
            "🇬🇧 英国 001 🎬 0.1x - VPNTrinhHg",
            "🇰🇷 韩国IEPL 001 - VPNTrinhHg",
            "🇧🇷 巴西高速 001 - VPNTrinhHg",
            "Special Edge Relay - VPNTrinhHg",
        ]
        self.assertEqual(out_names, expected)
        self.assertEqual(len(out_names), len(set(out_names)))

        # Idempotent second pass
        counters_2 = {}
        second_pass = [update_sub.clean_liangxin_node(n, counters_2) for n in out_names]
        self.assertEqual(second_pass, expected)

    def test_kitty_pq_tohno2_sniffer_lazy_and_p2p_rules(self):
        kt_proxy = {
            "name": "🇺🇸 美国 01",
            "type": "vless",
            "server": "us1.example.com",
            "port": 443,
            "uuid": "22222222-2222-2222-2222-222222222222",
            "tls": True,
            "flow": "xtls-rprx-vision",
            "servername": "www.apple.com",
            "client-fingerprint": "chrome",
            "reality-opts": {
                "public-key": "TEST_PUB_KEY_123",
                "short-id": "abcd1234",
                "support-x25519mlkem768": True,
            },
        }
        uri = update_sub.proxy_to_uri(kt_proxy)
        self.assertIn("pq=1", uri)

        b64_out, yaml_str, sb_str = update_sub.process_b64(uri, "https://m1.tohno-2.top/oosaka/demo12345", hy2_pin_cache={})
        dec = base64.b64decode(b64_out + "=" * ((-len(b64_out)) % 4)).decode("utf-8")
        self.assertIn("pq=1", dec)
        # Compact KV payload: YAML/Sing-box rendering is handled solely by worker.js
        self.assertEqual(yaml_str, "")
        self.assertEqual(sb_str, "")

        # Round-trip from URI keeps pq=1 inside base64
        b64_out2, yaml_str2, sb_str2 = update_sub.process_b64(dec, "Kitty", hy2_pin_cache={})
        dec2 = base64.b64decode(b64_out2 + "=" * ((-len(b64_out2)) % 4)).decode("utf-8")
        self.assertIn("pq=1", dec2)
        self.assertEqual(yaml_str2, "")
        self.assertEqual(sb_str2, "")


if __name__ == "__main__":
    unittest.main()
