# Gaming Stats Dashboard

![Go](https://img.shields.io/badge/go-%2300ADD8.svg?style=for-the-badge&logo=go&logoColor=white)
![JavaScript](https://img.shields.io/badge/javascript-%23323330.svg?style=for-the-badge&logo=javascript&logoColor=%23F7DF1E)
![SQLite](https://img.shields.io/badge/sqlite-%2307405e.svg?style=for-the-badge&logo=sqlite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/tailwindcss-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Chart.js](https://img.shields.io/badge/chart.js-%23F5788D.svg?style=for-the-badge&logo=chart.js&logoColor=white)

**Gaming Stats Dashboard** is a high-performance CS2 analytics platform designed to aggregate, compute, and visualize player statistics. Built with a Go backend and a modular Vanilla JavaScript frontend (native ES6+ modules without build overhead), it integrates with the FACEIT Data API to perform statistical modeling, heuristic role clustering, deterministic Elo regression, smart match history retention, and win-condition impact analysis.

---

## Offline demonstration

Run `go run ./cmd/server -demo` from the project root and visit http://127.0.0.1:8080/. This mode uses synthetic matches, a loopback listener and an in-memory database. Search for `empty` to check the no-data state. Other names load the same Demo profile. For a disconnected presentation, build the binary beforehand and keep the frontend directory beside it.

[Перевірки та методика українською](VERIFICATION_UA.md)

## Architecture & Engineering Highlights

```
┌─────────────────────────────────────────────────────────────┐
│                 Client Layer (Browser)                      │
│   Native ES6+ Modules • Shared UI State • Chart.js Lifecycles│
│   FACEIT 7-Row Heatmap • Synchronized Custom Slider Track   │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / JSON (same origin)
┌──────────────────────────────▼──────────────────────────────┐
│                    Go Backend Engine                        │
│   Chi Router • Context Propagation • Slowloris Timeouts     │
├──────────────────────────────┬──────────────────────────────┤
│      Analytics Engine        │      FACEIT Worker Pool      │
│  Stability • Clustering      │  Bounded Concurrency (5)     │
│  Elo Trajectories • Scenarios│  Backoff & Rate Limit Retry  │
│  Activity & Win Conditions   │  Smart Fallback Caching      │
└──────────────────────────────┴──────────────┬───────────────┘
                                              │
                               ┌──────────────▼───────────────┐
                               │     SQLite Data Warehouse    │
                               │  WAL Mode • Busy Timeout 5s  │
                               │  MaxOpenConns(1) • Atomic Tx │
                               │  History Merge (1000 items)  │
                               └──────────────────────────────┘
```

### 1. Modular Analytics Engine (`internal/faceit/`)
Heavy business analytics and mathematical computations run server-side in Go as the Single Source of Truth, decomposed into focused domain packages:
- **K/D Stability Index (`stability.go`):** Computes mean, variance, and standard deviation of K/D across matches, mapping volatility to a stability index (0–100 points) for at least two valid ratios.
- **Rule-Based Impact Clustering (`clustering.go`):** Classifies matches into Carry, Average, and Low Impact tiers using esports performance thresholds.
- **Deterministic Elo Projections (`scenarios.go`):** Simulates future match trajectories (+10 matches) across Expected, Optimistic, and Pessimistic scenarios using Bresenham distribution for idempotent API responses.
- **Win Conditions Matrix (`win_conditions.go`):** Compares observed win rates in five overlapping groups with the baseline:
  - ADR above personal average (`ADR ≥ player mean`)
  - Positive K/D ratio (`K/D ≥ 1.15`)
  - High fragging volume (`18+ Kills` in MR12)
  - Round opener impact (`2+ First Kills / Entry`)
  - Teamplay and trades (`5+ Assists`)
- **Activity & Heatmap Generation (`activity.go`):** Computes 24-hour and 7-day distribution matrices, peak 3-hour UTC active windows, localized Ukrainian 12h time formatting (`4пп`/`дп`), rolling daily trend deltas (`↓ 1,3`), and unique ISO calendar week match rates.
- **Role estimates** (roles.go) use rounds, first duels, sniper kills, 1v1 and 1v2 results, utility damage and successful flashes. Comparisons use anonymous totals from other participants in the same games. The legacy heuristic is labelled when advanced data is insufficient.
- **Linear Elo Regression & Form Trends (`elo.go`, `stats.go`):** Evaluates short-term progression slopes and calculates six radar axes (sniper kills, first kills, assists, multi-kills, HS%, ADR).

### 2. SQLite Concurrency, Retention & Data Integrity (`internal/storage/db.go`)
- **Connection Pool & PRAGMA Sequence:** Calls `SetMaxOpenConns(1)` immediately after `sql.Open` before applying `PRAGMA journal_mode=WAL`, `busy_timeout=5000`, and `synchronous=NORMAL`, to reduce lock contention.
- **NULL Safety & Schema Rigor:** Columns enforce `DEFAULT '' NOT NULL` schemas alongside SQL-level `COALESCE` and Go `sql.NullString` scanning to eliminate runtime panics on missing upstream fields.
- **Deduplicated History Merge & Chronological Ordering:** Combines incoming matches with up to 1000 cached records (`MaxHistorySize`), eliminating duplicates while enforcing strict descending chronological sorting by match timestamps.
- **Atomic Transactions & Safe Rollbacks:** Employs parameterized queries and atomic transactions with explicitly silenced deferred rollbacks (`defer func() { _ = tx.Rollback() }()`) to guarantee ACID compliance without lint warnings.
- **Case-Insensitive Queries:** Player lookups utilize `COLLATE NOCASE` indexing for reliable cross-casing retrieval.
- **Graceful Offline Fallback:** Temporary errors can return an explicitly marked cached snapshot. An upstream player 404 takes precedence.

### 3. Resilient API Client, Worker Pool & Server Protection (`internal/faceit/`, `cmd/server/main.go`)
- **Bounded Concurrency with Worker Pool (`worker_pool.go`):** Coordinates concurrent match downloads using a bounded worker pool (5 workers, `sync.WaitGroup`, buffered channels sized to batch length). Reuses a single `time.NewTimer` per worker via `Reset()` to eliminate garbage collection pressure and prevent timer leaks.
- **Context-Aware Cancellation & Worker Shutdown:** Both `jobs` and `results` channels are buffered to the batch size, ensuring workers never block on writes during cancellations (`ctx.Done()`), with centralized channel closure.
- **Semantic Error Differentiation (404 vs 500):** Differentiates missing players (`faceit.ErrNotFound` → `http.StatusNotFound 404`) from network or rate-limiting outages (500), unwrapped and checked via standard `errors.Is`.
- **HTTP Keep-Alive Preservation:** Explicitly drains residual socket bytes (`io.Copy(io.Discard, resp.Body)`) prior to `resp.Body.Close()`, ensuring connections return to the HTTP keep-alive pool.
- **Slowloris & Timeout Protection:** HTTP server enforces strict operational timeouts (`ReadHeaderTimeout: 5s`, `ReadTimeout: 15s`, `WriteTimeout: 60s`, `IdleTimeout: 120s`).
- **Dependency Injection:** Database storage and FACEIT clients are injected into HTTP handlers via interfaces for modular testing and mocking.

### 4. Modular Frontend Architecture (`frontend/src/`)
- **Native ES6+ Modules:** No webpack, Vite, or Node.js build steps needed. Runs natively in any modern browser.
- **FACEIT-Accurate 7-Row Activity Heatmap (`activityTab.js`):** Compact GitHub/FACEIT-style Monday–Sunday grid with custom draggable track slider, smooth wheel scrolling, two-way slider synchronization, and tab-switch auto-alignment via `IntersectionObserver` & `ResizeObserver`.
- **Shared UI state (`store.js`)** keeps the current player, sorted matches, selected metric, pagination and search status. Components explicitly render changes. Search history persists in `localStorage`.
- **Chart.js lifecycle (`chartManager.js`)** manages one instance per canvas. Replacing a chart removes its HTML tooltip. A new profile or a return home clears all charts.
- **Chronological 30-Match Timeline (`summaryTab.js`):** Summary tab restricts visual timelines to the latest 30 matches, ordered left-to-right (oldest on left, newest on right).
- **Error-Isolated Component Rendering (`main.js`):** Component renders are wrapped in isolated `try/catch` boundaries so rendering flaws in one tab never break the application shell.

---

## Directory Structure

```
gaming-stats-dashboard/
├── cmd/
│   ├── evaluate/                   # Compare 10-match Elo MAE with a constant baseline
│   └── server/
│       └── main.go                 # HTTP server, Chi router, Slowloris timeouts & Graceful Shutdown
├── internal/
│   ├── faceit/
│   │   ├── models.go               # Domain entities, DTOs & response schemas
│   │   ├── client.go               # FACEIT API client, HTTP retry & backoff logic
│   │   ├── client_test.go          # HTTP client unit & integration tests
│   │   ├── worker_pool.go          # Bounded concurrency match details worker pool
│   │   ├── stats.go                # Recent form aggregations & score parsing
│   │   ├── elo.go                  # Linear regression & Elo trend predictions
│   │   ├── roles.go                # Round-based role scores and comparison totals
│   │   ├── playstyle.go            # Playstyle role heuristic classifier
│   │   ├── analytics.go            # Analytics coordinator & radar normalization
│   │   ├── analytics_test.go       # Comprehensive analytics unit tests
│   │   ├── stability.go            # K/D volatility & stability index calculator
│   │   ├── clustering.go           # Impact tier clustering (Carry, Mid, Low)
│   │   ├── scenarios.go            # Deterministic Bresenham Elo projections
│   │   ├── win_conditions.go       # Win conditions probability matrix
│   │   ├── activity.go             # Heatmap & FACEIT-accurate activity metrics
│   │   ├── activity_test.go        # Activity distribution & trend tests
│   │   └── calculate_test.go       # Form calculation table-driven tests
│   ├── handlers/
│   │   ├── player.go               # REST API endpoints, DI & fallback caching
│   │   └── player_test.go          # HTTP handler tests with mock database
│   └── storage/
│       ├── db.go                   # SQLite WAL, deduplicated history merge & caching
│       └── db_test.go              # Database integration & concurrency tests
├── frontend/
│   ├── vendor/                     # Local CSS, Chart.js and their licenses
│   ├── index.html                  # Semantic application skeleton
│   ├── assets/                     # Maps, rank icons & static SVG badges
│   └── src/
│       ├── main.js                 # Application bootstrap & isolated error dispatch
│       ├── state/
│       │   └── store.js            # Shared player and search state
│       ├── api/
│       │   └── playerApi.js        # Same-origin network client & error formatting
│       ├── utils/
│       │   ├── dom.js              # DOM helpers ($, show, hide, escapeHtml)
│       │   ├── stats.js            # Metric summaries, map and result formatting
│       │   └── dates.js            # Date formatting and timestamp normalizers
│       ├── components/
│       │   ├── searchBar.js        # Player search, loading spinners, history tags & deep scan
│       │   ├── playerHeader.js     # Profile card, FACEIT skill level, country flag & steam link
│       │   ├── tabs.js             # Event-delegated tab navigation & sync dispatch
│       │   ├── summaryTab.js       # 30-match chronological timeline, K/D trend & metric switch
│       │   ├── matchesTab.js       # Recent/archive selection, filtering, sorting and pagination
│       │   ├── matchDetails.js     # Inline statistics, chart dialogs and FACEIT room links
│       │   ├── accessibility.js    # Chart descriptions and explanations of metrics
│       │   ├── mapsTab.js          # 5v5 map statistics and win rate progress bars
│       │   ├── activityTab.js      # Hourly/weekly bar charts & 7-row activity heatmap with custom slider
│       │   └── analyticsTab.js     # Playstyle radar, stability gauge, cluster scatter, 5 win conditions
│       └── charts/
│           ├── chartManager.js     # Chart.js instance lifecycle
│           ├── summaryCharts.js    # K/D trend and selected metric
│           ├── activityCharts.js   # Hourly and weekly distributions
│           ├── analyticsCharts.js  # Radar, stability, impact and Elo
│           └── tooltips.js         # HTML tooltips and viewport positioning
├── go.mod
├── go.sum
└── README.md
```

---

## Setup and Installation

### Prerequisites
- [Go 1.25+](https://golang.org/doc/install)
- [FACEIT Developer API Key](https://developers.faceit.com/)

### Running Locally

1. **Clone the repository:**
   ```bash
   git clone https://github.com/xhanjo/gaming-stats-dashboard.git
   cd gaming-stats-dashboard
   ```

2. **Configure environment variables:**
   Create a `.env` file in the root directory:
   ```env
   FACEIT_API_KEY=your_faceit_api_key_here
   ```

3. **Run automated test suite:**
   ```bash
   go test -v ./... -count=1
   ```

4. **Start the application server:**
   ```bash
   go run ./cmd/server
   ```

5. **Access the application:**
   Open `http://localhost:8080` in your web browser.
   The Go server serves both the UI and API. Set PORT to select another port. For VS Code Live Server, serve the frontend directory on a loopback address and keep Go on port 8080. If using a custom Go port, open the URL printed by Go. The browser checks the local stylesheet response for the Go server marker before choosing the API origin.

---

## Dashboard controls

Successful searches set `?player=NAME`. The copy button shares that profile URL. A shared link opens the default 30-match view. The history chips can be removed individually.

- **Player card.** Select **Аналіз до 200 матчів** (Deep Scan) next to the rating to load up to 200 recent matches. The current report stays visible while the request runs. Select **Скасувати** to cancel it.
- **Match history.** Switch between the requested sample and the full archive. Selecting a map marked *архів* switches to the archive automatically. Filter by result and sort by date, K/D, ADR or HS%. The score shows the player's team first when the result is known. The right chevron expands match statistics in place. The arrow beside the date opens the FACEIT room.
- **Analytics.** Select a historical chart point to inspect the match in a dialog. The Elo chart marks observed profile ratings in cyan. Hover over a marked point for the rating and observation time. The table keeps the match date separate from this information. The chart shows up to 100 recent matches with known results. The shaded forecast uses a wider horizontal scale for the next 10 matches. It starts at the current profile rating and uses the full archive win rate with a fixed ±25 Elo per match.

Use Left/Right, Home and End on the tabs. On interactive charts, use Left/Right to select a match and Enter to open it. Escape closes dialogs. The interface respects reduced motion preferences.

## Recording Elo

Fresh searches store the earliest eligible CS2 profile rating per player and latest finished match in SQLite (`elo_observations`). Cache hits and fallback profiles never create measurements. To follow one profile while the server runs, set `FACEIT_TRACK_PLAYER` in .env or PowerShell.

```powershell
$env:FACEIT_TRACK_PLAYER = 'xhanjo'
go run .\cmd\server\main.go
```

The optional tracker resolves the nickname once per launch and checks history by player ID immediately and every five minutes. It normally makes one history request per check, plus a profile read and another history check for a new eligible game. Retries consume additional quota. Demo mode disables polling. Refresh the search to see new games.

The optional `recent_form.match_history[].elo_observation` contains `match_id`, `elo`, `finished_at`, `observed_at` (Unix seconds) and `source=faceit_profile`. A profile read must start at least three minutes after the game ends. This delay is a heuristic. Ratings may still update late or change outside matches. The [Data API](https://docs.faceit.com/api/data/) profile value describes the observation time. Games missed between checks have no observed value.

For matches with known results, `analytics.history_elo` runs oldest first. Each observed point resets the backward estimate. Gaps use the steps described below. The trend uses this combined series. Forecasts always start at the report's current profile rating.

## Archived matches

Activity and Analytics use `archive_form ?? recent_form` for all charts, tooltips and statistics. The optional `archive_form` has the same shape as `recent_form` and is included when the archive contains additional matches. Summary stays limited to 30. Match history paginates the selected window or archive. Deep Scan refreshes up to 200 matches and preserves older archived games within the 1000-match retention limit.

For profiles saved before extended playstyle statistics were available, run `go run ./cmd/backfill -player NAME` once. This reads the existing SQLite archive, requests match statistics for games missing peer data and fills missing style fields without refreshing cache timestamps. Each missing game uses one API request before retries.

## API Reference

### `GET /api/player/{nickname}`

Fetches player overview, CS2 statistics, cached match history, and computed analytics reports.

#### Query Parameters:
| Parameter | Type | Default | Range | Description |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `int` | `30` | `1` – `200` | Number of recent matches to fetch and analyze (use `200` for Deep Scan). |

#### Response contract

- The root contains the player profile, optional lifetime and map data in `stats`, and `report` metadata. The optional `recent_form` covers up to `limit` distinct recent matches, newest first. Summary uses at most 30. The SQLite archive retains up to 1000 independently.
- `report.source` is `faceit`, `cache`, `fallback` or `demo`. The fields `requested`, `found` and `processed` refer to the current lookup. For a failed refresh, `recent_form.matches_analyzed` describes the displayed fallback sample. Check `partial` and `stats_unavailable` separately.
- `last_updated` describes the profile snapshot. `report.history_updated` marks the last successful history refresh. A zero timestamp means unknown. Partial results never refresh the cache. Cache hits require a verified ID list from the last hour with sufficient coverage or a known end of history. Pre-migration rows require one successful refresh.
- `recent_form.analytics.elo_scenarios` and `premium_elo_scenarios` model 10 standard or 10 Premium matches. The dashboard always displays `elo_scenarios.final_expected` for a whole number of wins and losses at ±25 Elo per match. Premium (±30) remains available through the API. The low and high paths use binomial quantiles 0.1 and 0.9. A third option, `auto_elo_scenarios`, is returned only for fully classified match histories. Explicit matchmaking labels in `match_type` are recognized defensively. A shared queue name and an empty label give `unknown`. The historical path uses ±30 for Premium and ±25 otherwise as estimates. FACEIT does not guarantee fixed Elo changes. See [match types](https://support.faceit.com/hc/en-us/articles/16873836685340-CS2-Match-Types-FAQ-Super-Match-and-Premium-Match) and [Elo calculation](https://support.faceit.com/hc/en-us/articles/20413114226332-Elo-Calculation-Issues). `elo_trend` is a historical slope only.
- A match's `Result` is "1", "0" or "" for unknown. Empty win-condition groups have null rates and differences. Nonempty differences are in percentage points.
- Invalid limits return 400. A missing player returns 404. Without fallback data, profile failures return 500 and history failures return 503. Coalesced requests wait up to 50 seconds, below the 60-second server write timeout.

## Quality checks

Run from the project root with Go 1.25+ and Node.js 24. The prebuilt UI requires no npm commands at runtime.

```powershell
go test -count=1 -cover ./...
go vet ./...
npm ci --ignore-scripts
npm test
npm run css
go build -o demo-test.exe ./cmd/server
npm run browser
```

On Linux use `go build -o demo-test ./cmd/server`. If Chrome is unavailable, install Chromium with `npx playwright install chromium`. The browser test starts a temporary demo server on port 9090. Rebuild and commit the CSS after changing class names. The Chart.js 3.9.1 distribution is copied from node_modules/chart.js/dist/chart.min.js.

## License

MIT, as declared by the project. Bundled dependencies include their own license files in frontend/vendor.
