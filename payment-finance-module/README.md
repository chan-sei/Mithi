# Module 6: Payment and Financial Management

This folder contains the payment and finance module snapshot and local launcher. Related checkout and wallet changes have also been integrated into the main application. Future edits made only in this folder do not automatically update the matching main application files.

## Contents

- `backend-php/payments.php`: finance API, payment verification, refunds, reports and seller earnings.
- `src/pages/AdminFinancePage.jsx`: finance administration interface.
- `src/pages/CheckoutPage.jsx`, `PurchaseHistoryPage.jsx` and `src/seller-pages/pages/ReportsPage.jsx`: shared pages containing payment integrations.
- `src/api/auth.js`, `src/App.jsx`, `src/pages/LoginPage.jsx`, `backend-php/checkout.php`, `OrderDeliveryUpdater.php` and `delivery_tracking.php`: shared integration files, included for context. They also contain functionality belonging to other modules.
- `../config/payment_finance_migration.sql`: consolidated additive finance schema migration, including the local demo-wallet attempts table.
- `config/local_finance_schema.sql`: minimal development schema; it does not support full checkout.
- `database-integration.patch`: historical snapshot of finance-related changes to the shared database connection; do not apply it over the active file.

## Database and integration

The migration targets the supplied `mithi_v2` schema (MySQL 8.0.46) and expects its existing `payments`, `orders`, and `users` tables. Import the v2 schema into a local test database, select it, and run the active migration before testing checkout or payments. Back up any existing database first. The migration contains schema changes, not local test accounts, products, orders, or payment data. Seller finance reports are calculated by the application from existing order, payment and refund records; they do not require a separate seller-finance table. Creating the demo-wallet attempts table does not enable demo mode or connect to a real payment provider.

This is not a standalone application: authentication, database connection, shared UI, routes, checkout, orders and delivery remain dependencies of the main project. The copied files retain their original paths relative to the project root, so they can be compared with their originals. Avoid replacing whole shared files blindly, since other modules may change them.

## Start the local databases without switching or copying data

The main application's Vite proxy accepts `MITHI_BACKEND_URL` and defaults to the local finance backend on port 18144. From the project root, run `powershell -ExecutionPolicy Bypass -File .\payment-finance-module\start-local.ps1 -Mode finance` to start the local `mithi_v2_finance` backend with simulated wallet verification and its separate frontend at `http://localhost:5177/`. Start MySQL in XAMPP first. This launcher assumes the local XAMPP root account has no password; if yours differs, configure the backend securely for your installation. Demo mode is local only and must never be enabled in production.

To open the original app backend on port 8000 separately, first start that backend using its existing configuration, then run `powershell -ExecutionPolicy Bypass -File .\payment-finance-module\start-local.ps1 -Mode soccer`. Its separate frontend is `http://localhost:5176/`. These URLs do not merge databases. Sign out and sign in when switching; `localhost` ports share browser storage and sessions. The launcher never stops an existing server, modifies a database, or applies migrations. If a port is already in use, verify its process and database before using it.

## Simulated GCash and Maya checkout

The module snapshot includes `backend-php/gcash_demo.php`, `backend-php/gcash_demo_config.php`, `config/gcash_demo_migration.sql`, and `src/pages/WalletDemoPage.jsx`, along with the related checkout, routing and payment-history integrations. Bank and card checkout are also simulated. No real wallet, bank account, full card number or payment gateway is used.

Matching wallet files have also been integrated into the main application. Future changes made only inside this snapshot need to be merged deliberately into the matching main-project files; do not replace shared files wholesale. The PHP endpoint depends on the main app's `database.php` and `Auth.php`.

Before using the local demo, back up a complete compatible database and apply the consolidated finance migration, which includes the demo-wallet table. The separate `config/gcash_demo_migration.sql` is retained for a database that already has the finance schema but lacks that table. The previously inspected local `mithi_v2` database was missing the orders and payments tables; the minimal finance schema in this folder is not sufficient for checkout. Run the backend with `APP_ENV=local` and `MITHI_GCASH_DEMO=1` and a loopback client connection; the demo endpoint is disabled otherwise. Never enable those switches in production or expose the local demo server via a reverse proxy. The frontend demo selection appears only in Vite development mode. An active customer or seller account is required.

The demo records a unique reference and pending attempt at checkout, verifies or fails the latest attempt transactionally, and allows retry without creating a second order. Purchase History links to the saved demo receipt. Simulated payments never contact GCash or Maya or transfer money.

Before running the migration on a database with existing finance changes, inspect the existing finance columns, tables, and `uq_payments_method_reference` index. The migration does not alter definitions of columns or tables that already exist. Resolve duplicate non-null payment references per method before backfilling: `SELECT method, reference, COUNT(*) FROM payments WHERE reference IS NOT NULL GROUP BY method, reference HAVING COUNT(*) > 1;` Also check existing `reference_no` values if that column is already present. MySQL DDL can commit independently, so a failed migration may leave partial changes; inspect the database before retrying. The existing `returns` table and the finance `refund_requests` table remain separate; linking those workflows requires a product decision.
