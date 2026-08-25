import unittest

from app.domain.matching import are_types_compatible, calculate_match, normalize_name


class SemanticMatchingTests(unittest.TestCase):
    def test_normalizes_camel_case_and_separators(self):
        self.assertEqual(normalize_name("CustomerID"), "customer_id")
        self.assertEqual(normalize_name(" Customer-Identifier "), "customer_identifier")

    def test_recognizes_equivalent_physical_types(self):
        self.assertTrue(are_types_compatible("VARCHAR(255)", "STRING"))
        self.assertTrue(are_types_compatible("BIGINT", "integer"))
        self.assertFalse(are_types_compatible("DATE", "BOOLEAN"))

    def test_exact_name_with_authoritative_evidence_scores_high(self):
        signals = calculate_match(
            business_name="Customer ID",
            technical_name="customer_id",
            business_domain="Customer 360",
            technical_domain="Customer 360",
            business_type="string",
            technical_type="varchar(64)",
            authoritative_mapping=True,
        )
        self.assertTrue(signals.exact_normalized_name)
        self.assertTrue(signals.domain_matches)
        self.assertTrue(signals.data_type_compatible)
        self.assertGreaterEqual(signals.aggregate_score, 0.9)

    def test_missing_domain_never_claims_compatibility(self):
        signals = calculate_match(
            business_name="Customer ID",
            technical_name="customer_id",
            business_domain="Customer 360",
            technical_domain=None,
        )
        self.assertFalse(signals.domain_matches)


if __name__ == "__main__":
    unittest.main()

