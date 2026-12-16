-- Lets a document be an estimate instead of an invoice.
-- Estimates and invoices share one number sequence.
ALTER TABLE invoices
  ADD COLUMN doc_type ENUM('invoice','estimate') NOT NULL DEFAULT 'invoice' AFTER invoice_number;
