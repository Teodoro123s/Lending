# Ledgerly Personal Lending Tracker

Ledgerly is an offline-first, installable lending tracker. Borrowers, loans, schedules, and payment history are stored in the browser's IndexedDB database using Dexie; no account or backend service is used.

## Run locally

```sh
npm install
npm run dev
```

For a production build and preview:

```sh
npm run build
npm run preview
```

Install the PWA from a supported browser's install control. The app shell is cached for offline use after the first visit, and service-worker updates are applied automatically. IndexedDB records remain in the browser when the app updates.

## Financial behavior

- Monetary values are stored as integer cents.
- Percentage interest is calculated once against principal; fixed interest is added directly. There is no compounding.
- Installment amounts split the payable total evenly, with leftover cents distributed to the first installments.
- Custom schedules must add up exactly to the total payable.
- Payments are append-only and may not exceed the current balance. For scheduled loans, payments apply to installments in due-date order.
- Printed receipts and statements can be saved as PDF from the browser's print dialog.

## Data safety

Use **Data & settings → Download backup** to export borrowers, loans, and payment history as JSON. Restoring a backup validates record relationships and totals, then asks before replacing data on the current device. Keep your own backup; clearing browser site data removes the local database.

## Checks

```sh
npm test
npm run lint
npm run build
```
