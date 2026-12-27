# CHIC homepage update

This is a homepage-only update for luckmeth/Chi-Colombo-. It is NOT a replacement application.

## Apply safely
1. Create a new branch in the existing GitHub repository, e.g. `homepage-redesign`.
2. Upload only `index.html`, `homepage.css`, and `homepage.js` from this package to the repository root. Replace the existing index.html; the other two files are new. Keep every other file.
3. Open a pull request to `main` and inspect the hosting preview before merging. Confirm the diff contains only those three files.
4. Check current product prices, product links, search, mobile menu, quick add, shopping bag and checkout on that preview. Test a payment only through your normal safe test-payment process.
5. Merge only after those checks. Whether the live site deploys automatically depends on its existing hosting connection; this package does not change that connection.

## What stays unchanged
Existing shared header/footer, live product API, cart, checkout, payment handlers, admin panel, configuration, database, hosting rules, original styles.css and original home.js. Only index.html loads the new stylesheet and script. Canonical URL, social metadata and structured data are retained.

## Design differences and verification
The redesigned looping film replaces the old homepage slide carousel; admin-managed hero slides no longer appear on this homepage. Destination cards still use existing admin settings. Products use the existing live API and original product-card renderer, not the fixed sample prices from the Lovable design. Shared menu, search and footer behaviour are intentionally retained, so they differ from the mockup.

Checked locally with mocked read-only product/settings responses: desktop and mobile layout, live-price rendering, product links, menu and bag opening, search destination, reduced-motion setting, film controls, API-error and empty-catalogue states. Real payments, real cart writes and the deployed website are NOT verified by this package. No production data was changed.

## Roll back
Restore the previous index.html in a new commit. The two new files can remain unused or be removed. No data or server changes need undoing.
