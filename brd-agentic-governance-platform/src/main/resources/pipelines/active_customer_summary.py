from pyspark import pipelines as dp
from pyspark.sql import functions as F

@dp.materialized_view(
  name="active_customer_summary",
  comment="Gold layer active customer aggregation summarized by branch",
  table_properties={
    "quality": "gold",
    "pipelines.autoOptimize.zOrderCols": "branch_identifier"
  }
)
@dp.expect_or_drop(
  "valid_branch_identifier",
  "branch_identifier IS NOT NULL AND TRIM(branch_identifier) != ''"
)
@dp.expect_or_drop(
  "active_customer_only",
  "customer_status = 'ACTIVE'"
)
@dp.expect(
  "valid_customer_count",
  "active_customer_count >= 0"
)
def active_customer_summary():
  df_silver = spark.read.table("customer360_demo.silver.customer")

  df_filtered = (
    df_silver
    .filter(F.expr("UPPER(TRIM(customer_status)) = 'ACTIVE'"))
    .filter(F.expr("customer_id IS NOT NULL AND TRIM(customer_id) <> ''"))
    .filter(F.expr("branch_id IS NOT NULL AND TRIM(branch_id) <> ''"))
  )

  df_gold = (
    df_filtered
    .groupBy(
      F.col("branch_id").alias("branch_identifier"),
      F.upper(F.trim(F.col("customer_status"))).alias("customer_status")
    )
    .agg(
      F.countDistinct(F.col("customer_id")).cast("int").alias("active_customer_count")
    )
    .select(
      F.col("branch_identifier"),
      F.col("customer_status"),
      F.col("active_customer_count"),
      F.current_timestamp().alias("gold_processed_at")
    )
  )

  return df_gold