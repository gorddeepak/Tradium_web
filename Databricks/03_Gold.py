# Databricks notebook source
# MAGIC %md
# MAGIC # Gold: Tradium analytics
# MAGIC BI-ready dimensions, facts and summaries.

# COMMAND ----------
import pyspark.sql.functions as F
from pyspark.sql.window import Window

spark.conf.set("spark.sql.session.timeZone", "Asia/Kolkata")
spark.conf.set("spark.sql.ansi.enabled", "true")
database = "workspace.tradium"

# Save and read back the Delta table so later joins use the stored result.
def save_gold(df, name):
    (df.write.format("delta").mode("overwrite").option("overwriteSchema", "true")
       .saveAsTable(f"{database}.{name}"))
    return spark.table(f"{database}.{name}")

# COMMAND ----------
# MAGIC %md
# MAGIC ## Read Silver tables

# COMMAND ----------
df_users = spark.table(f"{database}.silver_users")
df_funds = spark.table(f"{database}.silver_funds")
df_instruments = spark.table(f"{database}.silver_instruments")
df_quotes = spark.table(f"{database}.silver_latest_quotes")
df_holdings = spark.table(f"{database}.silver_holdings")
df_positions = spark.table(f"{database}.silver_positions")
df_orders = spark.table(f"{database}.silver_orders")
df_transactions = spark.table(f"{database}.silver_transactions")
df_watchlists = spark.table(f"{database}.silver_watchlists")
df_snapshots = spark.table(f"{database}.silver_portfolio_snapshots")
df_prices = spark.table(f"{database}.silver_historical_prices")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 1. Users dimension

# COMMAND ----------
gold_users = (df_users.select(F.col("id").alias("user_id"), "username", "created_at")
    .withColumn("registered_date", F.to_date("created_at"))
    .withColumn("registered_year", F.year("created_at"))
    .withColumn("registered_month", F.trunc("registered_date", "month")))
gold_users = save_gold(gold_users, "gold_dim_users")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 2. Instruments dimension
# MAGIC A missing price or unavailable market cap stays null.

# COMMAND ----------
watchlist_counts = df_watchlists.groupBy("symbol").agg(
    F.count("*").alias("watchlist_entries"), F.countDistinct("user_id").alias("watchlist_users"))
history_coverage = df_prices.select("symbol").distinct().withColumn("has_price_history", F.lit(True))

quotes = df_quotes.select("instrument_id", "day_change", "day_change_pct", "prev_close",
    F.when(F.col("ltp") > 0, F.col("ltp")).alias("latest_quote_price"),
    F.col("volume").alias("latest_quote_volume"),
    F.when(F.col("market_cap") > 0, F.col("market_cap")).alias("market_cap"),
    F.col("updated_at").alias("quote_updated_at"), F.col("source_time").alias("quote_source_time"))

gold_instruments = (df_instruments.select(F.col("id").alias("instrument_id"), "symbol", "name", "kind",
        F.when(F.trim("sector") != "", F.col("sector")).alias("sector"), "in_market_universe")
    .join(quotes, "instrument_id", "left")
    .join(watchlist_counts, "symbol", "left")
    .join(history_coverage, "symbol", "left")
    .fillna(0, subset=["watchlist_entries", "watchlist_users"])
    .fillna(False, subset=["has_price_history"])
    .withColumn("has_usable_quote", F.col("latest_quote_price").isNotNull()))
gold_instruments = save_gold(gold_instruments, "gold_dim_instruments")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 3. Date dimension
# MAGIC All calendar days across market history and application activity.

# COMMAND ----------
all_dates = (df_prices.select("date")
    .union(df_users.select(F.to_date("created_at")))
    .union(df_orders.select(F.to_date("created_at")))
    .union(df_orders.select(F.to_date("updated_at")))
    .union(df_transactions.select(F.to_date("created_at")))
    .union(df_snapshots.select("snapshot_date")))
start_date, end_date = all_dates.agg(F.min("date"), F.max("date")).first()
calendar = spark.range(1).select(F.explode(
    F.sequence(F.lit(start_date), F.lit(end_date), F.expr("INTERVAL 1 DAY"))).alias("date"))
market_dates = df_prices.select("date").distinct().withColumn("is_market_session", F.lit(True))

gold_dates = (calendar.join(market_dates, "date", "left")
    .fillna(False, subset=["is_market_session"])
    .withColumn("date_id", F.date_format("date", "yyyyMMdd").cast("int"))
    .withColumn("year", F.year("date"))
    .withColumn("quarter", F.concat(F.lit("Q"), F.quarter("date")))
    .withColumn("month", F.month("date"))
    .withColumn("month_name", F.date_format("date", "MMMM"))
    .withColumn("month_start", F.trunc("date", "month"))
    .withColumn("day_of_month", F.dayofmonth("date"))
    .withColumn("day_of_week", F.dayofweek("date"))
    .withColumn("day_name", F.date_format("date", "EEEE"))
    .withColumn("week_of_year", F.weekofyear("date"))
    .withColumn("is_weekend", F.dayofweek("date").isin(1, 7)))
gold_dates = save_gold(gold_dates, "gold_dim_date")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 4. Market price fact
# MAGIC Raw-price returns; not adjusted for corporate actions.

# COMMAND ----------
price_window = Window.partitionBy("symbol", "exchange").orderBy("date")
last_20 = price_window.rowsBetween(-19, 0)
last_60 = price_window.rowsBetween(-59, 0)

gold_market = (df_prices.drop("_ingested_at", "_processed_at")
    .withColumn("close_21_ago", F.lag("close", 21).over(price_window))
    .withColumn("daily_return_pct", F.when(F.col("prev_close") > 0,
        (F.col("close") / F.col("prev_close") - 1) * 100))
    .withColumn("return_21_sessions_raw_pct", F.when(F.col("close_21_ago") > 0,
        (F.col("close") / F.col("close_21_ago") - 1) * 100))
    .withColumn("avg_volume_20d", F.when(F.count("volume").over(last_20) == 20, F.avg("volume").over(last_20)))
    .withColumn("avg_volume_60d", F.when(F.count("volume").over(last_60) == 60, F.avg("volume").over(last_60)))
    .withColumn("avg_turnover_20d", F.when(F.count("turnover").over(last_20) == 20, F.avg("turnover").over(last_20)))
    .drop("close_21_ago")
    .join(gold_instruments.select("symbol", "instrument_id", "name", "sector"), "symbol", "left")
    .join(gold_dates.select("date", "date_id"), "date", "left"))
gold_market = save_gold(gold_market, "gold_fact_market_prices")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 5. Instrument summary
# MAGIC One row per instrument; price coverage can be missing.

# COMMAND ----------
# min_by/max_by select the value associated with the first/last trading date.
price_summary = gold_market.groupBy("symbol").agg(
    F.min("date").alias("history_start_date"), F.max("date").alias("history_end_date"),
    F.count("*").alias("trading_sessions"), F.max("high").alias("period_high"),
    F.min("low").alias("period_low"), F.avg("volume").alias("avg_daily_volume"),
    F.avg("turnover").alias("avg_daily_turnover"), F.sum("turnover").alias("total_turnover"),
    F.min_by("close", "date").alias("first_close"),
    F.max("date").alias("latest_history_date"), F.max_by("close", "date").alias("latest_history_close"),
    F.max_by("daily_return_pct", "date").alias("latest_daily_return_pct"),
    F.max_by("return_21_sessions_raw_pct", "date").alias("latest_21_session_raw_return_pct"),
    F.max_by("volume", "date").alias("latest_history_volume"),
    F.max_by("turnover", "date").alias("latest_history_turnover"))

gold_instrument_summary = (gold_instruments.join(price_summary, "symbol", "left")
    .fillna(0, subset=["trading_sessions"])
    .withColumn("return_since_start_raw_pct", F.when(F.col("first_close") > 0,
        (F.col("latest_history_close") / F.col("first_close") - 1) * 100))
    .drop("first_close"))
gold_instrument_summary = save_gold(gold_instrument_summary, "gold_instrument_summary")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 6. Order fact
# MAGIC Latest order state. Executed orders use updated_at as a fill-time proxy.

# COMMAND ----------
# Tradium reserves cash for BUY orders and MIS entries; only CNC BUY exits reserve cash.
blocks_cash = F.when(F.col("is_exit"), (F.col("side") == "BUY") & (F.col("product") == "CNC")) \
    .otherwise((F.col("side") == "BUY") | (F.col("product") == "MIS"))

gold_orders = (df_orders.drop("version", "_ingested_at", "_processed_at")
    .withColumnRenamed("id", "order_id")
    .withColumn("order_date", F.to_date("created_at"))
    .withColumn("date_id", F.date_format("order_date", "yyyyMMdd").cast("int"))
    .withColumn("execution_date", F.when(F.col("status") == "EXECUTED", F.to_date("updated_at")))
    .withColumn("execution_date_id", F.date_format("execution_date", "yyyyMMdd").cast("int"))
    .withColumn("executed_notional", F.when(F.col("status") == "EXECUTED",
        F.col("filled") * F.col("price")).otherwise(0).cast("decimal(24,4)"))
    .withColumn("blocked_order_funds", F.when((F.col("status") == "OPEN") & blocks_cash,
        F.round((F.col("qty") - F.col("filled")) * F.col("price"), 2)).otherwise(0).cast("decimal(28,2)"))
    .withColumn("fill_rate_pct", F.col("filled") / F.col("qty") * 100)
    .join(gold_instruments.select("symbol", "instrument_id", "sector"), "symbol", "left"))
gold_orders = save_gold(gold_orders, "gold_fact_orders")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 7. Transaction fact
# MAGIC Only completed transactions contribute to cash flows and realized P&L.

# COMMAND ----------
gold_transactions = (df_transactions.drop("version", "_ingested_at", "_processed_at")
    .withColumnRenamed("id", "transaction_id")
    .withColumn("transaction_date", F.to_date("created_at"))
    .withColumn("date_id", F.date_format("transaction_date", "yyyyMMdd").cast("int"))
    .withColumn("completed_amount", F.when(F.col("status") == "COMPLETED", F.col("amount")))
    .withColumn("deposit_amount", F.when(F.col("kind") == "DEPOSIT", F.col("completed_amount")))
    .withColumn("withdrawal_amount", F.when(F.col("kind") == "WITHDRAWAL", -F.col("completed_amount")))
    .withColumn("realized_settlement_pnl", F.when(F.col("kind") == "SETTLEMENT", F.col("completed_amount")))
    .withColumn("fees_charged", F.when(F.col("kind") == "FEE", -F.col("completed_amount"))))
gold_transactions = save_gold(gold_transactions, "gold_fact_transactions")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 8. Portfolio snapshot fact
# MAGIC Holdings plus marked MIS value, excluding available cash. Value changes are not investment returns.

# COMMAND ----------
snapshot_window = Window.partitionBy("user_id").orderBy("snapshot_date")
if "unpriced_count" in df_snapshots.columns:
    df_snapshots = df_snapshots.withColumn("unpriced_count", F.col("unpriced_count").cast("int"))
else:
    df_snapshots = df_snapshots.withColumn("unpriced_count", F.lit(None).cast("int"))
gold_snapshots = (df_snapshots.drop("created_at", "updated_at", "version", "_ingested_at", "_processed_at")
    .withColumnRenamed("id", "snapshot_id")
    .withColumnRenamed("value", "holdings_value")
    .withColumn("date_id", F.date_format("snapshot_date", "yyyyMMdd").cast("int"))
    .withColumn("portfolio_value", F.when(F.col("unpriced_count").isNull() | (F.col("unpriced_count") == 0),
        F.col("holdings_value") + F.col("mis_value")))
    .withColumn("total_invested", F.col("invested") + F.col("mis_invested"))
    .withColumn("snapshot_unrealized_pnl", F.when(F.col("unpriced_count") == 0,
        F.col("portfolio_value") - F.col("total_invested")))
    .withColumn("previous_value", F.lag("portfolio_value").over(snapshot_window))
    .withColumn("previous_date", F.lag("snapshot_date").over(snapshot_window))
    .withColumn("daily_value_change", F.when(F.datediff("snapshot_date", "previous_date") == 1,
        F.col("portfolio_value") - F.col("previous_value")))
    .withColumn("daily_value_change_pct", F.when(
        (F.datediff("snapshot_date", "previous_date") == 1) & (F.col("previous_value") > 0),
        F.col("daily_value_change") / F.col("previous_value") * 100))
    .drop("previous_value", "previous_date"))
gold_snapshots = save_gold(gold_snapshots, "gold_fact_portfolio_snapshots")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 9. Current exposure fact
# MAGIC Holdings and positions share a common layout. Short P&L has the opposite sign to long P&L.

# COMMAND ----------
holdings = df_holdings.select(F.col("id").alias("source_record_id"), "user_id", "symbol", "exchange",
    F.lit("HOLDING").alias("exposure_type"), F.lit("LONG").alias("side"), F.lit("CNC").alias("product"),
    F.col("qty").alias("quantity"), F.col("avg_price").alias("entry_price"), "updated_at")
positions = df_positions.select(F.col("id").alias("source_record_id"), "user_id", "symbol", "exchange",
    F.lit("POSITION").alias("exposure_type"), "side", "product",
    F.col("qty").alias("quantity"), F.col("entry").alias("entry_price"), "updated_at")

price_lookup = gold_instruments.select("symbol", "instrument_id", "name", "sector",
    F.col("latest_quote_price").alias("current_price"), "quote_updated_at", "quote_source_time")
direction = F.when(F.col("side") == "SHORT", -1).otherwise(1)

gold_exposure = (holdings.unionByName(positions).join(price_lookup, "symbol", "left")
    .withColumn("entry_value", (F.col("quantity") * F.col("entry_price")).cast("decimal(28,6)"))
    .withColumn("gross_market_value", (F.col("quantity") * F.col("current_price")).cast("decimal(24,4)"))
    .withColumn("unrealized_pnl", ((F.col("current_price") - F.col("entry_price")) *
        F.col("quantity") * direction).cast("decimal(28,6)"))
    .withColumn("signed_market_exposure", F.col("gross_market_value") * direction)
    .withColumn("marked_position_value", F.col("entry_value") + F.col("unrealized_pnl"))
    .withColumn("is_priced", F.col("current_price").isNotNull()))
gold_exposure = save_gold(gold_exposure, "gold_fact_current_exposure")

# COMMAND ----------
# MAGIC %md
# MAGIC ## 10. User trading summary
# MAGIC Aggregate each fact first, then join one row per user to avoid multiplying money values.

# COMMAND ----------
order_summary = gold_orders.groupBy("user_id").agg(
    F.count("*").alias("total_orders"),
    F.count(F.when(F.col("status") == "EXECUTED", 1)).alias("executed_orders"),
    F.count(F.when(F.col("status") == "OPEN", 1)).alias("open_orders"),
    F.count(F.when(F.col("status") == "CANCELLED", 1)).alias("cancelled_orders"),
    F.count(F.when(F.col("status") == "REJECTED", 1)).alias("rejected_orders"),
    F.sum("qty").alias("requested_quantity"), F.sum("filled").alias("filled_quantity"),
    F.sum("executed_notional").cast("decimal(28,4)").alias("executed_notional"),
    F.sum("blocked_order_funds").cast("decimal(28,2)").alias("blocked_order_funds"),
    F.min("order_date").alias("first_order_date"), F.max("order_date").alias("last_order_date"),
    F.max("execution_date").alias("last_execution_date"))

transaction_summary = gold_transactions.groupBy("user_id").agg(
    F.count("*").alias("transaction_count"),
    F.count(F.when(F.col("status") == "COMPLETED", 1)).alias("completed_transactions"),
    F.count(F.when(F.col("status") == "PROCESSING", 1)).alias("processing_transactions"),
    F.sum("deposit_amount").cast("decimal(28,2)").alias("deposit_amount"),
    (-F.sum("withdrawal_amount")).cast("decimal(28,2)").alias("withdrawal_amount_signed"),
    F.sum("realized_settlement_pnl").cast("decimal(28,2)").alias("realized_settlement_pnl"),
    (-F.sum("fees_charged")).cast("decimal(28,2)").alias("fees_amount_signed"))

funds = df_funds.select("user_id", F.col("available").alias("current_available_cash"),
                       F.col("updated_at").alias("funds_updated_at"))
latest_snapshots = gold_snapshots.groupBy("user_id").agg(
    F.max("snapshot_date").alias("latest_snapshot_date"),
    F.max_by("portfolio_value", "snapshot_date").alias("latest_portfolio_value"),
    F.max_by("total_invested", "snapshot_date").alias("latest_total_invested"))
watchlists = df_watchlists.groupBy("user_id").agg(F.countDistinct("symbol").alias("watched_instruments"))
exposure_summary = gold_exposure.groupBy("user_id").agg(
    F.count("*").alias("exposure_records"),
    F.count(F.when(F.col("is_priced"), 1)).alias("priced_exposure_records"),
    F.sum("entry_value").cast("decimal(28,6)").alias("current_entry_value"),
    F.sum("gross_market_value").cast("decimal(28,4)").alias("current_gross_exposure"),
    F.sum("unrealized_pnl").cast("decimal(28,6)").alias("current_unrealized_pnl"),
    F.sum(F.when(F.col("product") == "MIS", F.col("entry_value")).otherwise(0))
        .cast("decimal(28,6)").alias("mis_invested_current"))

# COMMAND ----------
# Only activity totals become zero; missing prices, funds and dates stay null.
zero_columns = ["total_orders", "executed_orders", "open_orders", "cancelled_orders", "rejected_orders",
    "requested_quantity", "filled_quantity", "executed_notional", "blocked_order_funds",
    "transaction_count", "completed_transactions", "processing_transactions", "deposit_amount",
    "withdrawal_amount_signed", "realized_settlement_pnl", "fees_amount_signed", "watched_instruments",
    "exposure_records", "priced_exposure_records", "current_entry_value", "mis_invested_current"]

gold_user_summary = (gold_users.join(funds, "user_id", "left")
    .join(order_summary, "user_id", "left")
    .join(transaction_summary, "user_id", "left")
    .join(latest_snapshots, "user_id", "left")
    .join(watchlists, "user_id", "left")
    .join(exposure_summary, "user_id", "left")
    .fillna(0, subset=zero_columns)
    .withColumn("has_funds_record", F.col("current_available_cash").isNotNull())
    .withColumn("execution_rate_pct", F.when(F.col("total_orders") > 0, F.col("executed_orders") / F.col("total_orders") * 100))
    .withColumn("fill_rate_pct", F.when(F.col("requested_quantity") > 0, F.col("filled_quantity") / F.col("requested_quantity") * 100))
    .withColumn("net_deposits", F.col("deposit_amount") + F.col("withdrawal_amount_signed"))
    .withColumn("blocked_and_mis_capital", F.col("blocked_order_funds") + F.col("mis_invested_current"))
    .withColumn("has_traded", F.col("executed_orders") > 0)
    .withColumn("has_placed_orders", F.col("total_orders") > 0)
    .withColumn("unpriced_exposure_records", F.col("exposure_records") - F.col("priced_exposure_records"))
    .withColumn("current_gross_exposure", F.when(F.col("exposure_records") == 0, 0)
        .when(F.col("unpriced_exposure_records") == 0, F.col("current_gross_exposure")))
    .withColumn("current_unrealized_pnl", F.when(F.col("exposure_records") == 0, 0)
        .when(F.col("unpriced_exposure_records") == 0, F.col("current_unrealized_pnl"))))
gold_user_summary = save_gold(gold_user_summary, "gold_user_trading_summary")

# COMMAND ----------
# MAGIC %md
# MAGIC ## Sanity checks
# MAGIC Check that joins did not add or lose rows.

# COMMAND ----------
for name, df, expected, keys in [
    ("users", gold_users, df_users.count(), ["user_id"]),
    ("instruments", gold_instruments, df_instruments.count(), ["instrument_id"]),
    ("date", gold_dates, (end_date - start_date).days + 1, ["date_id"]),
    ("market", gold_market, df_prices.count(), ["symbol", "exchange", "date"]),
    ("instrument_summary", gold_instrument_summary, df_instruments.count(), ["instrument_id"]),
    ("orders", gold_orders, df_orders.count(), ["order_id"]),
    ("transactions", gold_transactions, df_transactions.count(), ["transaction_id"]),
    ("snapshots", gold_snapshots, df_snapshots.count(), ["user_id", "snapshot_date"]),
    ("exposure", gold_exposure, df_holdings.count() + df_positions.count(), ["exposure_type", "source_record_id"]),
    ("user_summary", gold_user_summary, df_users.count(), ["user_id"])]:
    rows, unique_keys = df.agg(F.count("*"), F.countDistinct(*keys)).first()
    assert rows == unique_keys == expected, f"{name}: unexpected row count or duplicate keys"
    print(name, rows)

# COMMAND ----------
# MAGIC %md
# MAGIC ## Verify platform totals

# COMMAND ----------
gold_orders.groupBy("status").agg(F.count("*").alias("orders"), F.sum("executed_notional").alias("notional")).show()
gold_user_summary.agg(F.count("*").alias("users"),
    F.sum(F.col("has_placed_orders").cast("int")).alias("users_with_orders"),
    F.sum("current_available_cash").alias("available_cash"),
    F.sum("blocked_order_funds").alias("blocked_order_funds"),
    F.sum("realized_settlement_pnl").alias("realized_settlement_pnl")).show(truncate=False)
latest_date = gold_snapshots.agg(F.max("snapshot_date")).first()[0]
gold_snapshots.filter(F.col("snapshot_date") == latest_date).agg(
    F.countDistinct("user_id").alias("snapshot_users"),
    F.sum("portfolio_value").alias("portfolio_value_excluding_cash"),
    F.sum("total_invested").alias("total_invested")).show(truncate=False)

# COMMAND ----------
display(gold_user_summary.limit(5))
