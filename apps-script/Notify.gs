/**
 * Notify.gs — อีเมลแจ้งเตือนอัตโนมัติ (ตั้งเวลาด้วย time-driven trigger จาก setupTriggers)
 *
 *  dailyOverdue   ทุกวัน 08:00  แจ้งผู้ยืมที่เลยกำหนดคืน (สำเนาเจ้าหน้าที่แลป)
 *                 ส่งวันแรกที่เลยกำหนด แล้วเตือนซ้ำทุก 3 วันจนกว่าจะคืน
 *  weeklySummary  ทุกวันจันทร์ 08:00  สรุปรายการค้างคืน + คืนล่าช้าสัปดาห์ก่อน ถึงผู้บริหาร
 *
 * ทดสอบโดยไม่รบกวนผู้ใช้จริง: ตั้ง Script property MAIL_TEST_TO = อีเมลของคุณ
 * ระบบจะส่งทุกฉบับไปที่อีเมลนั้นแทน (หัวเรื่องบอกผู้รับจริง)
 */

const REMIND_EVERY_DAYS = 3;
const SENDER_NAME = 'ระบบครุภัณฑ์ภาควิชาฟิสิกส์';

function daysBetween_(a, b) { // b - a (yyyy-MM-dd)
  const p = s => { const x = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(x[0], x[1] - 1, x[2]); };
  return Math.round((p(b) - p(a)) / 864e5);
}

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function thDate_(s) {
  if (!s) return '—';
  const x = String(s).slice(0, 10).split('-').map(Number);
  return x[2] + ' ' + TH_MONTHS[x[1] - 1] + ' ' + (x[0] + 543);
}
function h_(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function send_(o) {
  const test = props_().getProperty('MAIL_TEST_TO');
  const mail = { to: o.to, subject: o.subject, htmlBody: o.html, name: SENDER_NAME };
  if (o.cc) mail.cc = o.cc;
  if (test) {
    mail.subject = '[ทดสอบ → ' + o.to + (o.cc ? ' cc ' + o.cc : '') + '] ' + o.subject;
    mail.to = test;
    delete mail.cc;
  }
  if (!mail.to) return false;
  MailApp.sendEmail(mail);
  insert_('Notifications', { ts: nowIso_(), type: o.type, loan_id: o.loanId || '', to: o.to, cc: o.cc || '',
    days_overdue: o.days === undefined ? '' : o.days, subject: o.subject });
  return true;
}

function itemListHtml_(loanId) {
  const lines = rows_('LoanItems').filter(x => x.loan_id === loanId).map(x => {
    const a = find_('Assets', 'asset_no', x.asset_no);
    return '<li>' + h_(a ? a.name : '') + ' <code>' + h_(x.asset_no) + '</code></li>';
  });
  return '<ul>' + lines.join('') + '</ul>';
}

/** รายการที่ยังค้างคืนและเลยกำหนด */
function overdueLoans_() {
  const t = today_();
  return rows_('Loans').filter(l => l.status === 'กำลังยืม' && l.due_date && String(l.due_date) < t)
    .map(l => ({ loan: l, days: daysBetween_(l.due_date, t) }));
}

function dailyOverdue() {
  clearCache_();
  const t = today_();
  const staff = emailsOfRole_('staff').join(',');
  const sent = rows_('Notifications').filter(n => n.type === 'overdue');
  let count = 0;
  overdueLoans_().forEach(({ loan: l, days }) => {
    const mine = sent.filter(n => n.loan_id === l.loan_id).map(n => String(n.ts).slice(0, 10)).sort();
    const last = mine[mine.length - 1];
    if (last && daysBetween_(last, t) < REMIND_EVERY_DAYS) return;
    const subject = 'แจ้งเตือน: ยืมครุภัณฑ์เกินกำหนดคืน ' + days + ' วัน (' + l.loan_id + ')';
    const html =
      '<p>เรียน ' + h_(l.borrower_name) + '</p>' +
      '<p>ตามที่ท่านยืมครุภัณฑ์ภาควิชาฟิสิกส์ตามคำขอ <b>' + h_(l.loan_id) + '</b> (' + h_(l.course) + ' · ' + h_(l.section) + ')' +
      ' เมื่อวันที่ <b>' + thDate_(l.use_date) + '</b> โดยแจ้งกำหนดคืนวันที่ <b>' + thDate_(l.due_date) + ' เวลา ' + h_(l.due_time || '16:30') + ' น.</b>' +
      ' ขณะนี้เลยกำหนดคืนมาแล้ว <b style="color:#b3001b">' + days + ' วัน</b></p>' +
      '<p>รายการครุภัณฑ์ที่ยังไม่ได้คืน</p>' + itemListHtml_(l.loan_id) +
      '<p>กรุณานำส่งคืนที่เจ้าหน้าที่ห้องปฏิบัติการ หากต้องการขยายเวลา โปรดติดต่อเจ้าหน้าที่แลป</p>' +
      '<p style="color:#666;font-size:13px">อีเมลนี้ส่งอัตโนมัติ และจะเตือนซ้ำทุก ' + REMIND_EVERY_DAYS + ' วันจนกว่าจะคืน (แจ้งครั้งที่ ' + (mine.length + 1) + ')</p>';
    if (send_({ type: 'overdue', loanId: l.loan_id, to: l.borrower_email, cc: staff, subject: subject, html: html, days: days })) count++;
  });
  console.log('dailyOverdue: ส่ง ' + count + ' ฉบับ');
  return count;
}

function weeklySummary() {
  clearCache_();
  const execs = emailsOfRole_('exec');
  if (!execs.length) { console.log('weeklySummary: ไม่มีผู้บริหารในชีต Users'); return 0; }
  const t = today_();
  const wd = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = จันทร์
  const thisMon = Utilities.formatDate(new Date(Date.parse(t + 'T00:00:00Z') - wd * 864e5), 'UTC', 'yyyy-MM-dd');
  const lastMon = Utilities.formatDate(new Date(Date.parse(thisMon + 'T00:00:00Z') - 7 * 864e5), 'UTC', 'yyyy-MM-dd');
  const mails = rows_('Notifications').filter(n => n.type === 'overdue');
  const names = l => rows_('LoanItems').filter(x => x.loan_id === l.loan_id).map(x => {
    const a = find_('Assets', 'asset_no', x.asset_no); return h_((a ? a.name : '') + ' ' + x.asset_no);
  }).join('<br>');
  const td = 'style="border:1px solid #ccc;padding:6px 8px;vertical-align:top"';
  const table = (head, rows) => rows.length
    ? '<table style="border-collapse:collapse;font-size:14px"><tr>' + head.map(x => '<th ' + td + '>' + x + '</th>').join('') + '</tr>' +
      rows.map(r => '<tr>' + r.map(x => '<td ' + td + '>' + x + '</td>').join('') + '</tr>').join('') + '</table>'
    : '<p>ไม่มีรายการ</p>';
  const od = overdueLoans_().sort((a, b) => b.days - a.days);
  const late = rows_('Loans').filter(l => l.status === 'คืนแล้ว' && l.returned_at &&
    String(l.returned_at).slice(0, 10) >= lastMon && String(l.returned_at).slice(0, 10) < thisMon &&
    String(l.returned_at).slice(0, 10) > String(l.due_date));
  const html =
    '<p>เรียน ผู้บริหารภาควิชาฟิสิกส์</p><p>สรุปการยืมครุภัณฑ์ ณ วันที่ ' + thDate_(t) + '</p>' +
    '<h3>ยังค้างคืนและเลยกำหนด (' + od.length + ' คำขอ)</h3>' +
    table(['คำขอ', 'ผู้ยืม', 'ครุภัณฑ์', 'วันที่ยืม', 'กำหนดคืน', 'เกิน (วัน)', 'แจ้งผู้ยืมแล้ว (ครั้ง)'],
      od.map(({ loan: l, days }) => [h_(l.loan_id), h_(l.borrower_name), names(l), thDate_(l.use_date),
        thDate_(l.due_date) + ' ' + h_(l.due_time || ''), '<b style="color:#b3001b">' + days + '</b>',
        mails.filter(n => n.loan_id === l.loan_id).length])) +
    '<h3>คืนล่าช้าในสัปดาห์ก่อน ' + thDate_(lastMon) + ' – ' + thDate_(daysAdd_(lastMon, 6)) + ' (' + late.length + ' คำขอ)</h3>' +
    table(['คำขอ', 'ผู้ยืม', 'วันที่ยืม', 'กำหนดคืน', 'คืนจริง', 'ช้า (วัน)'],
      late.map(l => [h_(l.loan_id), h_(l.borrower_name), thDate_(l.use_date), thDate_(l.due_date),
        thDate_(l.returned_at), daysBetween_(l.due_date, l.returned_at)])) +
    '<p style="color:#666;font-size:13px">ส่งอัตโนมัติทุกวันจันทร์ 08:00 น.</p>';
  send_({ type: 'weekly', to: execs.join(','), subject: 'สรุปการยืมครุภัณฑ์เกินกำหนด ประจำสัปดาห์ ' + thDate_(t) + ' (ค้าง ' + od.length + ')', html: html });
  return od.length;
}

function daysAdd_(s, n) {
  return Utilities.formatDate(new Date(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') + n * 864e5), 'UTC', 'yyyy-MM-dd');
}

/** แจ้งผลอนุมัติ / ไม่อนุมัติถึงผู้ยืม (ปิดได้ด้วย Script property NOTIFY_DECISIONS = false) */
function decisionMail_(l, approved) {
  if (String(props_().getProperty('NOTIFY_DECISIONS')).toLowerCase() === 'false') return;
  try {
    send_({
      type: 'decision', loanId: l.loan_id, to: l.borrower_email,
      subject: (approved ? 'อนุมัติคำขอยืม ' : 'ไม่อนุมัติคำขอยืม ') + l.loan_id,
      html: '<p>เรียน ' + h_(l.borrower_name) + '</p><p>คำขอยืม <b>' + h_(l.loan_id) + '</b> (' + h_(l.course) + ' · ใช้วันที่ ' + thDate_(l.use_date) + ')' +
        (approved ? ' <b>ได้รับการอนุมัติแล้ว</b> เจ้าหน้าที่แลปจะเตรียมอุปกรณ์ตามคำขอ</p>'
          : ' <b style="color:#b3001b">ไม่ได้รับการอนุมัติ</b></p><p>เหตุผล: ' + h_(l.reject_reason) + '</p>') +
        itemListHtml_(l.loan_id),
    });
  } catch (e) {
    console.warn('ส่งอีเมลแจ้งผลไม่สำเร็จ: ' + e.message); // ไม่ให้การอนุมัติล้มเพราะอีเมล
  }
}
