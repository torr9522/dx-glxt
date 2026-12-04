# Accounting system

The accounting system is a lightweight server-resource ledger, not an order, invoice, payment or automatic renewal platform.

## Business model

One Resource equals one independently acquired resource. It has its own amount, cycle, dates, account, password, renewal URL and notes. Editing one resource never changes another resource from the same Merchant.

Merchant and acquisition method are separate. For example, a fictional Merchant can be `ExampleCloud` while acquisition method is `forum transfer`.

## Merchant

- Free-form name, normalized with trim+casefold for uniqueness.
- Create in Merchant manager or explicitly from the Resource editor Combobox. Typing, blur, Tab and cancel never create a Merchant; normalized exact matches bind the existing Merchant ID.
- Rename updates grouped display without moving Resource order.
- A referenced Merchant cannot be deleted; reassign or unlink Resources first.
- Resources without Merchant appear in `未指定商家`.

## Resource fields

Required: name.

Optional: Merchant, acquisition method, IP/address, contact, domain, purchase amount, estimated CNY, currency, billing cycle, purchase date, expiry date, renewal URL, compute specification, disk, server location, traffic, account, password and notes. The four server-configuration values are independent free text, are never inferred from the resource name/address, and blank input is stored as NULL. Contact is free-form non-sensitive resource contact information; it is not an email/URL field, login account or notes substitute. Billing cycle uses the fixed values 月付、季付、半年付、年付、一次性、其他. The editor uses a native Select so the current choice can always be replaced directly without first clearing text.

Purchase and expiry dates use `YYYY-MM-DD`. The editor exposes a text field for direct typing plus an adjacent native calendar trigger; frontend and backend both reject impossible dates. Currency is selected from CNY, USD, HKD, JPY, EUR, GBP, SGD and CAD. In the Resource editor only, the seven non-CNY options include Chinese names while their values remain the currency codes; `CNY` remains exactly `CNY`. Other values are rejected; schema 3 normalized previously stored nonstandard currencies to USD.

### Billing-cycle date assistance

Monthly, quarterly, half-yearly and yearly cycles represent 1, 3, 6 and 12 calendar months. Selecting or changing one of these cycles performs one calculation from the only populated date, or from the date most recently edited by the user in the current editor session. If both dates are empty, the first valid date entered after cycle selection fills the other date once. The dates are then independent: later manual edits are never continuously overwritten, and reopening an existing record does not recalculate saved values. One-time and other cycles never calculate dates.

Month arithmetic is based on calendar months, not fixed day counts or UTC timestamps. If the target month lacks the source day, the result is clamped to the target month's last day (`2026-01-31 + 1 month = 2026-02-28`; leap-year February produces the 29th). When an existing record has two dates but no edit direction in the newly opened session, purchase date is the deterministic fallback anchor for the first cycle change.

`estimated_cny` is a nullable two-decimal stored estimate calculated from `purchase_amount` and the selected currency. The editor updates it immediately and the backend recalculates it authoritatively when saving. Rates are fixed application constants: CNY 1.0000, USD 6.6628, HKD 0.8501, JPY 0.0415, EUR 7.2433, GBP 8.6773, SGD 5.1541 and CAD 4.6707 CNY per unit. They were derived once from the Bank of Canada daily average rates dated 2026-12-01, using CAD as the common official quote currency. No runtime exchange-rate API is used.

Accounting schema 3 normalized any stored nonstandard currency to USD and recalculated estimates once. Schema 4 additively adds nullable `contact`; schema 5 additively adds nullable `compute_spec`, `disk_spec`, `server_location` and `traffic_spec`. Old records remain valid with NULL server configuration. Blank currencies remain blank. New and updated records only accept the eight supported currencies (or an empty value).

Notes only store user text; structured values are not auto-appended.

## Views and search

- By server: each Resource is an independent row in fixed creation order.
- By Merchant: stable Merchant groups, Resources inside each group retain creation order.
- Both views use the same API data and shared `ViewToggle` UI.

The accounting navigation has two derived Resource scopes. `资源总览` contains undated and unexpired Resources plus expired Resources during seven complete Shanghai-calendar grace days. Starting on expired day 8, the same Resource ID appears only in `过期资源`. This is request-time classification over the existing row: no archive table, copied row, scheduled job or database write is involved. Editing, clearing or renewing the expiry date immediately reclassifies the Resource after the save response.

Search covers name, Merchant, acquisition method, address, contact, domain, account, renewal URL and notes. Password is deliberately excluded and never returned by contact searches.

The authenticated resource overview shows the resource account below its Merchant and a safe HTTP(S) renewal link below its billing cycle. Bare domains gain `https://`; Telegram usernames gain an explicit `https://t.me/` URL. Unsafe or malformed schemes remain non-clickable. Password plaintext and ciphertext are never included in the list response.

Resource overview and expired Resources share one six-column Grid: Merchant/account, Resource/address, billing cycle/renewal link, original amount/currency plus stored estimated CNY, expiry status/date and actions. Missing amounts remain unrecorded and zero is preserved as a real value. The list never recalculates or persists an estimate, and the existing inline address-copy control remains isolated from row expansion.

The shared action column places a compact Resource edit action immediately before renewal. It opens the same editor, validation and save API as the expanded detail action; its click and keyboard activation do not toggle the row or start renewal. Saving or cancelling an edit preserves the current scope, search and server/Merchant view. A Resource that started expanded remains expanded, one that started collapsed remains collapsed, and a stable Resource-ID row anchor plus the originating edit control restore viewport position and focus after asynchronous refresh. If edited fields legitimately move the Resource out of the current scope, group or search result, the current page context remains and no unrelated row is expanded.

The first editor row is Merchant followed by Resource name in DOM, visual and keyboard order. Merchant selection uses a bounded internal listbox aligned to the input, with filtered existing records, internal scrolling and an explicit create option. A confirmed new Merchant is created in the same backend transaction as the Resource; a failed Resource save rolls the transaction back.

## Due dates

Natural dates are interpreted in `Asia/Shanghai`:

- before today: displayed as `已到期`;
- today and 1–7 days ahead, inclusive: displayed as `即将到期`;
- 8+ days: displayed as `正常`;
- empty: displayed as `未记录` and excluded from due totals.

The resource-row status component uses one stable light-blue badge background. Text is green for normal, red for imminent expiry, gray for expired and neutral gray for unrecorded; the expiry date remains on the second line.

Overview alerts link back to the corresponding Resource.

Overview totals always describe the complete Resource table. Total Resources includes both scopes; due within seven days includes only today through future day 7; expired includes every past date in and beyond the grace period.

## Manual renewal

The resource row and expanded detail both expose `续期`. The confirmation dialog shows the current cycle, dates, original-currency amount and estimated CNY, then allows only monthly, quarterly, half-yearly or yearly renewal. It previews the original expiry, new purchase date and new expiry before confirmation; cancel is read-only.

An unexpired resource (including one expiring today) starts from its existing expiry so remaining time is preserved. An expired resource or one without expiry starts from the current `Asia/Shanghai` business date. The backend recalculates the same preview authoritatively and commits billing cycle, purchase date and expiry in one transaction. All identity, Merchant, acquisition, address, amount, currency, estimate, renewal URL, credentials, password ciphertext and notes remain unchanged. Renewal updates the current effective period only; it does not create invoices, orders or payment history.

## Password lifecycle

The editor hides password input by default. Saving a non-empty password encrypts it with Fernet; an empty edit preserves existing ciphertext unless `clear_password` is true. Lists expose only `has_password`. A user must trigger the CSRF-protected reveal endpoint to view/copy plaintext.

No password appears in search, normal detail API, logs or Console. The database and Fernet key must be backed up and restored together.

## Data and backup isolation

Accounting uses `accounting.db`, `AccountingSessionLocal`, schema 5 and its own migration table. It has no Route/Host/Endpoint/IPIdentity reference. Its backup API only accepts `accounting-db-*.sqlite3`; line backup/restore cannot overwrite it.

Initial installation creates no Merchant or Resource and never copies line data. DEMO accounting data exists only in isolated tests.

## Deliberately out of scope

No external billing API, panel sync, invoice/payment ledger, email/SMS/push reminder, automatic payment, renewal history ledger or complex financial analytics.
