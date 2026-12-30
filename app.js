const h = React.createElement, { useState, useEffect } = React;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const path = loops => loops.map(l => 'M' + l.map(p => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L') + 'Z').join('');
const Draw = ({ w, ht, shapes, cls, sheet }) => h('svg', { className: cls, viewBox: `-2 -2 ${w + 4} ${ht + 4}` },
  h('g', { transform: `translate(0 ${ht}) scale(1 -1)` },
    sheet && h('rect', { width: w, height: ht, fill: '#3a4654', stroke: '#92a4b8', vectorEffect: 'non-scaling-stroke' }),
    shapes.map((s, i) => h('path', { key: i, d: path(s), fill: '#3b8ee8', fillOpacity: .75, fillRule: 'evenodd', stroke: '#cfe4ff', vectorEffect: 'non-scaling-stroke' }))));
const card = (label, value) => h('div', { className: 'card', key: label }, h('small', null, label), h('b', null, value));
const FIELDS = { W: 'Sheet width (mm)', H: 'Sheet height (mm)', thickness: 'Thickness (mm)', gap: 'Gap between parts / kerf (mm)', margin: 'Edge margin (mm)', cell: 'Accuracy cell (mm, smaller is slower)' };

function App() {
  const [tab, setTab] = useState('Dashboard');
  const [parts, setParts] = useState([]);
  const [errors, setErrors] = useState([]);
  const [set, setSet] = useState(() => load('snm_set', { W: 2500, H: 1250, thickness: 2, gap: 3, margin: 10, cell: 5, rot: '90' }));
  const [jobs, setJobs] = useState(() => load('snm_jobs', []));
  const [name, setName] = useState('Job 1');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { save('snm_set', set); }, [set]);
  useEffect(() => { setRes(null); }, [set, parts]);

  async function upload(e) {
    const files = [...e.target.files]; e.target.value = '';
    const add = [], errs = [];
    for (const f of files) {
      try {
        if (!/\.dxf$/i.test(f.name)) throw Error('Not a .dxf file.');
        if (f.size > 5e6) throw Error('File is over 5 MB.');
        add.push(...window.Geo.parse(await f.text(), f.name));
      } catch (x) { errs.push(f.name + ': ' + x.message); }
    }
    setParts(p => [...p, ...add]); setErrors(errs);
  }
  async function nest() {
    const c = {}; Object.keys(FIELDS).forEach(k => c[k] = Number(set[k]));
    const total = parts.reduce((s, p) => s + p.qty, 0);
    if (!total || total > 500) return setErrors(['Total quantity must be 1 to 500.']);
    if (!(c.W > 0 && c.H > 0 && c.cell >= 1 && c.gap >= 0 && c.margin >= 0 && c.thickness > 0 && c.W > 2 * c.margin && c.H > 2 * c.margin && c.W * c.H / c.cell ** 2 <= 4e6))
      return setErrors(['Check sheet settings (or use a larger accuracy cell).']);
    c.rots = set.rot === '0' ? [0] : set.rot === '180' ? [0, 180] : [0, 90, 180, 270];
    setErrors([]); setBusy('Preparing…');
    await new Promise(r => setTimeout(r, 30));
    try {
      const r = await window.Nest.run(parts, c, (a, b) => setBusy(`Placing ${a} of ${b}`));
      setRes(r);
      const next = [{ name, date: new Date().toLocaleDateString(), sheets: r.sheets.length, partArea: r.partArea, sheetArea: r.sheetArea }, ...jobs].slice(0, 100);
      setJobs(next); save('snm_jobs', next);
    } catch (x) { setErrors(['Nesting failed: ' + x.message]); }
    setBusy('');
  }
  const sum = k => jobs.reduce((s, j) => s + j[k], 0);
  const util = (a, b) => b ? (100 * a / b).toFixed(1) + ' %' : 'No jobs yet';
  let view;
  if (tab === 'Dashboard') view = [
    h('div', { className: 'grid', key: 'k' }, card('Nesting jobs', jobs.length), card('Sheets used', sum('sheets')),
      card('Utilization', util(sum('partArea'), sum('sheetArea'))), card('Wastage', ((sum('sheetArea') - sum('partArea')) / 1e6).toFixed(2) + ' m²')),
    h('h3', { key: 't' }, 'Recent projects'),
    jobs.length ? jobs.slice(0, 10).map((j, i) => h('p', { className: 'card', key: i }, `${j.name}, ${j.date}: ${j.sheets} sheet(s), ${util(j.partArea, j.sheetArea)}`))
      : h('p', { key: 'e' }, 'Add DXF files in Parts, then run your first nest.')];
  if (tab === 'Parts') view = [
    h('label', { className: 'file', key: 'u' }, 'Add DXF files', h('input', { type: 'file', multiple: true, accept: '.dxf', hidden: true, onChange: upload })),
    h('div', { className: 'grid', key: 'g' }, parts.map(p => {
      const b = window.Geo.rotate(p.loops, 0);
      return h('div', { className: 'card', key: p.id }, h(Draw, { w: b.w, ht: b.h, shapes: [p.loops], cls: 'thumb' }),
        h('div', null, p.name), h('small', null, `${b.w.toFixed(1)} × ${b.h.toFixed(1)} mm`),
        h('input', { type: 'number', min: 0, max: 500, value: p.qty, 'aria-label': 'Quantity',
          onChange: e => setParts(parts.map(q => q.id === p.id ? { ...q, qty: Math.max(0, Math.min(500, Math.floor(+e.target.value) || 0)) } : q)) }),
        h('button', { onClick: () => setParts(parts.filter(q => q.id !== p.id)) }, 'Remove'));
    }))];
  if (tab === 'Settings') view = h('div', { className: 'grid' },
    Object.entries(FIELDS).map(([k, l]) => h('label', { key: k }, l, h('input', { type: 'number', value: set[k], onChange: e => setSet({ ...set, [k]: e.target.value }) }))),
    h('label', null, 'Rotation', h('select', { value: set.rot, onChange: e => setSet({ ...set, rot: e.target.value }) },
      h('option', { value: '0' }, 'No rotation'), h('option', { value: '180' }, '0° and 180° (keeps grain)'), h('option', { value: '90' }, '0°, 90°, 180°, 270°'))));
  if (tab === 'Nest') view = [
    h('input', { key: 'n', value: name, maxLength: 60, 'aria-label': 'Job name', onChange: e => setName(e.target.value) }),
    h('button', { key: 'b', className: 'primary', disabled: !!busy, onClick: nest }, busy || 'Start nesting'),
    res && h('div', { key: 'r' },
      h('div', { className: 'grid' }, card('Sheets required', res.sheets.length), card('Utilization', res.util.toFixed(1) + ' %'),
        card('Scrap', (100 - res.util).toFixed(1) + ' %'), card('Scrap area', ((res.sheetArea - res.partArea) / 1e6).toFixed(3) + ' m²')),
      res.unplaced.length > 0 && h('div', { className: 'err' }, 'Too large for the sheet: ' + res.unplaced.join(', ')),
      res.sheets.length > 0 && h('button', { className: 'primary', onClick: () => window.Export.dxf(res) }, 'Export DXF'),
      res.sheets.length > 0 && h('button', { className: 'primary', onClick: () => window.Export.pdf(res, name) }, 'Export PDF'),
      res.sheets.map((s, i) => h('div', { key: i }, h('h3', null, `Sheet ${i + 1}: ${s.length} parts`),
        h(Draw, { w: res.cfg.W, ht: res.cfg.H, shapes: s.map(q => q.loops), sheet: true }))))];
  return h(React.Fragment, null, h('header', null, 'SNM Nesting'),
    h('nav', null, ['Dashboard', 'Parts', 'Settings', 'Nest'].map(t => h('button', { key: t, disabled: !!busy, className: t === tab ? 'on' : '', onClick: () => setTab(t) }, t))),
    h('main', null, errors.map((e, i) => h('div', { className: 'err', key: i }, e)), view));
}
ReactDOM.createRoot(document.getElementById('root')).render(h(App));
