// เซิร์ฟเวอร์ทดสอบบนเครื่อง: เสิร์ฟหน้าเว็บ + จำลอง Apps Script API (ข้อมูลอยู่ในหน่วยความจำ)
// ใช้: node tools/dev-server.js [port]  แล้วเปิด http://localhost:8787/?dev=1
// token ทดสอบ (แทน Google): test|อีเมล|ubu.ac.th
process.env.TZ = 'Asia/Bangkok';
const http = require('http'), fs = require('fs'), path = require('path');
const { createEnv } = require('./gas-emulator');
const root = path.join(__dirname, '..');
const env = createEnv({ quiet: true, owner: 'staff@ubu.ac.th' });
env.api.setupSheets();
env.api.loadSampleData();
const U = env.sheets.get('Users');
U.appendRow(['teacher@ubu.ac.th', 'อ.ทดสอบ ระบบ', 'อาจารย์ประจำวิชา', 'อาจารย์ประจำวิชาปฏิบัติการฟิสิกส์ 1', 'TRUE']);
U.appendRow(['exec@ubu.ac.th', 'ผู้บริหาร ทดสอบ', 'ผู้บริหาร', 'หัวหน้าภาควิชา', 'TRUE']);
const port = +process.argv[2] || 8787;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.md': 'text/plain; charset=utf-8' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api' && req.method === 'POST') {
    let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
      const out = env.api.doPost({ postData: { contents: b } }).content;
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out);
    }); return;
  }
  if (u.pathname === '/config.js') {
    res.writeHead(200, { 'Content-Type': types['.js'] });
    res.end(`window.ASSET_CONFIG={apiUrl:'/api',googleClientId:'${env.props.CLIENT_ID}',domain:'ubu.ac.th'};`); return;
  }
  const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('dev server http://localhost:' + port));
module.exports = { env };
