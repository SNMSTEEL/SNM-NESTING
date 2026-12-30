window.Export = (() => {
  function dxf(res) {
    const o = [0, 'SECTION', 2, 'ENTITIES'];
    const poly = (pts, layer, dx) => {
      o.push(0, 'POLYLINE', 8, layer, 66, 1, 70, 1);
      pts.forEach(p => o.push(0, 'VERTEX', 8, layer, 10, (p.x + dx).toFixed(4), 20, p.y.toFixed(4)));
      o.push(0, 'SEQEND');
    };
    const { W, H } = res.cfg;
    res.sheets.forEach((s, k) => {
      const dx = k * (W + 100);
      poly([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], 'SHEET', dx);
      s.forEach(q => [...q.loops].reverse().forEach(l => poly(l, 'CUT', dx)));
    });
    o.push(0, 'ENDSEC', 0, 'EOF');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([o.join('\r\n')], { type: 'application/dxf' }));
    a.download = 'snm-nest.dxf'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function pdf(res, name) {
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
    const { W, H, gap, margin, thickness } = res.cfg;
    const waste = (res.sheetArea - res.partArea) / 1e6;
    doc.setFontSize(18); doc.text('SNM Nesting report: ' + name, 15, 20); doc.setFontSize(11);
    [`Date: ${new Date().toLocaleString()}`, `Sheet: ${W} x ${H} x ${thickness} mm`, `Gap: ${gap} mm, edge margin: ${margin} mm`,
      `Sheets required: ${res.sheets.length}`, `Utilization: ${res.util.toFixed(1)} %, scrap: ${(100 - res.util).toFixed(1)} %`,
      `Scrap area: ${waste.toFixed(3)} m2 (${(waste * thickness * 7.85).toFixed(1)} kg as mild steel)`,
      `Parts not placed: ${res.unplaced.length}`].forEach((t, i) => doc.text(t, 15, 35 + i * 8));
    res.sheets.forEach((s, k) => {
      doc.addPage();
      const f = Math.min(267 / W, 170 / H), X = x => 15 + x * f, Y = y => 25 + (H - y) * f;
      doc.text(`Sheet ${k + 1} of ${res.sheets.length}: ${s.length} parts`, 15, 15);
      doc.rect(15, 25, W * f, H * f);
      s.forEach(q => q.loops.forEach(l => l.forEach((a, i) => { const b = l[(i + 1) % l.length]; doc.line(X(a.x), Y(a.y), X(b.x), Y(b.y)); })));
    });
    doc.save('snm-report.pdf');
  }
  return { dxf, pdf };
})();
