# JTK agent notes

Context that should survive between sessions. Read this first. When you finish a piece of work,
update the sections it affects and add a line to the session log.

## Project

Personal tracker. FastAPI + MongoDB backend, Angular 21 frontend.

| Path | What |
| --- | --- |
| `backend/` | API under `/api/v1`, port 5000. Settings come from `env/.env` (git ignored) |
| `data/` | Scripts exporting the activity sheet and bank statement PDFs to `data/output/` and `statements/` (git ignored) |
| `frontend/` | Dashboard, port 4200 |
| `docker/`, `env/` | Compose setup and Python environment, partly git submodules |

## Commands

```bash
# backend, from the repository root, with MongoDB running
PYTHONPATH=.:backend python backend/index.py

# frontend, from frontend/
npm start
npx ng test --watch=false
npx ng build
npx prettier --check "src/app/**/*.{ts,html,css}"
```

The dev server polls for changes (`poll` in `angular.json`), because file watching does not work on
`/mnt/c` under WSL. After a build failed on a missing file, adding the file is not noticed: save any
other source file to trigger a rebuild.

`backend/test/tests/test_generate.py` **resets the activity database** before importing
`data/output/2026-LOG_tracker.json`.

## Frontend structure

| Path in `frontend/src/app/` | What |
| --- | --- |
| `datasets/` | One config per type of data, registered in `index.ts` |
| `dashboard/dashboard.model.ts` | The `DatasetConfig` contract |
| `dashboard/dashboard.data.ts` | Filtering and statistics as pure functions |
| `dashboard/dashboard.dates.ts` | Calendar arithmetic on `YYYY-MM-DD` strings |
| `dashboard/dashboard.charts.ts` | ECharts options and colours |
| `view/dashboard/` | The one dashboard view every dataset uses |
| `component/` | Reusable pieces that know nothing about datasets |
| `services/` | API clients |

### Adding a dataset (bank transactions, electricity, ...)

1. Add a service that returns all records.
2. Add `datasets/<name>.dataset.ts` exporting a `DatasetConfig`. `activities.dataset.ts` is the
   full example, and `view/dashboard/dashboard.spec.ts` has a small bank transaction one.
3. Add it to `DATASETS` in `datasets/index.ts`. The route and sidebar link follow from that.

The dashboard itself should not need changes. Never put dataset specific code in `dashboard/`,
`view/dashboard/` or `component/`.

- Set `create` to offer a `+` button with a popup form. List its fields and turn the entered text into a
  record in `save`.
- Measures are summed. Something like an account balance or a pace needs new aggregation first.
- Use separate positive measures for money in and out. The breakdown and calendar skip negatives.
- Leave `higherIsBetter` unset for a neutral trend, or set it to `false` for spending or kWh.

## Decisions

- **Styling** follows the sibling ORBIT project (`../orbit/orbit-runner/frontend`): same tokens in
  `styles.css`, Pico CSS and Font Awesome from a CDN, ECharts. Use the tokens, not fixed colours.
  The accent is red here instead of ORBIT's blue.
- **Navigation** lives in the sidebar. Collapsed it keeps the icons, unlike ORBIT's, and the choice is
  stored in `localStorage`.
- **Averages** use complete calendar periods, count empty ones as zero, and leave out the current
  one. Weeks start on Monday. Without any complete period the daily rate is projected and labelled
  "projected".
- **Days before the first record** are never counted, whatever period is picked.
- **Trend badges** compare the last 4 weeks, 3 months or 1 year with the same number before.
- **Future records** (planned races) appear under Upcoming and in the table, never in statistics.
- **All records are loaded at once** and filtered in the browser. The API returns at most 1000 per
  request, so `ActivityService` pages through them.

## Open points

- The unit of `start_time` / `end_time` is not documented and no record has them, so there is no
  duration or pace statistic yet.
- The activities endpoint does not sort, so paging past 1000 records relies on MongoDB's natural
  order.
- Only 2026 is in the database. `data/output/2027-LOG_tracker.json` holds the planned 2027 races.
- `env/.env` sets `MONGODB_PASSWORD`, but `backend/app/app_def.py` reads `MONGODB_PASS` and so falls
  back to its default.
- The frontend has no Docker image yet. Production builds call the API on their own origin, so they
  need a proxy for `/api`.

## Session log

- **2026-12-26**: Built the dashboard template with activities as its first dataset: filters,
  sortable table, weekly/monthly/yearly averages and trends, breakdown, year comparison, calendar,
  weekdays, highlights and upcoming events. Checked against the real API and a separate calculation.
- **2026-12-26**: Red accent, acorn favicon, collapsible sidebar for the dashboard links, and a popup to
  add activities.
