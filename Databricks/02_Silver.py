# Databricks notebook source
# MAGIC %md
# MAGIC # Silver: Clean and validate

# COMMAND ----------
import pyspark.sql.functions as F

spark.conf.set("spark.sql.session.timeZone", "Asia/Kolkata")
spark.conf.set("spark.sql.ansi.enabled", "true")
database = "workspace.tradium"

# Common metadata and timestamps; table-specific cleaning stays below.
def read_bronze(name):
    df = spark.table(f"{database}.bronze_{name}").drop("_source_file", "_source_table", "_source")
    for column, dtype in [("created_at", "timestamp"), ("updated_at", "timestamp"),
                          ("version", "int"), ("_ingested_at", "timestamp")]:
        if column in df.columns:
            df = df.withColumn(column, F.col(column).cast(dtype))
    return df.withColumn("_processed_at", F.current_timestamp())

# COMMAND ----------
# MAGIC %md
# MAGIC ## Users and funds

# COMMAND ----------
df_users = read_bronze("users").drop("email", "password_hash")
df_funds = read_bronze("funds").withColumn("available", F.col("available").cast("decimal(20,2)"))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Instruments and quotes

# COMMAND ----------
df_instruments = (read_bronze("instruments")
    .withColumn("symbol", F.upper(F.trim("symbol")))
    .withColumn("name", F.trim("name"))
    .withColumn("kind", F.lower(F.trim("kind")))
    .withColumn("sector", F.coalesce(F.trim("sector"), F.lit("")))
    .withColumn("in_market_universe", F.col("in_market_universe").cast("boolean")))

df_quotes = (read_bronze("latest_quotes")
    .withColumn("ltp", F.col("ltp").cast("decimal(20,4)"))
    .withColumn("day_change", F.col("day_change").cast("decimal(20,4)"))
    .withColumn("day_change_pct", F.col("day_change_pct").cast("decimal(12,6)"))
    .withColumn("prev_close", F.col("prev_close").cast("decimal(20,4)"))
    .withColumn("volume", F.col("volume").cast("long"))
    .withColumn("market_cap", F.col("market_cap").cast("decimal(24,2)"))
    .withColumn("source_time", F.when(F.trim("source_time") != "", F.col("source_time").cast("timestamp"))))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Holdings and positions

# COMMAND ----------
df_holdings = (read_bronze("holdings")
    .withColumn("symbol", F.upper(F.trim("symbol")))
    .withColumn("name", F.trim("name"))
    .withColumn("exchange", F.upper(F.trim("exchange")))
    .withColumn("qty", F.col("qty").cast("int"))
    .withColumn("avg_price", F.col("avg_price").cast("decimal(20,6)")))

df_positions = (read_bronze("positions")
    .withColumn("symbol", F.upper(F.trim("symbol")))
    .withColumn("name", F.trim("name"))
    .withColumn("exchange", F.upper(F.trim("exchange")))
    .withColumn("side", F.upper(F.trim("side")))
    .withColumn("product", F.upper(F.trim("product")))
    .withColumn("qty", F.col("qty").cast("int"))
    .withColumn("entry", F.col("entry").cast("decimal(20,6)")))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Orders

# COMMAND ----------
df_orders = (read_bronze("orders")
    .withColumn("symbol", F.upper(F.trim("symbol")))
    .withColumn("name", F.trim("name"))
    .withColumn("exchange", F.upper(F.trim("exchange")))
    .withColumn("side", F.upper(F.trim("side")))
    .withColumn("type", F.upper(F.trim("type")))
    .withColumn("product", F.upper(F.trim("product")))
    .withColumn("status", F.upper(F.trim("status")))
    .withColumn("qty", F.col("qty").cast("int"))
    .withColumn("filled", F.col("filled").cast("int"))
    .withColumn("price", F.col("price").cast("decimal(20,4)"))
    .withColumn("trigger_price", F.col("trigger_price").cast("decimal(20,4)"))
    .withColumn("sl_trigger", F.col("sl_trigger").cast("decimal(20,4)"))
    .withColumn("tp_price", F.col("tp_price").cast("decimal(20,4)"))
    .withColumn("group_id", F.coalesce(F.trim("group_id"), F.lit("")))
    .withColumn("is_exit", F.col("is_exit").cast("boolean")))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Transactions and watchlists

# COMMAND ----------
df_transactions = (read_bronze("transactions")
    .withColumn("kind", F.upper(F.trim("kind")))
    .withColumn("method", F.trim("method"))
    .withColumn("amount", F.col("amount").cast("decimal(20,2)"))
    .withColumn("symbol", F.coalesce(F.upper(F.trim("symbol")), F.lit("")))
    .withColumn("status", F.upper(F.trim("status"))))

df_watchlists = (read_bronze("watchlists")
    .withColumn("symbol", F.upper(F.trim("symbol")))
    .withColumn("name", F.trim("name"))
    .withColumn("exchange", F.upper(F.trim("exchange"))))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Portfolio snapshots
# MAGIC Keep holdings value and MIS value separate, just like the application.

# COMMAND ----------
df_snapshots = (read_bronze("portfolio_snapshots")
    .withColumn("snapshot_date", F.to_date("snapshot_date"))
    .withColumn("value", F.col("value").cast("decimal(20,4)"))
    .withColumn("invested", F.col("invested").cast("decimal(20,4)"))
    .withColumn("mis_value", F.col("mis_value").cast("decimal(20,4)"))
    .withColumn("mis_invested", F.col("mis_invested").cast("decimal(20,4)")))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Historical prices

# COMMAND ----------
df_prices = (read_bronze("historical_prices")
    .withColumn("date", F.to_date("date"))
    .withColumn("symbol", F.upper(F.trim("symbol")))
    .withColumn("exchange", F.upper(F.trim("exchange")))
    .withColumn("open", F.col("open").cast("decimal(20,4)"))
    .withColumn("high", F.col("high").cast("decimal(20,4)"))
    .withColumn("low", F.col("low").cast("decimal(20,4)"))
    .withColumn("close", F.col("close").cast("decimal(20,4)"))
    .withColumn("last", F.col("last").cast("decimal(20,4)"))
    .withColumn("prev_close", F.col("prev_close").cast("decimal(20,4)"))
    .withColumn("volume", F.col("volume").cast("long"))
    .withColumn("turnover", F.col("turnover").cast("decimal(24,2)"))
    .withColumn("trades", F.col("trades").cast("long")))

# COMMAND ----------
# MAGIC %md
# MAGIC ## Essential quality checks
# MAGIC Reject invalid batches instead of silently dropping financial records.

# COMMAND ----------
tables = {"users": df_users, "funds": df_funds, "instruments": df_instruments,
          "latest_quotes": df_quotes, "holdings": df_holdings, "positions": df_positions,
          "orders": df_orders, "transactions": df_transactions, "watchlists": df_watchlists,
          "portfolio_snapshots": df_snapshots, "historical_prices": df_prices}

# Common checks: required fields, unique IDs and valid timestamps.
optional = {"latest_quotes": {"source_time"}, "orders": {"triggered_at"},
            "portfolio_snapshots": {"unpriced_count"}}
for name, df in tables.items():
    required = [c for c in df.columns if c not in optional.get(name, set())]
    assert df.filter(" OR ".join(f"`{c}` IS NULL" for c in required)).limit(1).count() == 0, f"{name}: missing required value"
    if "id" in df.columns:
        assert df.groupBy("id").count().filter("count > 1").limit(1).count() == 0, f"{name}: duplicate ID"
        assert df.filter("NOT (id RLIKE '^[0-9a-f]{24}$') OR updated_at < created_at OR version < 0").limit(1).count() == 0, f"{name}: invalid ID or timestamps"
    if "exchange" in df.columns:
        assert df.filter("exchange <> 'NSE' OR symbol = ''").limit(1).count() == 0, f"{name}: invalid exchange/symbol"

# Business keys prevent joins from duplicating rows.
for name, keys in [("users", ["username"]), ("funds", ["user_id"]),
                   ("instruments", ["symbol"]), ("latest_quotes", ["instrument_id"]),
                   ("holdings", ["user_id", "symbol", "exchange"]),
                   ("positions", ["user_id", "symbol", "exchange", "side", "product"]),
                   ("watchlists", ["user_id", "symbol"]),
                   ("portfolio_snapshots", ["user_id", "snapshot_date"]),
                   ("historical_prices", ["symbol", "exchange", "date"])]:
    assert tables[name].groupBy(*keys).count().filter("count > 1").limit(1).count() == 0, f"{name}: duplicate business key"

# COMMAND ----------
# MAGIC %md
# MAGIC ## Trading and price rules

# COMMAND ----------
assert df_users.filter("trim(username) = ''").limit(1).count() == 0, "Empty username"
assert df_instruments.filter("symbol = '' OR kind NOT IN ('stock', 'index')").limit(1).count() == 0, "Invalid instrument"
assert df_quotes.filter("ltp < 0 OR prev_close < 0 OR volume < 0 OR market_cap < 0").limit(1).count() == 0, "Invalid quote"
assert df_holdings.filter("qty <= 0 OR avg_price < 0").limit(1).count() == 0, "Invalid holding"
assert df_positions.filter("qty <= 0 OR entry < 0 OR side NOT IN ('LONG','SHORT') OR product NOT IN ('CNC','MIS')").limit(1).count() == 0, "Invalid position"

invalid_orders = df_orders.filter("""
    qty <= 0 OR filled < 0 OR filled > qty OR price <= 0
    OR trigger_price < 0 OR sl_trigger < 0 OR tp_price < 0
    OR side NOT IN ('BUY','SELL') OR product NOT IN ('CNC','MIS')
    OR type NOT IN ('MARKET','LIMIT','SL','SL-M')
    OR status NOT IN ('OPEN','EXECUTED','CANCELLED','REJECTED')
    OR (status = 'EXECUTED' AND filled <> qty)
    OR (status <> 'EXECUTED' AND filled <> 0)
    OR (type = 'MARKET' AND status = 'OPEN')
    OR (type IN ('SL','SL-M') AND trigger_price <= 0)
    OR (is_exit AND group_id = '')
""")
assert invalid_orders.limit(1).count() == 0, "Invalid orders"

assert df_transactions.filter("""
    kind NOT IN ('DEPOSIT','WITHDRAWAL','SETTLEMENT','FEE')
    OR status NOT IN ('COMPLETED','PROCESSING')
    OR (kind = 'DEPOSIT' AND amount < 0)
    OR (kind IN ('WITHDRAWAL','FEE') AND amount > 0)
    OR (kind = 'SETTLEMENT' AND symbol = '')
""").limit(1).count() == 0, "Invalid transactions"

assert df_snapshots.filter("value < 0 OR invested < 0 OR mis_invested < 0").limit(1).count() == 0, "Invalid snapshot"
assert df_prices.filter("""
    open <= 0 OR high <= 0 OR low <= 0 OR close <= 0
    OR high < greatest(open, low, close) OR low > least(open, high, close)
    OR last < 0 OR prev_close < 0 OR volume < 0 OR turnover < 0 OR trades < 0
""").limit(1).count() == 0, "Invalid OHLCV"

# COMMAND ----------
# MAGIC %md
# MAGIC ## Relationships

# COMMAND ----------
user_ids = df_users.select(F.col("id").alias("user_id"))
symbols = df_instruments.select("symbol")
for name, df in tables.items():
    if "user_id" in df.columns:
        assert df.join(user_ids, "user_id", "left_anti").limit(1).count() == 0, f"{name}: unknown user"
    if "symbol" in df.columns and name != "instruments":
        assert df.filter("symbol <> ''").join(symbols, "symbol", "left_anti").limit(1).count() == 0, f"{name}: unknown symbol"
assert df_quotes.join(df_instruments.select(F.col("id").alias("instrument_id")),
                      "instrument_id", "left_anti").limit(1).count() == 0, "Unknown quote instrument"

# COMMAND ----------
# MAGIC %md
# MAGIC ## Publish Silver

# COMMAND ----------
for name, df in tables.items():
    (df.write.format("delta").mode("overwrite").option("overwriteSchema", "true")
       .saveAsTable(f"{database}.silver_{name}"))
    print(name, spark.table(f"{database}.silver_{name}").count())

# COMMAND ----------
spark.table(f"{database}.silver_orders").printSchema()
display(spark.table(f"{database}.silver_orders").limit(5))
