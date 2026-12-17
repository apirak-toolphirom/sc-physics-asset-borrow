/**
 * Setup.gs — ฟังก์ชันติดตั้ง (รันเองจากเมนู Run ใน Apps Script ทีละครั้ง)
 *
 *  1. setupSheets      สร้างชีตทุกตาราง + หัวคอลัมน์ + จัดรูปแบบเป็นข้อความ
 *                      และเพิ่มบัญชีที่รันเป็นเจ้าหน้าที่แลปคนแรก (ถ้าชีต Users ยังว่าง)
 *  2. loadSampleData   (ไม่บังคับ) ใส่ข้อมูลตัวอย่างชุดเดียวกับ mockup เพื่อทดลอง
 *  3. setupTriggers    ตั้งเวลาส่งอีเมล: ทุกวัน 08:00 และทุกวันจันทร์ 08:00
 *  4. setupLine       (ไม่บังคับ) สร้างคีย์ webhook ของ LINE OA และพิมพ์ Webhook URL
 *  5. checkSetup       ตรวจว่าตั้งค่าครบหรือยัง (ดูผลใน Execution log)
 */

function setupSheets() {
  const ss = ss_();
  Object.keys(TABLES).forEach(name => {
    const cols = TABLES[name];
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const lc = Math.max(sh.getLastColumn(), 1);
    const head = sh.getRange(1, 1, 1, lc).getValues()[0].map(h => String(h).trim()).filter(Boolean);
    const missing = cols.filter(c => head.indexOf(c) < 0);
    if (missing.length) sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]);
    const all = head.concat(missing);
    // เก็บทุกค่าเป็นข้อความ กันชีตแปลงเลขครุภัณฑ์/วันที่/เวลาเอง
    sh.getRange(1, 1, sh.getMaxRows(), all.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, all.length).setFontWeight('bold').setBackground('#e6f2ec');
    all.forEach((c, k) => { if (COLUMN_NOTES[c]) sh.getRange(1, k + 1).setNote(COLUMN_NOTES[c]); });
    sh.setFrozenRows(1);
  });
  const dv = (name, col, list) => {
    const sh = ss.getSheetByName(name);
    const k = head_(name).indexOf(col);
    if (k < 0) return;
    sh.getRange(2, k + 1, sh.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build());
  };
  dv('Users', 'role', ['อาจารย์ประจำวิชา', 'เจ้าหน้าที่แลป', 'ผู้บริหาร']);
  dv('Users', 'active', ['TRUE', 'FALSE']);
  dv('Assets', 'status', ASSET_STATUS);
  dv('Assets', 'condition', CONDITIONS);
  dv('Repairs', 'status', REPAIR_STATUS);
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่น1') || ss.getSheetByName('ชีต1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);

  clearCache_();
  if (!rows_('Users').length) {
    const me = Session.getActiveUser().getEmail();
    if (me) insert_('Users', { email: me, name: me, role: 'เจ้าหน้าที่แลป', position: 'ผู้ดูแลระบบ', active: 'TRUE' });
  }
  if (!rows_('Categories').length) SAMPLE.cats.forEach((c, k) => insert_('Categories', { category_id: k, name: c }));
  if (!rows_('Locations').length) Object.keys(SAMPLE.rooms).forEach(r => insert_('Locations', { room: r, name: SAMPLE.rooms[r], building: 'อาคารฟิสิกส์' }));
  if (!rows_('Courses').length) SAMPLE.courses.forEach(c => insert_('Courses', { course: c }));
  console.log('สร้างชีตครบ ' + Object.keys(TABLES).length + ' ตารางแล้ว');
}

/** ใส่ข้อมูลตัวอย่าง (ครุภัณฑ์ ชุดอุปกรณ์ คำขอ งานซ่อม) — ใช้ได้เฉพาะตอนชีต Assets ยังว่าง */
function loadSampleData() {
  clearCache_();
  if (rows_('Assets').length) throw new Error('ชีต Assets มีข้อมูลแล้ว ไม่ใส่ข้อมูลตัวอย่างซ้ำ');
  const t = today_(), now = nowIso_();
  const d = n => daysAdd_(t, n);
  const bulk = (name, objs) => {
    if (!objs.length) return;
    const sh = sheet_(name), head = head_(name);
    sh.getRange(sh.getLastRow() + 1, 1, objs.length, head.length)
      .setValues(objs.map(o => head.map(h => (o[h] === undefined ? '' : o[h]))));
  };
  bulk('Assets', SAMPLE.items.map(i => ({
    asset_no: i.no, name: i.name, category_id: i.cat, model: i.model, budget_year: i.year, price: i.price, room: i.room,
    cabinet: i.cab, box: i.box, status: i.status, condition: i.cond, labeled: i.lbl ? 'TRUE' : 'FALSE', qr_content: i.no,
    deleted: 'FALSE', created_at: now, updated_at: now, updated_by: 'sample',
  })));
  bulk('AssetHistory', SAMPLE.items.map(i => ({ ts: d(-400), asset_no: i.no, text: 'นำเข้าจากไฟล์ทะเบียน Excel เดิม' })));
  bulk('Kits', SAMPLE.kits.map(k => ({ kit_id: k.id, name: k.name, course: k.course, location: k.box, sets: k.sets, qr_content: k.id })));
  bulk('KitItems', [].concat(...SAMPLE.kits.map(k => k.items.map(no => ({ kit_id: k.id, asset_no: no })))));
  const mail = n => SAMPLE.mail[n] || '';
  bulk('Loans', SAMPLE.reqs.map(r => ({
    loan_id: r.id, borrower_email: mail(r.by), borrower_name: r.by, course: r.course, section: r.sec, room: r.room,
    students: r.n, use_date: d(r.use), due_date: d(r.ret), due_time: r.rett || '16:30', kits: r.kits.join(','),
    status: r.status, note: r.status === 'ไม่อนุมัติ' ? '' : r.note, reject_reason: r.status === 'ไม่อนุมัติ' ? r.note : '',
    return_summary: r.status === 'คืนแล้ว' ? r.note : '', created_at: d(r.use - 3),
    returned_at: r.status === 'คืนแล้ว' ? d(r.back === undefined ? r.ret : r.back) : '',
  })));
  bulk('LoanItems', [].concat(...SAMPLE.reqs.map(r => r.items.map(no => ({ loan_id: r.id, asset_no: no })))));
  bulk('Repairs', SAMPLE.repairs.map(r => ({
    repair_id: r.id, asset_no: r.no, issue: r.issue, reported_by_name: r.by, reported_by_email: mail(r.by),
    reported_at: d(r.d), status: r.status, cost: r.cost,
  })));
  const year = new Date().getFullYear() + 543;
  bulk('AnnualCount', SAMPLE.counted.map(no => ({ year: year, asset_no: no, result: 'พบ', counted_at: now }))
    .concat(SAMPLE.missing.map(no => ({ year: year, asset_no: no, result: 'ไม่พบ', counted_at: now }))));
  const users = rows_('Users').map(u => String(u.email).toLowerCase());
  SAMPLE.users.filter(u => users.indexOf(u.email) < 0).forEach(u => insert_('Users', u));
  if (!props_().getProperty('MAIL_TEST_TO') && Session.getActiveUser().getEmail()) {
    props_().setProperty('MAIL_TEST_TO', Session.getActiveUser().getEmail()); // ระหว่างทดลอง อีเมลทุกฉบับมาหาคุณ
  }
  console.log('ใส่ข้อมูลตัวอย่างแล้ว ' + SAMPLE.items.length + ' รายการครุภัณฑ์ (ผู้ใช้ตัวอย่างตั้ง active = FALSE ไว้ และตั้ง MAIL_TEST_TO ให้อีเมลทุกฉบับส่งมาหาคุณ ลบออกเมื่อใช้งานจริง)');
}

function setupTriggers() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['dailyOverdue', 'weeklySummary'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyOverdue').timeBased().everyDays(1).atHour(8).nearMinute(0).inTimezone(TZ).create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).nearMinute(0).inTimezone(TZ).create();
  console.log('ตั้งเวลาแล้ว: dailyOverdue ทุกวัน 08:00 และ weeklySummary ทุกวันจันทร์ 08:00 (เวลาไทย)');
}

function checkSetup() {
  const p = props_().getProperties();
  const out = [];
  out.push((p.CLIENT_ID ? '✓' : '✗') + ' CLIENT_ID ' + (p.CLIENT_ID || '(ยังไม่ได้ตั้ง — ต้องมีจึงเข้าสู่ระบบได้)'));
  out.push('• ALLOWED_DOMAIN ' + allowedDomain_());
  out.push('• SHEET_ID ' + (p.SHEET_ID || '(ใช้สเปรดชีตที่ผูกกับสคริปต์นี้)'));
  out.push('• MAIL_TEST_TO ' + (p.MAIL_TEST_TO || '(ไม่ได้ตั้ง = ส่งอีเมลถึงผู้รับจริง)'));
  out.push((p.LINE_CHANNEL_TOKEN ? '✓' : '•') + ' LINE_CHANNEL_TOKEN ' + (p.LINE_CHANNEL_TOKEN ? '(ตั้งแล้ว)' : '(ยังไม่ได้ตั้ง — ไม่บังคับ ใช้เมื่อเชื่อม LINE OA)'));
  out.push((p.LINE_WEBHOOK_KEY ? '✓' : '•') + ' LINE_WEBHOOK_KEY ' + (p.LINE_WEBHOOK_KEY ? '(ตั้งแล้ว — URL webhook = Web app URL + ?line=คีย์นี้)' : '(ยังไม่ได้ตั้ง — รัน setupLine เพื่อสร้าง)'));
  Object.keys(TABLES).forEach(n => {
    const sh = ss_().getSheetByName(n);
    out.push((sh ? '✓' : '✗') + ' ชีต ' + n + (sh ? ' (' + Math.max(0, sh.getLastRow() - 1) + ' แถว)' : ' ยังไม่มี — รัน setupSheets'));
  });
  ['staff', 'exec'].forEach(r => out.push('• ' + ROLE_TH[r] + ': ' + (emailsOfRole_(r).join(', ') || '(ยังไม่มี)')));
  const tr = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
  out.push((tr.indexOf('dailyOverdue') >= 0 ? '✓' : '✗') + ' trigger dailyOverdue');
  out.push((tr.indexOf('weeklySummary') >= 0 ? '✓' : '✗') + ' trigger weeklySummary');
  console.log(out.join('\n'));
  return out;
}

/** สร้าง LINE_WEBHOOK_KEY (ถ้ายังไม่มี) และพิมพ์ URL ที่ต้องนำไปใส่ใน LINE Developers → Webhook URL */
function setupLine() {
  let key = props_().getProperty('LINE_WEBHOOK_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '');
    props_().setProperty('LINE_WEBHOOK_KEY', key);
  }
  const url = ScriptApp.getService().getUrl();
  const msg = [
    (props_().getProperty('LINE_CHANNEL_TOKEN') ? '✓' : '✗') + ' LINE_CHANNEL_TOKEN' +
      (props_().getProperty('LINE_CHANNEL_TOKEN') ? '' : ' ยังไม่ได้ตั้ง (Project Settings → Script properties)'),
    'Webhook URL (คัดลอกไปใส่ใน LINE Developers):',
    url ? url + '?line=' + key : '(ยังไม่ได้ Deploy เป็น Web app — Deploy ก่อนแล้วรันใหม่) ต่อท้าย URL ด้วย ?line=' + key,
  ].join('\n');
  console.log(msg);
  return msg;
}
