const keyOf = r => JSON.stringify([r.date, r.service]);
const finite = n => typeof n === 'number' && Number.isFinite(n);
const canonical = r => r.service.trim().toLowerCase();
const signature = r => JSON.stringify(Object.entries(r).sort(([a], [b]) => a.localeCompare(b)));
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

export function processData(input) {
  if (!Array.isArray(input)) throw new Error('Dataset must be an array');
  const warnings = [];
  const warn = (type, message, details) => warnings.push({ type, message, details });
  const seen = new Set();
  const groups = new Map();
  input.forEach((raw, index) => {
    const detail = { row: index + 1, record: raw };
    if (!raw || !validDate(raw.date) || typeof raw.service !== 'string' || !canonical(raw) ||
      !finite(raw.requests) || raw.requests < 0 || !finite(raw.errors) || raw.errors < 0 ||
      raw.errors > raw.requests) {
      warn('invalid', 'Invalid date, service or request/error counts; record excluded.', detail);
      return;
    }
    const sig = signature(raw);
    if (seen.has(sig)) {
      warn('duplicate', 'Exact duplicate excluded.', detail);
      return;
    }
    seen.add(sig);
    const row = { ...raw, service: canonical(raw) };
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ raw, row, index });
  });

  const records = [];
  for (const group of groups.values()) {
    // A single already-canonical spelling wins a collision. Ambiguous groups
    // without a unique canonical spelling are quarantined in full.
    const canonicalRows = group.filter(x => x.raw.service === x.row.service);
    const winner = group.length === 1 ? group[0] : canonicalRows.length === 1 ? canonicalRows[0] : null;
    if (group.length > 1) {
      warn('conflict', 'Service names normalize to the same date/service key with conflicting values. ' +
        (winner ? 'Canonical spelling retained; other records quarantined.' : 'All records quarantined.'),
      group.map(x => ({ row: x.index + 1, record: x.raw, decision: x === winner ? 'retained' : 'quarantined' })));
    } else if (winner.raw.service !== winner.row.service) {
      warn('normalized', 'Service spelling normalized using trim and lowercase.',
        { row: winner.index + 1, original: winner.raw.service, normalized: winner.row.service });
    }
    if (!winner) continue;
    const r = winner.row;
    const detail = { row: winner.index + 1, date: r.date, service: r.service, value: null };
    if (!finite(r.p95_ms) || r.p95_ms < 0) {
      warn('latency', 'Unavailable or invalid P95 excluded from latency averages.', { ...detail, value: r.p95_ms });
      r.p95_ms = null;
    }
    if (!finite(r.cost_usd) || r.cost_usd < 0) {
      warn('cost', 'Invalid cost excluded from cost totals.', { ...detail, value: r.cost_usd });
      r.cost_usd = null;
    }
    records.push(r);
  }
  records.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  const services = [...new Set(records.map(r => r.service))].sort();
  const dates = [...new Set(records.map(r => r.date))].sort();
  const present = new Set(records.map(keyOf));
  if (dates.length) {
    for (let t = Date.parse(dates[0]); t <= Date.parse(dates.at(-1)); t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      for (const service of services) {
        if (!present.has(keyOf({ date, service }))) {
          warn('missing', 'Missing service/date combination; chart remains a gap.', { date, service });
        }
      }
    }
  }
  return { records, services, dates, warnings, sourceCount: input.length };
}

export function summarize(rows) {
  const requests = rows.reduce((a, r) => a + r.requests, 0);
  const errors = rows.reduce((a, r) => a + r.errors, 0);
  const costs = rows.filter(r => finite(r.cost_usd) && r.cost_usd >= 0);
  const latency = rows.map(r => r.p95_ms).filter(n => finite(n) && n >= 0);
  return {
    requests, errors, errorRate: requests ? errors / requests * 100 : null,
    cost: costs.length ? costs.reduce((a, r) => a + r.cost_usd, 0) : null,
    avgP95: latency.length ? latency.reduce((a, b) => a + b, 0) / latency.length : null
  };
}

export const WORSENING_THRESHOLD = 10;
export function comparePerformance(rows, start, end) {
  if (!start || !end) return [];
  const midpoint = (Date.parse(start) + Date.parse(end)) / 2;
  const services = [...new Set(rows.map(r => r.service))].sort();
  return services.map(service => {
    const subset = rows.filter(r => r.service === service);
    const first = subset.filter(r => Date.parse(r.date) <= midpoint);
    const second = subset.filter(r => Date.parse(r.date) > midpoint);
    const a = summarize(first), b = summarize(second);
    const change = (x, y) => x == null || y == null || x === 0 ? null : (y - x) / x * 100;
    const errorChange = change(a.errorRate, b.errorRate);
    const latencyChange = change(a.avgP95, b.avgP95);
    const worsened = first.length > 0 && second.length > 0 &&
      [errorChange, latencyChange].some(n => n != null && n >= WORSENING_THRESHOLD);
    return { service, first: { errorRate: a.errorRate, avgP95: a.avgP95 },
      second: { errorRate: b.errorRate, avgP95: b.avgP95 }, errorChange, latencyChange, worsened };
  });
}

export function dashboard(data, { service, start, end } = {}) {
  const rows = data.records.filter(r => (!service || r.service === service) &&
    (!start || r.date >= start) && (!end || r.date <= end));
  const daily = [];
  const from = start || data.dates[0], to = end || data.dates.at(-1);
  if (from && to) {
    for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      const day = rows.filter(r => r.date === date);
      daily.push({ date, requests: day.length ? summarize(day).requests : null });
    }
  }
  const performance = [...new Set(rows.map(r => r.service))].sort().map(name => ({
    service: name, ...summarize(rows.filter(r => r.service === name))
  }));
  return { summary: summarize(rows), daily, performance, records: rows,
    comparisons: comparePerformance(rows, from, to) };
}
