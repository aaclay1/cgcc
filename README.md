# Cougar Guy Customs – Invoice Generator

Invoice app for **Cougar Guy Customs** (Anthony Augustine), served at `cgcc.claysites.com`
on Hostinger. The front end is plain HTML/CSS/JS. Customers, invoices and business info are
stored in MySQL through a small PHP API. There's no build step.

## Features
- You type straight onto the invoice. Line items have SKU, description, qty, unit price and
  extended amount.
- Totals: total qty, subtotal, tax %, shipping and total due. Terms (Due on receipt, Net 15/30,
  Prepaid) set the due date.
- Customer PO #, Ship To / Ship via, and status (draft, sent, paid, void).
- Saved customers and saved invoices in MySQL, searchable, with Open, Copy and Delete.
  Invoice numbers count up automatically.
- **Print / Save PDF** gives a one-page Letter invoice.
- A password sign-in protects the app and the API.
- **Export backup** downloads everything as JSON. **Import backup** loads that file back,
  or a backup made by the first version of the app.
- If a browser still has invoices saved by the first version (stored in that browser only),
  the app offers to import them into the database.

## Files
```
index.html               page
css/invoice.css          screen + print styles
js/invoice.js            app logic
assets/logo.png          logo
api/index.php            JSON API (sign-in, customers, invoices, settings, import/export)
api/lib.php              database code (PDO, prepared statements)
api/config.sample.php    copy to api/config.php on the server (config.php is git-ignored)
sql/001_schema.sql       tables: customers, invoices, invoice_items, settings
sql/002_terms_shipping.sql  adds terms + ship-to columns to invoices
```

## Setting it up on Hostinger
1. **Database.** In hPanel → Databases → MySQL Databases, create a database and user.
   Note the database name, user name and password.
2. **Tables.** Open phpMyAdmin for that database. In the SQL tab, run
   `sql/001_schema.sql`, then `sql/002_terms_shipping.sql`.
   If you already ran the SQL from the chat, run only `002`.
3. **Subdomain.** In Domains → Subdomains, create `cgcc` under `claysites.com`. Upload this
   repo's files into its folder (for example `public_html/cgcc`), or connect the repo under
   Advanced → Git.
4. **Config.** In File Manager, copy `api/config.sample.php` to `api/config.php`. Fill in the
   database details and an `app_password`. That password is what you type to sign in.
5. **PHP version.** Use PHP 8.1 or newer (hPanel → Advanced → PHP Configuration).
6. **SSL.** Turn on SSL for the subdomain, so the password and data travel encrypted.

`api/.htaccess` stops the web from opening `config.php` and `lib.php` directly.
`sql/.htaccess` does the same for the SQL files.

## Notes
- The server always works out line totals, tax and the invoice total, so the stored
  numbers add up.
- Each invoice points to a customer record. Saving an invoice updates that customer's
  details, matching by the customer picked or by exact name. Older invoices then also show
  the customer's current address.
- The invoice on screen is kept as a draft in the browser until you press **Save**.

## Local testing
```
php -S 127.0.0.1:8088          # from the repo root, with api/config.php pointing at a local MySQL/MariaDB
```
