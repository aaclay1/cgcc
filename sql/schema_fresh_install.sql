-- Cougar Guy Customs invoice database (MySQL / MariaDB): FRESH INSTALL.
-- Same result as running 001, 002 and 003 in order. Run this one file on an
-- empty database. If you already ran 001, run 002 and 003 instead.

CREATE TABLE customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  contact_name VARCHAR(150),
  email VARCHAR(200),
  phone VARCHAR(50),
  address1 VARCHAR(200),
  address2 VARCHAR(200),
  city VARCHAR(100),
  state VARCHAR(50),
  zip VARCHAR(20),
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_customers_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_number INT NOT NULL UNIQUE,
  doc_type ENUM('invoice','estimate') NOT NULL DEFAULT 'invoice',
  customer_id INT NOT NULL,
  po_number VARCHAR(100),
  invoice_date DATE NOT NULL,
  due_date DATE,
  terms VARCHAR(50) NULL,
  status ENUM('draft','sent','paid','void') DEFAULT 'draft',
  tax_rate DECIMAL(6,3) DEFAULT 0,
  shipping DECIMAL(10,2) DEFAULT 0,
  subtotal DECIMAL(10,2) DEFAULT 0,
  tax_amount DECIMAL(10,2) DEFAULT 0,
  total DECIMAL(10,2) DEFAULT 0,
  notes TEXT,
  ship_same TINYINT(1) NOT NULL DEFAULT 1,
  ship_name VARCHAR(200) NULL,
  ship_address TEXT NULL,
  ship_via VARCHAR(100) NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE invoice_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  line_no INT NOT NULL,
  sku VARCHAR(50),
  description VARCHAR(500) NOT NULL,
  quantity DECIMAL(10,2) NOT NULL DEFAULT 1,
  unit_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  line_total DECIMAL(10,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO settings VALUES ('next_invoice_number','1001'), ('default_tax_rate','0');
