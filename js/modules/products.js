// Products & categories.
import * as UI from '../core/ui.js';
import { esc, fmtNum, fmtQty, debounce, compressImage, AppError, uuid, clean, lc, round2, num } from '../core/utils.js';
import { money, pager, variantMatrix } from '../core/views.js';
import * as Auth from '../services/auth.js';
import * as Catalog from '../services/catalog.js';
import * as Posting from '../services/posting.js';
import * as Scanner from '../scanner/scanner.js';

const $ = window.jQuery;
const UNITS = ['pcs', 'book', 'copy', 'pack', 'packet', 'dozen', 'box', 'ream', 'pad', 'roll', 'set', 'pair', 'm', 'ft', 'kg', 'g', 'ltr', 'ml'];
// Starting categories for a bookstore & stationery shop. Only missing ones are added; the owner can rename or delete them.
const SUGGESTED_CATEGORIES = [
  'Fiction', 'Non-fiction', 'School textbooks', 'Children', 'Urdu books', 'Islamic books', 'Guides & assessment',
  'Pens & pencils', 'Copies & notebooks', 'Paper & files', 'Art & craft', 'Office supplies', 'School bags & boxes', 'Gift items',
];
const kindBadge = (kind) => `<span class="kind-badge kind-${kind || 'other'}">${esc(Posting.PRODUCT_KINDS[kind] || Posting.PRODUCT_KINDS.other)}</span>`;

// Internal EAN-13 barcode in the "in-store" 20-29 prefix range.
function generateBarcode() {
  let tries = 0; let code;
  do {
    const digits = '2' + String(Math.floor(Math.random() * 10)) + Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b % 10).join('');
    const sum = [...digits].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
    code = digits + ((10 - (sum % 10)) % 10);
  } while (Catalog.findByCode(code) && ++tries < 20);
  return code;
}

export async function editProduct(product = null, prefill = {}) {
  // Legacy products (saved before types existed) start as 'other'; new products start as a book.
  const p = { unit: 'pcs', trackStock: true, active: 1, kind: product ? 'other' : 'book', ...prefill, ...(product || {}) };
  let image = p.image || '';
  const cats = Catalog.allCategories();
  const result = await UI.formModal({
    title: product ? 'Edit product' : 'New product', size: 'lg',
    body: `<div class="row g-2">
      <div class="col-12"><div class="kind-picker" role="radiogroup" aria-label="Product type">
        ${Object.entries(Posting.PRODUCT_KINDS).map(([k, label]) => `<label class="kind-option"><input type="radio" name="kind" value="${k}" ${p.kind === k ? 'checked' : ''}><span><i class="bi bi-${k === 'book' ? 'book' : k === 'stationery' ? 'pencil' : 'box-seam'}"></i>${label}</span></label>`).join('')}
      </div></div>
      <div class="col-12"><label class="form-label">Title / product name *</label><input name="name" class="form-control" required maxlength="150" value="${esc(p.name)}"></div>
      <div class="col-6 col-md-4"><label class="form-label">Author</label><input name="author" class="form-control" maxlength="120" value="${esc(p.author)}"></div>
      <div class="col-6 col-md-4"><label class="form-label">Publisher / brand</label><input name="publisher" class="form-control" maxlength="120" value="${esc(p.publisher)}"></div>
      <div class="col-6 col-md-4"><label class="form-label">SKU / code</label><input name="sku" class="form-control" value="${esc(p.sku)}"></div>
      <div class="col-6 col-md-4"><label class="form-label">Barcode / ISBN</label><div class="input-group">
        <input name="barcode" class="form-control" value="${esc(p.barcode)}" inputmode="numeric" placeholder="ISBN-13 or EAN">
        <button type="button" class="btn btn-outline-secondary btn-scan-bc" title="Scan" aria-label="Scan barcode"><i class="bi bi-upc-scan"></i></button>
        <button type="button" class="btn btn-outline-secondary btn-gen-bc" title="Generate" aria-label="Generate barcode"><i class="bi bi-magic"></i></button></div></div>
      <div class="col-6 col-md-2"><label class="form-label">Category</label><select name="categoryId" class="form-select"><option value="">—</option>${UI.options(cats, p.categoryId)}</select></div>
      <div class="col-6 col-md-2"><label class="form-label">Unit</label><input name="unit" class="form-control" list="unit-list" value="${esc(p.unit)}"><datalist id="unit-list">${UNITS.map((u) => `<option value="${u}">`).join('')}</datalist></div>
      <div class="col-4"><label class="form-label">Purchase price</label><input name="purchasePrice" class="form-control" inputmode="decimal" value="${p.purchasePrice ?? ''}"></div>
      <div class="col-4"><label class="form-label">Sale price</label><input name="salePrice" class="form-control" inputmode="decimal" value="${p.salePrice ?? ''}"></div>
      <div class="col-4"><label class="form-label">Wholesale</label><input name="wholesalePrice" class="form-control" inputmode="decimal" value="${p.wholesalePrice ?? ''}"></div>
      <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" name="trackStock" id="pr-track" ${p.trackStock !== false ? 'checked' : ''}><label class="form-check-label" for="pr-track">Track stock (turn off for services)</label></div></div>
      <div class="col-4 stock-f"><label class="form-label">Opening stock</label><input name="openingStock" class="form-control" inputmode="decimal" value="${p.openingStock ?? ''}"></div>
      <div class="col-4 stock-f"><label class="form-label">Minimum stock</label><input name="minStock" class="form-control" inputmode="decimal" value="${p.minStock ?? ''}"></div>
      <div class="col-4 stock-f"><label class="form-label">Current stock</label><input class="form-control" value="${fmtQty(p.stock || 0)}" disabled></div>
      ${product ? (p.variant ? `<div class="col-12"><div class="variant-note"><i class="bi bi-diagram-3 me-1"></i>Variation <b>${esc(p.variant)}</b> of <b>${esc(p.groupName)}</b></div></div>` : '') : `<div class="col-12"><div class="variant-box">
        <div class="fw-semibold small mb-1"><i class="bi bi-diagram-3 me-1"></i>Sizes &amp; colours (optional)</div>
        <div class="small text-body-secondary mb-2">For uniforms and similar items. This creates one product for every size and colour, each with its own stock and barcode. You set them on the next step.</div>
        <div class="row g-2"><div class="col-6"><input name="sizes" class="form-control form-control-sm" placeholder="Sizes: S, M, L, XL" aria-label="Sizes"></div>
        <div class="col-6"><input name="colours" class="form-control form-control-sm" placeholder="Colours: White, Blue" aria-label="Colours"></div></div></div></div>`}
      <div class="col-12"><label class="form-label">Image</label><div class="d-flex align-items-center gap-2">
        <div class="thumb img-prev">${image ? `<img src="${image}" alt="" class="thumb">` : '<i class="bi bi-image"></i>'}</div>
        <input type="file" accept="image/*" class="form-control img-file"><button type="button" class="btn btn-outline-danger btn-img-rm ${image ? '' : 'd-none'}" aria-label="Remove image"><i class="bi bi-x"></i></button></div></div>
      ${product ? `<div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" name="active" id="pr-active" ${p.active ? 'checked' : ''}><label class="form-check-label" for="pr-active">Active (available for sale)</label></div></div>` : ''}
    </div>`,
    onShown: ($m) => {
      const sync = () => $m.find('.stock-f').toggleClass('d-none', !$m.find('#pr-track').prop('checked'));
      $m.on('change', '#pr-track', sync); sync();
      $m.find('.btn-gen-bc').on('click', () => $m.find('[name=barcode]').val(generateBarcode()));
      $m.find('.btn-scan-bc').on('click', async () => {
        $m.addClass('d-none'); $('.modal-backdrop').last().addClass('d-none');
        const code = await Scanner.scan();
        $m.removeClass('d-none'); $('.modal-backdrop').first().removeClass('d-none');
        if (code) $m.find('[name=barcode]').val(code);
      });
      $m.find('.img-file').on('change', async function () {
        const f = this.files[0]; if (!f) return;
        try { image = await compressImage(f); $m.find('.img-prev').html(`<img src="${image}" alt="" class="thumb">`); $m.find('.btn-img-rm').removeClass('d-none'); } catch (e) { UI.toastError(e); }
      });
      $m.find('.btn-img-rm').on('click', function () { image = ''; $m.find('.img-prev').html('<i class="bi bi-image"></i>'); $(this).addClass('d-none'); $m.find('.img-file').val(''); });
      $m.find('[name=name]').trigger('focus');
    },
    onSubmit: async (v) => {
      if (v.salePrice === '' && !product) throw new AppError('Enter a sale price.');
      // With sizes/colours nothing is saved yet: the next step collects each variation's barcode, prices and stock.
      if (!product && variantCombos(v.sizes, v.colours).length) return { variants: v };
      const saved = await Posting.saveProduct({ ...v, id: product?.id, image, active: product ? v.active : true });
      UI.toast(product ? 'Product updated' : 'Product added');
      return saved;
    },
  });
  if (result?.variants) return createVariants(result.variants, image);
  return result;
}

// "S, M, L" + "White, Blue" -> one entry per size/colour pair. Either list may be empty.
const splitList = (s) => [...new Set(String(s || '').split(/[,،]/).map((x) => x.trim()).filter(Boolean))];
function variantCombos(sizes, colours) {
  const S = splitList(sizes); const C = splitList(colours);
  if (!S.length && !C.length) return [];
  const out = [];
  for (const s of S.length ? S : ['']) for (const c of C.length ? C : ['']) out.push({ label: [s, c].filter(Boolean).join(' / ') });
  if (out.length > 60) throw new AppError('That makes more than 60 variations. Create them as separate products instead.');
  return out;
}

// Step 2 of "Sizes & colours": a row per variation. Each becomes its own product (own stock, barcode, price),
// linked to its siblings by groupId so sales, purchases, returns and ledgers all work per size and colour.
// opts: { groupId, combos, title } to add to an existing group instead of starting a new one.
async function createVariants(base, image, opts = {}) {
  const combos = opts.combos || variantCombos(base.sizes, base.colours);
  const groupId = opts.groupId || uuid();
  const code = (label) => label.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
  const input = (name, value = '', extra = '') => `<input name="${name}" class="form-control form-control-sm" inputmode="decimal" value="${esc(value)}" ${extra}>`;
  const count = await UI.formModal({
    title: opts.title || `Variations of ${base.name}`, size: 'lg', submitLabel: `Create ${combos.length} product${combos.length === 1 ? '' : 's'}`,
    body: `<p class="small text-body-secondary">Set the barcode, prices and opening stock for each variation. Prices can differ (for example a larger size can cost more). Leave a barcode empty if it has none.</p>
      <div class="table-responsive"><table class="table table-sm align-middle variant-table mb-0">
        <thead><tr><th>Variation</th><th>Barcode</th><th>Sale</th><th>Cost</th><th>Wholesale</th><th>Stock</th></tr></thead>
        <tbody>${combos.map((c, i) => `<tr><td class="text-nowrap fw-semibold">${esc(c.label)}</td>
          <td>${input(`bc_${i}`, '', 'maxlength="60" style="min-width:120px"')}</td>
          <td>${input(`sp_${i}`, base.salePrice)}</td><td>${input(`pp_${i}`, base.purchasePrice)}</td><td>${input(`wp_${i}`, base.wholesalePrice)}</td><td>${input(`os_${i}`, base.openingStock)}</td></tr>`).join('')}</tbody></table></div>`,
    onSubmit: async (v) => {
      const items = combos.map((c, i) => ({
        ...c, barcode: clean(v[`bc_${i}`], 60), sku: clean(base.sku, 60) ? `${clean(base.sku, 60)}-${code(c.label)}` : '',
        salePrice: v[`sp_${i}`], purchasePrice: v[`pp_${i}`], wholesalePrice: v[`wp_${i}`], openingStock: v[`os_${i}`],
      }));
      // Check everything up front so a clash doesn't leave some variations created and others not.
      const used = (field, value) => Catalog.allProducts().some((p) => p[field] && lc(p[field]) === lc(value));
      const seen = new Set();
      for (const it of items) {
        for (const [field, label] of [['barcode', 'Barcode'], ['sku', 'SKU']]) {
          if (!it[field]) continue;
          const key = `${field}:${lc(it[field])}`;
          if (seen.has(key) || used(field, it[field])) throw new AppError(`${label} ${it[field]} is already used.`);
          seen.add(key);
        }
      }
      let done = 0;
      try {
        for (const it of items) {
          await Posting.saveProduct({
            name: `${base.name} (${it.label})`, sku: it.sku, barcode: it.barcode, kind: base.kind, author: base.author, publisher: base.publisher,
            categoryId: base.categoryId, unit: base.unit, purchasePrice: it.purchasePrice, salePrice: it.salePrice, wholesalePrice: it.wholesalePrice,
            minStock: base.minStock, openingStock: it.openingStock, trackStock: base.trackStock, image, active: true,
            groupId, groupName: base.name, variant: it.label,
          });
          done++;
        }
      } catch (err) {
        throw new AppError(done ? `${done} of ${items.length} were created before this error: ${err.message}` : err.message);
      }
      UI.toast(`${done} variation${done === 1 ? '' : 's'} added`);
      return done;
    },
  });
  return count || 0;
}

async function manageCategories() {
  const render = () => Catalog.allCategories().map((c) => {
    const n = Catalog.allProducts().filter((p) => p.categoryId === c.id).length;
    return `<div class="list-row"><div class="main"><div class="title">${esc(c.name)}</div><div class="sub">${n} product(s)</div></div>
      <button class="btn btn-sm btn-light btn-cat-edit" data-id="${esc(c.id)}" aria-label="Rename"><i class="bi bi-pencil"></i></button>
      <button class="btn btn-sm btn-light btn-cat-del" data-id="${esc(c.id)}" aria-label="Delete"><i class="bi bi-trash"></i></button></div>`;
  }).join('') || UI.emptyState('No categories yet', 'tags');
  const m = UI.modal({ title: 'Categories', body: `<form class="input-group mb-2 cat-add"><input class="form-control" placeholder="New category name" required><button class="btn btn-primary">Add</button></form>
    <button class="btn btn-outline-primary w-100 mb-3 btn-suggest"><i class="bi bi-magic me-1"></i>Add bookstore &amp; stationery suggestions</button>
    <div class="list-card cat-list">${render()}</div>` });
  const refresh = () => m.$el.find('.cat-list').html(render());
  m.$el.on('click', '.btn-suggest', async function () {
    const have = new Set(Catalog.allCategories().map((c) => c.name.toLowerCase()));
    const missing = SUGGESTED_CATEGORIES.filter((n) => !have.has(n.toLowerCase()));
    if (!missing.length) return UI.toast('Suggested categories are already added');
    try {
      for (const name of missing) await Posting.saveCategory({ name });
      refresh(); UI.toast(`${missing.length} categories added`);
    } catch (err) { UI.toastError(err); }
  });
  m.$el.find('.cat-add').on('submit', async (e) => {
    e.preventDefault();
    const $i = $(e.target).find('input');
    try { await Posting.saveCategory({ name: $i.val() }); $i.val(''); refresh(); } catch (err) { UI.toastError(err); }
  });
  m.$el.on('click', '.btn-cat-edit', async function () {
    const c = Catalog.category(this.dataset.id);
    const name = prompt('Category name', c.name);
    if (name === null) return;
    try { await Posting.saveCategory({ id: c.id, name }); refresh(); } catch (err) { UI.toastError(err); }
  });
  m.$el.on('click', '.btn-cat-del', async function () {
    try { await Posting.deleteCategory(this.dataset.id); refresh(); } catch (err) { UI.toastError(err); }
  });
  await m.closed;
}

// All variations of one item, in the order they were created (so sizes stay S, M, L rather than alphabetical).
const groupMembers = Catalog.groupMembers;
const isLow = (p) => p.trackStock !== false && p.stock <= (p.minStock || 0);

function groupSummary(groupId, sample) {
  const all = groupMembers(groupId);
  const live = all.filter((p) => p.active);
  const prices = live.map((p) => p.salePrice || 0);
  return {
    id: groupId, name: sample.groupName || sample.name, kind: sample.kind, image: sample.image, count: all.length, active: live.length,
    min: Math.min(...prices), max: Math.max(...prices),
    stock: live.filter((p) => p.trackStock !== false).reduce((s, p) => s + (p.stock || 0), 0),
    low: live.filter(isLow).length, unit: sample.unit, labels: all.map((p) => p.variant).filter(Boolean).join(', '),
  };
}

function groupRow(g) {
  const price = g.active ? (g.min === g.max ? money(g.min) : `${money(g.min)} – ${fmtNum(g.max)}`) : '—';
  return `<button class="list-row" data-group="${esc(g.id)}">
    ${g.image ? `<img class="thumb" src="${g.image}" alt="" loading="lazy">` : UI.avatar(g.name)}
    <div class="main"><div class="title">${esc(g.name)} ${kindBadge(g.kind)} <span class="var-badge"><i class="bi bi-diagram-3"></i>${g.count}</span></div>
      <div class="sub">${esc(g.labels || '—')}</div></div>
    <div class="end"><div class="fw-semibold money">${price}</div>
      <div class="sub ${g.low ? 'text-danger fw-semibold' : ''}">${fmtQty(g.stock)} ${esc(g.unit)}${g.low ? ` · ${g.low} low` : ''}</div></div>
    <i class="bi bi-chevron-right text-body-secondary"></i></button>`;
}

// Stock grid for one item with variations. With "size / colour" labels it is a grid; otherwise a plain list.
// Adds sizes/colours to an existing group. In a size x colour group the grid is kept complete: a new size is
// created in every existing colour and a new colour in every existing size. Combinations that exist are skipped.
async function addToGroup(groupId) {
  const members = groupMembers(groupId);
  if (!members.length) return 0;
  const name = members[0].groupName || members[0].name;
  const parts = members.map((p) => String(p.variant || '').split(' / '));
  const grid = parts.every((x) => x.length === 2);
  const have = new Set(members.map((p) => lc(p.variant)));
  const union = (old, add) => { const seen = new Set(old.map(lc)); return [...old, ...add.filter((x) => !seen.has(lc(x)) && seen.add(lc(x)))]; };
  const first = (i) => [...new Map(parts.map((x) => [lc(x[i]), x[i]])).values()];
  const tpl = members[members.length - 1]; // the newest variation supplies the default prices
  const picked = await UI.formModal({
    title: `Add to ${name}`, submitLabel: 'Next',
    body: grid
      ? `<p class="small text-body-secondary">Existing sizes: <b>${esc(first(0).join(', '))}</b><br>Existing colours: <b>${esc(first(1).join(', '))}</b><br>Enter only what is new. A new size is created in every colour, and a new colour in every size.</p>
         <div class="row g-2"><div class="col-6"><label class="form-label">New sizes</label><input name="sizes" class="form-control" placeholder="e.g. XL, XXL"></div>
         <div class="col-6"><label class="form-label">New colours</label><input name="colours" class="form-control" placeholder="e.g. Grey"></div></div>`
      : `<p class="small text-body-secondary">Existing: <b>${esc(members.map((p) => p.variant).filter(Boolean).join(', '))}</b></p>
         <label class="form-label">New variations</label><input name="list" class="form-control" placeholder="e.g. 34, 36">`,
    onSubmit: async (v) => {
      let combos;
      if (grid) {
        const S = union(first(0), splitList(v.sizes)); const C = union(first(1), splitList(v.colours));
        combos = S.flatMap((s) => C.map((c) => ({ label: `${s} / ${c}` }))).filter((c) => !have.has(lc(c.label)));
      } else combos = splitList(v.list).filter((l) => !have.has(lc(l))).map((label) => ({ label }));
      if (!combos.length) throw new AppError('Enter at least one new size or colour that is not already in this item.');
      if (combos.length > 60) throw new AppError('That makes more than 60 variations. Add fewer at a time.');
      return { combos };
    },
  });
  if (!picked) return 0;
  // Recover the base SKU from the newest variation ("UNI-SH-M-Blue" -> "UNI-SH") so new SKUs follow the same pattern.
  const suffix = `-${String(tpl.variant || '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}`;
  const baseSku = tpl.sku && tpl.sku.endsWith(suffix) ? tpl.sku.slice(0, -suffix.length) : '';
  const base = {
    name, sku: baseSku, kind: tpl.kind, author: tpl.author, publisher: tpl.publisher, categoryId: tpl.categoryId, unit: tpl.unit,
    salePrice: tpl.salePrice, purchasePrice: tpl.purchasePrice, wholesalePrice: tpl.wholesalePrice, minStock: tpl.minStock,
    openingStock: '', trackStock: tpl.trackStock !== false,
  };
  return createVariants(base, tpl.image || '', { groupId, combos: picked.combos, title: `Add to ${name}` });
}

// Removes whole sizes and/or colours from a group (every variation that has them). A variation with no sales,
// purchases or stock movements is deleted; one with history is kept as inactive, the same rule as deleting a product.
async function removeFromGroup(groupId) {
  const members = groupMembers(groupId);
  if (!members.length) return 0;
  const parts = members.map((p) => String(p.variant || '').split(' / '));
  const grid = parts.every((x) => x.length === 2);
  const uniq = (i) => [...new Map(parts.map((x) => [lc(x[i]), x[i]])).values()];
  const options = (grid
    ? [...uniq(0).map((v) => ({ title: v, note: 'size', test: (x) => lc(x[0]) === lc(v) })), ...uniq(1).map((v) => ({ title: v, note: 'colour', test: (x) => lc(x[1]) === lc(v) }))]
    : members.map((p, i) => ({ title: p.variant || p.name, note: '', test: (_x, j) => j === i }))
  ).map((o) => ({ ...o, items: members.filter((p, j) => o.test(parts[j], j)) }))
    .filter((o) => o.items.some((p) => p.active)); // nothing left to remove if all are already inactive
  if (!options.length) { UI.toast('Every variation here is already inactive', 'warning'); return 0; }
  const stockOf = (items) => items.filter((p) => p.active && p.trackStock !== false).reduce((s, p) => s + (p.stock || 0), 0);
  const unit = members[0].unit;
  const picked = await UI.formModal({
    title: `Remove from ${members[0].groupName || members[0].name}`, submitLabel: 'Remove selected', submitClass: 'btn-danger',
    body: `<p class="small text-body-secondary">${grid ? 'Pick sizes or colours to remove. Every variation with that size or colour goes.' : 'Pick the variations to remove.'}</p>
      <div class="rm-list">${options.map((o, i) => `<label class="rm-option"><input type="checkbox" name="o${i}"><span class="rm-main"><b>${esc(o.title)}</b>${o.note ? ` <span class="text-body-secondary">${o.note}</span>` : ''}</span>
        <span class="rm-sub">${o.items.filter((p) => p.active).length} variation${o.items.filter((p) => p.active).length === 1 ? '' : 's'} · ${fmtQty(stockOf(o.items))} ${esc(unit)}</span></label>`).join('')}</div>`,
    onSubmit: async (v) => {
      const chosen = options.filter((_o, i) => v[`o${i}`]);
      if (!chosen.length) throw new AppError('Tick at least one to remove.');
      return { items: [...new Map(chosen.flatMap((o) => o.items).map((p) => [p.id, p])).values()], names: chosen.map((o) => o.title) };
    },
  });
  if (!picked) return 0;
  const stock = stockOf(picked.items);
  const ok = await UI.confirmDialog(`Remove ${picked.names.join(', ')} (${picked.items.length} variation${picked.items.length === 1 ? '' : 's'})? ${stock ? `Up to ${fmtQty(stock)} ${unit} of recorded stock may go with them. ` : ''}Variations that have sales or purchases are kept as inactive instead of being deleted.`, { title: 'Remove variations', okLabel: 'Remove', okClass: 'btn-danger' });
  if (!ok) return 0;
  let deleted = 0; let kept = 0; let failed = 0; let lastErr = null;
  for (const p of picked.items) {
    try { (await Posting.deleteProduct(p.id)) === 'deleted' ? deleted++ : kept++; } catch (e) { failed++; lastErr = e; }
  }
  if (failed) UI.toastError(new AppError(`${failed} could not be removed: ${lastErr.message}`));
  if (deleted || kept) UI.toast(`${deleted} removed${kept ? `, ${kept} kept as inactive (has history)` : ''}`);
  return deleted + kept;
}

// Saves changes to existing products one by one (each save is its own transaction). Every field the product already has
// is passed through, so only the given changes differ. Returns how many were saved.
async function updateProducts(items) {
  let done = 0; let lastErr = null;
  for (const { p, changes } of items) {
    try { await Posting.saveProduct({ ...p, ...changes, active: !!p.active }); done++; } catch (e) { lastErr = e; }
  }
  if (done < items.length) throw new AppError(`${done} of ${items.length} were saved. ${lastErr.message}`);
  return done;
}

// Change the sale / cost / wholesale price of every variation in one dialog (variations can have different prices).
async function editGroupPrices(groupId) {
  const members = Catalog.groupMembers(groupId);
  if (!members.length) return 0;
  const name = members[0].groupName || members[0].name;
  const pin = (n, v) => `<input name="${n}" class="form-control form-control-sm" inputmode="decimal" value="${esc(v ?? '')}">`;
  const n = await UI.formModal({
    title: `Prices: ${name}`, size: 'lg', submitLabel: 'Save prices',
    body: `<p class="small text-body-secondary">Each variation has its own prices. To give them all the same price, type it in the first row and tap <b>Apply to all</b>.</p>
      <div class="table-responsive"><table class="table table-sm align-middle variant-table mb-0">
        <thead><tr><th>Variation</th><th>Sale</th><th>Cost</th><th>Wholesale</th></tr></thead>
        <tbody><tr class="table-light"><td class="small"><button type="button" class="btn btn-sm btn-outline-secondary btn-apply-all">Apply to all</button></td>
          <td><input class="form-control form-control-sm all-s" inputmode="decimal" placeholder="Sale"></td><td><input class="form-control form-control-sm all-c" inputmode="decimal" placeholder="Cost"></td><td><input class="form-control form-control-sm all-w" inputmode="decimal" placeholder="Wholesale"></td></tr>
        ${members.map((p, i) => `<tr><td class="text-nowrap fw-semibold">${esc(p.variant || p.name)}${p.active ? '' : ' <span class="badge text-bg-secondary">Inactive</span>'}</td>
          <td>${pin(`s_${i}`, p.salePrice)}</td><td>${pin(`c_${i}`, p.purchasePrice)}</td><td>${pin(`w_${i}`, p.wholesalePrice)}</td></tr>`).join('')}</tbody></table></div>`,
    onShown: ($m) => {
      $m.on('click', '.btn-apply-all', () => {
        for (const [k, sel] of [['s', '.all-s'], ['c', '.all-c'], ['w', '.all-w']]) {
          const v = $m.find(sel).val(); if (v !== '') $m.find(`[name^=${k}_]`).val(v);
        }
      });
      $m.find('[name=s_0]').trigger('focus');
    },
    onSubmit: async (v) => {
      const items = members.map((p, i) => ({ p, changes: { salePrice: v[`s_${i}`], purchasePrice: v[`c_${i}`], wholesalePrice: v[`w_${i}`] } }))
        .filter(({ p, changes }) => round2(num(changes.salePrice)) !== round2(p.salePrice || 0) || round2(num(changes.purchasePrice)) !== round2(p.purchasePrice || 0) || round2(num(changes.wholesalePrice)) !== round2(p.wholesalePrice || 0));
      if (!items.length) throw new AppError('No prices were changed.');
      const done = await updateProducts(items);
      UI.toast(`Prices updated for ${done} variation${done === 1 ? '' : 's'}`);
      return done;
    },
  });
  return n || 0;
}

// Rename an item (the item name and every variation's name) and/or move all its variations to another category.
async function editGroupItem(groupId) {
  const members = Catalog.groupMembers(groupId);
  if (!members.length) return 0;
  const name = members[0].groupName || members[0].name;
  const cats = Catalog.allCategories();
  const n = await UI.formModal({
    title: `Edit ${name}`, submitLabel: 'Save',
    body: `<div class="row g-2"><div class="col-12"><label class="form-label">Item name</label><input name="name" class="form-control" maxlength="120" value="${esc(name)}">
      <div class="form-text">Each variation is named "<i>item name</i> (size / colour)", so renaming updates all ${members.length}.</div></div>
      <div class="col-12"><label class="form-label">Category (all variations)</label><select name="categoryId" class="form-select"><option value="__keep">Keep as is</option><option value="">— none —</option>${UI.options(cats, '__keep')}</select></div></div>`,
    onSubmit: async (v) => {
      const newName = clean(v.name, 120);
      if (!newName) throw new AppError('Enter the item name.');
      const items = members.map((p) => {
        const changes = {};
        if (newName !== name) { changes.groupName = newName; changes.name = p.variant ? `${newName} (${p.variant})` : newName; }
        if (v.categoryId !== '__keep' && v.categoryId !== (p.categoryId || '')) changes.categoryId = v.categoryId;
        return { p, changes };
      }).filter((x) => Object.keys(x.changes).length);
      if (!items.length) throw new AppError('Nothing was changed.');
      const done = await updateProducts(items);
      UI.toast(`${done} variation${done === 1 ? '' : 's'} updated`);
      return done;
    },
  });
  return n || 0;
}

async function groupView(groupId, openProduct, redraw, canEdit) {
  const members = groupMembers(groupId);
  if (!members.length) return;
  const name = members[0].groupName || members[0].name;
  const live = members.filter((p) => p.active);
  const prices = live.map((p) => p.salePrice || 0);
  const totalStock = live.filter((p) => p.trackStock !== false).reduce((s, p) => s + (p.stock || 0), 0);
  const cell = (p) => `<button class="vcell ${isLow(p) ? 'low' : ''} ${p.active ? '' : 'off'}" data-id="${esc(p.id)}" title="${esc(p.name)}">
    ${p.trackStock === false ? '–' : fmtQty(p.stock)}<small>${fmtNum(p.salePrice)}</small></button>`;
  const matrix = variantMatrix(members, cell);
  let body;
  if (matrix) {
    body = `${matrix}<div class="small text-body-secondary mt-2">Each box shows stock, with the sale price underneath. Tap one to edit, adjust stock or see its ledger.</div>`;
  } else {
    body = `<div class="list-card">${members.map((p) => `<button class="list-row" data-id="${esc(p.id)}">
      <div class="main"><div class="title">${esc(p.variant || p.name)} ${p.active ? '' : '<span class="badge text-bg-secondary">Inactive</span>'}</div><div class="sub">${esc([p.sku, p.barcode].filter(Boolean).join(' · ') || '—')}</div></div>
      <div class="end"><div class="fw-semibold money">${money(p.salePrice)}</div><div class="sub ${isLow(p) ? 'text-danger fw-semibold' : ''}">${p.trackStock === false ? 'service' : `${fmtQty(p.stock)} ${esc(p.unit)}`}</div></div></button>`).join('')}</div>`;
  }
  const m = UI.modal({
    title: name, size: 'lg',
    footer: canEdit ? (Auth.can('product.delete') ? '<button class="btn btn-outline-danger me-auto btn-remove-var"><i class="bi bi-dash-lg me-1"></i>Remove size or colour</button>' : '<span class="me-auto"></span>')
      + '<button class="btn btn-light btn-edit-prices"><i class="bi bi-tags me-1"></i>Edit prices</button><button class="btn btn-light btn-edit-item"><i class="bi bi-pencil me-1"></i>Rename</button>'
      + '<button class="btn btn-primary btn-add-var"><i class="bi bi-plus-lg me-1"></i>Add size or colour</button>' : null,
    body: `<div class="d-flex flex-wrap gap-3 small mb-3">
        <div>Variations <b>${members.length}</b></div>
        <div>Total stock <b>${fmtQty(totalStock)} ${esc(members[0].unit)}</b></div>
        <div>Price <b>${live.length ? (Math.min(...prices) === Math.max(...prices) ? money(prices[0]) : `${money(Math.min(...prices))} – ${fmtNum(Math.max(...prices))}`) : '—'}</b></div>
        ${members.filter(isLow).length ? `<div class="text-danger fw-semibold">${members.filter(isLow).length} low or out</div>` : ''}</div>${body}`,
  });
  m.$el.on('click', '[data-id]', async function () {
    const p = Catalog.product(this.dataset.id);
    m.close(); await m.closed;
    openProduct(p);
  });
  m.$el.on('click', '.btn-add-var', async () => {
    m.close(); await m.closed;
    if (await addToGroup(groupId)) redraw();
    groupView(groupId, openProduct, redraw, canEdit); // reopen so the new boxes are visible
  });
  m.$el.on('click', '.btn-edit-prices', async () => {
    m.close(); await m.closed;
    if (await editGroupPrices(groupId)) redraw();
    groupView(groupId, openProduct, redraw, canEdit);
  });
  m.$el.on('click', '.btn-edit-item', async () => {
    m.close(); await m.closed;
    if (await editGroupItem(groupId)) redraw();
    groupView(groupId, openProduct, redraw, canEdit);
  });
  m.$el.on('click', '.btn-remove-var', async () => {
    m.close(); await m.closed;
    if (await removeFromGroup(groupId)) redraw();
    groupView(groupId, openProduct, redraw, canEdit); // reopens only if the group still has variations
  });
  await m.closed;
}

async function renderList(el) {
  const $el = $(el).off();
  const canEdit = Auth.can('product.edit');
  $el.html(UI.pageHeader('Products', canEdit ? `<button class="btn btn-light btn-sm btn-cats"><i class="bi bi-tags"></i><span class="d-none d-sm-inline"> Categories</span></button><button class="btn btn-primary btn-sm btn-add"><i class="bi bi-plus-lg"></i> Add</button>` : '') + `
    <div class="filters">
      <div class="input-group flex-grow-2"><input type="search" class="form-control q" placeholder="Search name, SKU, barcode…"><button class="btn btn-outline-secondary btn-scan" aria-label="Scan"><i class="bi bi-upc-scan"></i></button></div>
      <select class="form-select f-kind"><option value="">All types</option>${Object.entries({ book: 'Books', stationery: 'Stationery', other: 'Other items' }).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <select class="form-select f-cat"><option value="">All categories</option>${UI.options(Catalog.allCategories(), '')}</select>
      <select class="form-select f-status"><option value="active">Active</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="inactive">Inactive</option><option value="all">All</option></select>
    </div>
    <div class="small text-body-secondary mb-2 summary"></div>
    <div class="list-card list"></div>`);
  const draw = () => {
    const q = $el.find('.q').val();
    const cat = $el.find('.f-cat').val() || null;
    const f = $el.find('.f-status').val();
    const kind = $el.find('.f-kind').val();
    const list = Catalog.searchProducts(q, { limit: Infinity, categoryId: cat, includeInactive: true }).filter((p) => {
      if (kind && (p.kind || 'other') !== kind) return false;
      if (f === 'all') return true;
      if (f === 'inactive') return !p.active;
      if (!p.active) return false;
      if (f === 'low') return p.trackStock !== false && p.stock <= (p.minStock || 0);
      if (f === 'out') return p.trackStock !== false && p.stock <= 0;
      return true;
    });
    // Variations of one item (e.g. every size and colour of a shirt) collapse into a single row.
    const rows = []; const seenGroups = new Set();
    for (const p of list) {
      if (!p.groupId) { rows.push(p); continue; }
      if (seenGroups.has(p.groupId)) continue;
      seenGroups.add(p.groupId);
      rows.push({ group: groupSummary(p.groupId, p) });
    }
    $el.find('.summary').text(`${rows.length} item(s)${seenGroups.size ? ` · ${seenGroups.size} with variations` : ''}`);
    pager($el.find('.list'), rows, (row) => {
      if (row.group) return groupRow(row.group);
      const p = row;
      const low = p.trackStock !== false && p.stock <= (p.minStock || 0);
      return `<button class="list-row" data-id="${esc(p.id)}">
        ${p.image ? `<img class="thumb" src="${p.image}" alt="" loading="lazy">` : UI.avatar(p.name)}
        <div class="main"><div class="title">${esc(p.name)} ${kindBadge(p.kind)} ${p.active ? '' : '<span class="badge text-bg-secondary">Inactive</span>'}</div>
          <div class="sub">${esc([p.author, p.publisher, p.sku, p.barcode, Catalog.category(p.categoryId)?.name].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="end"><div class="fw-semibold money">${money(p.salePrice)}</div>
          <div class="sub ${low ? 'text-danger fw-semibold' : ''}">${p.trackStock === false ? 'service' : `${fmtQty(p.stock)} ${esc(p.unit)}`}</div></div></button>`;
    }, 60, UI.emptyState('No products found', 'box-seam', canEdit ? '<button class="btn btn-primary btn-sm mt-3 btn-add">Add product</button>' : ''));
  };
  draw();
  $el.on('input', '.q', debounce(draw, 150));
  $el.on('change', '.f-cat, .f-status', draw);
  $el.on('click', '.btn-add', async () => { if (await editProduct()) draw(); });
  $el.on('click', '.btn-cats', async () => { await manageCategories(); renderList(el); });
  $el.on('click', '.btn-scan', async () => {
    const code = await Scanner.scan(); if (!code) return;
    const p = Catalog.findByCode(code);
    if (p) { $el.find('.q').val(code); draw(); } else if (canEdit && await UI.confirmDialog(`No product with barcode ${code}. Add a new product?`)) { if (await editProduct(null, { barcode: code })) draw(); }
    else UI.toast('No product found', 'warning');
  });
  const openProduct = (p) => {
    if (!canEdit) { location.hash = `#/stock/${encodeURIComponent(p.id)}`; return; }
    productActions(p, draw);
  };
  $el.on('click', '.list-row[data-id]', function () { openProduct(Catalog.product(this.dataset.id)); });
  $el.on('click', '.list-row[data-group]', function () { groupView(this.dataset.group, openProduct, draw, canEdit); });
}

async function productActions(p, redraw) {
  const m = UI.modal({ title: p.name, fullscreenMobile: false,
    body: `<div class="row small mb-3">
        ${p.author || p.publisher ? `<div class="col-12 mb-2 text-body-secondary">${[p.author && `by <b class="text-body">${esc(p.author)}</b>`, p.publisher && esc(p.publisher)].filter(Boolean).join(' · ')}</div>` : ''}
        ${p.variant ? `<div class="col-12 mb-2 text-body-secondary"><i class="bi bi-diagram-3 me-1"></i>Variation <b class="text-body">${esc(p.variant)}</b> of ${esc(p.groupName)}</div>` : ''}
        <div class="col-6">Type: <b>${esc(Posting.PRODUCT_KINDS[p.kind] || 'Other')}</b></div><div class="col-6">${p.barcode ? `Barcode / ISBN: <b>${esc(p.barcode)}</b>` : ''}</div>
        <div class="col-6">Sale: <b>${money(p.salePrice)}</b></div><div class="col-6">Wholesale: <b>${money(p.wholesalePrice)}</b></div>
        <div class="col-6">Cost: <b>${money(p.purchasePrice)}</b></div><div class="col-6">Stock: <b>${p.trackStock === false ? 'n/a' : fmtQty(p.stock) + ' ' + esc(p.unit)}</b></div>
        <div class="col-6">Margin: <b>${p.salePrice ? fmtNum(((p.salePrice - p.purchasePrice) / p.salePrice) * 100) + '%' : '—'}</b></div><div class="col-6">Min stock: <b>${fmtQty(p.minStock || 0)}</b></div></div>
      <div class="d-grid gap-2">
        <button class="btn btn-primary btn-edit"><i class="bi bi-pencil me-1"></i>Edit product</button>
        <a class="btn btn-outline-secondary" href="#/stock/${encodeURIComponent(p.id)}"><i class="bi bi-clock-history me-1"></i>Stock ledger</a>
        ${Auth.can('stock.adjust') && p.trackStock !== false ? `<a class="btn btn-outline-secondary" href="#/stock/adjust/${encodeURIComponent(p.id)}"><i class="bi bi-sliders me-1"></i>Adjust stock</a>` : ''}
        ${Auth.can('product.delete') ? '<button class="btn btn-outline-danger btn-del"><i class="bi bi-trash me-1"></i>Delete</button>' : ''}
      </div>` });
  m.$el.find('a').on('click', () => m.close());
  m.$el.find('.btn-edit').on('click', async () => { m.close(); await m.closed; if (await editProduct(p)) redraw(); });
  m.$el.find('.btn-del').on('click', async () => {
    m.close(); await m.closed;
    if (!await UI.confirmDialog(`Delete "${p.name}"? Products with transactions are deactivated instead.`, { okLabel: 'Delete', okClass: 'btn-danger' })) return;
    try { const r = await Posting.deleteProduct(p.id); UI.toast(r === 'deleted' ? 'Product deleted' : 'Product deactivated (has transactions)'); redraw(); } catch (e) { UI.toastError(e); }
  });
}

export default {
  async render(el) { await renderList(el); },
};
