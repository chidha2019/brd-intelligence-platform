import unittest

from app.domain.normalization import normalize_collibra_asset, normalize_databricks_asset


class SourceNormalizationTests(unittest.TestCase):
    def test_normalizes_collibra_business_term(self):
        asset = normalize_collibra_asset(
            {
                "id": "term-123",
                "displayName": "Customer Identifier",
                "type": {"name": "Business Term"},
                "domain": {"name": "Customer 360"},
                "status": {"name": "Approved"},
            },
            None,
        )
        self.assertEqual(asset.asset_type, "BUSINESS_TERM")
        self.assertEqual(asset.normalized_name, "customer_identifier")
        self.assertEqual(asset.domain_key, "Customer 360")
        self.assertEqual(asset.source_approval_status, "Approved")

    def test_normalizes_databricks_column(self):
        asset = normalize_databricks_asset(
            {
                "name": "customer_id",
                "type_text": "STRING",
                "nullable": False,
                "_semantic_asset_type": "COLUMN",
                "_table_full_name": "customer360.silver.customer",
                "_table_name": "customer",
                "_catalog_name": "customer360",
                "_schema_name": "silver",
            },
            "Customer 360",
        )
        self.assertEqual(asset.asset_type, "COLUMN")
        self.assertEqual(asset.qualified_name, "customer360.silver.customer.customer_id")
        self.assertEqual(asset.domain_key, "Customer 360")
        self.assertFalse(asset.is_nullable)

    def test_rejects_assets_without_stable_identity(self):
        with self.assertRaises(ValueError):
            normalize_collibra_asset({"displayName": "Orphan"}, "Customer 360")


if __name__ == "__main__":
    unittest.main()

