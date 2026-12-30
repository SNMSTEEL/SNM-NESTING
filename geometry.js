// DXF validation and geometry. All output is in millimetres.
window.Geo = (() => {
  const TOL = 0.5, SAG = 0.1;
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= TOL;
  const area = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
  const inside = (pt, p) => {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if ((p[i].y > pt.y) !== (p[j].y > pt.y) && pt.x < (p[j].x - p[i].x) * (pt.y - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c;
    return c;
  };
  function arc(cx, cy, r, a0, sweep) {
    const step = 2 * Math.acos(Math.max(0, 1 - SAG / r)) || 0.5;
    const n = Math.max(2, Math.ceil(Math.abs(sweep) / Math.min(step, Math.PI / 8)));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos(a0 + sweep * i / n), y: cy + r * Math.sin(a0 + sweep * i / n) }));
  }
  function bulgeSeg(a, b, k) {
    if (!k) return [a, b];
    const t = 4 * Math.atan(k), dx = b.x - a.x, dy = b.y - a.y, f = (1 - k * k) / (4 * k);
    const cx = (a.x + b.x) / 2 - dy * f, cy = (a.y + b.y) / 2 + dx * f;
    return arc(cx, cy, Math.hypot(a.x - cx, a.y - cy), Math.atan2(a.y - cy, a.x - cx), t);
  }
  function parse(text, file) {
    if (text.startsWith('AutoCAD Binary DXF')) throw Error('Binary DXF is not supported. Save as ASCII DXF.');
    const dxf = new window.DxfParser().parseSync(text);
    const units = dxf.header && dxf.header.$INSUNITS || 0;
    const k = { 0: 1, 1: 25.4, 4: 1, 5: 10, 6: 1000 }[units];
    if (!k) throw Error('Unsupported drawing unit code ' + units);
    const open = [], loops = [], bad = new Set();
    const scale = v => ({ x: v.x * k, y: v.y * k, bulge: v.bulge });
    for (const e of dxf.entities) {
      if (e.inPaperSpace || ['TEXT', 'MTEXT', 'DIMENSION', 'POINT'].includes(e.type)) continue;
      if (e.extrusionDirectionZ < 0 || (e.extrusionDirection && e.extrusionDirection.z < 0)) { bad.add('mirrored ' + e.type); continue; }
      if (e.type === 'LINE') open.push(e.vertices.map(scale));
      else if (e.type === 'CIRCLE') loops.push(arc(e.center.x * k, e.center.y * k, e.radius * k, 0, 2 * Math.PI).slice(1));
      else if (e.type === 'ARC') {
        let s = e.endAngle - e.startAngle; if (s <= 0) s += 2 * Math.PI;
        open.push(arc(e.center.x * k, e.center.y * k, e.radius * k, e.startAngle, s));
      } else if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
        const v = e.vertices.map(scale), closed = e.shape, pts = [v[0]];
        for (let i = 0; i < v.length - (closed ? 0 : 1); i++) pts.push(...bulgeSeg(v[i], v[(i + 1) % v.length], v[i].bulge).slice(1));
        if (closed) { pts.pop(); loops.push(pts); } else open.push(pts);
      } else bad.add(e.type);
    }
    if (bad.size) throw Error('Unsupported geometry: ' + [...bad].join(', ') + '. Explode or convert to lines, arcs or polylines.');
    while (open.length) {
      let p = open.pop();
      while (!near(p[0], p[p.length - 1])) {
        const end = p[p.length - 1];
        const i = open.findIndex(s => near(s[0], end) || near(s[s.length - 1], end));
        if (i < 0) throw Error('Open contour (gap over 0.5 mm).');
        const [s] = open.splice(i, 1);
        if (!near(s[0], end)) s.reverse();
        p = p.concat(s.slice(1));
      }
      p.pop(); loops.push(p);
    }
    const good = loops.filter(p => p.length > 2 && area(p) > 1);
    if (!good.length) throw Error('No closed shapes found.');
    if (good.reduce((s, p) => s + p.length, 0) > 20000) throw Error('Drawing is too detailed (over 20,000 points).');
    const info = good.map(p => ({ p, a: area(p) }));
    info.forEach(l => l.parents = info.filter(o => o.a > l.a && inside(l.p[0], o.p)));
    return info.filter(l => !l.parents.length).map((o, n) => {
      const group = [o, ...info.filter(l => l.parents.includes(o))].sort((a, b) => a.parents.length - b.parents.length);
      return { id: crypto.randomUUID(), name: file + (n ? ' #' + (n + 1) : ''), qty: 1,
        area: group.reduce((s, l) => s + (l.parents.length % 2 ? -l.a : l.a), 0),
        loops: rotate(group.map(l => l.p), 0).loops };
    });
  }
  function rotate(loops, deg) {
    const f = { 0: p => [p.x, p.y], 90: p => [-p.y, p.x], 180: p => [-p.x, -p.y], 270: p => [p.y, -p.x] }[deg];
    const r = loops.map(l => l.map(f));
    const xs = r[0].map(p => p[0]), ys = r[0].map(p => p[1]);
    const x = xs.reduce((a, b) => Math.min(a, b)), y = ys.reduce((a, b) => Math.min(a, b));
    return { loops: r.map(l => l.map(p => ({ x: p[0] - x, y: p[1] - y }))),
      w: xs.reduce((a, b) => Math.max(a, b)) - x, h: ys.reduce((a, b) => Math.max(a, b)) - y };
  }
  return { parse, rotate };
})();
