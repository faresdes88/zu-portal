import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

const A = path.resolve('assets');
const G = '#0F7A3A', O = '#F37041', TX = '#111111', GR = '#4F4F4F', LN = '#9A9A9B';
const AR = /[\u0600-\u06FF]/;

// Arabic text drawn word by word, right to left. Words are shaped by the font; we only place them.
export function buildReport(d, cb) {
  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: d.title, Author: 'الهيئة الطلابية' } });
  const chunks = []; doc.on('data', c => chunks.push(c)); doc.on('end', () => cb(Buffer.concat(chunks)));
  doc.registerFont('A', path.join(A, 'Cairo-Regular.ttf')); doc.registerFont('AB', path.join(A, 'Cairo-Bold.ttf'));
  doc.registerFont('L', path.join(A, 'CairoL-Regular.ttf')); doc.registerFont('LB', path.join(A, 'CairoL-Bold.ttf'));
  const W = 595.28, H = 841.89, R = W - 40, L = 40;
    const pieces = w => { const out = []; for (const m of w.matchAll(/[\u0600-\u06FF]+|[()]|[^\u0600-\u06FF()]+/g)) { const t = m[0]; out.push({ t, a: AR.test(t) && !/[\u060C\u061B\u061F]/.test(t) || AR.test(t) }); } return out; };
  const pw = (t, a, size, b) => { doc.font((a ? 'A' : 'L') + (b ? 'B' : '')).fontSize(size); return doc.widthOfString(t); };
  const wid = (w, size, b) => pieces(w).reduce((s2, p) => s2 + pw(p.t, p.a, size, b), 0);
  const lineH = size => size * 1.75;
  function wrap(text, size, maxW, b) {
    const out = []; for (const para of String(text).split('\n')) {
      let cur = [], cw = 0; const sp = wid(' ', size, b) || size * 0.25;
      for (const w of para.split(/\s+/).filter(Boolean)) { const ww = wid(w, size, b); if (cur.length && cw + sp + ww > maxW) { out.push(cur); cur = []; cw = 0; } cw += (cur.length ? sp : 0) + ww; cur.push(w); }
      out.push(cur);
    } return out;
  }
  function drawLine(words, size, right, color, b) {
    const sp = pw(' ', false, size, b) || size * 0.25; const seq = [];
    for (const w of words) pieces(w).forEach((p, i) => seq.push({ ...p, sp: i === 0 }));
    const runs = []; for (const p of seq) { const last = runs[runs.length - 1]; if (!p.a && last && !last.a && /[A-Za-z0-9]/.test(p.t) && /[A-Za-z0-9]/.test(last.t)) last.t += (p.sp ? ' ' : '') + p.t; else runs.push({ t: p.t, a: p.a, sp: p.sp }); }
    const hasA = runs.some(r => r.a);
    return (y) => { let x = right; doc.fillColor(color); runs.forEach((r, i) => { let t = r.t; if (hasA && !r.a && /^[()]$/.test(t)) t = t === '(' ? ')' : '('; const ww = pw(t, r.a, size, b); x -= ww; doc.font((r.a ? 'A' : 'L') + (b ? 'B' : '')).fontSize(size).text(t, x, y, { lineBreak: false }); if (runs[i + 1] && runs[i + 1].sp) x -= sp; }); };
  }
  let y = 0;
  const T = (text, { size = 11, b = false, color = TX, right = R, maxW = R - L, gap = 0 } = {}) => {
    for (const ln of wrap(text, size, maxW, b)) { if (y + lineH(size) > H - 60) newPage(); drawLine(ln, size, right, color, b)(y); y += lineH(size); } y += gap;
  };
  const footer = () => { doc.rect(L, H - 44, W - 80, 0.6).fill(LN); drawLine(['صفحة', String(pageNo)], 8, L + 40, GR)(H - 36);
    drawLine(wrap(d.footer, 8, 400)[0], 8, R, GR)(H - 36); };
  let pageNo = 1;
  function newPage() { footer(); doc.addPage(); pageNo++; y = 40; }
  // header band
  doc.rect(0, 0, W, 112).fill(G); doc.rect(0, 112, W, 4).fill(O);
  try { doc.image(path.resolve('public/logo.png'), L, 20, { height: 72 }); } catch {}
  y = 22; T('الهيئة الطلابية – جامعة الزيتونة الدولية', { size: 10, color: '#CDEEDB' }); T(d.title, { size: 22, b: true, color: '#FFFFFF' }); T(d.period, { size: 10.5, color: '#FFFFFF' });
  y = 134;
  if (d.demo) { doc.roundedRect(L, y - 4, W - 80, 22, 4).fill('#FFF1EB'); doc.fillColor(O); T('نسخة تجريبية: كل الأرقام والنصوص أدناه بيانات وهمية للتجربة.', { size: 9, color: O, right: R - 8 }); y += 6; }
  // KPI boxes (right to left)
  const k = d.kpis || [], bw = (W - 80 - 12 * (k.length - 1)) / k.length;
  k.forEach((kp, i) => { const x = R - bw * (i + 1) - 12 * i; doc.roundedRect(x, y, bw, 62, 8).lineWidth(0.8).strokeColor(LN).stroke();
    doc.rect(x + bw - 4, y + 12, 4, 38).fill(i % 2 ? O : G);
    doc.fillColor(G).font('LB').fontSize(20); const nw = doc.widthOfString(String(kp.v)); doc.text(String(kp.v), x + (bw - nw) / 2, y + 8, { lineBreak: false });
    const lw = wrap(kp.l, 9, bw - 10)[0]; const tot = lw.reduce((s, w) => s + wid(w, 9) + 3, -3); const save = y; drawLine(lw, 9, x + (bw + tot) / 2, GR)(y + 38); });
  y += k.length ? 84 : 0;
  const H2 = t => { y += 6; if (y > H - 120) newPage(); doc.rect(R - 4, y + 3, 4, 16).fill(O); T(t, { size: 13, b: true, color: G, right: R - 12, gap: 2 }); };
  H2(d.heading || 'ملخص ذكي'); T(d.summary, { size: 10.5, color: TX, gap: 4 });
  if (d.themes && d.themes.length) { H2('أكثر المواضيع تكراراً'); T(d.themes.join('  ·  '), { size: 10.5, gap: 4 }); }
  const table = (cols, hdr, rows) => {
    const row = (r2, head) => { let x = R; const cells = cols.map(c => ({ c, lines: wrap(String(r2[c.k] ?? ''), 8.5, c.w - 8, head).slice(0, 3) })); const hh = Math.max(...cells.map(x2 => x2.lines.length)) * lineH(8.5) + 4;
      if (y + hh > H - 60) { newPage(); } if (head) doc.rect(L, y, W - 80, hh).fill(G); else doc.rect(L, y + hh - 0.5, W - 80, 0.5).fill('#DDDDDD');
      for (const cl of cells) { let yy = y + 2; for (const ln of cl.lines) { drawLine(ln, 8.5, x - 4, head ? '#FFFFFF' : TX, head)(yy); yy += lineH(8.5); } x -= cl.c.w; } y += hh; };
    row(hdr, true); rows.forEach(r2 => row(r2, false));
  };
  for (const sec of d.sections || []) {
    H2(sec.h);
    if (sec.bars) { const mx = Math.max(1, ...sec.bars.map(b => Math.max(b.v, b.v2 || 0))); for (const b of sec.bars) { if (y > H - 80) newPage(); T(b.l, { size: 9.5, maxW: 90, right: R }); y -= lineH(9.5); const bw = 250; doc.rect(R - 100 - b.v / mx * bw, y + 6, Math.max(2, b.v / mx * bw), 7).fill(G); if (b.v2 != null) doc.rect(R - 100 - b.v2 / mx * bw, y + 14, Math.max(2, b.v2 / mx * bw), 5).fill(O); drawLine([String(b.v) + (b.v2 != null ? ' / ' + b.v2 : '')], 8.5, R - 108 - Math.max(b.v, b.v2 || 0) / mx * bw, GR)(y + 2); y += lineH(9.5) + 4; } y += 4; }
    if (sec.table) { const c0 = sec.table.cols; table(c0, Object.fromEntries(c0.map(c => [c.k, c.l])), sec.table.rows); y += 6; }
  }
  if (d.rows && d.rows.length) {
    H2('تفاصيل الرسائل (بدون أي بيانات تعريفية)');
    table([{ k: 'n', w: 108 }, { k: 'c', w: 54 }, { k: 'p', w: 44 }, { k: 's', w: 62 }, { k: 'm', w: W - 80 - 108 - 54 - 44 - 62 }], { n: 'الرقم', c: 'النوع', p: 'الأولوية', s: 'الحالة', m: 'الملخص' }, d.rows);
  }
  y += 16; if (y > H - 130) newPage();
  T('إعداد: ' + d.by + '   ·   تاريخ الإصدار: ' + d.date, { size: 9, color: GR, gap: 2 });
  T('هذا التقرير أُنشئ آلياً وتمت معالجة النصوص محلياً على خادم الهيئة ولم تُرسل إلى أي خدمة خارجية.', { size: 8.5, color: GR });
  footer(); doc.end();
}
