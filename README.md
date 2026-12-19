# Service Observatory

A local operations dashboard built with React, Tailwind CSS, Recharts and Express. No database or environment configuration is required.

## Start

Requires Node.js 20+ and npm. From the project directory, run

```sh
npm install && npm start
```

Open http://localhost:3000. The start script builds the frontend and serves it with the API. Set `PORT` to change the server port. For development, run `npm run dev` and open the Vite URL printed in the terminal. The API runs on port 3000.

Run processing tests with `npm test`.

## API

- `GET /api/meta` returns available services and dates, reconciliation counts, the worsening threshold and dataset-wide quality findings.
- `GET /api/dashboard?service=web-gateway&start=2026-10-18&end=2026-10-20` returns filtered records, summary, daily traffic, service metrics and comparisons. All parameters are optional. Dates are inclusive, in YYYY-MM-DD format, and ranges are limited to 367 days. Invalid parameters return HTTP 400.

## Data and calculations

The original file is preserved unchanged in `server/data/service-usage.json`. Processing creates new records in memory. Warnings expose source row numbers and original values where relevant.

- Exact duplicates are counted once. Names are trimmed and lowercased for grouping.
- Date/service collisions are checked before aggregation. On October 19 the canonical `payments-api` record is retained and `Payments-API` is quarantined. The casing variation and collision appear as one finding. No service reassignment is inferred. For other collisions, a unique canonical spelling wins. If no unique canonical record exists, the entire group is quarantined.
- The supplied 241 records yield 239 accepted records.
- Null or invalid P95 values are excluded from latency averages. Negative or invalid costs are excluded from cost sums. The rest of each record remains usable. Warnings retain the original values.
- Missing dates are flagged across the observed service/date grid. No traffic is imputed. The October 19 web-gateway gap remains null in its filtered trend.
- Requests are summed. Error rate is total errors divided by total requests, expressed as a percentage. A zero denominator produces an unavailable rate. Cost is the sum of valid USD amounts, or unavailable if none exist.
- Average P95 is the unweighted arithmetic mean of available record-level P95 values. A pooled percentile cannot be calculated from these aggregates.
- Performance watch splits the selected inclusive date range at its temporal midpoint. It compares second-half error rate and mean P95 with first-half values. Relative change is (second − first) / first × 100. A rise of at least 10% in either metric flags the service. Both halves need records, and a missing or zero baseline has no percentage change. These flags are indicators for investigation.

Quality findings are dataset-wide even when dashboard filters are active. The processing tests cover reconciliation, source preservation, normalization, invalid values, missing dates and comparison rules.
