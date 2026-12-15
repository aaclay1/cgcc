# Cougar Guy Customs – Invoice Generator

A small, static invoice generator for **Cougar Guy Customs** (Anthony Augustine), served at
`cgcc.claysites.com` on Hostinger.

It is plain HTML, CSS and JavaScript: no build step, no server code and no database.

## Features
- Invoice laid out as the form itself: type straight onto the page.
- Line items with SKU, description, qty, unit price and extended amount.
- Total qty, subtotal, tax %, shipping and total due.
- Terms (Due on receipt, Net 15/30, Prepaid) set the due date automatically.
- Customer PO # field, for jobs that come in on a purchase order.
- Saved customers and saved invoices, with auto-incrementing invoice numbers.
- **Print / Save PDF** produces a one-page Letter invoice (toolbar and empty fields are hidden).
- Export / import a JSON backup of invoices, customers and business info.

## Where the data lives
Everything is stored in the browser's `localStorage`, so invoices only exist on the
computer and browser they were made in. Use **Saved invoices → Export backup** regularly.
A shared online store (PHP + MySQL on Hostinger, or a .NET API) is the next step if
invoices need to be reached from more than one device.

## Files
```
index.html        page
css/invoice.css   screen + print styles
js/invoice.js     app logic
assets/logo.png   logo
```

## Deploying to Hostinger
1. In hPanel, create the subdomain `cgcc` under `claysites.com`
   (Domains → Subdomains). Hostinger creates a folder such as `public_html/cgcc`.
2. Upload the contents of this repo (not the folder itself) into that folder with the
   File Manager or FTP, or connect the repo under Advanced → Git.
3. Turn on SSL for the subdomain.

Note: the app has no login, so anyone who finds the URL can open it. Data still stays in
each visitor's own browser, but password-protect the folder in hPanel if that matters.
