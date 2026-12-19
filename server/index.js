import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { processData, dashboard, WORSENING_THRESHOLD } from './processing.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = processData(JSON.parse(readFileSync(path.join(root, 'server/data/service-usage.json'), 'utf8')));
const app = express();

const configuredOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);
const localDevOrigins = ['http://localhost:5173', 'http://localhost:3000'];

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (configuredOrigins.includes('*')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (origin && (configuredOrigins.includes(origin) || (configuredOrigins.length === 0 && localDevOrigins.includes(origin)))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});
app.get('/api/meta', (_req, res) => res.json({
  services: data.services, dates: data.dates, sourceCount: data.sourceCount,
  acceptedCount: data.records.length, threshold: WORSENING_THRESHOLD, warnings: data.warnings
}));
app.get('/api/dashboard', (req, res) => {
  const { service, start, end } = req.query;
  const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  if ((service !== undefined && (typeof service !== 'string' || !data.services.includes(service))) ||
    (start !== undefined && !validDate(start)) || (end !== undefined && !validDate(end)) ||
    (start && end && (start > end || Date.parse(end) - Date.parse(start) > 366 * 86400000))) {
    return res.status(400).json({ error: 'Invalid service or date range (maximum 367 days).' });
  }
  if ((start && !end && Math.abs(Date.parse(data.dates.at(-1)) - Date.parse(start)) > 366 * 86400000) ||
      (end && !start && Math.abs(Date.parse(end) - Date.parse(data.dates[0])) > 366 * 86400000)) {
    return res.status(400).json({ error: 'Date range exceeds maximum length.' });
  }
  res.json(dashboard(data, { service, start, end }));
});
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found' }));
const distDir = path.join(root, 'dist');
const distIndex = path.join(distDir, 'index.html');
if (existsSync(distIndex)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(distIndex));
} else {
  app.get('/', (_req, res) => res.json({ status: 'ok', service: 'service-observatory-api' }));
}
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log('Service Observatory listening on http://localhost:' + port));
