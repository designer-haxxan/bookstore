// Reusable view fragments: document links, ledger tables, date filters, balance formatting.
import { esc, fmtNum, fmtQty, fmtDate, today, monthStart } from './utils.js';
import { getSettings } from './settings.js';
import * as idb from '../db/idb.js';
import * as Catalog from '../services/catalog.js';

export const cur = () => getSettings().currency;
export const money = (n) => `${esc(cur())} ${fmtNum(n)}`;

const REF_ROUTES = {
  sale: (id) => `#/sales/${id}`, purchase: (id) => `#/purchases/${id}`,
  saleReturn: (id) => `#/returns/sale/${id}`, purchaseReturn: (id) => `#/returns/purchase/${id}`,
  receipt: (id) => `#/vouchers/${id}`, payment: (id) => `#/vouchers/${id}`, transfer: (id) => `#/vouchers/${id}`,
};
export const REF_LABELS = { sale: 'Sale', purchase: 'Purchase', saleReturn: 'Sale return', purchaseReturn: 'Purchase return', receipt: 'Receipt', payment: 'Payment', transfer: 'Transfer', opening: 'Opening balance' };

export function refLink(refType, id, text) {
  const r = REF_ROUTES[refType];
  return r ? `<a href="${r(encodeURIComponent(id))}">${esc(text)}</a>` : esc(text);
}

// Balance with Dr/Cr suffix. debitNormal: true for customers/cash/bank/assets/expenses.
export function balText(balance, debitNormal = true) {
  const v = debitNormal ? balance : -balance;
  if (Math.abs(v) < 0.005) return money(0);
  return v > 0 ? money(v) : `${money(-v)} ${debitNormal ? 'Cr' : 'Dr'}`;
}

export function dateFilter(from, to, extra = '') {
  return `<form class="filters date-filter">
    <div><label class="form-label small mb-0">From</label><input type="date" name="from" class="form-control form-control-sm" value="${esc(from)}"></div>
    <div><label class="form-label small mb-0">To</label><input type="date" name="to" class="form-control form-control-sm" value="${esc(to)}"></div>
    ${extra}
    <div class="d-flex align-items-end gap-1" style="flex:0 0 auto">
      <div class="btn-group btn-group-sm">
        <button type="button" class="btn btn-outline-secondary" data-range="today">Today</button>
        <button type="button" class="btn btn-outline-secondary" data-range="month">Month</button>
        <button type="button" class="btn btn-outline-secondary" data-range="all">All</button>
      </div>
      <button class="btn btn-primary btn-sm">Apply</button>
    </div></form>`;
}
export function rangeFor(key) {
  if (key === 'today') return [today(), today()];
  if (key === 'month') return [monthStart(), today()];
  return ['2000-01-01', today()];
}
// Wires the quick-range buttons; calls cb(from, to) on apply.
export function bindDateFilter($root, cb) {
  $root.on('click', '.date-filter [data-range]', function () {
    const [f, t] = rangeFor(this.dataset.range);
    const $f = $(this).closest('form');
    $f.find('[name=from]').val(f); $f.find('[name=to]').val(t);
    $f.trigger('submit');
  });
  $root.on('submit', '.date-filter', function (e) {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(this).entries());
    cb(fd.from || '2000-01-01', fd.to || today(), fd);
  });
}

// Lines of an item with variations (several sizes/colours on one document) are shown together: a header row with the
// totals and, below it, a grid of quantities with the rate under each. Single lines and other items stay as they are.
// withDisc: false for documents without a Discount column (returns).
export function itemRows(items, withDisc = true) {
  const cols = withDisc ? 5 : 4;
  const lineRow = (i) => `<tr><td>${esc(i.name)}${i.sku ? `<div class="small text-body-secondary">${esc(i.sku)}</div>` : ''}</td><td class="num">${fmtQty(i.qty)} ${esc(i.unit || '')}</td><td class="num">${fmtNum(i.rate)}</td>${withDisc ? `<td class="num">${i.discount ? fmtNum(i.discount) : ''}</td>` : ''}<td class="num">${fmtNum(i.amount)}</td></tr>`;
  const groups = new Map();
  for (const i of items) {
    const p = Catalog.product(i.productId);
    if (p?.groupId) { if (!groups.has(p.groupId)) groups.set(p.groupId, []); groups.get(p.groupId).push({ ...i, variant: p.variant, groupName: p.groupName }); }
  }
  const out = []; const done = new Set();
  for (const i of items) {
    const gid = Catalog.product(i.productId)?.groupId;
    const ms = gid ? groups.get(gid) : null;
    // Show variations in the item's own order (S, M, L), not the order the lines were entered.
    if (ms) { const order = Catalog.groupMembers(gid).map((p) => p.id); ms.sort((a, b) => order.indexOf(a.productId) - order.indexOf(b.productId)); }
    if (!ms || ms.length < 2) { out.push(lineRow(i)); continue; }
    if (done.has(gid)) continue;
    done.add(gid);
    const sum = (f) => ms.reduce((s, m) => s + (m[f] || 0), 0);
    const matrix = variantMatrix(ms, (m) => `<span class="vcell static">${fmtQty(m.qty)}<small>${fmtNum(m.rate)}</small></span>`);
    const detail = matrix ? `${matrix}<div class="small text-body-secondary mt-1">Each box shows the quantity, with the rate underneath.</div>`
      : `<table class="table table-sm mb-0"><tbody>${ms.map((m) => `<tr><td>${esc(m.variant || m.name)}</td><td class="num">${fmtQty(m.qty)}</td><td class="num">${fmtNum(m.rate)}</td><td class="num">${fmtNum(m.amount)}</td></tr>`).join('')}</tbody></table>`;
    out.push(`<tr class="grp-doc" role="button" tabindex="0" aria-expanded="true"><td class="fw-semibold">${esc(ms[0].groupName || ms[0].name)} <span class="var-badge"><i class="bi bi-diagram-3"></i>${ms.length}</span> <i class="bi bi-chevron-down grp-chev"></i></td>
      <td class="num fw-semibold">${fmtQty(sum('qty'))} ${esc(ms[0].unit || '')}</td><td class="num"></td>${withDisc ? `<td class="num">${sum('discount') ? fmtNum(sum('discount')) : ''}</td>` : ''}<td class="num fw-semibold">${fmtNum(sum('amount'))}</td></tr>
      <tr class="grp-doc-panel"><td colspan="${cols}">${detail}</td></tr>`);
  }
  return out.join('');
}

// Ledger rows of these types are documents whose items can be shown under the row: [store, item store, foreign key].
const LEDGER_DOCS = { sale: ['sales', 'saleItems', 'saleId'], purchase: ['purchases', 'purchaseItems', 'purchaseId'], saleReturn: ['saleReturns'], purchaseReturn: ['purchaseReturns'] };

async function loadDocItems(ref, id) {
  const [store, itemStore, fk] = LEDGER_DOCS[ref];
  const d = await idb.get(store, id);
  if (!d) return { items: [], withDisc: false };
  if (!itemStore) return { items: d.items || [], withDisc: false };
  const items = d.status === 'void' ? (d.voidedItems || []) : await idb.getAllByIndex(itemStore, fk, id);
  return { items: items.sort((a, b) => a.line - b.line), withDisc: true };
}

// Makes the document rows of a ledger table expandable: the document's items appear under the row, with the
// variations of one item (sizes / colours) grouped into a quantity grid. Call once on the page's container.
export function bindLedgerDetails($root) {
  $root.on('click keydown', 'tr.led-row', async function (e) {
    if (e.type === 'keydown' && e.key !== 'Enter') return;
    if ($(e.target).closest('a').length) return; // the document link still navigates
    const $tr = $(this); const open = $tr.attr('aria-expanded') === 'true';
    $tr.attr('aria-expanded', String(!open));
    if (open) { $tr.next('tr.led-detail').remove(); return; }
    const $d = $(`<tr class="led-detail"><td colspan="${$tr.children().length}"><div class="led-detail-box"><span class="small text-body-secondary">Loading…</span></div></td></tr>`).insertAfter($tr);
    try {
      const { items, withDisc } = await loadDocItems(this.dataset.ref, this.dataset.id);
      $d.find('.led-detail-box').html(items.length
        ? `<table class="table table-sm table-report mb-0"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th>${withDisc ? '<th class="num">Disc</th>' : ''}<th class="num">Amount</th></tr></thead><tbody>${itemRows(items, withDisc)}</tbody></table>`
        : '<span class="small text-body-secondary">No item lines on this document.</span>');
    } catch (err) { console.warn(err); $d.find('.led-detail-box').text('Could not load the items.'); }
  });
  // Group rows inside an expanded detail fold the same way as on the document page.
  $root.on('click keydown', '.led-detail tr.grp-doc', function (e) {
    if (e.type === 'keydown' && e.key !== 'Enter') return;
    const open = $(this).attr('aria-expanded') === 'true';
    $(this).attr('aria-expanded', String(!open)).toggleClass('closed', open).next('.grp-doc-panel').toggleClass('d-none', open);
  });
}

// payments: false for customer / supplier ledgers, where only the document's own row expands (not its payment or refund row).
export function ledgerTable(led, { debitNormal = true, showAccount = false, accountName = null, payments = true } = {}) {
  const opens = (e) => LEDGER_DOCS[e.refType] && (payments || !/^(Payment|Refund)/.test(e.memo || ''));
  const rows = led.rows.map((e) => `<tr${opens(e) ? ` class="led-row" data-ref="${esc(e.refType)}" data-id="${esc(e.txnId)}" aria-expanded="false" role="button" tabindex="0"` : ''}>
      <td class="text-nowrap">${fmtDate(e.date)}</td>
      <td class="text-nowrap">${opens(e) ? '<i class="bi bi-chevron-down grp-chev"></i> ' : ''}${refLink(e.refType, e.txnId, e.refNo || '')}<div class="small text-body-secondary">${esc(REF_LABELS[e.refType] || e.refType)}</div></td>
      ${showAccount ? `<td>${esc(accountName ? accountName(e.accountId) : e.accountId)}</td>` : ''}
      <td class="small">${esc(e.memo)}</td>
      <td class="num">${e.debit ? fmtNum(e.debit) : ''}</td>
      <td class="num">${e.credit ? fmtNum(e.credit) : ''}</td>
      <td class="num fw-semibold">${balText(e.running, debitNormal)}</td></tr>`).join('');
  return `<div class="table-responsive"><table class="table table-sm table-hover table-report align-middle mb-0">
    <thead><tr><th>Date</th><th>Ref</th>${showAccount ? '<th>Account</th>' : ''}<th>Details</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead>
    <tbody><tr class="table-light"><td colspan="${showAccount ? 6 : 5}">Opening balance</td><td class="num fw-semibold">${balText(led.opening, debitNormal)}</td></tr>
    ${rows || `<tr><td colspan="${showAccount ? 7 : 6}" class="text-center text-body-secondary py-3">No transactions in this period</td></tr>`}</tbody>
    <tfoot><tr class="fw-semibold"><td colspan="${showAccount ? 4 : 3}">Totals / closing</td><td class="num">${fmtNum(led.debit)}</td><td class="num">${fmtNum(led.credit)}</td><td class="num">${balText(led.closing, debitNormal)}</td></tr></tfoot>
    </table></div>`;
}

// Size x colour grid for variations labelled "S / White". cell(p) returns the HTML of one box. Returns null when the
// labels are not unique two-part pairs, so callers can fall back to a plain list.
export function variantMatrix(members, cell) {
  const parts = members.map((p) => String(p.variant || '').split(' / '));
  if (!members.length || !parts.every((x) => x.length === 2) || new Set(parts.map((x) => x.join('|'))).size !== members.length) return null;
  const rows = [...new Set(parts.map((x) => x[0]))]; const cols = [...new Set(parts.map((x) => x[1]))];
  const at = (r, c) => members[parts.findIndex((x) => x[0] === r && x[1] === c)];
  return `<div class="table-responsive"><table class="vmatrix"><thead><tr><th></th>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr><th class="rowh">${esc(r)}</th>${cols.map((c) => { const p = at(r, c); return `<td>${p ? cell(p) : '<span class="text-body-secondary">–</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// Simple incremental "load more" list rendering (keeps the DOM small).
export function pager($container, items, rowFn, pageSize = 50, empty = '') {
  let shown = 0;
  const more = () => {
    const chunk = items.slice(shown, shown + pageSize);
    shown += chunk.length;
    $container.find('.pager-more').remove();
    $container.append(chunk.map(rowFn).join(''));
    if (shown < items.length) $container.append(`<button class="list-row pager-more justify-content-center text-primary">Show more (${items.length - shown} remaining)</button>`);
  };
  $container.empty();
  if (!items.length) { $container.html(empty); return; }
  $container.off('click.pager').on('click.pager', '.pager-more', more);
  more();
}
