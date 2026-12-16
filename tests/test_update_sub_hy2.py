import asyncio
import base64
import sys
import types
import unittest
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

    def test_process_b64_uri_input_enriches_hy2_b64_and_yaml(self):
        raw_uris = "\n".join([
            "hysteria2://pw@hy-missing.example.com:60000?sni=apple.com&insecure=1#SG01",
            "vless://11111111-1111-1111-1111-111111111111@vless.example.com:443?type=tcp&security=reality&pbk=pk1&sid=01&sni=hoyoverse.com#HK01",
        ])

        with patch.object(update_sub, "probe_hy2_cert_sha256_async", new=AsyncMock(return_value=NORM_HEX)):
            b64_out, yaml_out, sb_out = update_sub.process_b64(raw_uris, "DJJC", hy2_pin_cache={})

        decoded = base64.b64decode(b64_out + "=" * ((-len(b64_out)) % 4)).decode("utf-8")
        self.assertIn(f"hy-missing.example.com:60000?sni=apple.com&insecure=0&pinSHA256={NORM_HEX}", decoded)
        self.assertIn("vless.example.com:443", decoded)
        self.assertIn(f"fingerprint: {NORM_HEX}", yaml_out)
        self.assertIn("skip-cert-verify: false", yaml_out)
        self.assertIn("vless.example.com", sb_out)


if __name__ == "__main__":
    unittest.main()
