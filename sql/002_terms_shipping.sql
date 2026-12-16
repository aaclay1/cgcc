-- Adds the invoice fields the app uses that 001 doesn't have:
-- payment terms and the Ship To / Ship via block.
-- Safe to run once after 001 (or after the SQL you already ran).

ALTER TABLE invoices
  ADD COLUMN terms VARCHAR(50) NULL AFTER due_date,
  ADD COLUMN ship_same TINYINT(1) NOT NULL DEFAULT 1 AFTER notes,
  ADD COLUMN ship_name VARCHAR(200) NULL AFTER ship_same,
  ADD COLUMN ship_address TEXT NULL AFTER ship_name,
  ADD COLUMN ship_via VARCHAR(100) NULL AFTER ship_address;

CREATE INDEX ix_customers_name ON customers (name);
