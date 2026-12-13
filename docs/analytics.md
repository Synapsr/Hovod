# Analytics

Analytics are session-based: the player folds everything it knows about one playback into a single `playback_sessions` row, and every metric is computed from those rows for the requested period — no background aggregation, no separate lifetime counters.

## Playback sessions

A playback is counted as a view only once one second has actually been played; opening a link with `t` and leaving without playing records nothing.

Owner previews are excluded. For a custom player, send batches to `POST /v1/analytics/events` using the [ingestion format](api-reference.md#post-v1analyticsevents--ingestion).

## Metric definitions

| Metric | Definition |
|--------|------------|
| **Views** | Playback sessions that actually started, i.e. at least one second of media played (the built-in player only opens a session then). Server-side: `watched_sec >= 1 OR max_position_sec >= 1` |
| **Unique viewers** | `COUNT(DISTINCT viewer_id)` — sessions without a viewer id count individually |
| **Watch time** | `SUM(watched_sec)` — seconds actually played |
| **Avg. watched** | `AVG(LEAST(1, max_position_sec / duration_sec)) × 100` over views with a known duration |
| **Completion rate** | Share of views whose furthest position reached 90 % of the duration (×100) |
| **Retention curve** | 10 deciles: share of views (with a known duration) whose furthest position reached 10 %, 20 %, … 100 % |
| **Engagement score** | `0.6 × avgWatchPercent + 0.3 × completionRate + 0.1 × (100 − min(100, % of views with an error))`, rounded, 0–100 |
| **Buffer ratio** | `SUM(buffer_ms) / 1000 / SUM(watched_sec) × 100` |
| **Peak hour** | UTC hour of the day with the most session starts |

Every metric answers the same window, including the per-asset tiles. Sessions are kept `ANALYTICS_RETENTION_DAYS` days (default 400) and purged daily in batches of 10 000 rows; timestamps are stored and compared in UTC.

## Query and export

Choose `7d`, `30d` (default), `90d` or `all` for the same window across all metrics.

- `GET /v1/assets/:id/analytics` returns [per-video metrics](api-reference.md#get-v1assetsidanalyticsperiod30d).
- `GET /v1/analytics/overview` returns [organization totals and top videos](api-reference.md#get-v1analyticsoverviewperiod30d).
- `GET /v1/analytics/overview/export` downloads the [daily UTC series as CSV](api-reference.md#get-v1analyticsoverviewexportperiod30d).
