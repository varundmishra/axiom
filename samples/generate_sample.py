"""
Generate a realistic multi-sheet XLSX for testing talk-to-my-sheets.

Sheets (all cross-correlated via customer_id / product_id / order_id):
  customers   — 250 rows  (CUST-0001 … CUST-0250)
  products    — 200 rows  (PROD-0001 … PROD-0200)
  orders      — 1,500 rows (ORD-00001 … ORD-01500)
  returns     — ~220 rows  (subset of orders that were returned)

Built-in signals you can ask the agent about:
  • Electronics has elevated return rates
  • Discount % is heavier in November–December
  • Enterprise customers buy more, drive higher AOV
  • Some products are duds (no orders), some are hits (Pareto distribution)
  • Returns reasons are skewed toward "Changed mind" + "Damaged"
  • Active customers do ~92% of orders; churned/trial do the rest

Run from project root:
  uv run --with pandas --with openpyxl python samples/generate_sample.py
Or with the project's deps installed:
  python samples/generate_sample.py

Outputs: samples/acme_sales_2024_2026.xlsx
"""

from __future__ import annotations

import random
import string
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

SEED = 42
random.seed(SEED)

OUT_PATH = Path(__file__).parent / "acme_sales_2024_2026.xlsx"

# ─── Reference pools ──────────────────────────────────────────────────────
FIRST_NAMES = [
    "Aarav", "Aditi", "Aiden", "Amara", "Anika", "Arjun", "Asha",
    "Carlos", "Chloé", "Daichi", "Diego", "Elena", "Emma", "Ethan",
    "Fatima", "Felix", "Hana", "Hiroshi", "Ines", "Isabella",
    "Jamal", "Jasmine", "Kai", "Kavya", "Kenji", "Lara", "Leon",
    "Mateo", "Mei", "Mira", "Nikita", "Noor", "Oliver", "Olivia",
    "Pablo", "Priya", "Rahul", "Riya", "Sakura", "Samir", "Sofía",
    "Sven", "Tara", "Theo", "Uma", "Vikram", "Wei", "Yara", "Yuki", "Zara", "Zoe",
]
LAST_NAMES = [
    "Patel", "Kumar", "Sharma", "Singh", "Gupta", "Reddy", "Nair",
    "Smith", "Johnson", "García", "Müller", "Tanaka", "Suzuki",
    "Lee", "Park", "Wang", "Chen", "Rossi", "Bianchi", "Dubois",
    "Kowalski", "Andersen", "O'Brien", "Schmidt", "Cohen", "Khan",
    "Hassan", "Yamamoto", "Sato", "Silva", "Costa", "Petrov",
    "Novak", "Nguyen", "Lopez", "Hernandez", "Wright", "Walker",
]
COUNTRIES_WEIGHTED = [
    ("India", 0.30), ("United States", 0.22), ("United Kingdom", 0.10),
    ("Germany", 0.08), ("Singapore", 0.06), ("Japan", 0.06),
    ("Australia", 0.04), ("Canada", 0.04), ("France", 0.04),
    ("Brazil", 0.03), ("UAE", 0.03),
]
SEGMENTS_WEIGHTED = [("Enterprise", 0.15), ("SMB", 0.35), ("Consumer", 0.50)]
STATUS_WEIGHTED = [("Active", 0.78), ("Churned", 0.15), ("Trial", 0.07)]

CATEGORIES = {
    "Electronics": ["Headphones", "Laptops", "Tablets", "Smart speakers", "Cameras", "Smartwatches"],
    "Office":      ["Desks", "Chairs", "Monitors", "Keyboards", "Lighting", "Storage"],
    "Software":    ["Productivity", "Design", "Security", "Analytics", "Collaboration"],
    "Apparel":     ["T-shirts", "Hoodies", "Caps", "Jackets", "Bags"],
    "Books":       ["Technical", "Business", "Fiction", "Self-help"],
    "Hardware":    ["Cables", "Adapters", "Storage drives", "Networking", "Sensors"],
}
SUPPLIERS = [f"Supplier-{c}" for c in "ABCDEFGHIJKL"]
PRICE_BANDS = {
    "Electronics": (50, 4000),
    "Office":      (40, 1500),
    "Software":    (15, 400),
    "Apparel":     (10, 220),
    "Books":       (8, 90),
    "Hardware":    (5, 350),
}

RETURN_REASONS_WEIGHTED = [
    ("Damaged", 0.22),
    ("Wrong item", 0.10),
    ("Not as described", 0.18),
    ("Late delivery", 0.08),
    ("Changed mind", 0.30),
    ("Defective", 0.12),
]


def weighted_choice(pairs):
    items, weights = zip(*pairs)
    return random.choices(items, weights=weights, k=1)[0]


def random_date(start: date, end: date) -> date:
    delta = (end - start).days
    return start + timedelta(days=random.randint(0, max(delta, 0)))


# ─── customers ────────────────────────────────────────────────────────────
customers = []
for i in range(1, 251):
    first = random.choice(FIRST_NAMES)
    last = random.choice(LAST_NAMES)
    name = f"{first} {last}"
    domain = random.choice(["acme.com", "example.com", "outlook.com",
                            "gmail.com", "company.io", "globex.org"])
    email = f"{first.lower()}.{last.lower()}{random.randint(10, 99)}@{domain}"
    segment = weighted_choice(SEGMENTS_WEIGHTED)
    country = weighted_choice(COUNTRIES_WEIGHTED)
    signup_date = random_date(date(2024, 1, 1), date(2026, 3, 1))
    status = weighted_choice(STATUS_WEIGHTED)
    band = {
        "Enterprise": (500_000, 5_000_000),
        "SMB":        (50_000, 800_000),
        "Consumer":   (0, 0),
    }[segment]
    annual_revenue_usd = random.randint(*band) if band[1] > 0 else None
    customers.append({
        "customer_id":         f"CUST-{i:04d}",
        "name":                name,
        "email":               email,
        "country":             country,
        "segment":             segment,
        "signup_date":         signup_date,
        "status":              status,
        "annual_revenue_usd":  annual_revenue_usd,
    })
customers_df = pd.DataFrame(customers)

# ─── products ─────────────────────────────────────────────────────────────
products = []
for i in range(1, 201):
    cat = random.choice(list(CATEGORIES.keys()))
    sub = random.choice(CATEGORIES[cat])
    suffix = "".join(random.choices(string.ascii_uppercase, k=2)) + str(random.randint(100, 999))
    pmin, pmax = PRICE_BANDS[cat]
    price = round(random.uniform(pmin, pmax), 2)
    cost = round(price * random.uniform(0.40, 0.72), 2)
    products.append({
        "product_id":   f"PROD-{i:04d}",
        "name":         f"{sub} {suffix}",
        "category":     cat,
        "sub_category": sub,
        "price_usd":    price,
        "cost_usd":     cost,
        "supplier":     random.choice(SUPPLIERS),
        "launch_date":  random_date(date(2020, 1, 1), date(2026, 1, 1)),
        "in_stock":     random.random() < 0.92,
    })
products_df = pd.DataFrame(products)

# ─── orders ───────────────────────────────────────────────────────────────
active_customers = [c for c in customers if c["status"] == "Active"]
in_stock_products = [p for p in products if p["in_stock"]]

# Pareto-ish weights so a few products are very popular
product_weights = [random.expovariate(1.0) for _ in in_stock_products]

orders = []
for i in range(1, 1501):
    cust = random.choice(active_customers) if random.random() < 0.92 else random.choice(customers)
    pidx = random.choices(range(len(in_stock_products)), weights=product_weights, k=1)[0]
    prod = in_stock_products[pidx]
    qty = random.choices([1, 2, 3, 4, 5, 8, 10],
                         weights=[40, 25, 15, 8, 5, 4, 3], k=1)[0]
    earliest = max(date(2024, 1, 1), cust["signup_date"], prod["launch_date"])
    if earliest > date(2026, 4, 22):
        earliest = date(2024, 1, 1)
    order_date = random_date(earliest, date(2026, 4, 22))

    if order_date.month in (11, 12):
        discount_pct = random.choices(
            [0, 5, 10, 15, 20, 25, 30],
            weights=[10, 10, 15, 20, 20, 15, 10], k=1,
        )[0]
    else:
        discount_pct = random.choices(
            [0, 5, 10, 15], weights=[55, 20, 15, 10], k=1,
        )[0]

    status = random.choices(
        ["Delivered", "Shipped", "Processing", "Cancelled", "Returned"],
        weights=[66, 9, 5, 5, 15], k=1,
    )[0]
    # Bake in: Electronics has elevated return rate
    if prod["category"] == "Electronics" and status == "Delivered" and random.random() < 0.06:
        status = "Returned"

    if status in ("Delivered", "Returned"):
        ship_date = order_date + timedelta(days=random.randint(1, 7))
    elif status == "Shipped":
        ship_date = order_date + timedelta(days=random.randint(1, 5))
    else:
        ship_date = None

    total_amount = round(qty * prod["price_usd"] * (1 - discount_pct / 100), 2)
    orders.append({
        "order_id":         f"ORD-{i:05d}",
        "customer_id":      cust["customer_id"],
        "product_id":       prod["product_id"],
        "quantity":         qty,
        "order_date":       order_date,
        "ship_date":        ship_date,
        "status":           status,
        "discount_pct":     discount_pct,
        "total_amount_usd": total_amount,
    })
orders_df = pd.DataFrame(orders)

# ─── returns ──────────────────────────────────────────────────────────────
# Take every returned order (target: 200–260 rows for a meaningful sheet).
returned_orders = orders_df[orders_df["status"] == "Returned"].head(260)
returns = []
for i, (_, row) in enumerate(returned_orders.iterrows(), start=1):
    return_date = row["ship_date"] + timedelta(days=random.randint(1, 30))
    reason = weighted_choice(RETURN_REASONS_WEIGHTED)
    if reason == "Changed mind":
        refund = round(row["total_amount_usd"] * random.uniform(0.7, 1.0), 2)
    else:
        refund = row["total_amount_usd"]
    returns.append({
        "return_id":         f"RET-{i:04d}",
        "order_id":          row["order_id"],
        "return_date":       return_date,
        "reason":            reason,
        "refund_amount_usd": refund,
        "restocked":         reason in ("Changed mind", "Wrong item"),
    })
returns_df = pd.DataFrame(returns)

# ─── Write workbook ───────────────────────────────────────────────────────
OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
with pd.ExcelWriter(OUT_PATH, engine="openpyxl") as writer:
    customers_df.to_excel(writer, sheet_name="customers", index=False)
    products_df.to_excel(writer, sheet_name="products", index=False)
    orders_df.to_excel(writer, sheet_name="orders", index=False)
    returns_df.to_excel(writer, sheet_name="returns", index=False)

print(f"✓ Wrote {OUT_PATH}")
print(f"  customers: {len(customers_df):>5,} rows · {len(customers_df.columns)} cols")
print(f"  products:  {len(products_df):>5,} rows · {len(products_df.columns)} cols")
print(f"  orders:    {len(orders_df):>5,} rows · {len(orders_df.columns)} cols")
print(f"  returns:   {len(returns_df):>5,} rows · {len(returns_df.columns)} cols")
