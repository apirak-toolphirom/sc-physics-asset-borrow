/**
 * Code.gs — จุดรับคำขอของ Web App (API)
 *
 * สัญญา API (เหมือนกันทั้ง Apps Script ตอนนี้ และ PHP/MySQL ในอนาคต) ดู docs/API.md
 *   POST  body (text/plain) = JSON { action, token?, ...ข้อมูล }
 *   ตอบ   { ok: true, data, msg? }  หรือ  { ok: false, error, code? }
 *   GET   ?action=snapshot  = ข้อมูลสาธารณะ (ไม่ต้องเข้าสู่ระบบ)
 */

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'snapshot';
  if (action === 'ping') return json_({ ok: true, data: { time: nowIso_(), version: API_VERSION } });
  // GET ไม่รับ token (กัน token ไปอยู่ใน URL/log) จึงได้ข้อมูลระดับผู้เยี่ยมชมเสมอ
  return handle_({ action: 'snapshot' });
}

function doPost(e) {
  // webhook จาก LINE OA (URL ต่อท้าย ?line=<LINE_WEBHOOK_KEY>) ดู Line.gs
  if (e && e.parameter && e.parameter.line !== undefined) return handleLine_(e);
  let p;
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'รูปแบบคำขอไม่ถูกต้อง' }); }
  return handle_(p);
}

function handle_(p) {
  try {
    clearCache_();
    const def = ACTIONS[p.action];
    if (!def) throw new Error('ไม่รู้จักคำสั่ง ' + p.action);
    const user = currentUser_(p.token);
    if (!def.write) {
      // ผู้เยี่ยมชมทุกคนได้ snapshot เดียวกัน: แคชไว้สั้น ๆ กันการยิงรัวจนระบบช้า/ชนโควตา
      if (p.action === 'snapshot' && !user) return json_({ ok: true, data: guestSnapshot_() });
      return json_({ ok: true, data: def.fn(user, p) });
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const res = def.fn(user, p) || {};
      log_(user, p.action, res.target || '', res.detail || '');
      clearCache_();
      dropGuestSnapshot_();
      return json_({ ok: true, msg: res.msg || 'บันทึกแล้ว', data: snapshot_(user) });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err), code: (err && err.code) || '' });
  }
}

/* ---------- แคช snapshot ของผู้เยี่ยมชม (60 วินาที, แบ่งเป็นชิ้นเพราะ CacheService รับค่าละไม่เกิน 100KB) ---------- */
const GUEST_SNAP_TTL = 60;
const GUEST_SNAP_CHUNK = 25000; // ตัวอักษร (ภาษาไทย 1 ตัว = 3 ไบต์)
const GUEST_SNAP_MAX_CHUNKS = 30;

function guestSnapshot_() {
  const cache = CacheService.getScriptCache();
  const meta = cache.get('gsnap_n');
  if (meta) {
    const parts = [];
    for (let i = 0; i < +meta; i++) {
      const part = cache.get('gsnap_' + i);
      if (part === null || part === undefined) { parts.length = 0; break; }
      parts.push(part);
    }
    if (parts.length === +meta) {
      try { return JSON.parse(parts.join('')); } catch (e) { /* แคชเสีย สร้างใหม่ */ }
    }
  }
  const data = snapshot_(null);
  const s = JSON.stringify(data);
  const n = Math.ceil(s.length / GUEST_SNAP_CHUNK);
  if (n <= GUEST_SNAP_MAX_CHUNKS) {
    try {
      for (let i = 0; i < n; i++) cache.put('gsnap_' + i, s.slice(i * GUEST_SNAP_CHUNK, (i + 1) * GUEST_SNAP_CHUNK), GUEST_SNAP_TTL + 5);
      cache.put('gsnap_n', String(n), GUEST_SNAP_TTL);
    } catch (e) { /* แคชไม่ได้ก็ตอบตามปกติ */ }
  }
  return data;
}

function dropGuestSnapshot_() {
  try { CacheService.getScriptCache().remove('gsnap_n'); } catch (e) { /* ไม่เป็นไร */ }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function log_(user, action, target, detail) {
  insert_('AuditLog', {
    ts: nowIso_(), email: user ? user.email : '', role: user ? (user.role || '') : '',
    action: action, target: target, detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
  });
}
