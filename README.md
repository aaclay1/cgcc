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
- An **Estimate** checkbox in the top bar. When checked, the title reads "Estimate Only", the
  terms and due date are hidden, and the total reads "Estimate Total". Invoices and
  estimates share one number sequence.
- **Email PDF** saves the document, builds the PDF in the browser and emails it to the
  customer as an attachment. It can BCC a copy to the business email. A draft is marked as
  sent once it's emailed.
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
api/mail.php             sends the PDF by SMTP
api/vendor/PHPMailer/    PHPMailer 7.2.0 (LGPL-2.1), used by mail.php
js/vendor/               html2pdf.js 0.14.0 (MIT), loaded only when emailing
api/config.sample.php    copy to api/config.php on the server (config.php is git-ignored)
sql/001_schema.sql       tables: customers, invoices, invoice_items, settings
sql/002_terms_shipping.sql  adds terms + ship-to columns to invoices
sql/003_estimates.sql    adds the invoice/estimate type
sql/schema_fresh_install.sql  001 + 002 + 003 in one script, for an empty database
```

## Setting it up on Hostinger
1. **Database.** In hPanel → Databases → MySQL Databases, create a database and user.
   Note the database name, user name and password.
2. **Tables.** Open phpMyAdmin for that database. In the SQL tab, run
   `sql/schema_fresh_install.sql` on an empty database. If you already ran the first SQL
   from the chat, run `sql/002_terms_shipping.sql` and then `sql/003_estimates.sql` instead.
3. **Subdomain.** In Domains → Subdomains, create `cgcc` under `claysites.com`. Upload this
   repo's files into its folder (for example `public_html/cgcc`), or connect the repo under
   Advanced → Git.
4. **Config.** In File Manager, copy `api/config.sample.php` to `api/config.php`. Fill in the
   database details and an `app_password`. That password is what you type to sign in.
5. **Email.** Fill in the `smtp` block in `api/config.php`. With the Gmail address:
   turn on 2-Step Verification for that Google account, create an App Password at
   https://myaccount.google.com/apppasswords, and paste it in as `pass`. The normal
   Gmail password won't work. Gmail allows about 500 emails a day.
   To use a Hostinger mailbox instead, set host `smtp.hostinger.com`, port 465,
   secure `ssl`, and that mailbox's address and password. Replies still go to the
   Business info email.
6. **PHP version.** Use PHP 8.1 or newer (hPanel → Advanced → PHP Configuration).
7. **SSL.** Turn on SSL for the subdomain, so the password and data travel encrypted.

`api/.htaccess` stops the web from opening `config.php`, `lib.php` and `mail.php` directly, and
`api/vendor/.htaccess` blocks the vendored library.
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
