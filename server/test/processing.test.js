import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { processData, summarize, dashboard, comparePerformance } from '../processing.js';

const source = JSON.parse(readFileSync(new URL('../data/service-usage.json', import.meta.url)));
const row = (extra = {}) => ({ date: '2026-10-01', service: 'api', region: 'east', requests: 100, errors: 2, p95_ms: 50, cost_usd: 10, ...extra });

test('approved dataset reconciliation preserves source and explains exclusions', () => {
  const original = JSON.stringify(source);
  const d = processData(source);
  assert.equal(d.sourceCount, 241);
  assert.equal(d.records.length, 239);
  assert.equal(d.services.length, 8);
  const types = d.warnings.map(w => w.type);
  assert.equal(types.filter(t => t === 'duplicate').length, 1);
  assert.equal(types.filter(t => t === 'conflict').length, 1);
  assert.equal(types.filter(t => t === 'normalized').length, 0);
  assert.equal(types.filter(t => t === 'latency').length, 2);
  assert.equal(types.filter(t => t === 'cost').length, 1);
  assert.equal(types.filter(t => t === 'missing').length, 1);
  assert.equal(d.records.find(r => r.date === '2026-10-19' && r.service === 'payments-api').requests, 95398);
  const conflict = d.warnings.find(w => w.type === 'conflict').details;
  assert.equal(conflict.find(x => x.record.service === 'Payments-API').decision, 'quarantined');
  assert.equal(JSON.stringify(source), original);
});

test('null latency and negative cost do not remove traffic or bias averages', () => {
  const d = processData([row(), row({date:'2026-10-02', p95_ms:null, cost_usd:-5})]);
  assert.deepEqual(summarize(d.records), {requests:200, errors:4, errorRate:2, cost:10, avgP95:50});
  assert.equal(d.records[1].cost_usd, null);
  assert.equal(summarize([]).avgP95, null);
});

test('trim/lowercase normalization and conflicting canonical records', () => {
  const d = processData([row({service:' API '}), row({date:'2026-10-02'}), row({date:'2026-10-02', requests:120})]);
  assert.equal(d.records.length, 1);
  assert.equal(d.records[0].service, 'api');
  assert.ok(d.warnings.some(w => w.type === 'normalized'));
  assert.ok(d.warnings.some(w => w.type === 'conflict'));
});

test('missing combinations remain null in filtered trends', () => {
  const d = processData(source);
  const view = dashboard(d, {service:'web-gateway', start:'2026-10-18', end:'2026-10-20'});
  assert.equal(view.daily.length, 3);
  assert.equal(view.daily[1].requests, null);
  assert.equal(view.records.length, 2);
});

test('comparison reports relative changes and threshold, with zero baseline unavailable', () => {
  const rows = [row(), row({date:'2026-10-02', errors:3, p95_ms:60})];
  const [c] = comparePerformance(rows, '2026-10-01', '2026-10-02');
  assert.equal(c.errorChange, 50);
  assert.equal(c.latencyChange, 20);
  assert.equal(c.worsened, true);
  const [z] = comparePerformance([row({errors:0}), rows[1]], '2026-10-01', '2026-10-02');
  assert.equal(z.errorChange, null);
  assert.equal(comparePerformance([row()], '2026-10-01', '2026-10-01')[0].worsened, false);
});

test('invalid rows excluded with warnings', () => {
  const d = processData([row({errors:101}), row({date:'2026-02-30'}), null]);
  assert.equal(d.records.length, 0);
  assert.equal(d.warnings.length, 3);
});
