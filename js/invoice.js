/* Cougar Guy Customs – invoice generator.
   Customers, invoices and business info live in MySQL behind api/.
   The browser only keeps an unsaved draft of the invoice on screen. */
(function () {
  "use strict";

  const DRAFT_KEY = "cgcc.draft.v2";
  // Where version 1 of the app kept everything (imported once, then left alone).
  const LEGACY = { invoices: "cgcc.invoices", customers: "cgcc.customers", settings: "cgcc.settings", dismissed: "cgcc.legacyImportDismissed" };

  // Business info: field name in the app → key in the settings table.
  const BIZ = {
    name: "business_name", owner: "business_owner", address: "business_address",
    phone: "business_phone", email: "business_email",
    nextNumber: "next_invoice_number", taxRate: "default_tax_rate",
    notes: "default_notes", footer: "footer",
  };
  const DEFAULT_SETTINGS = {
    name: "Cougar Guy Customs",
    owner: "Anthony Augustine",
    address: "613 East 15th St.\nKearney, MO 64060",
    phone: "816-210-4779",
    email: "6t8cougarguy@gmail.com",
    nextNumber: 1001,
    taxRate: 0,
    notes: "Payment due per the terms above. Please make checks payable to Cougar Guy Customs.\nThank you for your business!",
    footer: "Cougar Guy Customs · Mercury Cougar restoration & classic steering column rebuilds",
  };

  const $ = (id) => document.getElementById(id);
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const loadLocal = (k, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; }
  };
  const storeLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let customers = [];
  let currentId = null;          // database id of the invoice on screen, null when new
  let currentCustomerId = null;  // database id of the Bill To customer, when picked or saved

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
  }

  /* ---------- API ---------- */
  let loginWaiters = [];
  async function api(action, body, query = "") {
    const opts = { method: body === undefined ? "GET" : "POST", credentials: "same-origin", headers: {} };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(`api/?action=${encodeURIComponent(action)}${query}`, opts);
    } catch {
      throw new Error("Can't reach the server. Check your connection.");
    }
    let data = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    if (res.status === 401 && action !== "login") {
      await requireLogin();               // sign in, then retry
      return api(action, body, query);
    }
    if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
    return data;
  }

  function requireLogin() {
    return new Promise((resolve) => {
      loginWaiters.push(resolve);
      if (!$("dlgLogin").open) {
        $("loginError").textContent = "";
        $("dlgLogin").showModal();
        $("loginPassword").focus();
      }
    });
  }
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginError").textContent = "";
    try {
      await api("login", { password: $("loginPassword").value });
      $("loginPassword").value = "";
      $("dlgLogin").close();
      const w = loginWaiters; loginWaiters = [];
      w.forEach((r) => r());
    } catch (err) {
      $("loginError").textContent = err.message;
    }
  });
  $("dlgLogin").addEventListener("cancel", (e) => e.preventDefault()); // can't dismiss without signing in

  /* ---------- settings ---------- */
  function settingsFromServer(s) {
    const out = Object.assign({}, DEFAULT_SETTINGS);
    Object.entries(BIZ).forEach(([k, key]) => { if (s[key] !== undefined && s[key] !== null && s[key] !== "") out[k] = s[key]; });
    out.nextNumber = parseInt(out.nextNumber, 10) || DEFAULT_SETTINGS.nextNumber;
    out.taxRate = num(out.taxRate);
    return out;
  }
  function settingsToServer(s) {
    const out = {};
    Object.entries(BIZ).forEach(([k, key]) => { if (s[k] !== undefined && s[k] !== null) out[key] = String(s[k]); });
    return out;
  }
  async function loadSettings() {
    const { settings: s } = await api("settings");
    // First run: the table only has the counter and tax rate, so store the business details too.
    if (!s.business_name) {
      const seeded = Object.assign({}, DEFAULT_SETTINGS, { nextNumber: s.next_invoice_number || 1001, taxRate: s.default_tax_rate || 0 });
      const r = await api("settings", settingsToServer(seeded));
      settings = settingsFromServer(r.settings);
    } else {
      settings = settingsFromServer(s);
    }
    renderBusiness();
  }

  function renderBusiness() {
    document.querySelectorAll("[data-biz]").forEach((el) => { el.textContent = settings[el.dataset.biz] || ""; });
  }

  /* ---------- line items ---------- */
  function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }
  const fmt2 = (el) => { if (el.value !== "") el.value = num(el.value).toFixed(2); };

  function addRow(item = {}) {
    const tr = document.createElement("tr");
    tr.innerHTML =
      '<td><input class="f sku" placeholder="SKU" maxlength="50"></td>' +
      '<td><textarea class="f desc" rows="1" placeholder="Part / service description" maxlength="500"></textarea></td>' +
      '<td><input class="f num qty" type="number" step="1" min="0"></td>' +
      '<td><input class="f num price" type="number" step="0.01" min="0"></td>' +
      '<td class="ext">$0.00</td>' +
      '<td class="no-print"><button type="button" class="del" title="Remove line">×</button></td>';
    tr.querySelector(".sku").value = item.sku || "";
    tr.querySelector(".desc").value = item.description || "";
    tr.querySelector(".qty").value = item.quantity ?? 1;
    tr.querySelector(".price").value = item.unitPrice === undefined || item.unitPrice === "" ? "" : num(item.unitPrice).toFixed(2);
    tr.querySelector(".del").addEventListener("click", () => { tr.remove(); recalc(); });
    $("itemRows").appendChild(tr);
    autoGrow(tr.querySelector(".desc"));
    return tr;
  }

  function readItems() {
    return [...$("itemRows").rows].map((tr) => ({
      sku: tr.querySelector(".sku").value.trim(),
      description: tr.querySelector(".desc").value.trim(),
      quantity: num(tr.querySelector(".qty").value),
      unitPrice: num(tr.querySelector(".price").value),
    }));
  }

  /* ---------- totals ---------- */
  function recalc() {
    let qty = 0, sub = 0;
    [...$("itemRows").rows].forEach((tr) => {
      const q = num(tr.querySelector(".qty").value);
      const p = num(tr.querySelector(".price").value);
      const ext = round2(q * p);
      tr.querySelector(".ext").textContent = money.format(ext);
      const blank = !tr.querySelector(".sku").value && !tr.querySelector(".desc").value && !p;
      tr.classList.toggle("empty-print", blank);
      qty += q; sub += ext;
    });
    sub = round2(sub);
    const tax = round2(sub * num($("taxRate").value) / 100);
    const ship = round2(num($("shipping").value));
    const total = round2(sub + tax + ship);
    $("tQty").textContent = qty;
    $("tSub").textContent = money.format(sub);
    $("tTax").textContent = money.format(tax);
    $("tTotal").textContent = money.format(total);
    saveDraft();
    return { qty, sub, tax, ship, total };
  }

  /* ---------- dates / terms ---------- */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = () => iso(new Date());
  function addDays(date, days) {
    const [y, m, d] = date.split("-").map(Number);
    return iso(new Date(y, m - 1, d + days));
  }
  function updateDue() {
    const date = $("invDate").value || today();
    const m = /Net (\d+)/.exec($("invTerms").value);
    $("invDue").value = addDays(date, m ? +m[1] : 0);
  }

  function syncShipSame() { $("invoice").classList.toggle("shipping-same", $("shipSame").checked); }

  /* ---------- invoice / estimate ---------- */
  const docType = () => (document.querySelector('input[name="docType"]:checked') || {}).value || "invoice";
  const docName = (t = docType()) => (t === "estimate" ? "Estimate" : "Invoice");
  function setDocType(t) {
    const radio = document.querySelector(`input[name="docType"][value="${t === "estimate" ? "estimate" : "invoice"}"]`);
    radio.checked = true;
    syncDocType();
  }
  function syncDocType() {
    const est = docType() === "estimate";
    $("invoice").classList.toggle("is-estimate", est);
    $("docTitle").textContent = est ? "ESTIMATE ONLY" : "INVOICE";
    $("numLabel").textContent = est ? "Estimate #" : "Invoice #";
    $("totalLabel").textContent = est ? "Estimate Total" : "Total Due";
  }
  document.querySelectorAll('input[name="docType"]').forEach((r) => r.addEventListener("change", () => { syncDocType(); saveDraft(); }));

  /* ---------- customer fields ---------- */
  const CUST = { name: "billName", contactName: "billContact", address1: "billAddress1", address2: "billAddress2",
    city: "billCity", state: "billState", zip: "billZip", phone: "billPhone", email: "billEmail" };

  function readCustomer() {
    const c = { id: currentCustomerId };
    Object.entries(CUST).forEach(([k, id]) => (c[k] = $(id).value.trim()));
    return c;
  }
  function writeCustomer(c = {}) {
    Object.entries(CUST).forEach(([k, id]) => ($(id).value = c[k] || ""));
    currentCustomerId = c.id || null;
  }

  /* ---------- whole invoice ---------- */
  function readInvoice() {
    return {
      id: currentId,
      docType: docType(),
      invoiceNumber: $("invNumber").value.trim(),
      invoiceDate: $("invDate").value,
      dueDate: $("invDue").value,
      terms: $("invTerms").value,
      status: $("invStatus").value,
      poNumber: $("invPo").value.trim(),
      customer: readCustomer(),
      shipSame: $("shipSame").checked,
      shipName: $("shipName").value.trim(),
      shipAddress: $("shipAddress").value.trim(),
      shipVia: $("shipVia").value.trim(),
      notes: $("notes").value,
      taxRate: num($("taxRate").value),
      shipping: num($("shipping").value),
      items: readItems(),
    };
  }

  function writeInvoice(inv) {
    currentId = inv.id || null;
    setDocType(inv.docType);
    $("invNumber").value = inv.invoiceNumber ?? "";
    $("invDate").value = inv.invoiceDate || today();
    $("invDue").value = inv.dueDate || "";
    $("invTerms").value = inv.terms || "Due on receipt";
    $("invStatus").value = inv.status || "draft";
    $("invPo").value = inv.poNumber || "";
    writeCustomer(inv.customer || {});
    $("shipSame").checked = inv.shipSame !== false;
    $("shipName").value = inv.shipName || "";
    $("shipAddress").value = inv.shipAddress || "";
    $("shipVia").value = inv.shipVia || "";
    $("notes").value = inv.notes ?? settings.notes;
    $("taxRate").value = inv.taxRate ?? settings.taxRate;
    $("shipping").value = num(inv.shipping).toFixed(2);
    syncShipSame();
    $("itemRows").innerHTML = "";
    (inv.items && inv.items.length ? inv.items : [{}]).forEach(addRow);
    if (!$("invDue").value) updateDue();
    recalc();
    document.querySelectorAll("textarea.f").forEach(autoGrow);
  }

  function newInvoice() {
    writeInvoice({ invoiceNumber: String(settings.nextNumber), invoiceDate: today(), shipping: 0 });
  }

  let draftTimer;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => storeLocal(DRAFT_KEY, readInvoice()), 300);
  }

  /* ---------- save invoice ---------- */
  async function saveInvoice() {
    const inv = readInvoice();
    if (!/^\d+$/.test(inv.invoiceNumber)) { toast(`${docName()} number must be a whole number`); return null; }
    if (!inv.customer.name) { toast("Add a customer name first"); return null; }
    $("btnSave").disabled = true;
    try {
      const { invoice } = await api("invoice", inv);
      currentId = invoice.id;
      currentCustomerId = invoice.customerId;
      settings.nextNumber = Math.max(settings.nextNumber, invoice.invoiceNumber + 1);
      saveDraft();
      await loadCustomers();
      toast(`${docName(invoice.docType)} ${invoice.invoiceNumber} ${inv.id ? "updated" : "saved"}`);
      return invoice;
    } catch (err) {
      toast(err.message);
      return null;
    } finally {
      $("btnSave").disabled = false;
    }
  }

  /* ---------- saved invoices ---------- */
  let historyList = [];
  async function openHistory() {
    $("historyRows").innerHTML = '<tr><td colspan="6" class="muted">Loading…</td></tr>';
    $("historySearch").value = "";
    $("dlgHistory").showModal();
    try {
      historyList = (await api("invoices")).invoices;
      renderHistory();
    } catch (err) {
      $("historyRows").innerHTML = "";
      toast(err.message);
    }
  }

  function renderHistory() {
    const q = $("historySearch").value.trim().toLowerCase();
    const list = historyList.filter((x) => !q ||
      [x.invoiceNumber, x.customerName, x.status, x.invoiceDate, x.docType].join(" ").toLowerCase().includes(q));
    const tbody = $("historyRows");
    tbody.innerHTML = "";
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">${historyList.length ? "No matches." : "No saved invoices yet."}</td></tr>`;
      return;
    }
    list.forEach((inv) => {
      const tr = document.createElement("tr");
      tr.className = "st-" + inv.status;
      [inv.invoiceNumber, inv.invoiceDate, inv.customerName].forEach((v) => {
        const td = document.createElement("td"); td.textContent = v ?? ""; tr.appendChild(td);
      });
      const tdS = document.createElement("td");
      if (inv.docType === "estimate") {
        const e = document.createElement("span"); e.className = "badge estimate"; e.textContent = "estimate";
        tdS.append(e, " ");
      }
      const badge = document.createElement("span"); badge.className = "badge " + inv.status; badge.textContent = inv.status;
      tdS.appendChild(badge); tr.appendChild(tdS);
      const tdT = document.createElement("td"); tdT.className = "num"; tdT.textContent = money.format(inv.total || 0); tr.appendChild(tdT);

      const tdA = document.createElement("td");
      const btn = (label, fn, title) => {
        const b = document.createElement("button"); b.type = "button"; b.textContent = label;
        if (title) b.title = title;
        b.onclick = () => fn().catch((err) => toast(err.message));
        tdA.append(b, " ");
      };
      btn("Open", async () => {
        const { invoice } = await api("invoice", undefined, `&id=${inv.id}`);
        writeInvoice(invoice); $("dlgHistory").close(); toast(`Opened ${docName(invoice.docType).toLowerCase()} ${invoice.invoiceNumber}`);
      });
      btn("Copy", async () => {
        const { invoice } = await api("invoice", undefined, `&id=${inv.id}`);
        writeInvoice(Object.assign({}, invoice, {
          id: null, invoiceNumber: String(settings.nextNumber), invoiceDate: today(), dueDate: "", poNumber: "", status: "draft",
        }));
        $("dlgHistory").close(); toast("Copied into a new invoice");
      }, "Start a new invoice from this one");
      btn("Delete", async () => {
        if (!confirm(`Delete ${docName(inv.docType).toLowerCase()} ${inv.invoiceNumber}? This can't be undone.`)) return;
        await api("invoice_delete", { id: inv.id });
        if (currentId === inv.id) currentId = null;
        historyList = historyList.filter((x) => x.id !== inv.id);
        renderHistory();
        toast(`${docName(inv.docType)} ${inv.invoiceNumber} deleted`);
      });
      tr.appendChild(tdA);
      tbody.appendChild(tr);
    });
  }

  /* ---------- customers ---------- */
  async function loadCustomers() {
    customers = (await api("customers")).customers;
    const sel = $("customerPick");
    sel.length = 1;
    customers.forEach((c) => sel.add(new Option(c.name, c.id)));
  }

  async function saveCustomer() {
    const c = readCustomer();
    if (!c.name) { toast("Add a customer name first"); return; }
    try {
      const { customer } = await api("customer", c);
      currentCustomerId = customer.id;
      await loadCustomers();
      saveDraft();
      toast(`Saved customer ${customer.name}`);
    } catch (err) { toast(err.message); }
  }

  function pickCustomer(id) {
    const c = customers.find((x) => String(x.id) === String(id));
    if (!c) return;
    writeCustomer(c);
    saveDraft();
  }

  /* ---------- backups ---------- */
  async function exportBackup() {
    try {
      const data = await api("export");
      delete data.ok;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `cgcc-invoices-backup-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) { toast(err.message); }
  }

  /* Version 1 kept the address as one block: "Street\n[Suite\n]City, ST ZIP". */
  function splitAddress(text) {
    const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const out = { address1: "", address2: "", city: "", state: "", zip: "" };
    const last = lines.length ? lines[lines.length - 1] : "";
    const m = /^(.*?),?\s+([A-Za-z]{2})\.?\s+(\d{5}(?:-\d{4})?)$/.exec(last);
    if (m) {
      lines.pop();
      out.city = m[1].replace(/,$/, "").trim(); out.state = m[2].toUpperCase(); out.zip = m[3];
    }
    out.address1 = lines.shift() || "";
    out.address2 = lines.join(", ");
    return out;
  }

  function legacyCustomer(c) {
    return Object.assign({ name: c.billName, contactName: c.billContact, phone: c.billPhone, email: c.billEmail }, splitAddress(c.billAddress));
  }

  function legacyToImport(invoices, customerList, legacySettings) {
    const skipped = [];
    const inv = (invoices || []).filter((x) => {
      const ok = /^\d+$/.test(String(x.invNumber || "").trim()) && x.billName;
      if (!ok) skipped.push(x.invNumber || "(no number)");
      return ok;
    }).map((x) => ({
      invoiceNumber: parseInt(x.invNumber, 10),
      invoiceDate: x.invDate || today(),
      dueDate: x.invDue || "",
      terms: x.invTerms || "",
      status: "sent",
      poNumber: x.invPo || "",
      customer: legacyCustomer(x),
      shipSame: x.shipSame !== false,
      shipName: x.shipName || "",
      shipAddress: x.shipAddress || "",
      shipVia: x.shipVia || "",
      notes: x.notes || "",
      taxRate: num(x.taxRate),
      shipping: num(x.shipping),
      items: (x.items || []).map((i) => ({ sku: i.sku, description: i.desc, quantity: num(i.qty), unitPrice: num(i.price) })),
    }));
    const body = { customers: (customerList || []).filter((c) => c.billName).map(legacyCustomer), invoices: inv };
    if (legacySettings) body.settings = settingsToServer(legacySettings);
    return { body, skipped };
  }

  async function runImport(body, skippedLocally = []) {
    const r = await api("import", body);
    const skipped = [...skippedLocally, ...r.skipped];
    let msg = `Imported ${r.invoices} invoice(s) and ${r.customers} customer(s).`;
    if (skipped.length) msg += ` Skipped ${skipped.length} (already saved or no number): ${skipped.join(", ")}.`;
    await loadSettings();
    await loadCustomers();
    // An unsaved invoice on screen may now hold a number that the import used.
    if (!currentId && num($("invNumber").value) < settings.nextNumber) {
      const taken = (await api("invoices")).invoices.some((x) => String(x.invoiceNumber) === $("invNumber").value.trim());
      if (taken) { $("invNumber").value = String(settings.nextNumber); saveDraft(); }
    }
    return msg;
  }

  function importFile(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.app !== "cgcc-invoice") throw new Error("That file isn't an invoice backup.");
        let msg;
        if ((data.version || 1) >= 2) {
          msg = await runImport({ customers: data.customers, invoices: data.invoices, settings: data.settings });
        } else {
          const { body, skipped } = legacyToImport(data.invoices, data.customers, data.settings);
          msg = await runImport(body, skipped);
        }
        if ($("dlgHistory").open) { historyList = (await api("invoices")).invoices; renderHistory(); }
        toast(msg);
      } catch (err) {
        toast(err instanceof SyntaxError ? "That file isn't a valid backup." : err.message);
      }
    };
    reader.readAsText(file);
  }

  /* Offer to move what version 1 saved in this browser into the database. */
  function checkLegacyData() {
    const inv = loadLocal(LEGACY.invoices, []);
    const cus = loadLocal(LEGACY.customers, []);
    if ((!inv.length && !cus.length) || loadLocal(LEGACY.dismissed, false)) return;
    $("importBannerText").textContent =
      `This browser has ${inv.length} invoice(s) and ${cus.length} customer(s) saved before the database was set up.`;
    $("importBanner").hidden = false;
  }
  $("btnImportLocal").addEventListener("click", async () => {
    $("btnImportLocal").disabled = true;
    try {
      const { body, skipped } = legacyToImport(loadLocal(LEGACY.invoices, []), loadLocal(LEGACY.customers, []), loadLocal(LEGACY.settings, null));
      const msg = await runImport(body, skipped);
      storeLocal(LEGACY.dismissed, true); // the old copy stays in the browser; just stop asking
      $("importBanner").hidden = true;
      toast(msg);
    } catch (err) {
      toast(err.message);
    } finally {
      $("btnImportLocal").disabled = false;
    }
  });
  $("btnImportDismiss").addEventListener("click", () => { storeLocal(LEGACY.dismissed, true); $("importBanner").hidden = true; });

  /* ---------- settings dialog ---------- */
  function openSettings() {
    const form = $("dlgSettings").querySelector("form");
    Object.keys(DEFAULT_SETTINGS).forEach((k) => { if (form.elements[k]) form.elements[k].value = settings[k]; });
    $("dlgSettings").showModal();
  }
  $("dlgSettings").addEventListener("close", async () => {
    if ($("dlgSettings").returnValue !== "ok") return;
    const form = $("dlgSettings").querySelector("form");
    const next = {};
    Object.keys(DEFAULT_SETTINGS).forEach((k) => { if (form.elements[k]) next[k] = form.elements[k].value; });
    try {
      const r = await api("settings", settingsToServer(next));
      settings = settingsFromServer(r.settings);
      renderBusiness();
      toast("Business info saved");
    } catch (err) { toast(err.message); }
  });

  /* ---------- printing ----------
     Textareas don't grow to fit their text when the page is re-laid out for
     paper, so print a plain-text copy of each one instead. */
  function preparePrint() {
    // Paper gets plain text instead of form fields: no clipped letters, and dates read 12/16/2026.
    document.querySelectorAll("#invoice .f").forEach((el) => {
      if (el.closest(".no-print, .csz")) return;
      let m = el.nextElementSibling;
      if (!m || !m.classList.contains("print-text")) {
        m = document.createElement("div");
        m.className = "print-text";
        ["pct", "num", "strong"].forEach((c) => { if (el.classList.contains(c)) m.classList.add(c === "pct" ? "inline" : c); });
        el.after(m);
      }
      m.textContent = printValue(el);
      el.classList.add("has-mirror");
    });
    const city = $("billCity").value.trim(), st = $("billState").value.trim(), zip = $("billZip").value.trim();
    $("billCszPrint").textContent = [city, [st, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  }
  function printValue(el) {
    if (el.tagName === "SELECT") return el.options[el.selectedIndex]?.text || "";
    const v = el.value.trim();
    if (!v) return "";
    if (el.type === "date") { const [y, m, d] = v.split("-"); return `${+m}/${+d}/${y}`; }
    if (el.id === "shipping") return money.format(num(v));
    if (el.classList.contains("price")) return num(v).toFixed(2);
    return el.value;
  }
  window.addEventListener("beforeprint", preparePrint);
  function pdfBaseName() {
    const name = $("billName").value.trim();
    return `${docName()} ${$("invNumber").value.trim()}${name ? " - " + name : ""}`;
  }

  /* ---------- PDF for email ----------
     html2pdf (vendored in js/vendor) draws the invoice to a Letter PDF in the browser.
     It's ~1 MB, so it only loads the first time someone emails. */
  let html2pdfLoading;
  function loadHtml2pdf() {
    if (window.html2pdf) return Promise.resolve();
    html2pdfLoading = html2pdfLoading || new Promise((resolve, reject) => {
      const sc = document.createElement("script");
      sc.src = "js/vendor/html2pdf.bundle.min.js";
      sc.onload = () => resolve();
      sc.onerror = () => { html2pdfLoading = null; reject(new Error("Couldn't load the PDF maker.")); };
      document.head.appendChild(sc);
    });
    return html2pdfLoading;
  }

  async function makePdfBase64() {
    await loadHtml2pdf();
    preparePrint();
    const el = $("invoice");
    // html2pdf copies the page into the document, and the copied Invoice/Estimate radio
    // buttons join the same group and can flip the real one. Put it back afterwards.
    const type = docType();
    el.classList.add("paper");
    try {
      const blob = await window.html2pdf().set({
        margin: 0.4,
        filename: pdfBaseName() + ".pdf",
        image: { type: "jpeg", quality: 0.95 },
        html2canvas: { scale: 2, backgroundColor: "#ffffff", useCORS: true },
        jsPDF: { unit: "in", format: "letter", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: "tr" },
      }).from(el).outputPdf("blob");
      return await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(",")[1]);
        r.onerror = () => reject(new Error("Couldn't read the PDF."));
        r.readAsDataURL(blob);
      });
    } finally {
      el.classList.remove("paper");
      setDocType(type);
    }
  }
  window.cgccMakePdf = makePdfBase64;

  /* ---------- email ---------- */
  function openEmail() {
    const kind = docName();
    const n = $("invNumber").value.trim();
    const contact = $("billContact").value.trim() || $("billName").value.trim();
    $("emailTitle").textContent = `Email ${kind.toLowerCase()} PDF`;
    $("emailTo").value = $("billEmail").value.trim();
    $("emailSubject").value = `${kind} ${n} from ${settings.name}`;
    $("emailMessage").value =
      `Hi${contact ? " " + contact : ""},\n\n` +
      (docType() === "estimate"
        ? `Attached is estimate ${n} for ${$("tTotal").textContent}. Let me know if you have any questions.`
        : `Attached is invoice ${n} for ${$("tTotal").textContent}.${$("invDue").value ? " Payment terms: " + $("invTerms").value + "." : ""}`) +
      `\n\nThank you,\n${settings.owner}\n${settings.name}\n${settings.phone}`;
    $("emailStatus").textContent = "";
    $("dlgEmail").showModal();
    ($("emailTo").value ? $("btnEmailSend") : $("emailTo")).focus();
  }

  $("emailForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const to = $("emailTo").value.trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+(\s*[,;]\s*[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+)*$/.test(to)) {
      $("emailStatus").textContent = "Enter a valid email address (separate several with commas).";
      return;
    }
    const send = $("btnEmailSend");
    send.disabled = true;
    try {
      // Fill in the customer's email if it was blank, so it's saved with them.
      if (!$("billEmail").value.trim() && !/[,;]/.test(to)) $("billEmail").value = to;
      $("emailStatus").textContent = "Saving…";
      const saved = await saveInvoice();
      if (!saved) { $("emailStatus").textContent = "Save failed, so nothing was sent."; return; }
      $("emailStatus").textContent = "Making the PDF…";
      const pdf = await makePdfBase64();
      $("emailStatus").textContent = "Sending…";
      const r = await api("email", {
        invoiceId: saved.id,
        to,
        subject: $("emailSubject").value.trim(),
        message: $("emailMessage").value,
        filename: pdfBaseName() + ".pdf",
        pdf,
        copyToMe: $("emailCopy").checked,
      });
      if (r.status) $("invStatus").value = r.status;
      saveDraft();
      $("dlgEmail").close();
      toast(`${docName()} ${saved.invoiceNumber} emailed to ${to}`);
    } catch (err) {
      $("emailStatus").textContent = err.message;
    } finally {
      send.disabled = false;
    }
  });
  $("btnEmailCancel").addEventListener("click", () => $("dlgEmail").close());
  window.cgccPreparePrint = preparePrint;

  /* ---------- wiring ---------- */
  $("itemRows").addEventListener("focusout", (e) => { if (e.target.matches(".price")) fmt2(e.target); });
  $("shipping").addEventListener("change", (e) => fmt2(e.target));
  $("btnAddRow").addEventListener("click", () => { addRow().querySelector(".sku").focus(); recalc(); });
  $("itemRows").addEventListener("input", (e) => {
    if (e.target.matches("textarea")) autoGrow(e.target);
    recalc();
  });
  ["taxRate", "shipping"].forEach((id) => $(id).addEventListener("input", recalc));
  ["invDate", "invTerms"].forEach((id) => $(id).addEventListener("change", () => { updateDue(); saveDraft(); }));
  document.querySelectorAll("#invoice .f").forEach((el) => el.addEventListener("input", () => {
    if (el.matches("textarea")) autoGrow(el);
    saveDraft();
  }));
  // A new company name in Bill To means a different customer, not a rename of the picked one.
  $("billName").addEventListener("change", () => {
    const c = customers.find((x) => x.id === currentCustomerId);
    if (c && c.name !== $("billName").value.trim()) currentCustomerId = null;
  });
  $("invStatus").addEventListener("change", saveDraft);
  $("shipSame").addEventListener("change", () => { syncShipSame(); saveDraft(); });

  $("btnNew").addEventListener("click", () => {
    if (confirm("Start a new invoice? Unsaved changes to this one will be lost.")) newInvoice();
  });
  $("btnSave").addEventListener("click", saveInvoice);
  $("btnEmail").addEventListener("click", openEmail);
  $("btnPrint").addEventListener("click", () => {
    const old = document.title;
    document.title = pdfBaseName(); // default PDF file name
    window.print();
    document.title = old;
  });
  $("btnHistory").addEventListener("click", openHistory);
  $("historySearch").addEventListener("input", renderHistory);
  $("btnSettings").addEventListener("click", openSettings);
  $("btnExport").addEventListener("click", exportBackup);
  $("fileImport").addEventListener("change", (e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ""; });
  $("btnSaveCustomer").addEventListener("click", saveCustomer);
  $("customerPick").addEventListener("change", (e) => { pickCustomer(e.target.value); e.target.value = ""; });
  $("btnLogout").addEventListener("click", async () => {
    try { await api("logout", {}); } catch { /* ignore */ }
    location.reload();
  });

  /* ---------- start ---------- */
  renderBusiness();
  (async function start() {
    try {
      const { signedIn } = await api("session");
      if (!signedIn) await requireLogin();
      await loadSettings();
      await loadCustomers();
    } catch (err) {
      toast(err.message);
    }
    const draft = loadLocal(DRAFT_KEY, null);
    if (draft) writeInvoice(draft); else newInvoice();
    checkLegacyData();
  })();
})();
