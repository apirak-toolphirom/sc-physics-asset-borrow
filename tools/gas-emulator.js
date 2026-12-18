// ตัวจำลองบริการ Google Apps Script แบบย่อ (ในหน่วยความจำ) สำหรับทดสอบโค้ดใน apps-script/ บนเครื่อง
// ไม่ใช่ของ Google — รองรับเฉพาะเมธอดที่โค้ดของระบบนี้ใช้
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function createEnv(opts = {}) {
  const clock = { now: opts.now || Date.now() };
  const props = Object.assign({ CLIENT_ID: 'test-client.apps.googleusercontent.com' }, opts.props || {});
  const outbox = [], triggers = [], cache = {}, lineOut = [], fetches = [];
  const sheets = new Map();

  const chain = () => new Proxy(function () {}, { get: (t, k) => (k === 'build' ? () => ({}) : () => chain()), apply: () => chain() });
  function makeSheet(name) {
    const data = []; // 2D array
    const width = () => data.reduce((m, r) => Math.max(m, r.length), 0);
    const range = (r, c, nr = 1, nc = 1) => {
      const api = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => {
          const v = (data[r - 1 + i] || [])[c - 1 + j]; if (v === undefined) return '';
          // เหมือนชีตจริง: ' นำหน้าบังคับให้เป็นข้อความ และไม่ติดมาตอนอ่านค่า (ค่าดิบดูได้ที่ sheet._data)
          return typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
        })),
        setValues: (vals) => {
          vals.forEach((row, i) => row.forEach((v, j) => {
            const rr = r - 1 + i; data[rr] = data[rr] || []; data[rr][c - 1 + j] = typeof v === 'boolean' ? v : (v === null ? '' : v);
          }));
          return px;
        },
      };
      const px = new Proxy(api, { get: (t, k) => (k in t ? t[k] : () => px) });
      return px;
    };
    const sh = {
      getName: () => name,
      getLastRow: () => { for (let i = data.length - 1; i >= 0; i--) if ((data[i] || []).some(v => v !== '' && v !== undefined)) return i + 1; return 0; },
      getLastColumn: () => width(),
      getMaxRows: () => Math.max(1000, data.length),
      getRange: (a, b, c, d) => {
        if (typeof a === 'string') return range(1, 1, 1, 1);
        return range(a, b, c, d);
      },
      appendRow: (row) => { data[sh.getLastRow()] = row.slice(); return sh; },
      setFrozenRows: () => sh,
      _data: data,
    };
    return sh;
  }
  const ss = {
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; },
    getSheets: () => [...sheets.values()],
    deleteSheet: (s) => sheets.delete(s.getName()),
  };

  const tzOff = tz => (tz === 'Asia/Bangkok' ? 7 : 0) * 3600e3;
  const formatDate = (d, tz, fmt) => {
    const x = new Date(d.getTime() + tzOff(tz));
    const p = n => String(n).padStart(2, '0');
    return fmt.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss/g, (m, q) => q !== undefined ? q : ({
      yyyy: x.getUTCFullYear(), MM: p(x.getUTCMonth() + 1), dd: p(x.getUTCDate()), HH: p(x.getUTCHours()), mm: p(x.getUTCMinutes()), ss: p(x.getUTCSeconds()),
    })[m]);
  };

  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
  }

  const ctx = {
    console: opts.quiet ? { log() {}, warn() {}, error: console.error } : console,
    Date: FakeDate,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, newDataValidation: () => chain() },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, getProperties: () => Object.assign({}, props) }) },
    CacheService: { getScriptCache: () => ({
      get: k => (cache[k] && cache[k].exp > clock.now ? cache[k].v : null),
      put: (k, v, ttl) => { cache[k] = { v: String(v), exp: clock.now + (ttl || 600) * 1000 }; },
      remove: k => { delete cache[k]; },
    }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Session: { getActiveUser: () => ({ getEmail: () => opts.owner || 'admin@ubu.ac.th' }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType: () => ({ content: s }) }) },
    MailApp: { sendEmail: m => outbox.push(m) },
    Utilities: {
      formatDate, DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => [...crypto.createHash('sha256').update(s).digest()],
      getUuid: () => crypto.randomUUID(),
      base64EncodeWebSafe: b => Buffer.from(b.map(x => x & 255)).toString('base64url'),
    },
    // token ทดสอบ: "test|อีเมล|hd|aud|ชื่อ"  (ระบบจริงตรวจกับ Google)
    UrlFetchApp: { fetch: (url, o) => {
      if (url.startsWith('https://api.line.me/')) {
        lineOut.push(Object.assign({ url, auth: o.headers.Authorization }, JSON.parse(o.payload)));
        return { getResponseCode: () => 200, getContentText: () => '{}' };
      }
      let tok = decodeURIComponent(url.split('id_token=')[1] || '');
      fetches.push(url);
      if (tok.split('.').length === 3) tok = Buffer.from(tok.split('.')[1], 'base64url').toString();
      const [k, email, hd, aud, name] = tok.split('|');
      if (k !== 'test') return { getResponseCode: () => 400, getContentText: () => '{"error":"invalid_token"}' };
      const c = { iss: 'https://accounts.google.com', aud: aud || props.CLIENT_ID, email, email_verified: 'true',
        exp: String(Math.floor(clock.now / 1000) + 3600), name: name || email };
      if (hd) c.hd = hd;
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(c) };
    } },
    ScriptApp: {
      getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }),
      WeekDay: { MONDAY: 'MONDAY' },
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: fn => { const t = { getHandlerFunction: () => fn }; const b = new Proxy({}, { get: (_, k) => k === 'create' ? () => (triggers.push(t), t) : () => b }); return b; },
    },
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', 'apps-script');
  // ลำดับไฟล์เหมือน Apps Script (ทุกไฟล์อยู่ใน global เดียวกัน)
  const src = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort()
    .map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
  // const/let ระดับบนสุดไม่กลายเป็น property ของ context จึงส่งออกด้วย globalThis
  vm.runInContext(src + '\n;globalThis.__api={doGet,doPost,setupSheets,loadSampleData,setupTriggers,checkSetup,setupLine,dailyOverdue,weeklySummary,clearCache_,rows_};', ctx);
  const api = ctx.__api;
  return {
    api, ss, sheets, props, outbox, triggers, clock, lineOut, cache, fetches,
    // ส่ง webhook จำลองจาก LINE แล้วคืนข้อความที่บอตตอบ (รายการล่าสุด)
    line: (events, key) => {
      const n = lineOut.length;
      const res = JSON.parse(api.doPost({ parameter: { line: key === undefined ? props.LINE_WEBHOOK_KEY : key },
        postData: { contents: JSON.stringify({ destination: 'Utest', events }) } }).content);
      return { res, replies: lineOut.slice(n) };
    },
    post: (body) => JSON.parse(api.doPost({ postData: { contents: JSON.stringify(body) } }).content),
    get: (action) => JSON.parse(api.doGet({ parameter: { action } }).content),
    table: (name) => { api.clearCache_(); return api.rows_(name); },
  };
}

/** token ทดสอบรูปแบบ JWT (header.payload.signature) — payload = "test|อีเมล|hd|aud|ชื่อ" */
function testToken(email, hd, aud, name) {
  const body = ['test', email, hd === undefined ? 'ubu.ac.th' : hd, aud || '', name || email].join('|');
  return 'eyJhbGciOiJ0ZXN0In0.' + Buffer.from(body).toString('base64url') + '.' + 'x'.repeat(86);
}

module.exports = { createEnv, testToken };
