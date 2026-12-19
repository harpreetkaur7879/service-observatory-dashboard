import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar } from 'recharts';
import './style.css';

const number = n => n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const percent = n => n == null ? '—' : n.toFixed(2) + '%';
const money = n => n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(0) + 'k' : n;
async function get(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Unable to load dashboard');
  return res.json();
}

const icons = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  activity: <path d="M2 12h5l3-8 4 16 3-8h5"/>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></>,
  pulse: <><path d="M3 18h18M5 14l5-5 4 3 6-8"/></>,
  box: <><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.1M7 16.5h.1"/></>,
  alert: <><path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  dollar: <><circle cx="12" cy="12" r="9"/><path d="M15 8.5c-4-2-7 1-3 3.5s5 5-3 4M12 6v12"/></>,
  errors: <><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3h.01"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></>,
  reset: <><path d="M3 11a9 9 0 1 1 3 7M3 5v6h6"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  mark: <><path d="M3 15 8 9l4 5 7-10 3 4"/><path d="M3 20h18"/></>
};
function Icon({name, size = 18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}
const nav = [
  ['overview','Overview','overview'], ['activity','Traffic','traffic'],
  ['layers','Service performance','performance'], ['shield','Performance watch','watch'],
  ['box','Data quality','quality']
];
function TooltipBox({active, payload, label}) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return <div className="chart-tooltip"><span>{label}</span><b><i/>{item.name === 'avgP95' ? number(item.value) + ' ms' : number(item.value) + ' requests'}</b></div>;
}
function App() {
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState({ service: '', start: '', end: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState('overview');
  useEffect(() => {
    const c = new AbortController();
    get('/api/meta', c.signal).then(setMeta).catch(e => { if (e.name !== 'AbortError') { setError(e.message); setLoading(false); } });
    return () => c.abort();
  }, [retry]);
  useEffect(() => {
    if (!meta) return;
    const c = new AbortController();
    setLoading(true); setError('');
    const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    get('/api/dashboard?' + q, c.signal).then(d => { setData(d); setLoading(false); })
      .catch(e => { if (e.name !== 'AbortError') { setError(e.message); setLoading(false); } });
    return () => c.abort();
  }, [meta, filters, retry]);
  const update = (key, value) => setFilters(f => ({ ...f, [key]: value }));
  const summary = data?.summary;
  const flags = data?.comparisons.filter(c => c.worsened) || [];
  const dateLabel = s => s ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', {month:'short',day:'numeric',timeZone:'UTC'}) : '—';
  const range = dateLabel(filters.start || meta?.dates[0]) + ' – ' + dateLabel(filters.end || meta?.dates.at(-1));
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
    }, { rootMargin:'-15% 0px -65% 0px' });
    document.querySelectorAll('[data-section]').forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [loading, meta]);
  return <div className="app">
    <aside className="sidebar">
      <a href="#overview" className="identity" onClick={() => setActive('overview')}>
        <span className="brandmark"><Icon name="mark" size={23}/></span>
        <span><b>Observatory</b><small>Service workspace</small></span>
      </a>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Dashboard navigation">{nav.map(([icon, label, id]) =>
        <a key={id} href={'#' + id} className={active === id ? 'active' : ''} onClick={() => setActive(id)} aria-current={active === id ? 'location' : undefined} title={label}>
          <Icon name={icon}/><span>{label}</span>
        </a>)}</nav>
      <div className="sidebar-bottom"><span className="workspace-avatar">SO</span><span><b>Service operations</b><small>Local workspace</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><Icon name="chevron" size={14}/><b>Service overview</b></div>
        <div className="top-context"><span className="date-context"><Icon name="calendar" size={15}/>{range}</span><span className="status"><i/> {error ? 'Data unavailable' : loading ? 'Loading data' : 'Data available'}</span></div>
      </header>
      <main className="content" id="overview" data-section>
        <div className="page-heading"><div className="eyebrow"><span className="eyeline"/> OBSERVABILITY</div>
          <h1>Service overview</h1><p>Traffic, reliability and spend across your service fleet.</p>
        </div>
        <section className="filters" aria-label="Dashboard filters">
          <label>Service<select value={filters.service} onChange={e => update('service', e.target.value)}>
            <option value="">All services</option>{meta?.services.map(s => <option key={s}>{s}</option>)}
          </select></label>
          <label>From<input type="date" value={filters.start || meta?.dates[0] || ''} max={filters.end || meta?.dates.at(-1)} onChange={e => update('start', e.target.value)}/></label>
          <label>To<input type="date" value={filters.end || meta?.dates.at(-1) || ''} min={filters.start || meta?.dates[0]} onChange={e => update('end', e.target.value)}/></label>
          <button onClick={() => setFilters({service:'',start:'',end:''})}><Icon name="reset" size={15}/> Reset</button>
        </section>
        {error && <div role="alert" className="alert">{error} <button onClick={() => setRetry(r => r + 1)}>Retry</button></div>}
        {loading && <div role="status" className="panel">Loading dashboard…</div>}
        {!loading && !error && data && <>
          {!data.records.length && <div className="panel">No records match these filters.</div>}
          <section className="kpis" aria-label="Key metrics">
            {[
              ['activity','Total requests',number(summary.requests),'Accepted traffic'],
              ['errors','Overall error rate',percent(summary.errorRate),'Errors / requests'],
              ['dollar','Total cost',money(summary.cost),'Valid costs · USD'],
              ['clock','Average P95',summary.avgP95 == null ? '—' : number(summary.avgP95) + ' ms','Mean of record P95s']
            ].map(([icon,label,value,sub]) => <article className="kpi" key={label}>
              <div className="kpi-head"><span className="metric-icon"><Icon name={icon} size={17}/></span><span>{label}</span></div>
              <strong>{value}</strong><small>{sub}</small>
            </article>)}
          </section>
          <section className="charts">
            <article className="panel" id="traffic" data-section><div className="panel-heading"><div><div className="eyebrow">TRAFFIC</div><h2>Daily requests</h2></div><span className="legend"><i/> Requests</span></div>
              <p>Accepted requests by day</p>
              <div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.daily} margin={{left:0,right:12,top:12,bottom:0}}>
                <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b9cff" stopOpacity={0.25}/><stop offset="100%" stopColor="#8b9cff" stopOpacity={0.01}/></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#293242"/>
                <XAxis dataKey="date" tickFormatter={v => v.slice(5)} minTickGap={24} tick={{fontSize:11,fill:'#8995a9'}} axisLine={false} tickLine={false}/>
                <YAxis tickFormatter={short} tick={{fontSize:11,fill:'#8995a9'}} width={48} axisLine={false} tickLine={false}/>
                <Tooltip content={<TooltipBox/>} cursor={{stroke:'#697798',strokeDasharray:'3 4'}}/>
                <Area type="monotone" dataKey="requests" stroke="#91a0ff" strokeWidth={2.4} fill="url(#fill)" connectNulls={false} activeDot={{r:4,stroke:'#171e30',strokeWidth:2}}/>
              </AreaChart></ResponsiveContainer></div>
            </article>
            <article className="panel" id="performance" data-section><div className="panel-heading"><div><div className="eyebrow">LATENCY</div><h2>Service performance</h2></div><span className="legend teal"><i/> P95</span></div>
              <p>Mean record P95 by service (ms)</p>
              <div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.performance} layout="vertical" margin={{left:4,right:20,top:8,bottom:0}}>
                <CartesianGrid strokeDasharray="3 5" horizontal={false} stroke="#293242"/>
                <XAxis type="number" tick={{fontSize:11,fill:'#8995a9'}} axisLine={false} tickLine={false}/>
                <YAxis type="category" dataKey="service" width={105} tick={{fontSize:11,fill:'#a6b1c3'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<TooltipBox/>} cursor={{fill:'#ffffff08'}}/>
                <Bar dataKey="avgP95" fill="#51b6aa" radius={[0,5,5,0]} maxBarSize={16}/>
              </BarChart></ResponsiveContainer></div>
            </article>
          </section>
          <section className="panel" id="watch" data-section><div className="panel-heading"><div><div className="eyebrow">RELIABILITY</div><h2>Performance watch</h2></div><span className="count">{flags.length} flagged</span></div>
            <p>Second half versus first half. A rise of at least {meta.threshold}% in error rate or average P95 triggers a flag.</p>
            {flags.length ? <div className="tablewrap"><table><thead><tr><th>Service</th><th>Error rate</th><th>P95 latency</th></tr></thead><tbody>
              {flags.map(c => <tr key={c.service}><td><b>{c.service}</b></td><td>{percent(c.first.errorRate)} → {percent(c.second.errorRate)} <Change n={c.errorChange}/></td><td>{number(c.first.avgP95)} → {number(c.second.avgP95)} ms <Change n={c.latencyChange}/></td></tr>)}
            </tbody></table></div> : <div className="quiet">No worsening services detected for this range.</div>}
          </section>
        </>}
        {meta && <section className="panel quality" id="quality" data-section><div className="panel-heading"><div><div className="eyebrow">DATA INTEGRITY</div><h2>Data quality</h2></div><span className="count">{meta.warnings.length} findings</span></div>
          <p>Dataset-wide audit · {meta.acceptedCount} accepted of {meta.sourceCount} source records. Original values are preserved.</p>
          <div className="findings">{meta.warnings.map((w,i) => <details key={i}><summary><span className={'severity ' + (['conflict','cost','duplicate'].includes(w.type) ? 'warning' : 'info')}><Icon name={['conflict','cost','duplicate'].includes(w.type) ? 'alert' : 'shield'} size={14}/>{['conflict','cost','duplicate'].includes(w.type) ? 'Warning' : 'Info'}</span><span><b className="finding-type">{w.type}</b> · {w.message}</span></summary><pre>{JSON.stringify(w.details,null,2)}</pre></details>)}</div>
        </section>}
        <footer>Service Observatory <span>·</span> Local dataset</footer>
      </main>
    </div>
  </div>;
}
function Change({n}) { return <span className={'change ' + (n >= 10 ? 'up' : '')}>{n == null ? 'N/A' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'}</span>; }
createRoot(document.getElementById('root')).render(<App/>);
