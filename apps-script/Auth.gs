/**
 * Auth.gs — ตรวจสอบผู้ใช้ฝั่งเซิร์ฟเวอร์
 *
 * หน้าเว็บส่ง Google ID token (จาก Google Identity Services) มากับทุกคำขอ
 * เซิร์ฟเวอร์ตรวจกับ Google เองทุกครั้ง (แคช 5 นาที) แล้วเช็ก:
 *   - token ออกให้ client ID ของระบบเรา (aud)
 *   - อีเมลยืนยันแล้ว และเป็นบัญชีองค์กร @ubu.ac.th (claim hd + ท้ายอีเมล)
 *   - อีเมลอยู่ในชีต Users และ active → ได้สิทธิ์ตามคอลัมน์ role
 * ไม่มี token = ผู้เยี่ยมชม (ดูอย่างเดียว)
 */

const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function allowedDomain_() { return (props_().getProperty('ALLOWED_DOMAIN') || 'ubu.ac.th').toLowerCase(); }

function verifyIdToken_(token) {
  const clientId = props_().getProperty('CLIENT_ID');
  if (!clientId) throw new Error('ยังไม่ได้ตั้ง Script property CLIENT_ID');
  token = String(token);
  // กันยิงรัว: token ที่ไม่ใช่รูปแบบ JWT ไม่ต้องถาม Google (ไม่เปลืองโควตา UrlFetch)
  if (!JWT_RE.test(token) || token.length < 100 || token.length > 4096) throw authErr_('การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  if (cache.get('bad_' + key)) throw authErr_('การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  const hit = cache.get(key);
  let c;
  if (hit) {
    c = JSON.parse(hit);
  } else {
    const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
      { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) {
      cache.put('bad_' + key, '1', 600); // token เดิมที่ไม่ผ่าน ไม่ต้องถาม Google ซ้ำใน 10 นาที
      throw authErr_('การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }
    c = JSON.parse(res.getContentText());
  }
  const now = Math.floor(Date.now() / 1000);
  const dom = allowedDomain_();
  const email = String(c.email || '').toLowerCase();
  if (c.aud !== clientId) throw authErr_('token ไม่ได้ออกให้ระบบนี้');
  if (['accounts.google.com', 'https://accounts.google.com'].indexOf(c.iss) < 0) throw authErr_('ผู้ออก token ไม่ถูกต้อง');
  if (+c.exp < now) throw authErr_('การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  if (String(c.email_verified) !== 'true') throw authErr_('อีเมลยังไม่ได้ยืนยันกับ Google');
  if (String(c.hd || '').toLowerCase() !== dom || !email.endsWith('@' + dom)) {
    throw authErr_('ใช้ได้เฉพาะบัญชี Google ของมหาวิทยาลัย (@' + dom + ') เท่านั้น');
  }
  if (!hit) cache.put(key, JSON.stringify(c), Math.max(1, Math.min(300, +c.exp - now)));
  return { email: email, name: c.name || email };
}

function authErr_(msg) { const e = new Error(msg); e.code = 'AUTH'; return e; }

/** คืนผู้ใช้ปัจจุบัน { email, name, role, pos } หรือ null = ผู้เยี่ยมชม */
function currentUser_(token) {
  if (!token) return null;
  const g = verifyIdToken_(token);
  const u = rows_('Users').find(r => String(r.email).toLowerCase() === g.email);
  const role = u && bool_(u.active === '' ? true : u.active) ? ROLE_KEYS[String(u.role).trim()] : null;
  return { email: g.email, name: (u && u.name) || g.name, role: role || null, pos: (u && u.position) || '' };
}

function requireRole_(user, roles) {
  if (!user) throw authErr_('ต้องเข้าสู่ระบบด้วยบัญชี @' + allowedDomain_() + ' ก่อน');
  if (!user.role) throw new Error('บัญชี ' + user.email + ' ยังไม่ได้รับสิทธิ์ในระบบ ติดต่อเจ้าหน้าที่แลปให้เพิ่มในรายชื่อผู้ใช้');
  if (roles.indexOf(user.role) < 0) {
    throw new Error('สิทธิ์ ' + ROLE_TH[user.role] + ' ทำรายการนี้ไม่ได้ (เฉพาะ ' + roles.map(r => ROLE_TH[r]).join(' / ') + ')');
  }
}

function emailsOfRole_(role) {
  return rows_('Users')
    .filter(u => ROLE_KEYS[String(u.role).trim()] === role && bool_(u.active === '' ? true : u.active) && u.email)
    .map(u => String(u.email).toLowerCase());
}
