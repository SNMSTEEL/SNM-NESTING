// True-shape bitmap nesting, bottom-left fill, largest parts first.
window.Nest = (() => {
  // Columns of grid cells whose centres are inside the outline or within r of it.
  function mask(poly, w, h, c, r) {
    const P = Math.ceil(r / c) + 1, nx = Math.ceil(w / c) + 2 * P, ny = Math.ceil(h / c) + 2 * P;
    const g = new Uint8Array(nx * ny), at = i => (i - P + 0.5) * c, idx = v => Math.floor(v / c) + P;
    const edges = poly.map((a, i) => [a, poly[(i + 1) % poly.length]]);
    for (const [a, b] of edges) {
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
      for (let i = Math.max(0, idx(Math.min(a.x, b.x) - r)); i <= Math.min(nx - 1, idx(Math.max(a.x, b.x) + r)); i++)
        for (let j = Math.max(0, idx(Math.min(a.y, b.y) - r)); j <= Math.min(ny - 1, idx(Math.max(a.y, b.y) + r)); j++) {
          const t = Math.max(0, Math.min(1, ((at(i) - a.x) * dx + (at(j) - a.y) * dy) / L));
          if (Math.hypot(at(i) - a.x - t * dx, at(j) - a.y - t * dy) <= r) g[i * ny + j] = 1;
        }
    }
    const spans = [];
    for (let i = 0; i < nx; i++) {
      const x = at(i), ys = edges.filter(([a, b]) => (a.x > x) !== (b.x > x))
        .map(([a, b]) => a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x)).sort((a, b) => a - b);
      for (let n = 0; n + 1 < ys.length; n += 2)
        for (let j = Math.max(0, idx(ys[n])); j <= Math.min(ny - 1, idx(ys[n + 1])); j++)
          if (at(j) >= ys[n] && at(j) <= ys[n + 1]) g[i * ny + j] = 1;
      for (let j = 0; j < ny; j++) if (g[i * ny + j]) {
        const s = j; while (j + 1 < ny && g[i * ny + j + 1]) j++;
        spans.push([i - P, s - P, j - P]);
      }
    }
    return spans;
  }
  async function run(parts, cfg, progress) {
    const { W, H, margin: m, gap, cell: c, rots } = cfg;
    const uw = W - 2 * m, uh = H - 2 * m, half = c * 0.7072;
    const P = Math.ceil((gap + half) / c) + 3, nx = Math.ceil(uw / c) + 2 * P, ny = Math.ceil(uh / c) + 2 * P;
    const items = parts.flatMap(p => Array(p.qty).fill(p)).sort((a, b) => b.area - a.area);
    const cache = new Map(), sheets = [], unplaced = [];
    const shapes = p => {
      if (!cache.has(p.id)) cache.set(p.id, rots.map(deg => {
        const s = window.Geo.rotate(p.loops, deg);
        if (s.w > uw || s.h > uh) return null;
        return { ...s, deg, solid: mask(s.loops[0], s.w, s.h, c, half), block: mask(s.loops[0], s.w, s.h, c, gap + half) };
      }).filter(Boolean));
      return cache.get(p.id);
    };
    function find(sheet, key, s) {
      const mx = Math.floor((uw - s.w) / c), my = Math.floor((uh - s.h) / c), g = sheet.g;
      let [i, j] = sheet.from.get(key) || [0, 0];
      for (; i <= mx; i++, j = 0) {
        next: while (j <= my) {
          for (const [di, a, b] of s.solid) {
            const col = (i + di + P) * ny + P;
            for (let y = j + b; y >= j + a; y--) if (g[col + y]) { j = y - a + 1; continue next; }
          }
          sheet.from.set(key, [i, j]);
          return { i, j, x: i * c, y: j * c, s };
        }
      }
      sheet.from.set(key, [i, 0]);
      return null;
    }
    for (let n = 0; n < items.length; n++) {
      const p = items[n], list = shapes(p);
      if (!list.length) { unplaced.push(p.name); continue; }
      let best = null, sheet = null;
      for (let k = 0; !best; k++) {
        if (k === sheets.length) sheets.push({ g: new Uint8Array(nx * ny), from: new Map(), placed: [] });
        sheet = sheets[k];
        for (const s of list) {
          const f = find(sheet, p.id + s.deg, s);
          if (f && (!best || f.x + s.w < best.x + best.s.w - 1e-6 || (Math.abs(f.x + s.w - best.x - best.s.w) < 1e-6 && f.y < best.y))) best = f;
        }
      }
      for (const [di, a, b] of best.s.block) {
        const x = best.i + di + P;
        if (x >= 0 && x < nx) sheet.g.fill(1, x * ny + Math.max(0, best.j + a + P), x * ny + Math.min(ny, best.j + b + P + 1));
      }
      sheet.placed.push({ name: p.name, area: p.area, loops: best.s.loops.map(l => l.map(q => ({ x: q.x + m + best.x, y: q.y + m + best.y }))) });
      progress(n + 1, items.length);
      await new Promise(r => setTimeout(r));
    }
    const partArea = sheets.reduce((t, s) => t + s.placed.reduce((u, q) => u + q.area, 0), 0);
    const sheetArea = sheets.length * W * H;
    return { sheets: sheets.map(s => s.placed), unplaced, partArea, sheetArea, util: sheetArea ? 100 * partArea / sheetArea : 0, cfg };
  }
  return { run };
})();
