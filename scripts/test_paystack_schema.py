"""Run the production migrations against SQLite and verify payment constraints."""
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")

for migration in (
    "0001_cloudflare_multitenancy.sql",
    "0002_seed_platform_organization.sql",
    "0003_paystack_invoices.sql",
):
    db.executescript((root / "migrations" / migration).read_text(encoding="utf-8"))

objects = {
    row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'index')"
    )
}
required = {
    "invoices",
    "payment_attempts",
    "idx_invoices_tenant_user",
    "idx_invoices_organization",
    "idx_payment_attempts_invoice_status",
    "idx_payment_attempts_one_pending_per_invoice",
}
assert required <= objects, f"Missing migrated objects: {required - objects}"

db.execute(
    "INSERT INTO tenants (tenant_id, tenant_type, name, status, created_at) VALUES (?, 'customer', ?, 'active', ?)",
    ("test-customer", "Test Customer", "2026-12-16T00:00:00Z"),
)
db.execute(
    "INSERT INTO users (user_id, firebase_uid, email, created_at) VALUES (?, ?, ?, ?)",
    ("test-user", "test-firebase-uid", "test@example.invalid", "2026-12-16T00:00:00Z"),
)
db.execute(
    """INSERT INTO quotes
       (quote_ref, tenant_id, organization_id, user_id, purchaser_name, project_scope,
        hardware_subtotal_kes, labour_kes, vat_kes, grand_total_kes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Accepted', ?)""",
    ("test-quote", "test-customer", "hynova-platform", "test-user", "Test Customer",
     "Readiness fixture", 800, 100, 144, 1044, "2026-12-16T00:00:00Z"),
)
db.execute(
    """INSERT INTO invoices
       (invoice_id, invoice_number, tenant_id, organization_id, user_id, quote_ref,
        amount_kes, deposit_amount_kes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
    ("test-invoice", "TEST-INV-1", "test-customer", "hynova-platform", "test-user",
     "test-quote", 1044, 400, "2026-12-16T00:00:00Z"),
)

def insert_attempt(payment_id: str, reference: str) -> None:
    db.execute(
        """INSERT INTO payment_attempts
           (payment_id, invoice_id, tenant_id, user_id, reference, amount_kes,
            payment_type, status, created_at, updated_at)
           VALUES (?, 'test-invoice', 'test-customer', 'test-user', ?, 400,
                   'deposit', 'pending', '2026-12-16T00:00:00Z', '2026-12-16T00:00:00Z')""",
        (payment_id, reference),
    )

insert_attempt("attempt-1", "HYNTEST1")
try:
    insert_attempt("attempt-duplicate", "HYNTEST2")
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Second pending attempt for an invoice was not rejected")

db.execute("UPDATE payment_attempts SET status = 'failed' WHERE payment_id = 'attempt-1'")
insert_attempt("attempt-2", "HYNTEST3")
assert db.execute(
    "SELECT COUNT(*) FROM payment_attempts WHERE invoice_id = 'test-invoice' AND status = 'pending'"
).fetchone()[0] == 1
print("Paystack migration and partial unique index checks passed.")
