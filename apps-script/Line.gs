/**
 * Line.gs — แชตบอต LINE OA ถาม-ตอบข้อมูลครุภัณฑ์ (Messaging API webhook)
 *
 * LINE ส่ง webhook มาที่ URL ของ Web App เดิม โดยต่อท้าย ?line=<LINE_WEBHOOK_KEY>
 * doPost (Code.gs) เห็นพารามิเตอร์ line แล้วส่งมาที่ handleLine_ แทน API ของหน้าเว็บ
 *
 * Script properties ที่ใช้ (ตั้งเองใน Project Settings ห้ามใส่ในโค้ด/GitHub):
 *   LINE_CHANNEL_TOKEN  Channel access token (long-lived) จาก LINE Developers
 *   LINE_WEBHOOK_KEY    ข้อความลับยาว ๆ ที่ต่อท้าย URL webhook (กันคนอื่นยิงเข้ามา)
 *   LINE_WEB_URL        (ไม่บังคับ) ลิงก์หน้าเว็บระบบ ใช้ในคำตอบ
 *   LINE_CONTACT        (ไม่บังคับ) ข้อความติดต่อเจ้าหน้าที่แลป เช่น เบอร์โทร/ห้อง
 *
 * ความเป็นส่วนตัว
 *   - ผู้ใช้ LINE ทั่วไป (ยังไม่ผูกบัญชี) และทุกข้อความในกลุ่ม/ห้องแชต ได้ข้อมูลระดับผู้เยี่ยมชม:
 *     สถานะ จำนวน ที่ตั้ง กำหนดคืน ไม่มีชื่อผู้ยืม ไม่มีราคา
 *   - ผูกบัญชี @ubu.ac.th ได้ในแชตส่วนตัวเท่านั้น ยืนยันด้วยรหัส 6 หลักที่ส่งไปอีเมลนั้น
 *     หลังผูกแล้วได้สิทธิ์ตามชีต Users เหมือนหน้าเว็บ (อาจารย์เห็นของตัวเอง เจ้าหน้าที่/ผู้บริหารเห็นทั้งหมด)
 *   - คำตอบส่งกลับด้วย reply token เท่านั้น (ไม่ push) ข้อมูลจึงไปถึงเฉพาะแชตที่ถามจริง
 */

const LINE_API = 'https://api.line.me/v2/bot/message/reply';
const LINE_MAX_LINES = 15;
const LINK_CODE_TTL = 600; // วินาที
const LINK_MAX_TRIES = 5;
// เพดานคำขอรหัสผูกบัญชีต่อ 6 ชั่วโมง (อายุสูงสุดของ CacheService)
const LINK_QUOTA_TTL = 21600;
const LINK_MAX_PER_LINE = 5;   // ต่อบัญชี LINE หนึ่งบัญชี
const LINK_MAX_PER_EMAIL = 3;  // ต่ออีเมลหนึ่งอีเมล
const LINK_MAX_ALL = 15;       // ทั้งระบบ (ตั้ง Script property LINE_LINK_MAX เพื่อเปลี่ยน)
const DEFAULT_WEB_URL = 'https://apirak-toolphirom.github.io/sc-physics-asset-borrow/';

/* ---------------- รับ webhook ---------------- */

function handleLine_(e) {
  const key = props_().getProperty('LINE_WEBHOOK_KEY');
  if (!key || String(e.parameter.line || '') !== key) {
    console.warn('LINE webhook: key ไม่ตรง หรือยังไม่ได้ตั้ง LINE_WEBHOOK_KEY');
    return json_({ ok: false });
  }
  let body;
  try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false }); }
  (body.events || []).forEach(ev => {
    try {
      clearCache_();
      const msgs = lineEvent_(ev);
      if (msgs && msgs.length && ev.replyToken) lineReply_(ev.replyToken, msgs);
    } catch (err) {
      console.error('LINE event error: ' + (err && err.stack || err));
      if (ev.replyToken) {
        try { lineReply_(ev.replyToken, [lineText_('ขออภัย ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้งนะครับ')]); } catch (e2) { /* ไม่ต้องทำอะไร */ }
      }
    }
  });
  return json_({ ok: true });
}

function lineReply_(replyToken, messages) {
  const token = props_().getProperty('LINE_CHANNEL_TOKEN');
  if (!token) throw new Error('ยังไม่ได้ตั้ง Script property LINE_CHANNEL_TOKEN');
  const res = UrlFetchApp.fetch(LINE_API, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ replyToken: replyToken, messages: messages.slice(0, 5) }),
  });
  if (res.getResponseCode() !== 200) console.warn('LINE reply ' + res.getResponseCode() + ': ' + res.getContentText());
}

/** แปลง event หนึ่งรายการเป็นข้อความตอบกลับ (คืน [] = ไม่ตอบ) */
function lineEvent_(ev) {
  const src = ev.source || {};
  const ctx = {
    lineId: src.userId || '',
    private: src.type === 'user',          // แชตส่วนตัว 1:1 เท่านั้นที่ได้ข้อมูลตามสิทธิ์
    user: null,
  };
  if (ctx.private && ctx.lineId) ctx.user = lineUser_(ctx.lineId);

  if (ev.type === 'follow') return [lineHelp_(ctx, true)];
  if (ev.type === 'postback') {
    const data = String((ev.postback && ev.postback.data) || '');
    const m = data.match(/(?:^|&)action=([^&]+)/);
    return lineCommand_(ctx, m ? decodeURIComponent(m[1]) : data);
  }
  if (ev.type === 'message' && ev.message && ev.message.type === 'text') return lineCommand_(ctx, ev.message.text);
  return [];
}

/* ---------------- ผู้ใช้ที่ผูกบัญชี ---------------- */

function lineLinkRow_(lineId) {
  return rows_('LineLinks').find(r => r.line_user_id === lineId && !r.unlinked_at);
}

/** คืน { email, name, role } ถ้าผูกบัญชีแล้วและยังมีสิทธิ์ในชีต Users ไม่เช่นนั้น null */
function lineUser_(lineId) {
  const link = lineLinkRow_(lineId);
  if (!link) return null;
  const email = String(link.email).toLowerCase();
  const u = rows_('Users').find(r => String(r.email).toLowerCase() === email);
  const role = u && bool_(u.active === '' ? true : u.active) ? ROLE_KEYS[String(u.role).trim()] : null;
  if (!role) return null;
  return { email: email, name: u.name || email, role: role };
}

function lineStartLink_(ctx, emailRaw) {
  if (!ctx.private) return [lineText_('ผูกบัญชีได้ในแชตส่วนตัวกับ LINE OA เท่านั้นครับ (ไม่ทำในกลุ่ม)')];
  const email = String(emailRaw || '').trim().toLowerCase();
  const dom = allowedDomain_();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) {
    return [lineText_('พิมพ์ "ผูกบัญชี ตามด้วยอีเมล @' + dom + '" เช่น\nผูกบัญชี somchai.s@' + dom)];
  }
  if (!email.endsWith('@' + dom)) return [lineText_('ผูกได้เฉพาะอีเมลของมหาวิทยาลัย (@' + dom + ') ครับ')];
  const cache = CacheService.getScriptCache();
  if (cache.get('lnkmail_' + email)) return [lineText_('เพิ่งส่งรหัสไปที่อีเมลนี้ รออีเมลสักครู่ หรือลองใหม่ใน 2 นาทีครับ')];
  // เพดานต่อช่วง 6 ชั่วโมง: กันใช้บอตส่งอีเมลรบกวน เผาโควตาอีเมลของระบบ หรือขอรหัสใหม่ไปเรื่อย ๆ เพื่อเดารหัส
  if (!lineQuota_('lnkq_u_' + ctx.lineId, LINK_MAX_PER_LINE)) {
    return [lineText_('ขอรหัสผูกบัญชีครบจำนวนแล้ว ลองใหม่ในอีกไม่กี่ชั่วโมงครับ')];
  }
  const u = rows_('Users').find(r => String(r.email).toLowerCase() === email);
  const ok = u && bool_(u.active === '' ? true : u.active) && ROLE_KEYS[String(u.role).trim()] &&
    lineQuota_('lnkq_e_' + email, LINK_MAX_PER_EMAIL) &&
    lineQuota_('lnkq_all', +(props_().getProperty('LINE_LINK_MAX') || LINK_MAX_ALL));
  if (ok) {
    const code = lineCode_();
    cache.put('lnk_' + ctx.lineId, JSON.stringify({ email: email, code: code, tries: 0 }), LINK_CODE_TTL);
    cache.put('lnkmail_' + email, '1', 120);
    send_({
      type: 'line_link', to: email, subject: 'รหัสผูกบัญชี LINE กับระบบครุภัณฑ์: ' + code,
      html: '<p>รหัสยืนยันของคุณคือ <b style="font-size:20px">' + code + '</b></p>' +
        '<p>พิมพ์รหัสนี้ในแชต LINE OA ภาควิชาฟิสิกส์ ภายใน 10 นาที</p>' +
        '<p>ถ้าคุณไม่ได้ขอผูกบัญชี ไม่ต้องทำอะไร รหัสจะหมดอายุเอง</p>',
    });
  }
  // ตอบเหมือนกันทุกกรณี เพื่อไม่ให้ใช้บอตเดาว่าอีเมลใดอยู่ในระบบ
  return [lineText_('ถ้า ' + email + ' มีสิทธิ์ในระบบ จะได้รับอีเมลรหัส 6 หลักภายในไม่กี่นาที\nพิมพ์รหัสนั้นในแชตนี้ภายใน 10 นาทีครับ\n\n(ถ้าไม่ได้รับ ให้ติดต่อเจ้าหน้าที่แลปเพิ่มชื่อในระบบก่อน)')];
}

/** นับคำขอในช่วง 6 ชั่วโมง คืน true ถ้ายังไม่เกินเพดาน (นับเพิ่มให้ด้วย) */
function lineQuota_(key, max) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get(key);
  const cur = raw ? JSON.parse(raw) : { n: 0, until: Date.now() + LINK_QUOTA_TTL * 1000 };
  if (cur.n >= max) return false;
  cur.n++;
  const left = Math.max(1, Math.round((cur.until - Date.now()) / 1000));
  cache.put(key, JSON.stringify(cur), Math.min(LINK_QUOTA_TTL, left));
  return true;
}

function lineCode_() {
  const hex = Utilities.getUuid().replace(/[^0-9a-f]/gi, '').slice(0, 10);
  return String(parseInt(hex, 16) % 1000000).padStart(6, '0');
}

function lineConfirmLink_(ctx, code) {
  const cache = CacheService.getScriptCache();
  const key = 'lnk_' + ctx.lineId;
  const raw = ctx.private && cache.get(key);
  if (!raw) return null; // ไม่มีคำขอผูกค้างอยู่ ให้ตีความข้อความแบบอื่น
  const p = JSON.parse(raw);
  if (p.code !== code) {
    p.tries++;
    if (p.tries >= LINK_MAX_TRIES) {
      cache.remove(key);
      return [lineText_('ใส่รหัสผิดหลายครั้ง ยกเลิกคำขอแล้ว เริ่มใหม่ด้วย "ผูกบัญชี อีเมล" ครับ')];
    }
    cache.put(key, JSON.stringify(p), LINK_CODE_TTL);
    return [lineText_('รหัสไม่ถูกต้อง ลองอีกครั้งครับ (เหลือ ' + (LINK_MAX_TRIES - p.tries) + ' ครั้ง)')];
  }
  cache.remove(key);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    clearCache_();
    // หนึ่งอีเมลผูกได้หนึ่งบัญชี LINE และหนึ่ง LINE ผูกได้หนึ่งอีเมล: ปลดรายการเก่าก่อน
    rows_('LineLinks').filter(r => !r.unlinked_at && (r.line_user_id === ctx.lineId || String(r.email).toLowerCase() === p.email))
      .forEach(r => update_('LineLinks', r, { unlinked_at: nowIso_() }));
    insert_('LineLinks', { line_user_id: ctx.lineId, email: p.email, linked_at: nowIso_(), unlinked_at: '' });
    log_({ email: p.email, role: '' }, 'lineLink', ctx.lineId, 'ผูกบัญชี LINE');
  } finally {
    lock.releaseLock();
  }
  clearCache_();
  ctx.user = lineUser_(ctx.lineId);
  const who = ctx.user ? ctx.user.name + ' (' + ROLE_TH[ctx.user.role] + ')' : p.email;
  return [lineText_('ผูกบัญชีเรียบร้อย ✓\n' + who + '\n\nลองพิมพ์ "ของที่ฉันยืม" หรือ "เกินกำหนด" ได้เลยครับ', ctx)];
}

function lineUnlink_(ctx) {
  if (!ctx.private) return [lineText_('ยกเลิกการผูกบัญชีได้ในแชตส่วนตัวครับ')];
  const link = lineLinkRow_(ctx.lineId);
  if (!link) return [lineText_('บัญชี LINE นี้ยังไม่ได้ผูกกับระบบครับ')];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    update_('LineLinks', link, { unlinked_at: nowIso_() });
    log_({ email: link.email, role: '' }, 'lineUnlink', ctx.lineId, 'ยกเลิกผูกบัญชี LINE');
  } finally {
    lock.releaseLock();
  }
  return [lineText_('ยกเลิกการผูกบัญชีแล้ว ต่อจากนี้บอตจะตอบเฉพาะข้อมูลสาธารณะครับ')];
}

/* ---------------- ตีความคำถาม ---------------- */

function lineCommand_(ctx, textRaw) {
  const text = String(textRaw || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const t = text.toLowerCase();

  // รหัสผูกบัญชี 6 หลัก
  if (/^\d{6}$/.test(t)) {
    const r = lineConfirmLink_(ctx, t);
    if (r) return r;
  }
  let m = text.match(/^(?:ผูกบัญชี|ผูก|link)\s*(.*)$/i);
  if (m) return lineStartLink_(ctx, m[1]);
  if (/^(ยกเลิกผูก|ยกเลิกการผูก|unlink)/i.test(t)) return lineUnlink_(ctx);
  if (/^(ฉันคือใคร|บัญชี|บัญชีของฉัน|whoami)$/.test(t)) return [lineWhoAmI_(ctx)];
  if (/^(help|วิธีใช้|ช่วยด้วย|ช่วย|เมนู|menu|สวัสดี|hi|hello|main_menu)/.test(t)) return [lineHelp_(ctx)];
  if (/^(contact|ติดต่อ)/.test(t)) return [lineContact_(ctx)];

  // เลขครุภัณฑ์ (QR) หรือรหัสชุดอุปกรณ์
  m = text.match(/\d{4}-\d{3}-\d{4}\/\d{2}/);
  if (m) return [lineAsset_(ctx, m[0])];
  m = text.match(/\bK-[A-Z]?\d{1,3}\b/i);
  if (m) return [lineKit_(ctx, m[0].toUpperCase())];

  if (/^(lab_status|สถานะแลป|สถานะแล็บ|สถานะห้อง|แลป|แล็บ|ห้องแลป|ภาพรวม)/.test(t)) return [lineLabStatus_(ctx)];
  if (/(ของที่ฉันยืม|ฉันยืม|ของฉัน|ยืมอะไร|ค้างส่ง|ค้างคืนอะไร|my|^borrow$|คำขอของฉัน)/.test(t)) return [lineMyLoans_(ctx)];
  if (/(เกินกำหนด|ค้างคืน|เลยกำหนด|overdue)/.test(t)) return [lineOverdue_(ctx)];
  if (/^(รออนุมัติ|pending)/.test(t)) return [linePending_(ctx)];
  if (/^(repair|แจ้งซ่อม|แจ้งชำรุด)/.test(t)) return [lineRepairInfo_(ctx)];

  return [lineSearch_(ctx, text)];
}

/** ตัดคำถามรอบ ๆ ออกให้เหลือชื่ออุปกรณ์ เช่น "เหลือออสซิลโลสโคปกี่ตัว" → "ออสซิลโลสโคป" */
function lineKeyword_(text) {
  const pre = ['ค้นหา', 'ค้น', 'หา', 'ขอยืม', 'ขอ', 'อยากยืม', 'ยืม', 'มี', 'เหลือ', 'ตอนนี้', 'search'];
  const post = ['ครับผม', 'ครับ', 'ค่ะ', 'คะ', 'จ้า', 'นะ', 'ไหม', 'มั้ย', 'มั๊ย', 'หรือเปล่า', 'หรือไม่', 'รึเปล่า', 'บ้าง',
    'กี่ตัว', 'กี่เครื่อง', 'กี่ชุด', 'กี่อัน', 'กี่ชิ้น', 'กี่', 'ว่าง', 'เหลือ', 'อยู่ที่ไหน', 'ที่ไหน', 'อยู่', 'ตอนนี้', 'มี', 'ยัง', 'ให้ยืม'];
  let s = String(text).replace(/[?？!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  for (let changed = true; changed;) {
    changed = false;
    pre.forEach(w => { if (s.toLowerCase().startsWith(w) && s.length > w.length) { s = s.slice(w.length).trim(); changed = true; } });
    post.forEach(w => { if (s.toLowerCase().endsWith(w) && s.length > w.length) { s = s.slice(0, -w.length).trim(); changed = true; } });
  }
  return s;
}

/* ---------------- คำตอบ ---------------- */

function lineSearch_(ctx, text) {
  const kw = lineKeyword_(text);
  const n = s => String(s || '').toLowerCase().replace(/\s+/g, '');
  const q = n(kw);
  if (q.length < 2) return lineHelp_(ctx);
  const cats = {};
  rows_('Categories').forEach(c => { cats[num_(c.category_id)] = c.name; });
  const hit = h => h && (h.indexOf(q) >= 0 || (h.length >= 4 && q.indexOf(h) >= 0));
  // ชื่อ/รุ่นก่อน ถ้าไม่พบจึงค้นตามหมวดหมู่ แล้วตามห้อง
  const all = lineAssets_();
  let items = all.filter(a => hit(n(a.name)) || hit(n(a.model)));
  if (!items.length) items = all.filter(a => hit(n(cats[num_(a.category_id)])));
  if (!items.length) items = all.filter(a => n(a.room) === q);
  if (!items.length) {
    return lineText_('ไม่พบอุปกรณ์ที่ตรงกับ "' + kw + '"\nลองพิมพ์ชื่อสั้นลง เช่น "มัลติมิเตอร์" หรือส่งเลขครุภัณฑ์ (ตัวเลขใต้ QR) ครับ', ctx);
  }
  // จัดกลุ่มตามชื่อ: ว่าง x จาก y
  const groups = {};
  items.forEach(a => {
    const g = groups[a.name] = groups[a.name] || { total: 0, free: 0, rooms: {}, back: [] };
    g.total++;
    if (a.status === 'ว่าง') { g.free++; g.rooms[a.room] = (g.rooms[a.room] || 0) + 1; }
    if (a.status === 'ถูกยืม') { const l = lineActiveLoanOf_(a.asset_no); if (l) g.back.push(l.due_date); }
  });
  const free = items.filter(a => a.status === 'ว่าง').length;
  const lines = Object.keys(groups).map(name => {
    const g = groups[name];
    let s = (g.free ? '🟢 ' : '⚪ ') + name + '\n   ว่าง ' + g.free + ' จาก ' + g.total;
    const rooms = Object.keys(g.rooms);
    if (rooms.length) s += ' · ที่ ' + rooms.join(', ');
    if (!g.free && g.back.length) s += '\n   คืนเร็วสุด ' + thDate_(g.back.sort()[0]);
    return s;
  });
  const head = '🔎 "' + kw + '" พบ ' + items.length + ' รายการ ว่างตอนนี้ ' + free + ' รายการ';
  const tail = '\n\nส่งเลขครุภัณฑ์เพื่อดูรายละเอียดรายชิ้น หรือยืมที่หน้าเว็บ\n' + lineWebUrl_();
  return lineText_(head + '\n\n' + lineClip_(lines, 10).join('\n') + tail, ctx);
}

function lineAsset_(ctx, no) {
  const a = lineAssets_().find(x => x.asset_no === no);
  if (!a) return lineText_('ไม่พบครุภัณฑ์เลข ' + no + ' ในทะเบียนครับ', ctx);
  const priv = ctx.user && (ctx.user.role === 'staff' || ctx.user.role === 'exec');
  const lines = ['📦 ' + a.name, 'เลข ' + a.asset_no];
  if (a.model && a.model !== '—') lines.push('รุ่น ' + a.model);
  lines.push('ที่เก็บ ' + [a.room, a.cabinet, a.box].filter(v => v && v !== '—').join(' · '));
  lines.push('สถานะ ' + lineStatusIcon_(a.status) + ' ' + a.status);
  if (priv) lines.push('สภาพ ' + (a.condition || 'ดี'));
  const l = (a.status === 'ถูกยืม' || a.status === 'จองแล้ว') ? lineActiveLoanOf_(a.asset_no) : null;
  if (l) {
    if (a.status === 'จองแล้ว') lines.push('จองใช้วันที่ ' + thDate_(l.use_date));
    lines.push('กำหนดคืน ' + thDate_(l.due_date) + ' ' + (l.due_time || ''));
    const mine = ctx.user && String(l.borrower_email).toLowerCase() === ctx.user.email;
    if (priv) lines.push('ผู้ยืม ' + l.borrower_name + ' (' + l.loan_id + ')');
    else if (mine) lines.push('คุณเป็นผู้ยืมรายการนี้ (' + l.loan_id + ')');
  }
  return lineText_(lines.join('\n'), ctx);
}

function lineKit_(ctx, id) {
  const k = rows_('Kits').find(x => String(x.kit_id).toUpperCase() === id);
  if (!k) return lineText_('ไม่พบชุดอุปกรณ์ ' + id + ' ครับ', ctx);
  const byNo = {};
  lineAssets_().forEach(a => { byNo[a.asset_no] = a; });
  const items = rows_('KitItems').filter(x => x.kit_id === k.kit_id).map(x => byNo[x.asset_no]).filter(Boolean);
  const free = items.filter(a => a.status === 'ว่าง').length;
  const lines = items.map(a => lineStatusIcon_(a.status) + ' ' + a.name + ' — ' + a.status);
  return lineText_('🧰 ' + k.name + ' (' + k.kit_id + ')\nวิชา ' + (k.course || '—') + ' · เก็บที่ ' + (k.location || '—') +
    '\nพร้อมใช้ ' + free + ' จาก ' + items.length + ' ชิ้น\n\n' + lineClip_(lines).join('\n'), ctx);
}

function lineLabStatus_(ctx) {
  const rooms = {};
  rows_('Locations').forEach(l => { rooms[l.room] = { name: l.name, total: 0, free: 0, out: 0, fix: 0 }; });
  lineAssets_().forEach(a => {
    const r = rooms[a.room] = rooms[a.room] || { name: a.room, total: 0, free: 0, out: 0, fix: 0 };
    r.total++;
    if (a.status === 'ว่าง') r.free++;
    else if (a.status === 'ถูกยืม' || a.status === 'จองแล้ว') r.out++;
    else r.fix++;
  });
  const today = today_();
  const inUse = {};
  rows_('Loans').filter(l => (l.status === 'กำลังยืม' || l.status === 'อนุมัติแล้ว') && l.use_date <= today && l.due_date >= today)
    .forEach(l => { if (l.room) inUse[l.room] = (inUse[l.room] || 0) + 1; });
  const lines = Object.keys(rooms).filter(k => rooms[k].total || inUse[k]).map(k => {
    const r = rooms[k];
    return '🏫 ' + k + ' ' + r.name + '\n   ว่าง ' + r.free + ' · ยืม/จอง ' + r.out + ' · ซ่อม/จำหน่าย ' + r.fix +
      (inUse[k] ? '\n   วันนี้มีคาบปฏิบัติการใช้ห้อง ' + inUse[k] + ' รายการ' : '');
  });
  const all = lineAssets_();
  const free = all.filter(a => a.status === 'ว่าง').length;
  return lineText_('📊 สถานะแลป ' + thDate_(today) + '\nครุภัณฑ์ทั้งหมด ' + all.length + ' · ว่าง ' + free + '\n\n' + lines.join('\n'), ctx);
}

function lineMyLoans_(ctx) {
  if (!ctx.user) return lineNeedLink_(ctx);
  const today = today_();
  const mine = rows_('Loans').filter(l => String(l.borrower_email).toLowerCase() === ctx.user.email);
  const open = mine.filter(l => ['รออนุมัติ', 'อนุมัติแล้ว', 'กำลังยืม'].indexOf(l.status) >= 0)
    .sort((a, b) => (a.due_date < b.due_date ? -1 : 1));
  const rejected = mine.filter(l => l.status === 'ไม่อนุมัติ' && l.decided_at && daysBetween_(l.decided_at, today) <= 14);
  if (!open.length && !rejected.length) return lineText_('คุณไม่มีรายการยืมค้างอยู่ครับ 👍', ctx);
  const lines = open.map(l => {
    const late = l.status === 'กำลังยืม' ? lineLateDays_(l, today) : 0;
    const icon = late > 0 ? '🔴' : (l.status === 'กำลังยืม' ? '🟡' : '🕓');
    return icon + ' ' + l.loan_id + ' ' + l.status + (late > 0 ? ' ' + lineLateText_(late) : '') +
      '\n   ' + lineLoanItems_(l.loan_id) + '\n   คืน ' + thDate_(l.due_date) + ' ' + (l.due_time || '');
  });
  rejected.forEach(l => lines.push('⛔ ' + l.loan_id + ' ไม่อนุมัติ\n   เหตุผล: ' + (l.reject_reason || '—')));
  return lineText_('📋 รายการของ ' + ctx.user.name + '\n\n' + lineClip_(lines).join('\n'), ctx);
}

function lineOverdue_(ctx) {
  if (!ctx.user) return lineNeedLink_(ctx);
  const priv = ctx.user.role === 'staff' || ctx.user.role === 'exec';
  if (!priv) return lineMyLoans_(ctx);
  const today = today_();
  const late = rows_('Loans').filter(l => l.status === 'กำลังยืม')
    .map(l => ({ l: l, d: lineLateDays_(l, today) })).filter(x => x.d > 0).sort((a, b) => b.d - a.d);
  if (!late.length) return lineText_('ไม่มีรายการเกินกำหนดคืนครับ ✓', ctx);
  const lines = late.map(x => '🔴 ' + x.l.loan_id + ' · ' + x.l.borrower_name + '\n   ' + lineLateText_(x.d) + ' (กำหนด ' +
    thDate_(x.l.due_date) + ')\n   ' + lineLoanItems_(x.l.loan_id));
  return lineText_('⏰ เกินกำหนดคืน ' + late.length + ' รายการ\n\n' + lineClip_(lines).join('\n'), ctx);
}

function linePending_(ctx) {
  if (!ctx.user) return lineNeedLink_(ctx);
  if (ctx.user.role !== 'staff') return lineText_('รายการรออนุมัติดูได้เฉพาะเจ้าหน้าที่แลปครับ', ctx);
  const p = rows_('Loans').filter(l => l.status === 'รออนุมัติ').sort((a, b) => (a.use_date < b.use_date ? -1 : 1));
  if (!p.length) return lineText_('ไม่มีคำขอรออนุมัติครับ ✓', ctx);
  const lines = p.map(l => '🕓 ' + l.loan_id + ' · ' + l.borrower_name + '\n   ใช้ ' + thDate_(l.use_date) + ' · ' +
    (l.course || '') + '\n   ' + lineLoanItems_(l.loan_id));
  return lineText_('รออนุมัติ ' + p.length + ' รายการ (อนุมัติที่หน้าเว็บ)\n\n' + lineClip_(lines).join('\n') + '\n\n' + lineWebUrl_(), ctx);
}

function lineRepairInfo_(ctx) {
  return lineText_('🔧 แจ้งชำรุด: เปิดหน้าเว็บ → สแกน QR บนอุปกรณ์ → กด "แจ้งชำรุด"\n' + lineWebUrl_() +
    '\n\nส่งเลขครุภัณฑ์มาในแชตนี้เพื่อดูสถานะการซ่อมได้ครับ', ctx);
}

function lineContact_(ctx) {
  const c = props_().getProperty('LINE_CONTACT') || 'เจ้าหน้าที่แลป ภาควิชาฟิสิกส์ คณะวิทยาศาสตร์ ม.อุบลราชธานี';
  return lineText_('☎️ ติดต่อ\n' + c, ctx);
}

function lineWhoAmI_(ctx) {
  if (ctx.user) return lineText_('ผูกบัญชีกับ ' + ctx.user.email + '\n' + ctx.user.name + ' · ' + ROLE_TH[ctx.user.role] +
    '\n\nยกเลิกได้โดยพิมพ์ "ยกเลิกผูก"', ctx);
  return lineNeedLink_(ctx);
}

function lineNeedLink_(ctx) {
  if (!ctx.private) return lineText_('คำถามนี้ตอบได้เฉพาะในแชตส่วนตัว หลังผูกบัญชี @' + allowedDomain_() + ' ครับ');
  const link = ctx.lineId && lineLinkRow_(ctx.lineId);
  if (link) return lineText_('บัญชี ' + link.email + ' ยังไม่มีสิทธิ์ในระบบ ติดต่อเจ้าหน้าที่แลปครับ', ctx);
  return lineText_('คำถามนี้ต้องผูกบัญชีก่อน (สำหรับอาจารย์/เจ้าหน้าที่)\nพิมพ์: ผูกบัญชี ชื่อ@' + allowedDomain_(), ctx);
}

function lineHelp_(ctx, greet) {
  const who = ctx.user ? 'สวัสดีครับ ' + ctx.user.name + ' (' + ROLE_TH[ctx.user.role] + ')' : 'สวัสดีครับ';
  const lines = [
    (greet ? 'ยินดีต้อนรับสู่ LINE ระบบครุภัณฑ์ภาควิชาฟิสิกส์\n' : '') + who,
    '',
    'ถามได้เลย เช่น',
    '• เหลือออสซิลโลสโคปกี่ตัว',
    '• มัลติมิเตอร์ว่างไหม',
    '• 6625-001-0012/57 (เลขใต้ QR)',
    '• สถานะแลป',
  ];
  if (ctx.user) {
    lines.push('• ของที่ฉันยืม');
    if (ctx.user.role !== 'teacher') lines.push('• เกินกำหนด');
    if (ctx.user.role === 'staff') lines.push('• รออนุมัติ');
  } else if (ctx.private) {
    lines.push('', 'อาจารย์/เจ้าหน้าที่: พิมพ์ "ผูกบัญชี ชื่อ@' + allowedDomain_() + '" เพื่อถามรายการยืมของตัวเอง');
  }
  lines.push('', 'ยืม/คืน ทำที่หน้าเว็บ ' + lineWebUrl_());
  return lineText_(lines.join('\n'), ctx);
}

/* ---------------- ช่วยงาน ---------------- */

function lineAssets_() { return rows_('Assets').filter(a => a.asset_no && !bool_(a.deleted)); }

function lineActiveLoanOf_(no) {
  const ids = {};
  rows_('LoanItems').filter(x => x.asset_no === no).forEach(x => { ids[x.loan_id] = 1; });
  const ls = rows_('Loans').filter(l => ids[l.loan_id] && (l.status === 'กำลังยืม' || l.status === 'อนุมัติแล้ว'));
  return ls.find(l => l.status === 'กำลังยืม') || ls.sort((a, b) => (a.use_date < b.use_date ? -1 : 1))[0] || null;
}

function lineLoanItems_(loanId) {
  const names = rows_('LoanItems').filter(x => x.loan_id === loanId).map(x => {
    const a = find_('Assets', 'asset_no', x.asset_no);
    return a ? a.name : x.asset_no;
  });
  return names.length > 3 ? names.slice(0, 3).join(', ') + ' และอีก ' + (names.length - 3) + ' ชิ้น' : names.join(', ');
}

/** จำนวนวันที่เลยกำหนดคืน — 0 = ยังไม่เลย, 0.5 = เลยเวลาคืนของวันนี้แล้ว */
function lineLateDays_(l, today) {
  const d = daysBetween_(l.due_date, today);
  if (d > 0) return d;
  if (d === 0 && l.due_time && Utilities.formatDate(new Date(), TZ, 'HH:mm') > String(l.due_time)) return 0.5;
  return 0;
}

function lineLateText_(d) { return d < 1 ? 'เลยเวลาคืนวันนี้' : 'เกินกำหนด ' + d + ' วัน'; }

function lineStatusIcon_(s) {
  return { 'ว่าง': '🟢', 'ถูกยืม': '🟡', 'จองแล้ว': '🔵', 'ส่งซ่อม': '🟠', 'รอจำหน่าย': '⚫' }[s] || '⚪';
}

function lineClip_(lines, max) {
  max = max || LINE_MAX_LINES;
  return lines.length > max ? lines.slice(0, max).concat(['… และอีก ' + (lines.length - max) + ' รายการ (ดูทั้งหมดที่หน้าเว็บ)']) : lines;
}

function lineWebUrl_() { return props_().getProperty('LINE_WEB_URL') || DEFAULT_WEB_URL; }

/** ข้อความตอบกลับ + ปุ่มลัด (quick reply) ตามสิทธิ์ */
function lineText_(text, ctx) {
  const msg = { type: 'text', text: String(text).slice(0, 4900) };
  if (ctx) {
    const q = ['สถานะแลป'];
    if (ctx.user) {
      q.push('ของที่ฉันยืม');
      if (ctx.user.role !== 'teacher') q.push('เกินกำหนด');
      if (ctx.user.role === 'staff') q.push('รออนุมัติ');
    }
    q.push('วิธีใช้');
    msg.quickReply = { items: q.map(s => ({ type: 'action', action: { type: 'message', label: s, text: s } })) };
  }
  return msg;
}
