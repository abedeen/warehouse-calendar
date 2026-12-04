# Warehouse Activity Calendar

A modular vanilla-JavaScript + Vite starting point for the warehouse calendar supplied in the project brief. The app runs in the browser, includes seeded October 2026 activity data, month/week/day views, event-type filtering, KPI totals, and local sandbox persistence.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build`; preview it with `npm run preview`.

## Project map

```text
src/
  main.js                 Application startup and event wiring
  state/appState.js       Shared UI state
  data/                   Types, seed data, normalization, dates, selectors
  storage/                Storage contract and localStorage sandbox adapter
  calendar/               Calendar view renderers
  ui/                     Shell, filters, KPIs, toast and activity form
```

## Team boundaries

- **Data/domain:** `src/data/` — pure functions and activity shape; add unit tests here first.
- **Calendar UI:** `src/calendar/` — render functions receive data and return markup; avoid storage access here.
- **Persistence:** `src/storage/` — implement the `createFileStore` contract for a provider without changing calendar code.
- **Application integration:** `src/main.js` — owns event delegation, state transitions and the render cycle.

Agree on the normalized activity shape in `src/data/normalize.js` and keep storage methods stable when splitting work across branches.

## Storage and OAuth note

This initialization uses local browser storage only. The supplied single-file prototype's Google Drive and OneDrive OAuth integrations are intentionally not presented as production-secure: browser-held bearer tokens and client-side credentials are accessible to page scripts. Cloud adapters and OAuth should be migrated and reviewed separately before connecting real operational data. Sandbox data is stored in this browser under `wms_calendar_activities_v1`.
