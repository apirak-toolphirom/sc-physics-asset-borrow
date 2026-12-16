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
    if (!def.write) return json_({ ok: true, data: def.fn(user, p) });
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const res = def.fn(user, p) || {};
      log_(user, p.action, res.target || '', res.detail || '');
      clearCache_();
      return json_({ ok: true, msg: res.msg || 'บันทึกแล้ว', data: snapshot_(user) });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err), code: (err && err.code) || '' });
  }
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
