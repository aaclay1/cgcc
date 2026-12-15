/* Cougar Guy Customs – invoice generator.
   Everything runs in the browser; data is kept in localStorage. */
(function () {
  "use strict";

  const KEYS = {
    settings: "cgcc.settings",
    invoices: "cgcc.invoices",
    customers: "cgcc.customers",
    draft: "cgcc.draft",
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
  const round2 = (n) => Math.round(n * 100) / 100;

  const load = (k, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; }
    catch { return fallback; }
  };
  const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  let settings = Object.assign({}, DEFAULT_SETTINGS, load(KEYS.settings, {}));

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- business header ---------- */
  function renderBusiness() {
    document.querySelectorAll("[data-biz]").forEach((el) => {
      el.textContent = settings[el.dataset.biz] || "";
    });
  }

  /* ---------- line items ---------- */
  function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; }

  function addRow(item = {}) {
    const tr = document.createElement("tr");
    tr.innerHTML =
      '<td><input class="f sku" placeholder="SKU"></td>' +
      '<td><textarea class="f desc" rows="1" placeholder="Part / service description"></textarea></td>' +
      '<td><input class="f num qty" type="number" step="1" min="0"></td>' +
      '<td><input class="f num price" type="number" step="0.01" min="0"></td>' +
      '<td class="ext">$0.00</td>' +
      '<td class="no-print"><button type="button" class="del" title="Remove line">×</button></td>';
    tr.querySelector(".sku").value = item.sku || "";
    tr.querySelector(".desc").value = item.desc || "";
    tr.querySelector(".qty").value = item.qty ?? 1;
    tr.querySelector(".price").value = item.price === undefined || item.price === "" ? "" : num(item.price).toFixed(2);
    tr.querySelector(".del").addEventListener("click", () => { tr.remove(); recalc(); });
    $("itemRows").appendChild(tr);
    autoGrow(tr.querySelector(".desc"));
    return tr;
  }

  function readItems() {
    return [...$("itemRows").rows].map((tr) => ({
      sku: tr.querySelector(".sku").value.trim(),
      desc: tr.querySelector(".desc").value.trim(),
      qty: num(tr.querySelector(".qty").value),
      price: num(tr.querySelector(".price").value),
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
      // hide blank lines when printing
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
  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  function addDays(iso, days) {
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function updateDue() {
    const date = $("invDate").value || today();
    const m = /Net (\d+)/.exec($("invTerms").value);
    $("invDue").value = addDays(date, m ? +m[1] : 0);
  }

  /* ---------- ship-to toggle ---------- */
  function syncShipSame() {
    $("invoice").classList.toggle("shipping-same", $("shipSame").checked);
  }

  /* ---------- whole-invoice read/write ---------- */
  const FIELDS = ["invNumber", "invDate", "invTerms", "invDue", "invPo",
    "billName", "billContact", "billAddress", "billPhone", "billEmail",
    "shipName", "shipAddress", "shipVia", "notes", "taxRate", "shipping"];

  function readInvoice() {
    const inv = {};
    FIELDS.forEach((f) => (inv[f] = $(f).value));
    inv.shipSame = $("shipSame").checked;
    inv.items = readItems();
    return inv;
  }

  function writeInvoice(inv) {
    FIELDS.forEach((f) => { if (inv[f] !== undefined) $(f).value = inv[f]; });
    $("shipping").value = num(inv.shipping).toFixed(2);
    $("shipSame").checked = inv.shipSame !== false;
    syncShipSame();
    $("itemRows").innerHTML = "";
    (inv.items && inv.items.length ? inv.items : [{}]).forEach(addRow);
    recalc();
    document.querySelectorAll("textarea.f").forEach(autoGrow);
  }

  function blankInvoice() {
    return {
      invNumber: String(settings.nextNumber),
      invDate: today(),
      invTerms: "Due on receipt",
      invPo: "",
      billName: "", billContact: "", billAddress: "", billPhone: "", billEmail: "",
      shipName: "", shipAddress: "", shipVia: "",
      shipSame: true,
      notes: settings.notes,
      taxRate: settings.taxRate,
      shipping: 0,
      items: [{}],
    };
  }

  function newInvoice() {
    writeInvoice(blankInvoice());
    updateDue();
    recalc();
  }

  let draftTimer;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => store(KEYS.draft, readInvoice()), 300);
  }

  /* ---------- saved invoices ---------- */
  function saveInvoice() {
    const inv = readInvoice();
    if (!inv.invNumber.trim()) { toast("Add an invoice number first"); return; }
    if (!inv.billName.trim()) { toast("Add a customer name first"); return; }
    const t = recalc();
    inv.total = t.total;
    inv.savedAt = new Date().toISOString();
    const list = load(KEYS.invoices, []);
    const i = list.findIndex((x) => x.invNumber === inv.invNumber);
    if (i >= 0) list[i] = inv; else list.push(inv);
    store(KEYS.invoices, list);

    // bump the counter past the highest number used
    const n = parseInt(inv.invNumber, 10);
    if (isFinite(n) && n >= settings.nextNumber) {
      settings.nextNumber = n + 1;
      store(KEYS.settings, settings);
    }
    toast(i >= 0 ? `Invoice ${inv.invNumber} updated` : `Invoice ${inv.invNumber} saved`);
  }

  function renderHistory() {
    const list = load(KEYS.invoices, []).slice().sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || ""));
    const tbody = $("historyRows");
    tbody.innerHTML = "";
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted">No saved invoices yet.</td></tr>';
      return;
    }
    list.forEach((inv) => {
      const tr = document.createElement("tr");
      [inv.invNumber, inv.invDate, inv.billName].forEach((v) => {
        const td = document.createElement("td"); td.textContent = v || ""; tr.appendChild(td);
      });
      const tdT = document.createElement("td"); tdT.className = "num"; tdT.textContent = money.format(inv.total || 0); tr.appendChild(tdT);
      const tdA = document.createElement("td");
      const open = document.createElement("button"); open.type = "button"; open.textContent = "Open";
      open.onclick = () => { writeInvoice(inv); $("dlgHistory").close(); toast(`Opened invoice ${inv.invNumber}`); };
      const dup = document.createElement("button"); dup.type = "button"; dup.textContent = "Copy";
      dup.title = "Start a new invoice from this one";
      dup.onclick = () => {
        writeInvoice(Object.assign({}, inv, { invNumber: String(settings.nextNumber), invDate: today(), invPo: "" }));
        updateDue(); $("dlgHistory").close(); toast("Copied into a new invoice");
      };
      const del = document.createElement("button"); del.type = "button"; del.textContent = "Delete";
      del.onclick = () => {
        if (!confirm(`Delete invoice ${inv.invNumber}?`)) return;
        store(KEYS.invoices, load(KEYS.invoices, []).filter((x) => x.invNumber !== inv.invNumber));
        renderHistory();
      };
      tdA.append(open, " ", dup, " ", del);
      tr.appendChild(tdA);
      tbody.appendChild(tr);
    });
  }

  function exportBackup() {
    const data = {
      app: "cgcc-invoice", version: 1, exportedAt: new Date().toISOString(),
      settings, customers: load(KEYS.customers, []), invoices: load(KEYS.invoices, []),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cgcc-invoices-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.app !== "cgcc-invoice") throw new Error("not a backup");
        const byNum = new Map(load(KEYS.invoices, []).map((x) => [x.invNumber, x]));
        (data.invoices || []).forEach((x) => byNum.set(x.invNumber, x));
        store(KEYS.invoices, [...byNum.values()]);
        const byName = new Map(load(KEYS.customers, []).map((x) => [x.billName, x]));
        (data.customers || []).forEach((x) => byName.set(x.billName, x));
        store(KEYS.customers, [...byName.values()]);
        if (data.settings) {
          settings = Object.assign({}, DEFAULT_SETTINGS, data.settings,
            { nextNumber: Math.max(settings.nextNumber, data.settings.nextNumber || 0) });
          store(KEYS.settings, settings);
          renderBusiness();
        }
        renderHistory(); renderCustomers();
        toast("Backup imported");
      } catch {
        toast("That file isn't a valid invoice backup");
      }
    };
    reader.readAsText(file);
  }

  /* ---------- saved customers ---------- */
  const CUSTOMER_FIELDS = ["billName", "billContact", "billAddress", "billPhone", "billEmail", "shipName", "shipAddress", "shipVia"];

  function renderCustomers() {
    const sel = $("customerPick");
    const list = load(KEYS.customers, []).sort((a, b) => a.billName.localeCompare(b.billName));
    sel.length = 1;
    list.forEach((c, i) => sel.add(new Option(c.billName, c.billName)));
  }

  function saveCustomer() {
    const c = {};
    CUSTOMER_FIELDS.forEach((f) => (c[f] = $(f).value));
    c.shipSame = $("shipSame").checked;
    if (!c.billName.trim()) { toast("Add a customer name first"); return; }
    const list = load(KEYS.customers, []).filter((x) => x.billName !== c.billName);
    list.push(c);
    store(KEYS.customers, list);
    renderCustomers();
    toast(`Saved customer ${c.billName}`);
  }

  function pickCustomer(name) {
    const c = load(KEYS.customers, []).find((x) => x.billName === name);
    if (!c) return;
    CUSTOMER_FIELDS.forEach((f) => ($(f).value = c[f] || ""));
    $("shipSame").checked = c.shipSame !== false;
    syncShipSame();
    document.querySelectorAll("textarea.f").forEach(autoGrow);
    saveDraft();
  }

  /* ---------- settings dialog ---------- */
  function openSettings() {
    const form = $("dlgSettings").querySelector("form");
    Object.keys(DEFAULT_SETTINGS).forEach((k) => { if (form.elements[k]) form.elements[k].value = settings[k]; });
    $("dlgSettings").showModal();
  }
  $("dlgSettings").addEventListener("close", () => {
    if ($("dlgSettings").returnValue !== "ok") return;
    const form = $("dlgSettings").querySelector("form");
    Object.keys(DEFAULT_SETTINGS).forEach((k) => { if (form.elements[k]) settings[k] = form.elements[k].value; });
    settings.nextNumber = parseInt(settings.nextNumber, 10) || DEFAULT_SETTINGS.nextNumber;
    settings.taxRate = num(settings.taxRate);
    store(KEYS.settings, settings);
    renderBusiness();
    toast("Business info saved");
  });

  /* ---------- printing ----------
     Textareas don't grow to fit their text when the page is re-laid out for
     paper, so print a plain-text copy of each one instead. */
  function preparePrint() {
    document.querySelectorAll("#invoice textarea.f").forEach((ta) => {
      let m = ta.nextElementSibling;
      if (!m || !m.classList.contains("print-text")) {
        m = document.createElement("div");
        m.className = "print-text";
        ta.after(m);
      }
      m.textContent = ta.value;
      ta.classList.add("has-mirror");
    });
  }
  window.addEventListener("beforeprint", preparePrint);
  window.cgccPreparePrint = preparePrint;

  function fmt2(el) { if (el.value !== "") el.value = num(el.value).toFixed(2); }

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
  $("shipSame").addEventListener("change", () => { syncShipSame(); saveDraft(); });

  $("btnNew").addEventListener("click", () => {
    if (confirm("Start a new invoice? Unsaved changes to this one will be lost.")) newInvoice();
  });
  $("btnSave").addEventListener("click", saveInvoice);
  $("btnPrint").addEventListener("click", () => {
    const old = document.title;
    const name = $("billName").value.trim();
    document.title = `Invoice ${$("invNumber").value}${name ? " - " + name : ""}`; // default PDF filename
    window.print();
    document.title = old;
  });
  $("btnHistory").addEventListener("click", () => { renderHistory(); $("dlgHistory").showModal(); });
  $("btnSettings").addEventListener("click", openSettings);
  $("btnExport").addEventListener("click", exportBackup);
  $("fileImport").addEventListener("change", (e) => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ""; });
  $("btnSaveCustomer").addEventListener("click", saveCustomer);
  $("customerPick").addEventListener("change", (e) => { pickCustomer(e.target.value); e.target.value = ""; });

  /* ---------- start ---------- */
  renderBusiness();
  renderCustomers();
  const draft = load(KEYS.draft, null);
  if (draft) writeInvoice(draft); else newInvoice();
})();
