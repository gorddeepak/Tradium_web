# Databricks notebook source
# MAGIC %md
# MAGIC # Bronze: CSV ingestion
# MAGIC Full snapshot load. Keep raw columns as strings.

# COMMAND ----------
import pyspark.sql.functions as F

catalog_name = "workspace"
schema_name = "tradium"
database = f"{catalog_name}.{schema_name}"
raw_path = f"/Volumes/{catalog_name}/{schema_name}/raw_files"
spark.conf.set("spark.sql.session.timeZone", "Asia/Kolkata")

# COMMAND ----------
# MAGIC %md
# MAGIC ## Source files

# COMMAND ----------
tables = ["users", "funds", "instruments", "latest_quotes", "holdings",
          "positions", "orders", "transactions", "watchlists",
          "portfolio_snapshots", "historical_prices"]

# Check that the complete batch is available before overwriting tables.
files = {file.name for file in dbutils.fs.ls(raw_path)}
assert all(f"{name}.csv" in files for name in tables), "Missing source CSV files"

# COMMAND ----------
# MAGIC %md
# MAGIC ## Read and write Bronze tables

# COMMAND ----------
for name in tables:
    path = f"{raw_path}/{name}.csv"
    df = (spark.read.option("header", True).option("inferSchema", False)
          .option("mode", "FAILFAST").csv(path)
          .withColumn("_source_file", F.lit(path))
          .withColumn("_ingested_at", F.current_timestamp()))

    (df.write.format("delta").mode("overwrite")
       .option("overwriteSchema", "true").saveAsTable(f"{database}.bronze_{name}"))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Sanity check

# COMMAND ----------
for name in tables:
    print(name, spark.table(f"{database}.bronze_{name}").count())
