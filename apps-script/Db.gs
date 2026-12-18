/**
 * Db.gs — โครงสร้างชีตและฟังก์ชันอ่าน/เขียนตาราง
 *
 * แต่ละชีตคือหนึ่งตาราง แถวที่ 1 เป็นชื่อคอลัมน์ (ภาษาอังกฤษ ห้ามแก้ชื่อ)
 * สลับลำดับคอลัมน์ได้ เพราะโค้ดอ่านตามชื่อหัวคอลัมน์
 * โครงสร้างเดียวกันนี้ใช้กับ MySQL ในอนาคต ดู docs/mysql-schema.sql
 */

const TZ = 'Asia/Bangkok';

/** ชื่อชีต → [คอลัมน์, ...]  (คอลัมน์แรกคือคีย์) */
const TABLES = {
  Assets: ['asset_no', 'name', 'category_id', 'model', 'budget_year', 'price', 'room', 'cabinet', 'box',
    'status', 'condition', 'labeled', 'qr_content', 'deleted', 'deleted_reason', 'deleted_at',
    'created_at', 'updated_at', 'updated_by'],
  AssetHistory: ['ts', 'asset_no', 'text', 'by_email'],
  Categories: ['category_id', 'name'],
  Locations: ['room', 'name', 'building'],
  Courses: ['course'],
  Kits: ['kit_id', 'name', 'course', 'location', 'sets', 'qr_content'],
  KitItems: ['kit_id', 'asset_no'],
  Loans: ['loan_id', 'borrower_email', 'borrower_name', 'course', 'section', 'room', 'students',
    'use_date', 'due_date', 'due_time', 'kits', 'status', 'note', 'reject_reason', 'return_summary',
    'created_at', 'decided_by', 'decided_at', 'handed_out_at', 'handed_out_by', 'returned_at', 'received_by'],
  LoanItems: ['loan_id', 'asset_no', 'return_condition', 'return_note'],
  Repairs: ['repair_id', 'asset_no', 'issue', 'urgency', 'reported_by_email', 'reported_by_name', 'reported_at',
    'status', 'cost', 'updated_at'],
  Users: ['email', 'name', 'role', 'position', 'active'],
  AnnualCount: ['year', 'asset_no', 'result', 'counted_at', 'by_email', 'room', 'cabinet'],
  Notifications: ['ts', 'type', 'loan_id', 'to', 'cc', 'days_overdue', 'subject'],
  AuditLog: ['ts', 'email', 'role', 'action', 'target', 'detail'],
  LineLinks: ['line_user_id', 'email', 'linked_at', 'unlinked_at'],
};

/** คำอธิบายภาษาไทยที่แสดงเป็นโน้ตบนหัวคอลัมน์ */
const COLUMN_NOTES = {
  asset_no: 'เลขทะเบียนครุภัณฑ์ (คีย์หลัก) รูปแบบ 6625-001-0012/57',
  qr_content: 'ข้อความใน QR = เลขทะเบียนครุภัณฑ์ (หรือรหัสกล่อง K-xxx)',
  category_id: 'เลขหมวดหมู่ ตรงกับชีต Categories',
  status: 'ว่าง / ถูกยืม / จองแล้ว / ส่งซ่อม / รอจำหน่าย (ระบบปรับให้เองเมื่อยืม-คืน)',
  condition: 'ดี / พอใช้ / ชำรุด',
  labeled: 'TRUE = ติดฉลาก QR บนอุปกรณ์แล้ว',
  deleted: 'TRUE = ลบแล้ว (ลบแบบซ่อน เก็บประวัติไว้)',
  role: 'อาจารย์ประจำวิชา / เจ้าหน้าที่แลป / ผู้บริหาร',
  active: 'TRUE = ใช้งาน, FALSE = ระงับสิทธิ์',
  use_date: 'วันที่ใช้ (yyyy-MM-dd)',
  due_date: 'กำหนดคืน (yyyy-MM-dd)',
  due_time: 'เวลาคืน (HH:mm)',
  kits: 'รหัสชุดอุปกรณ์ คั่นด้วยจุลภาค',
  result: 'พบ / ไม่พบ',
  line_user_id: 'รหัสผู้ใช้ LINE (Uxxxx) ที่ผูกกับอีเมล ระบบเขียนเองเมื่อยืนยันรหัสจากอีเมล',
  unlinked_at: 'ว่าง = ผูกอยู่, มีวันที่ = ยกเลิกแล้ว',
  type: 'overdue = แจ้งผู้ยืมเกินกำหนด, weekly = สรุปรายสัปดาห์, decision = แจ้งผลอนุมัติ, line_link = รหัสผูก LINE',
};

const ROLE_KEYS = { 'อาจารย์ประจำวิชา': 'teacher', 'เจ้าหน้าที่แลป': 'staff', 'ผู้บริหาร': 'exec',
  teacher: 'teacher', staff: 'staff', exec: 'exec' };
const ROLE_TH = { teacher: 'อาจารย์ประจำวิชา', staff: 'เจ้าหน้าที่แลป', exec: 'ผู้บริหาร' };

function props_() { return PropertiesService.getScriptProperties(); }

function ss_() {
  if (ss_.cache) return ss_.cache;
  const id = props_().getProperty('SHEET_ID');
  ss_.cache = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss_.cache) throw new Error('ไม่พบสเปรดชีต: ตั้ง Script property SHEET_ID หรือสร้างสคริปต์จากเมนูส่วนขยายของชีต');
  return ss_.cache;
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต ' + name + ' ให้รันฟังก์ชัน setupSheets ก่อน');
  return sh;
}

function nowIso_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }

/** แปลงค่าจากเซลล์ให้เป็นข้อความ/ตัวเลขที่ใช้ต่อได้ (กันชีตแปลงวันที่เอง) */
function norm_(v) {
  if (v instanceof Date) {
    if (v.getFullYear() < 1901) return Utilities.formatDate(v, TZ, 'HH:mm');
    const t = Utilities.formatDate(v, TZ, 'HH:mm:ss');
    return Utilities.formatDate(v, TZ, t === '00:00:00' ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss");
  }
  if (typeof v === 'string') return v.trim();
  return v;
}

function bool_(v) { return v === true || String(v).toUpperCase() === 'TRUE' || v === 1 || v === '1'; }
function num_(v) { const n = Number(String(v).replace(/,/g, '')); return isFinite(n) ? n : 0; }

/** อ่านทั้งตารางเป็น array ของ object (มี _row = เลขแถวในชีต) — แคชต่อหนึ่งคำขอ */
function rows_(name) {
  rows_.cache = rows_.cache || {};
  if (rows_.cache[name]) return rows_.cache[name];
  const sh = sheet_(name);
  const lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 1 || lc < 1) return (rows_.cache[name] = []);
  const vals = sh.getRange(1, 1, lr, lc).getValues();
  const head = vals[0].map(h => String(h).trim());
  const out = [];
  for (let r = 1; r < vals.length; r++) {
    const o = { _row: r + 1 };
    let any = false;
    head.forEach((h, k) => { if (h) { o[h] = norm_(vals[r][k]); if (o[h] !== '' && o[h] !== null) any = true; } });
    if (any) out.push(o);
  }
  return (rows_.cache[name] = out);
}

function head_(name) {
  const sh = sheet_(name);
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
}

function clearCache_() { rows_.cache = {}; }

/**
 * กันสูตร (formula injection): ข้อความที่ขึ้นต้นด้วย = + - @ ชีตจะตีความเป็นสูตร
 * ใส่ ' นำหน้าให้ชีตเก็บเป็นข้อความธรรมดา (เครื่องหมาย ' ไม่แสดงในเซลล์และไม่ติดมาตอนอ่านค่า)
 */
function cell_(v) {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function insert_(name, obj) {
  const sh = sheet_(name);
  const head = head_(name);
  sh.appendRow(head.map(h => cell_(obj[h])));
  delete (rows_.cache || {})[name];
}

/** แก้ไขแถว (obj ต้องมี _row) เฉพาะคอลัมน์ที่ส่งมา */
function update_(name, row, patch) {
  const sh = sheet_(name);
  const head = head_(name);
  const range = sh.getRange(row._row, 1, 1, head.length);
  const cur = range.getValues()[0];
  head.forEach((h, k) => { if (h in patch) cur[k] = patch[h]; });
  range.setValues([cur.map(cell_)]);
  Object.assign(row, patch);
}

function find_(name, key, value) {
  return rows_(name).find(r => String(r[key]) === String(value));
}

/** เลขที่ถัดไป เช่น R-0419, M-076 */
function nextId_(name, key, prefix, pad) {
  let max = 0;
  rows_(name).forEach(r => {
    const m = String(r[key]).match(/(\d+)$/);
    if (m) max = Math.max(max, +m[1]);
  });
  return prefix + String(max + 1).padStart(pad, '0');
}
