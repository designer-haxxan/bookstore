# Bookstore & Stationery POS

Offline-first, mobile-first point of sale for bookshops and stationery shops, as a static PWA (no build step).
HTML5 · ES modules · jQuery · Bootstrap 5 · Bootstrap Icons · IndexedDB · Service Worker · eposwala login API.

## Features

- **POS sales**: search, camera/hardware barcode scan, cart with qty/rate/discount, bill discount, tax, cash/bank/credit/partial payments, change calculation, hold/resume, edit, void, returns, receipt printing. The cart survives page refresh.
- **Purchases**: suppliers, purchase rate, discount, paid/remaining, edit, void, returns. Can update product cost from the latest purchase.
- **Books & stationery catalogue**: each item is a *Book*, *Stationery* or *Other*. Books store author and publisher, and the barcode field takes the **ISBN-13** (scan it). Search finds titles by author or publisher. Units include book, copy, ream, pad, packet, dozen and roll.
- **Categories**: add your own, or use *Add bookstore & stationery suggestions* to get starting categories (Fiction, School textbooks, Urdu books, Pens & pencils, Copies & notebooks, and so on). Existing categories are never changed.
- **Variations (sizes & colours)**: for uniforms and similar items, enter sizes and colours on a new product and the app creates one product per combination (e.g. *Shirt (M / White)*). Each has its own barcode, prices, stock, sales and purchases, and they are linked by a shared group id. Variations are ordinary products, so no database change was needed. In *Books & Items* the variations of one item show as a single row (name, number of variations, price range, total stock). Tapping it opens a size × colour stock grid, with low-stock boxes in red; tap any box to edit it, adjust its stock or see its ledger. To add a size or colour later, open the item's grid and tap *Add size or colour*: a new size is created in every existing colour and a new colour in every existing size (combinations that already exist are skipped), and each new product defaults to the newest variation's prices. *Remove size or colour* removes every variation with the ticked sizes or colours: ones with no sales, purchases or stock movements are deleted, and ones with history are kept as inactive (the same rule as deleting a product); reactivate one with its *Active* switch. Variations can have different prices: the creation step has sale, cost and wholesale per variation; lists, tiles and the POS grid show a price range (and each box's own price), and every document, return and report uses each variation's own rate. In an item's grid, *Edit prices* changes the sale / cost / wholesale price of every variation in one dialog (with *Apply to all*), and *Rename* renames the item and all its variations and can move them to another category; neither touches stock, barcodes or whether a variation is active. Existing products can't be converted; create the new variations and set the old item inactive.
- **Products**: SKU, barcode (scan or generate EAN-13), unit, purchase/sale/wholesale prices, opening/min stock, compressed images, services (no stock).
- **Customers & suppliers**: contact info, opening balance, ledger/statement (print), payments.
- **Accounts / cash book**: cash, bank/wallet, income, expense, asset, liability accounts. Receipts, payments and transfers use double-entry ledger entries.
- **Stock**: current stock, low/out-of-stock, stock ledger per product, adjustments (add/remove/set count) with void.
- **Stock by variation**: on the *Stock* page the variations of one item are a single row (total stock, low-stock count, value). Tap it to expand a size × colour grid of current stock (tap a box for its ledger). *Count or adjust all* opens one adjustment with every variation prefilled with its current count, so a stock take only needs the changed numbers.
- **Variations in purchases and sales**: on the purchase and sale screens an item with variations is one tile (and one search row, or Enter after typing its name). It opens a size × colour grid where you type the quantity for each variation, with stock shown and a running total, and all the cart lines are created at once. Reopening the grid starts from what is already in the cart; a blank box removes that line. Scanning a barcode or typing a full variation name still adds that single variation. A saved purchase or sale shows the lines of such an item together with a quantity grid (tap the header to collapse). Returns work the same way: *Return items* shows an item with several variations as one block with a grid of return quantities (each box shows the maximum still returnable, and the block has its own *Return all*), and a saved return shows those lines grouped. Receipts and print-outs still list each variation as its own line.
- **Variations in reports**: *Product-wise sales*, *Product-wise purchases* and the *Stock report* show an item with several variations as one group row (sums of quantities and amounts; an average rate or unit cost is never summed) that expands to its sizes and colours. The *Group variations* switch turns this off and the expand/collapse button opens or closes every group. CSV export is always one row per variation, and printing always lists every variation.
- **Dashboard**: variations of one item count once in the Products and Inventory tiles, share one bar in *Top products*, and share one row in *Low stock* ("3 of 5 low" with each size's count).
- **Items inside ledgers**: in a customer or supplier ledger (page, statement view or ledger report) tap a Sale, Purchase or Return row to see the document's items under it, with the variations of one item (sizes / colours) grouped into a quantity grid; the row's own link still opens the document. Payment and refund rows don't expand in party ledgers. In the cash book and account ledgers every document row expands, since a cash document's only entry there is its payment. Printed statements and CSV stay as plain ledger rows.
- **Reports** (print + CSV): daily sales, sales by range, sales/purchase returns, product-wise sales/purchases, customer/supplier ledgers, receivables, payables, cash book, account ledger, daily closing, stock (as of date), profit summary.
- **Backup & restore**: versioned JSON with checksum, validation preview, replace or merge.
- **PWA**: installable, works fully offline after the first online login.

## Architecture

```
index.html              App shell (splash, login, layout)
manifest.json           PWA manifest
service-worker.js       Precache of shell + CDN libs; cache-first; /api/ requests never cached
css/app.css
js/app.js               Boot, auth gate + session expiry, router (lazy-loaded modules), connection badge, SW updates
js/config.js            Login API base URL, support phone, app/schema/backup versions
js/core/                utils, settings (LocalStorage), UI helpers, shared views
js/db/                  IndexedDB wrapper (atomic multi-store transactions) + schema
js/services/            auth, catalog (in-memory search index), posting engine, backup
js/modules/             dashboard, pos (sale + purchase), documents, products (books & stationery), stock, parties, vouchers, accounts, settings, backup
js/reports/             reports
js/printer/             ESC/POS encoder, receipt builder, Bluetooth/RawBT/browser printing
js/scanner/             camera scanning + keyboard-wedge scanner detection
```

### Storage

| Where | What |
|---|---|
| IndexedDB `disterp_pos` | All business data: products (with type, author, publisher), categories, customers, suppliers, accounts, sales + items, purchases + items, returns, vouchers, **ledger entries**, **stock moves**, adjustments, held sales, audit log, counters |
| LocalStorage | Settings (business profile, tax, prefixes, printer, theme), device preferences, `disterp.session` (`{ token, expiresAt, username }`), `disterp.settings`, `disterp.pref.*`, `disterp.draft.*`, and the shared phone id `minipos.deviceId` |

**Shared origin.** Every GitHub Pages site under `designer-haxxan.github.io` is the *same origin*, so all of them share one IndexedDB, LocalStorage and Cache Storage. This app therefore namespaces everything with `CONFIG.APP_ID` (`disterp`): database `disterp_pos`, keys `disterp.*`, caches `disterp-v*`. Its service worker deletes only its own caches, and rebuilds its cache if another app deleted it. The old shared database `saleapp_pos` (also used by AgriSale / pharmaSaleApp) is never modified. *Backup & Restore* offers to import it after showing its record counts. If you copy this app for another shop, **change `APP_ID`** in `js/config.js` and `service-worker.js`.

**Data integrity.** Each operation (sale, purchase, return, voucher, adjustment, edit, void) runs in **one IndexedDB transaction**. That transaction writes:

- the document and its lines
- stock moves and the cached product stock
- balanced double-entry ledger entries (the transaction is refused if they don't balance)
- the invoice counter
- the audit record

Any failure aborts everything. Document IDs are generated when the cart is created, so a double tap or a retry after a refresh is detected as a duplicate instead of saving twice. Invoice numbers (`SALE-000001`…) come from a counter inside the same transaction, backed by a unique index. Failed transactions don't consume numbers.

**Balances and reports are always derived from records.** Customer, supplier and account balances come from ledger entries. Stock-as-of-date comes from stock moves. The cached `product.stock` is updated in the same transaction and can be checked or rebuilt under *Settings → App & data*.

### Authentication

Login uses the eposwala API (`CONFIG.AUTH_API_BASE`, default `https://eposwala.com/api`):

```
POST /api/login   Content-Type: application/json
{ "username": "...", "password": "...", "deviceId": "..." }
2xx  → { "token": "...", "expiresAt": <unix ms>, "username": "..." }
!2xx → { "error": "missing_fields" | "invalid_credentials" | "device_mismatch" | "account_disabled" }
```

- **Login requires internet.** Each error code is shown as a specific message; anything else shows "Login failed. Try again."
- **One device per account.** `deviceId` is a UUID created once per browser and stored in `localStorage["minipos.deviceId"]`. The server binds the account to it, and logging out does not remove the binding. Moving to another phone goes through support (`CONFIG.SUPPORT_PHONE`).
- **Session.** `{ token, expiresAt, username }` is stored verbatim in `localStorage["disterp.session"]`. The POS works offline, including across restarts, until `expiresAt`. When it passes, the app returns to the login screen, both at startup and during use (checked every minute and on every navigation). Passwords are never stored.
- **Logout** only clears the local session; the API has no logout endpoint.
- **Permissions.** The logged-in account is the shop owner and gets every POS function. If the server ever adds a `role` field (`manager` / `cashier`) to the login response, the app's role permissions apply automatically.

### Offline behaviour

- The service worker precaches the shell, every module, icons, CDN libraries and the icon fonts. The app loads with no network at all.
- All POS work (sales, purchases, stock, payments, ledgers, reports, printing, scanning, backup) runs entirely on local data.
- The status badge shows **Online / Offline**.
- The app asks the browser for **persistent storage** so data is not evicted.

## Setup

### 1. Login API

Set `AUTH_API_BASE` and `SUPPORT_PHONE` in `js/config.js` if they differ from the defaults.

**CORS:** `https://eposwala.com/api/login` currently sends no CORS headers. Browsers can therefore only call it from pages served by **https://eposwala.com** itself. To run the app from another origin, including `localhost`, the API must return `Access-Control-Allow-Origin` for that origin and answer the `OPTIONS` preflight with `Access-Control-Allow-Headers: content-type`.

### 2. Run locally

The app needs to be served over HTTP (ES modules and service worker). `localhost` counts as a secure context. Login from `localhost` only works once the API allows that origin (see CORS above).

```bash
python -m http.server 8765
```

Then open http://localhost:8765.

### 3. Deploy

**GitHub Pages:** this repository is served from branch `main`, folder `/ (root)` (*Settings → Pages*), at https://designer-haxxan.github.io/DistERP/. All paths are relative, so the app works from that sub-path. `.nojekyll` makes Pages serve the files unchanged. Login from `github.io` only works once the eposwala API allows the origin `https://designer-haxxan.github.io` (see CORS above).


Host the folder on **https://eposwala.com** (e.g. an IIS site or virtual directory next to `/api`), or on any other HTTPS host once the API allows that origin. **HTTPS is required** for the service worker, camera and Web Bluetooth.

When you change any file, bump `VERSION` in `service-worker.js`. Installed apps update automatically the next time they are opened online (files are fetched bypassing the HTTP cache; the page reloads and POS carts are kept).

## Backup & restore

- **Export** downloads one JSON file:
  ```json
  { "format", "backupVersion", "appVersion", "schemaVersion", "createdAt", "createdBy", "counts", "checksum", "settings", "data": { ... } }
  ```
  `data` holds every collection. `checksum` is a SHA-256 of the data. No credentials are included.
- **Products in the restore preview**: after a backup file is validated, the preview groups its products by item, with the variations of one item (sizes / colours) under it, and tags each one against this device using the same rule as *Merge*: *new* (will be added), *newer in backup* (will be updated), *same* / *newer here* (kept as they are) and *only on this device* (kept by Merge, **deleted by Replace**, with a warning). The *Export backup* card says how many products, items and variations a new backup will contain.
- **Settings → App & data**: the card shows the catalogue size (products, items, and how many are sizes/colours). *Check data integrity* and *Recalculate stock* list stock problems grouped by item, with each variation's own figures (cached vs ledger, or was → now) under its item in the item's own order; single products appear as plain lines.
- **Import** validates everything before any data changes:
  - JSON structure
  - format and backup/schema versions
  - IDs and required fields for each record
  - duplicate records or document numbers
  - record counts against the header (detects truncation)
  - checksum (detects corruption or tampering)
  - ledger balance
  
  You then see the backup date and record counts. You can optionally download a safety backup first, then choose:
  - **Replace**: erases local data and loads the backup. You must type `REPLACE` to confirm. It runs in one transaction, so a failure leaves the existing data untouched.
  - **Merge**: adds missing records and updates records that are newer in the backup. Documents are merged together with their lines, ledger entries and stock moves, so edited documents are never double-counted. Document-number conflicts are skipped and listed. Stock caches are recomputed afterwards.

## Printing & scanning support

| Capability | Where it works | Notes |
|---|---|---|
| Web Bluetooth ESC/POS (58/80 mm) | Chrome/Edge on Android, Windows, macOS, Linux, ChromeOS (HTTPS) | Only **BLE** printers; most cheap "classic Bluetooth SPP" printers are not reachable from browsers. Not available in Safari, Firefox or any iOS browser. Known printer channels are tried first (18F0/2AF1, E781…/BEF8…, ISSC 4953…, FF00/FF02, AE30/AE01, FFE0/FFE1, FEE7/FEC7), then blind discovery. Data goes out in 20-byte chunks by default, with acknowledged writes when the printer supports them (Settings → Transfer speed: 20/100/180 bytes). Connecting retries 3×. The printer reconnects silently via `getDevices()` / `watchAdvertisements()` where supported. Print jobs are queued. |
| RawBT | Android | Free RawBT app bridges ESC/POS data to classic Bluetooth, USB and network printers. |
| Browser print | Everywhere | Uses 58/80 mm receipt CSS; works with AirPrint, system print services and PDF. Also used automatically as a fallback. |
| Urdu receipts | All print methods | Urdu/Arabic text (shop name, products, customers, footer…) is drawn with **Jameel Noori Nastaleeq** (`fonts/`, loaded only for Urdu characters via `unicode-range`). For ESC/POS (Bluetooth/RawBT), only lines that contain Urdu are rasterised and sent as `GS v 0` bitmaps; Latin lines stay as fast printer text. Image mode is selectable in *Settings → Printer → Urdu printing mode*: `GS v 0` (default) or `ESC *` for older printers. *Test print* includes Urdu lines. Font: "Free of charge for Urdu lovers" (embedding: preview & print). |
| Camera scanning | HTTPS on Android/iOS/desktop | Uses the native `BarcodeDetector` when available (Chrome Android), otherwise lazy-loads `html5-qrcode`. Camera permission errors show guidance and a manual-entry field. |
| Camera permission help | Android / iOS / desktop | Before requesting, the scanner explains and asks via an **Allow camera** tap. When blocked it diagnoses the cause and shows matching steps: *in-app browser* (WhatsApp/Facebook/Instagram → **Open in Chrome** button), *blocked by the phone* ("Permission denied by system": quick-settings Camera access, Android app permission for Chrome/Samsung Internet), *blocked for the site* (Chrome/Samsung Internet site settings; Chrome only lists a site after it has asked once, and an installed app's *App info → Permissions* can show nothing, which is normal) or *prompt dismissed*. It warns never to use *Clear & reset*, because that deletes the POS data. |
| Hardware scanners | Everywhere | USB/Bluetooth HID "keyboard wedge" scanners work in the search field and anywhere on the POS screen (fast keystrokes + Enter). |

## Known limitations

- **Data lives on the device.** There is no multi-device cloud sync of POS data. Use backups regularly; the dashboard reminds you after 7 days. To combine data from several devices, give each device different number prefixes (*Settings*) and use **Merge**.
- **Anyone with physical access can read local data.** The offline session gate is client-side. A person with the device and developer tools can read IndexedDB. Use device lock screens.
- **No user management in the app.** Accounts, passwords, device resets and disabling are handled on the eposwala server side. The API has no endpoints for them.
- **Cost of goods sold uses the last purchase price** recorded on each sale line, not FIFO or weighted average.
- **iOS has no Web Bluetooth.** Print via AirPrint or the browser dialog instead.
