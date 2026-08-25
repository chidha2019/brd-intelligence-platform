import unittest

from app.domain.integrity import assert_no_sensitive_keys, sensitive_keys, stable_content_hash


class IntegrityPolicyTests(unittest.TestCase):
    def test_hash_is_deterministic_independent_of_key_order(self):
        self.assertEqual(stable_content_hash({"a": 1, "b": 2}), stable_content_hash({"b": 2, "a": 1}))

    def test_detects_nested_credentials(self):
        findings = sensitive_keys({"source": {"auth": {"clientSecret": "redacted"}}})
        self.assertEqual(findings, ["source.auth.clientSecret"])

    def test_detects_credentials_in_arrays(self):
        findings = sensitive_keys({"connections": [{"api_key": "redacted"}]})
        self.assertEqual(findings, ["connections[0].api_key"])

    def test_rejects_inline_access_tokens(self):
        with self.assertRaisesRegex(ValueError, "prohibited credential fields"):
            assert_no_sensitive_keys({"access_token": "redacted"})

    def test_accepts_business_metadata(self):
        assert_no_sensitive_keys({"name": "Customer Identifier", "classification": "CONFIDENTIAL"})


if __name__ == "__main__":
    unittest.main()

