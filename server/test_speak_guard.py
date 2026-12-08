"""Guard checks for the Vercel voice function (api/voice/speak.py). Run: python -m unittest server/test_speak_guard.py"""
import importlib.util, os, pathlib, sys, types, unittest

# speak.py imports edge_tts at module level; the guard functions don't need it.
sys.modules.setdefault("edge_tts", types.ModuleType("edge_tts"))
spec = importlib.util.spec_from_file_location("speak", pathlib.Path(__file__).parent.parent / "api" / "voice" / "speak.py")
speak = importlib.util.module_from_spec(spec)
spec.loader.exec_module(speak)


class Guard(unittest.TestCase):
    def setUp(self):
        for k in ("VERCEL", "NAAP_PUBLIC_ORIGIN", "NAAP_ALLOWED_ORIGINS"):
            os.environ.pop(k, None)
        speak.HITS.clear()

    def test_missing_null_and_foreign_origin_refused(self):
        os.environ["VERCEL"] = "1"
        self.assertFalse(speak.allowed_origin({"host": "naap.test"}))
        self.assertFalse(speak.allowed_origin({"host": "naap.test", "origin": "null"}))
        self.assertFalse(speak.allowed_origin({"host": "naap.test", "origin": "https://evil.example"}))
        self.assertTrue(speak.allowed_origin({"host": "naap.test", "origin": "https://naap.test"}))

    def test_off_vercel_only_the_fixed_list(self):
        self.assertFalse(speak.allowed_origin({"host": "evil.example", "origin": "https://evil.example"}))
        os.environ["NAAP_PUBLIC_ORIGIN"] = "https://naap-eight.vercel.app"
        self.assertTrue(speak.allowed_origin({"host": "x", "origin": "https://naap-eight.vercel.app"}))

    def test_rate_limit_per_address(self):
        h = {"x-forwarded-for": "203.0.113.9"}
        for i in range(speak.PER_MINUTE):
            self.assertFalse(speak.rate_limited(h, now=1000 + i * 0.01))
        self.assertTrue(speak.rate_limited(h, now=1001))
        self.assertFalse(speak.rate_limited({"x-forwarded-for": "203.0.113.10"}, now=1001))
        self.assertFalse(speak.rate_limited(h, now=1061))


if __name__ == "__main__":
    unittest.main()
