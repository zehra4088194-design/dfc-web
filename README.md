# MFC Chichawatni kitchen
Use Node 24. The download includes the customer web export. To refresh the included storefront after Expo code changes, run npm ci then npx expo export --platform web --output-dir ../../dfc-web/storefront in dfc-mobile/mfc-mobile with EXPO_PUBLIC_API_URL unset. Commit the refreshed storefront in dfc-web.

Run npm start inside dfc-web. Open the local server on port 3000 at / for ordering and /admin for the kitchen. Use the contents of dfc-web/data/admin-key generated on first start to sign in privately. Keep that file secret. Alternatively configure ADMIN_KEY as a long random server-only secret before starting. Sign out on shared devices.

The admin polls every 2.5 seconds and the store refreshes every 3 seconds. Edit an item or add one with a bundled photo. Uncheck Available to remove it from sale. Existing orders retain original prices. Orders are cash on pickup/delivery. Verify customer details by phone before preparation. Order status is internal. Run node --test to test a disposable database.

The Node service defaults to loopback. Configure HOST and PORT for a trusted network or reverse proxy. SHOP_DIR can override the web export location. DATA_DIR defaults to data. Store this directory on a private persistent disk, back up SQLite and limit retention of customer details. Use one Node instance. For public service configure HTTPS, limit requests at the proxy, restrict /admin and /api/admin/ to staff, and verify real menu prices, delivery coverage and fees before accepting customers. No payment collection, phone verification or public hosting is included.

## Coolify and Supabase
Use the dfc-web main branch, base directory /, Dockerfile build pack, exposed port 3000 and a dedicated HTTPS domain. The container serves customer ordering at / and the kitchen at /admin. Use GET /api/menu as the health check. No local database volume is needed in production.

Set runtime-only secrets in Coolify before deploying.
- DATABASE_URL is the Supabase Connect → Session pooler PostgreSQL URI on port 5432 with a URL-encoded password and no query string. Use the project database owner for initial schema creation. Never use an anon or service role API key here. Keep mfc_private out of exposed API schemas.
- ADMIN_KEY is a unique random 32-byte hex string, also used to sign into the kitchen. Keep it in a password manager.
- DB_CA is optional if a database CA is required. Use the official Supabase project CA certificate in PEM format. TLS verification stays enabled.

The first start creates mfc_private.menu and mfc_private.orders and seeds sample prices. Local SQLite records are not imported. Test a pickup and review prices before distributing the app. Production refuses to start without both required secrets. Configure backups and customer-data retention. Production data is in PostgreSQL. For disposable local testing only, node --test defaults to isolated SQLite. TEST_DATABASE_URL can target a fresh throwaway local PostgreSQL database and will write test data.
