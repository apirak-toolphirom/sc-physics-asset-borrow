// สร้าง USER-MANUAL.pdf จาก USER-MANUAL.md (ฟอนต์ Sarabun, ธีมฟ้าคราม #0b5cad)
// ใช้: npm i markdown-it playwright  แล้ว  node docs/manual/build-pdf.js
// ฟอนต์: วาง Sarabun-*.ttf ใน docs/manual/fonts/ หรือให้สคริปต์ดาวน์โหลดจาก google/fonts (OFL)
const fs = require('fs'), path = require('path');
const MarkdownIt = require('markdown-it');
const { chromium } = require('playwright');

const dir = __dirname;
const fontDir = process.env.FONT_DIR || path.join(dir, 'fonts');
const W = ['Regular', 'Medium', 'SemiBold', 'Bold'], WN = { Regular: 400, Medium: 500, SemiBold: 600, Bold: 700 };

async function ensureFonts() {
  fs.mkdirSync(fontDir, { recursive: true });
  for (const w of W) {
    const f = path.join(fontDir, `Sarabun-${w}.ttf`);
    if (fs.existsSync(f)) continue;
    const r = await fetch(`https://raw.githubusercontent.com/google/fonts/main/ofl/sarabun/Sarabun-${w}.ttf`);
    if (!r.ok) throw new Error('ดาวน์โหลดฟอนต์ไม่ได้: ' + w);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
}

// slug แบบเดียวกับ GitHub เพื่อให้ลิงก์สารบัญใช้ได้ทั้งบน GitHub และใน PDF
const slug = t => t.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '').replace(/\s/g, '-');

(async () => {
  await ensureFonts();
  const md = new MarkdownIt({ html: false, linkify: true, typographer: false });
  md.core.ruler.push('anchors', st => {
    st.tokens.forEach((t, i) => { if (t.type === 'heading_open') t.attrSet('id', slug(st.tokens[i + 1].content)) });
  });
  // รูป → figure พร้อมคำบรรยายจาก alt
  md.renderer.rules.image = (tk, i) => {
    const t = tk[i], src = t.attrGet('src'), alt = t.content;
    return `<figure><img src="${src}" alt="${md.utils.escapeHtml(alt)}"><figcaption>${md.utils.escapeHtml(alt)}</figcaption></figure>`;
  };

  const src = fs.readFileSync(path.join(dir, 'USER-MANUAL.md'), 'utf8');
  // ส่วนหัวจนถึงเส้นคั่นหลังสารบัญ = หน้าปก + สารบัญ
  const parts = src.split(/\n---\n/);
  const [head, toc, ...rest] = parts;
  const title = head.match(/^# (.+)$/m)[1];
  const lines = head.replace(/^# .+$/m, '').trim().split(/\n\s*\n/);

  const faces = W.map(w => `@font-face{font-family:Sarabun;font-weight:${WN[w]};src:url("file://${path.join(fontDir, `Sarabun-${w}.ttf`)}")}`).join('\n');
  const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><base href="file://${dir}/"><title>${title}</title><style>
${faces}
:root{--pri:#0b5cad;--mist:#eef5fc;--line:#d5e3f2;--ink:#14213d}
@page{size:A4;margin:16mm 16mm 18mm}
@page :first{margin:0}
*{box-sizing:border-box}
body{font-family:Sarabun,sans-serif;font-size:11pt;line-height:1.65;color:var(--ink);margin:0}
.cover{height:297mm;display:flex;flex-direction:column;page-break-after:always}
.cover .band{background:var(--pri);color:#fff;padding:70mm 22mm 22mm;flex:0 0 auto}
.cover .logo{width:22mm;height:22mm;border:2px solid #fff;border-radius:50%;display:grid;place-items:center;font-size:30pt;font-weight:700;margin-bottom:12mm}
.cover h1{font-size:30pt;line-height:1.3;margin:0 0 6mm;font-weight:700}
.cover .sub{font-size:14pt;opacity:.92}
.cover .meta{padding:16mm 22mm;color:#3b4a66;font-size:12pt}
.cover .meta b{color:var(--pri)}
.cover .urls{margin-top:8mm;font-size:11pt}
.toc{page-break-after:always}
.toc h2{border:0}
.toc ol{columns:1;padding-left:7mm;font-size:12pt;line-height:2}
.toc a{color:var(--ink);text-decoration:none}
h2{color:var(--pri);font-size:18pt;border-bottom:2.5px solid var(--pri);padding-bottom:2mm;margin:9mm 0 4mm;break-after:avoid}
section.sec{break-before:page}
section.sec:first-of-type{break-before:auto}
h3{color:var(--pri);font-size:13.5pt;margin:6mm 0 2mm;break-after:avoid}
p,li{orphans:2;widows:2}
a{color:var(--pri)}
code{font-family:Sarabun,monospace;background:var(--mist);padding:0 1.2mm;border-radius:1mm;font-size:.95em}
pre{background:var(--mist);border:1px solid var(--line);border-radius:2mm;padding:3mm 4mm;font-size:9.5pt;line-height:1.5;white-space:pre;overflow:hidden;break-inside:avoid}
pre code{background:none;padding:0;font-family:"DejaVu Sans Mono",Sarabun,monospace}
table{border-collapse:collapse;width:100%;margin:3mm 0 5mm;font-size:10pt;break-inside:auto}
tr{break-inside:avoid}
th{background:var(--pri);color:#fff;text-align:left;font-weight:600;padding:2mm 3mm}
td{border-bottom:1px solid var(--line);padding:2mm 3mm;vertical-align:top}
tbody tr:nth-child(even) td{background:#f7fafe}
blockquote{margin:4mm 0;padding:3mm 5mm;background:var(--mist);border-left:4px solid var(--pri);border-radius:0 2mm 2mm 0}
blockquote p{margin:0}
figure{margin:4mm 0 6mm;break-inside:avoid;text-align:center}
figure img{max-width:100%;max-height:118mm;border:1px solid var(--line);border-radius:2mm;box-shadow:0 1mm 3mm rgba(11,92,173,.12)}
figure img[src*="mobile"]{max-height:105mm}
figcaption{font-size:9.5pt;color:#55627a;margin-top:1.5mm}
hr{display:none}
</style></head><body>
<div class="cover"><div class="band"><div class="logo">Φ</div><h1>คู่มือการใช้งาน</h1><div class="sub">${md.utils.escapeHtml(title.replace(/^คู่มือการใช้งาน\s*/, ''))}</div></div>
<div class="meta">${lines.map(l => `<div>${md.renderInline(l)}</div>`).join('')}
<div class="urls">หน้าระบบ: <b>sc-physics-asset-borrow.netlify.app/app/</b></div></div></div>
<div class="toc">${md.render(toc)}</div>
${rest.map(s => `<section class="sec">${md.render(s)}</section>`).join('\n')}
</body></html>`;

  const tmp = path.join(dir, '.manual-print.html');
  fs.writeFileSync(tmp, html);
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto('file://' + tmp, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({
    path: path.join(dir, 'USER-MANUAL.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;font-family:Sarabun,sans-serif;font-size:8pt;color:#6b7891;padding:0 16mm;display:flex;justify-content:space-between"><span>ระบบครุภัณฑ์ภาควิชาฟิสิกส์ · คู่มือการใช้งาน</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>'
  });
  await b.close();
  fs.unlinkSync(tmp);
  console.log('ok', path.join(dir, 'USER-MANUAL.pdf'));
})().catch(e => { console.error(e); process.exit(1) });
