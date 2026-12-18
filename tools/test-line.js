// ทดสอบแชตบอต LINE OA (apps-script/Line.gs) ด้วยตัวจำลอง (node tools/test-line.js)
process.env.TZ = 'Asia/Bangkok';
const assert = require('assert');
const { createEnv } = require('./gas-emulator');

const NOW = Date.parse('2026-12-15T10:00:00+07:00');
const env = createEnv({ now: NOW, quiet: true, owner: 'admin@ubu.ac.th',
  props: { LINE_CHANNEL_TOKEN: 'tok-test', LINE_WEBHOOK_KEY: 'k3y' } });
env.api.setupSheets();
env.api.loadSampleData();
delete env.props.MAIL_TEST_TO; // ให้เห็นผู้รับจริงใน outbox
const U = env.sheets.get('Users');
U.appendRow(['t1@ubu.ac.th', 'อ.ทดสอบ หนึ่ง', 'อาจารย์ประจำวิชา', 'อาจารย์', 'TRUE']);
U.appendRow(['ex@ubu.ac.th', 'ผู้บริหาร ทดสอบ', 'ผู้บริหาร', 'หัวหน้าภาค', 'TRUE']);
// ให้ R-0412 (กำลังยืม เกินกำหนด 4 วัน) เป็นของ t1
const L = env.sheets.get('Loans');
const head = L._data[0];
const row = L._data.find(r => r[0] === 'R-0412');
row[head.indexOf('borrower_email')] = 't1@ubu.ac.th';

let passed = 0, n = 0;
const t = (name, fn) => { fn(); passed++; console.log('✓', name); };
const ev = (text, user = 'U1', type = 'user', extra = {}) => Object.assign({
  type: 'message', replyToken: 'rt' + (++n), source: type === 'user' ? { type, userId: user } : { type, groupId: 'G1', userId: user },
  message: { type: 'text', text },
}, extra);
const ask = (text, user, type) => {
  const r = env.line([ev(text, user, type)]);
  assert.strictEqual(r.replies.length, 1, 'ควรตอบ 1 ครั้ง: ' + text);
  assert.strictEqual(r.replies[0].auth, 'Bearer tok-test');
  return r.replies[0].messages[0].text;
};

t('key ผิดหรือไม่มี key = ไม่ตอบอะไร', () => {
  assert.strictEqual(env.line([ev('สถานะแลป')], 'wrong').replies.length, 0);
  assert.strictEqual(env.line([ev('สถานะแลป')], '').replies.length, 0);
});

t('ปุ่ม Verify ของ LINE (events ว่าง) ตอบ ok', () => {
  assert.strictEqual(env.line([]).res.ok, true);
});

t('ถามจำนวน: "เหลือออสซิลโลสโคปกี่ตัว"', () => {
  const s = ask('เหลือออสซิลโลสโคปกี่ตัว');
  assert.match(s, /"ออสซิลโลสโคป" พบ 3 รายการ ว่างตอนนี้ 1/);
  assert.match(s, /ออสซิลโลสโคปดิจิทัล 2 ช่อง\n   ว่าง 1 จาก 2 · ที่ PHY201/);
});

t('ถามความว่าง: "มัลติมิเตอร์ว่างไหมครับ" และค้นตามหมวด', () => {
  assert.match(ask('มัลติมิเตอร์ว่างไหมครับ'), /มัลติมิเตอร์แบบดิจิทัล\n   ว่าง 2 จาก 3/);
  assert.match(ask('ชุดทดลองแสง'), /พบ 5 รายการ ว่างตอนนี้ 4/);
  assert.match(ask('ยูนิคอร์น'), /ไม่พบอุปกรณ์/);
});

t('เลขครุภัณฑ์: ผู้ใช้ทั่วไปเห็นกำหนดคืน แต่ไม่เห็นชื่อผู้ยืม', () => {
  const s = ask('6625-001-0013/57');
  assert.match(s, /สถานะ 🟡 ถูกยืม/);
  assert.match(s, /กำหนดคืน/);
  assert.doesNotMatch(s, /ผู้ยืม|อ\.ดร|สภาพ/);
  assert.match(ask('ขอดู 6625-099-0001/99'), /ไม่พบครุภัณฑ์/);
});

t('ชุดอุปกรณ์ K-xxx และสถานะแลป', () => {
  assert.match(ask('K-T01'), /พร้อมใช้ \d+ จาก \d+ ชิ้น/);
  const s = ask('สถานะแลป');
  assert.match(s, /ครุภัณฑ์ทั้งหมด 36 · ว่าง 25/);
  assert.match(s, /PHY201/);
});

t('ยังไม่ผูกบัญชี: ถามของตัวเอง/เกินกำหนด/รออนุมัติ ต้องผูกก่อน', () => {
  assert.match(ask('ของที่ฉันยืม'), /ต้องผูกบัญชีก่อน/);
  assert.match(ask('เกินกำหนด'), /ต้องผูกบัญชีก่อน/);
  assert.match(ask('รออนุมัติ'), /ต้องผูกบัญชีก่อน/);
});

t('ผูกบัญชี: อีเมลนอกโดเมนถูกปฏิเสธ, อีเมลที่ไม่มีสิทธิ์ได้คำตอบเหมือนกันแต่ไม่ส่งเมล', () => {
  assert.match(ask('ผูกบัญชี x@gmail.com'), /เฉพาะอีเมลของมหาวิทยาลัย/);
  const before = env.outbox.length;
  assert.match(ask('ผูกบัญชี nobody@ubu.ac.th', 'U9'), /ถ้า nobody@ubu.ac.th มีสิทธิ์ในระบบ/);
  assert.strictEqual(env.outbox.length, before);
  assert.match(ask('ผูกบัญชี t1@ubu.ac.th', 'U1', 'group'), /แชตส่วนตัว/);
});

let code;
t('ผูกบัญชี: ส่งรหัส 6 หลักไปอีเมล, รหัสผิดนับครั้ง, รหัสถูกผูกสำเร็จ', () => {
  assert.match(ask('ผูกบัญชี T1@ubu.ac.th'), /ถ้า t1@ubu.ac.th มีสิทธิ์/);
  const mail = env.outbox[env.outbox.length - 1];
  assert.strictEqual(mail.to, 't1@ubu.ac.th');
  code = mail.subject.match(/(\d{6})$/)[1];
  assert.match(ask('ผูกบัญชี t1@ubu.ac.th'), /เพิ่งส่งรหัส/); // กันส่งรัว
  const wrong = code === '000000' ? '111111' : '000000';
  assert.match(ask(wrong), /รหัสไม่ถูกต้อง .*เหลือ 4 ครั้ง/);
  assert.match(ask(code, 'U2'), /ไม่พบอุปกรณ์|วิธีใช้|ถามได้/); // คนอื่นใช้รหัสนี้ไม่ได้
  assert.match(ask(code), /ผูกบัญชีเรียบร้อย[\s\S]*อ\.ทดสอบ หนึ่ง \(อาจารย์ประจำวิชา\)/);
  const links = env.table('LineLinks');
  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].line_user_id, 'U1');
  assert.ok(env.table('AuditLog').some(a => a.action === 'lineLink' && a.email === 't1@ubu.ac.th'));
});

t('อาจารย์ที่ผูกแล้ว: เห็นรายการของตัวเอง + เกินกำหนด, เห็นว่าตัวเองเป็นผู้ยืม', () => {
  const s = ask('ฉันค้างส่งอะไรบ้าง');
  assert.match(s, /R-0412 กำลังยืม เกินกำหนด 4 วัน/);
  assert.doesNotMatch(s, /R-0408/); // ของคนอื่น
  assert.match(ask('เกินกำหนด'), /R-0412/);
  assert.match(ask('รออนุมัติ'), /เฉพาะเจ้าหน้าที่แลป/);
  const r0412 = env.table('LoanItems').find(x => x.loan_id === 'R-0412').asset_no;
  assert.match(ask(r0412), /คุณเป็นผู้ยืมรายการนี้/);
});

t('ในกลุ่ม: แม้ผูกบัญชีแล้วก็ได้ข้อมูลระดับสาธารณะเท่านั้น', () => {
  assert.match(ask('ของที่ฉันยืม', 'U1', 'group'), /เฉพาะในแชตส่วนตัว/);
});

t('เจ้าหน้าที่แลป: เห็นผู้ยืม เกินกำหนดทั้งหมด และรออนุมัติ', () => {
  ask('ผูกบัญชี admin@ubu.ac.th', 'U5');
  const c = env.outbox[env.outbox.length - 1].subject.match(/(\d{6})$/)[1];
  assert.match(ask(c, 'U5'), /เจ้าหน้าที่แลป/);
  const s = ask('เกินกำหนด', 'U5');
  assert.match(s, /เกินกำหนดคืน 2 รายการ/);
  assert.match(s, /R-0408 · อ\.ณัฐวุฒิ ทองดี/);
  assert.match(ask('รออนุมัติ', 'U5'), /R-0418 · อ\.ดร\.ปกรณ์ แสงทอง/);
  assert.match(ask('6625-001-0013/57', 'U5'), /ผู้ยืม .+ \(R-\d+\)[\s\S]*|สภาพ/);
});

t('ผู้ใช้ถูกระงับในชีต Users → สิทธิ์ใน LINE หายทันที', () => {
  const urow = U._data.find(r => r[0] === 't1@ubu.ac.th');
  urow[4] = 'FALSE';
  assert.match(ask('ของที่ฉันยืม'), /ยังไม่มีสิทธิ์ในระบบ/);
  urow[4] = 'TRUE';
});

t('ยกเลิกผูก และผูกซ้ำจาก LINE ใหม่ปลดของเก่า', () => {
  assert.match(ask('ยกเลิกผูก'), /ยกเลิกการผูกบัญชีแล้ว/);
  assert.match(ask('ของที่ฉันยืม'), /ต้องผูกบัญชีก่อน/);
  env.clock.now += 3 * 60e3; // พ้นช่วงกันส่งรัว
  Object.keys(env.cache).filter(k => k.startsWith('lnkmail_')).forEach(k => delete env.cache[k]);
  ask('ผูกบัญชี ex@ubu.ac.th', 'U7');
  ask(env.outbox[env.outbox.length - 1].subject.match(/(\d{6})$/)[1], 'U7');
  delete env.cache['lnkmail_ex@ubu.ac.th']; // จำลองว่าเวลาผ่านไปเกิน 2 นาที
  ask('ผูกบัญชี ex@ubu.ac.th', 'U8');
  ask(env.outbox[env.outbox.length - 1].subject.match(/(\d{6})$/)[1], 'U8');
  assert.match(ask('ฉันคือใคร', 'U7'), /ต้องผูกบัญชีก่อน/);
  assert.match(ask('ฉันคือใคร', 'U8'), /ex@ubu\.ac\.th[\s\S]*ผู้บริหาร/);
});

t('รหัสผิด 5 ครั้งยกเลิกคำขอ', () => {
  Object.keys(env.cache).filter(k => k.startsWith('lnkmail_')).forEach(k => delete env.cache[k]);
  ask('ผูกบัญชี t1@ubu.ac.th', 'U3');
  const real = env.outbox[env.outbox.length - 1].subject.match(/(\d{6})$/)[1];
  const bad = real === '123456' ? '654321' : '123456';
  for (let i = 0; i < 4; i++) ask(bad, 'U3');
  assert.match(ask(bad, 'U3'), /ยกเลิกคำขอแล้ว/);
  assert.doesNotMatch(ask(real, 'U3'), /ผูกบัญชีเรียบร้อย/);
});

t('follow และ postback จาก rich menu', () => {
  const f = env.line([{ type: 'follow', replyToken: 'f1', source: { type: 'user', userId: 'U4' } }]).replies[0].messages[0];
  assert.match(f.text, /ยินดีต้อนรับ/);
  assert.ok(f.quickReply.items.length >= 2);
  const p = env.line([{ type: 'postback', replyToken: 'p1', source: { type: 'user', userId: 'U4' }, postback: { data: 'action=lab_status' } }]);
  assert.match(p.replies[0].messages[0].text, /สถานะแลป/);
  const c = env.line([{ type: 'postback', replyToken: 'p2', source: { type: 'user', userId: 'U4' }, postback: { data: 'action=contact' } }]);
  assert.match(c.replies[0].messages[0].text, /ติดต่อ/);
});

t('setupLine พิมพ์ Webhook URL พร้อมคีย์', () => {
  assert.match(env.api.setupLine(), /exec\?line=k3y/);
});


t('ผูกบัญชี: จำกัดคำขอรหัสต่อ 6 ชั่วโมง (ต่ออีเมล ต่อบัญชี LINE) กันส่งอีเมลรบกวนและเดารหัส', () => {
  U.appendRow(['q1@ubu.ac.th', 'โควตา หนึ่ง', 'อาจารย์ประจำวิชา', '', 'TRUE']);
  const sent = () => env.outbox.filter(m => /q1@ubu/.test(JSON.stringify(m))).length;
  const before = sent();
  for (let i = 0; i < 5; i++) {
    ask('ผูกบัญชี q1@ubu.ac.th', 'UQ' + i);           // คนละบัญชี LINE
    env.clock.now += 121e3;                            // พ้นช่วงกันซ้ำ 2 นาที
  }
  assert.strictEqual(sent() - before, 3, 'อีเมลเดียวได้รหัสไม่เกิน 3 ครั้ง');
  for (let i = 0; i < 5; i++) { ask('ผูกบัญชี nobody' + i + '@ubu.ac.th', 'UQX'); }
  assert.match(ask('ผูกบัญชี nobody9@ubu.ac.th', 'UQX'), /ครบจำนวน/, 'บัญชี LINE เดียวขอได้ไม่เกิน 5 ครั้ง');
  env.clock.now += 6 * 3600e3;
  const b2 = sent();
  ask('ผูกบัญชี q1@ubu.ac.th', 'UQ0');
  assert.strictEqual(sent() - b2, 1, 'ครบ 6 ชั่วโมงขอใหม่ได้');
  env.clock.now = NOW;
});

console.log('\nผ่าน ' + passed + ' ข้อ');
