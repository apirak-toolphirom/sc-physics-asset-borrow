/**
 * Api.gs — คำสั่งของระบบ และกฎสิทธิ์ (ตรวจฝั่งเซิร์ฟเวอร์ทุกคำสั่ง)
 */

const API_VERSION = '1.0.0';
const ASSET_STATUS = ['ว่าง', 'ถูกยืม', 'จองแล้ว', 'ส่งซ่อม', 'รอจำหน่าย'];
const CONDITIONS = ['ดี', 'พอใช้', 'ชำรุด'];
const REPAIR_STATUS = ['แจ้งแล้ว', 'กำลังซ่อม', 'ซ่อมเสร็จ', 'ซ่อมไม่ได้ เสนอจำหน่าย'];
const ASSET_NO_RE = /^\d{4}-\d{3}-\d{4}\/\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ACTIONS = {
  snapshot: { fn: (u) => snapshot_(u) },
  createLoan: { write: true, fn: createLoan_ },
  approveLoan: { write: true, fn: approveLoan_ },
  rejectLoan: { write: true, fn: rejectLoan_ },
  handOutLoan: { write: true, fn: handOutLoan_ },
  receiveLoan: { write: true, fn: receiveLoan_ },
  saveAsset: { write: true, fn: saveAsset_ },
  deleteAsset: { write: true, fn: deleteAsset_ },
  restoreAsset: { write: true, fn: restoreAsset_ },
  markLabeled: { write: true, fn: markLabeled_ },
  reportRepair: { write: true, fn: reportRepair_ },
  setRepairStatus: { write: true, fn: setRepairStatus_ },
  countAsset: { write: true, fn: countAsset_ },
};

/* ---------------- อ่านข้อมูล ---------------- */

function snapshot_(user) {
  const role = user && user.role;
  const priv = role === 'staff' || role === 'exec';
  const groupBy = (rows, key) => rows.reduce((m, r) => ((m[r[key]] = m[r[key]] || []).push(r), m), {});

  const cats = [];
  rows_('Categories').forEach(c => { cats[num_(c.category_id)] = c.name; });
  for (let k = 0; k < cats.length; k++) if (cats[k] === undefined) cats[k] = '—';
  const rooms = {};
  rows_('Locations').forEach(l => { rooms[l.room] = l.name; });
  const courses = rows_('Courses').map(c => c.course).filter(Boolean);

  const histBy = groupBy(rows_('AssetHistory'), 'asset_no');
  const items = rows_('Assets').filter(a => a.asset_no && !bool_(a.deleted)).map(a => {
    const o = {
      no: a.asset_no, name: a.name, cat: num_(a.category_id), model: a.model || '—', year: num_(a.budget_year),
      room: a.room, cab: a.cabinet || '—', box: a.box || '—', status: a.status || 'ว่าง', cond: a.condition || 'ดี',
      lbl: bool_(a.labeled),
      hist: (histBy[a.asset_no] || []).map(h => ({ d: String(h.ts).slice(0, 10), t: h.text })),
    };
    if (priv) o.price = num_(a.price);
    return o;
  });

  const kitItems = groupBy(rows_('KitItems'), 'kit_id');
  const kits = rows_('Kits').filter(k => k.kit_id).map(k => ({
    id: k.kit_id, name: k.name, course: k.course, box: k.location, sets: num_(k.sets) || 1,
    items: (kitItems[k.kit_id] || []).map(x => x.asset_no),
  }));

  const loanItems = groupBy(rows_('LoanItems'), 'loan_id');
  const mails = groupBy(rows_('Notifications').filter(n => n.type === 'overdue'), 'loan_id');
  const reqs = rows_('Loans').filter(l => l.loan_id).map(l => {
    const full = priv || (user && String(l.borrower_email).toLowerCase() === user.email);
    const base = {
      id: l.loan_id, status: l.status, use: l.use_date, ret: l.due_date, rett: l.due_time || '16:30',
      items: (loanItems[l.loan_id] || []).map(x => x.asset_no),
      kits: String(l.kits || '').split(',').map(s => s.trim()).filter(Boolean),
    };
    if (!full) {
      // คำขอของคนอื่น: ส่งเฉพาะที่ใช้คำนวณ "ความพร้อม" ของอุปกรณ์ ไม่มีชื่อผู้ยืม
      return Object.assign(base, { by: '', mail: '', course: '', sec: '', room: '', n: 0, note: '', hidden: true });
    }
    return Object.assign(base, {
      by: l.borrower_name, mail: l.borrower_email, course: l.course, sec: l.section, room: l.room,
      n: num_(l.students), back: l.returned_at ? String(l.returned_at).slice(0, 10) : undefined,
      note: l.status === 'ไม่อนุมัติ' ? (l.reject_reason || l.note) : (l.return_summary || l.note || ''),
      mails: (mails[l.loan_id] || []).map(n => String(n.ts).slice(0, 10)),
    });
  }).filter(r => r.hidden ? ['อนุมัติแล้ว', 'กำลังยืม'].indexOf(r.status) >= 0 : true)
    .sort((a, b) => (a.id < b.id ? 1 : -1));

  let repairs = [];
  if (role) {
    repairs = rows_('Repairs').filter(r => r.repair_id)
      .filter(r => priv || String(r.reported_by_email).toLowerCase() === user.email)
      .map(r => ({ id: r.repair_id, no: r.asset_no, issue: r.issue, by: r.reported_by_name,
        d: String(r.reported_at).slice(0, 10), status: r.status, cost: num_(r.cost) }))
      .sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  const year = new Date().getFullYear() + 543;
  const audit = { year: year, counted: [], missing: [] };
  if (priv) {
    rows_('AnnualCount').filter(c => num_(c.year) === year).forEach(c => {
      (c.result === 'ไม่พบ' ? audit.missing : audit.counted).push(c.asset_no);
    });
  }

  return {
    version: API_VERSION, today: today_(),
    me: user ? { email: user.email, name: user.name, role: user.role, pos: user.pos } : null,
    cats: cats, rooms: rooms, courses: courses, items: items, kits: kits, reqs: reqs, repairs: repairs, audit: audit,
  };
}

/* ---------------- ช่วยงาน ---------------- */

function asset_(no, allowDeleted) {
  const a = find_('Assets', 'asset_no', no);
  if (!a || (!allowDeleted && bool_(a.deleted))) throw new Error('ไม่พบครุภัณฑ์เลข ' + no);
  return a;
}

function loan_(id) {
  const l = find_('Loans', 'loan_id', id);
  if (!l) throw new Error('ไม่พบคำขอ ' + id);
  return l;
}

function loanItemRows_(id) { return rows_('LoanItems').filter(x => x.loan_id === id); }

function history_(no, text, user) {
  insert_('AssetHistory', { ts: nowIso_(), asset_no: no, text: text, by_email: user ? user.email : '' });
}

function setAsset_(a, patch, user) {
  patch.updated_at = nowIso_();
  patch.updated_by = user ? user.email : 'system';
  update_('Assets', a, patch);
}

function str_(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 500); }

/* ---------------- ยืม-คืน ---------------- */

function createLoan_(user, p) {
  requireRole_(user, ['teacher']);
  const use = str_(p.use), ret = str_(p.ret), rett = str_(p.rett) || '16:30';
  if (!DATE_RE.test(use) || !DATE_RE.test(ret)) throw new Error('วันที่ไม่ถูกต้อง');
  if (!/^\d{2}:\d{2}$/.test(rett)) throw new Error('เวลาคืนไม่ถูกต้อง');
  if (use < today_()) throw new Error('วันที่ใช้ต้องไม่ย้อนหลัง');
  if (ret < use) throw new Error('กำหนดคืนต้องไม่ก่อนวันที่ใช้');
  const kits = (p.kits || []).map(k => str_(k, 40)).filter(Boolean);
  const fromKits = [];
  kits.forEach(k => {
    if (!find_('Kits', 'kit_id', k)) throw new Error('ไม่พบชุดอุปกรณ์ ' + k);
    rows_('KitItems').filter(x => x.kit_id === k).forEach(x => fromKits.push(x.asset_no));
  });
  const items = [...new Set([...(p.items || []).map(n => str_(n, 40)), ...fromKits])].filter(Boolean);
  if (!items.length) throw new Error('ยังไม่ได้เลือกอุปกรณ์');
  items.forEach(no => {
    const a = asset_(no);
    if (a.status === 'ส่งซ่อม' || a.status === 'รอจำหน่าย') throw new Error(no + ' ' + a.name + ' ' + a.status + ' ยืมไม่ได้');
  });
  const id = nextId_('Loans', 'loan_id', 'R-', 4);
  insert_('Loans', {
    loan_id: id, borrower_email: user.email, borrower_name: user.name, course: str_(p.course, 200),
    section: str_(p.sec, 100), room: str_(p.room, 40), students: num_(p.n), use_date: use, due_date: ret,
    due_time: rett, kits: kits.join(','), status: 'รออนุมัติ', note: str_(p.note, 1000), created_at: nowIso_(),
  });
  items.forEach(no => insert_('LoanItems', { loan_id: id, asset_no: no }));
  return { target: id, detail: { items: items }, msg: 'ยื่นคำขอ ' + id + ' แล้ว รอเจ้าหน้าที่แลปอนุมัติ' };
}

function approveLoan_(user, p) {
  requireRole_(user, ['staff']);
  const l = loan_(p.id);
  if (l.status !== 'รออนุมัติ') throw new Error(l.loan_id + ' สถานะ ' + l.status + ' อนุมัติไม่ได้');
  update_('Loans', l, { status: 'อนุมัติแล้ว', decided_by: user.email, decided_at: nowIso_() });
  loanItemRows_(l.loan_id).forEach(x => {
    const a = find_('Assets', 'asset_no', x.asset_no);
    if (a && a.status === 'ว่าง') setAsset_(a, { status: 'จองแล้ว' }, user);
  });
  decisionMail_(l, true);
  return { target: l.loan_id, msg: 'อนุมัติ ' + l.loan_id + ' แล้ว แจ้งผู้ยืมทางอีเมลแล้ว' };
}

function rejectLoan_(user, p) {
  requireRole_(user, ['staff']);
  const reason = str_(p.reason, 1000);
  if (!reason) throw new Error('ต้องใส่เหตุผลที่ไม่อนุมัติ เพื่อแจ้งผู้ยืม');
  const l = loan_(p.id);
  if (['รออนุมัติ', 'อนุมัติแล้ว'].indexOf(l.status) < 0) throw new Error(l.loan_id + ' สถานะ ' + l.status + ' ไม่อนุมัติไม่ได้');
  const wasApproved = l.status === 'อนุมัติแล้ว';
  update_('Loans', l, { status: 'ไม่อนุมัติ', reject_reason: reason, decided_by: user.email, decided_at: nowIso_() });
  if (wasApproved) {
    loanItemRows_(l.loan_id).forEach(x => {
      const a = find_('Assets', 'asset_no', x.asset_no);
      if (a && a.status === 'จองแล้ว') setAsset_(a, { status: 'ว่าง' }, user);
    });
  }
  decisionMail_(l, false);
  return { target: l.loan_id, detail: reason, msg: 'ไม่อนุมัติ ' + l.loan_id + ' และแจ้งเหตุผลแล้ว' };
}

function handOutLoan_(user, p) {
  requireRole_(user, ['staff']);
  const l = loan_(p.id);
  if (l.status !== 'อนุมัติแล้ว') throw new Error(l.loan_id + ' ต้องอนุมัติก่อนส่งมอบ');
  update_('Loans', l, { status: 'กำลังยืม', handed_out_at: nowIso_(), handed_out_by: user.email });
  loanItemRows_(l.loan_id).forEach(x => {
    const a = find_('Assets', 'asset_no', x.asset_no);
    if (!a) return;
    setAsset_(a, { status: 'ถูกยืม' }, user);
    history_(a.asset_no, 'ส่งมอบตามคำขอ ' + l.loan_id + ' ไป ' + l.room, user);
  });
  return { target: l.loan_id, msg: 'ส่งมอบ ' + l.loan_id + ' แล้ว' };
}

function receiveLoan_(user, p) {
  requireRole_(user, ['staff']);
  const l = loan_(p.id);
  if (l.status !== 'กำลังยืม') throw new Error(l.loan_id + ' ไม่ได้อยู่ในสถานะกำลังยืม');
  const res = {};
  (p.results || []).forEach(r => { res[r.no] = r; });
  let bad = 0;
  loanItemRows_(l.loan_id).forEach(x => {
    const a = find_('Assets', 'asset_no', x.asset_no);
    const r = res[x.asset_no] || {};
    const c = ['ดี', 'พอใช้', 'ชำรุด', 'สูญหาย'].indexOf(r.cond) >= 0 ? r.cond : (a ? a.condition : 'ดี');
    const note = str_(r.note, 500);
    update_('LoanItems', x, { return_condition: c, return_note: note });
    if (!a) return;
    if (c === 'ชำรุด' || c === 'สูญหาย') {
      bad++;
      setAsset_(a, { condition: 'ชำรุด', status: c === 'สูญหาย' ? 'รอจำหน่าย' : 'ส่งซ่อม' }, user);
      insert_('Repairs', {
        repair_id: nextId_('Repairs', 'repair_id', 'M-', 3), asset_no: a.asset_no,
        issue: (c === 'สูญหาย' ? 'สูญหายระหว่างยืม' : 'พบชำรุดเมื่อรับคืน') + (note ? ' · ' + note : '') + ' (' + l.loan_id + ')',
        reported_by_email: user.email, reported_by_name: user.name, reported_at: nowIso_(), status: 'แจ้งแล้ว', cost: 0,
      });
    } else {
      setAsset_(a, { condition: c, status: 'ว่าง' }, user);
    }
    history_(a.asset_no, 'รับคืนจาก ' + l.loan_id + ' สภาพ ' + c, user);
  });
  update_('Loans', l, {
    status: 'คืนแล้ว', returned_at: nowIso_(), received_by: user.email,
    return_summary: bad ? 'คืนพร้อมแจ้งชำรุด ' + bad + ' รายการ' : 'คืนครบ',
  });
  return { target: l.loan_id, msg: bad ? 'รับคืนแล้ว และเปิดงานซ่อม ' + bad + ' รายการ' : 'รับคืนครบ อัปเดตสถานะเป็น "ว่าง" แล้ว' };
}

/* ---------------- ทะเบียนครุภัณฑ์ (เจ้าหน้าที่แลปเท่านั้น) ---------------- */

function saveAsset_(user, p) {
  requireRole_(user, ['staff']);
  const x = p.item || {};
  const no = str_(x.no, 40);
  if (!no || !str_(x.name)) throw new Error('กรอกเลขครุภัณฑ์และชื่อ');
  if (ASSET_STATUS.indexOf(x.status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  if (CONDITIONS.indexOf(x.cond) < 0) throw new Error('สภาพไม่ถูกต้อง');
  const row = {
    name: str_(x.name, 300), category_id: num_(x.cat), model: str_(x.model, 200) || '—', budget_year: num_(x.year),
    price: num_(x.price), room: str_(x.room, 40), cabinet: str_(x.cab, 100) || '—', box: str_(x.box, 100) || '—',
    status: x.status, condition: x.cond, labeled: !!x.lbl,
  };
  const old = find_('Assets', 'asset_no', no);
  if (p.isNew) {
    if (!ASSET_NO_RE.test(no)) throw new Error('เลขครุภัณฑ์ต้องเป็นรูปแบบ 6625-001-0012/57');
    if (old && !bool_(old.deleted)) throw new Error('เลขครุภัณฑ์นี้มีในระบบแล้ว');
    if (old) throw new Error('เลข ' + no + ' เคยถูกลบไว้ ให้กู้คืนแทนการเพิ่มใหม่');
    insert_('Assets', Object.assign(row, { asset_no: no, qr_content: no, deleted: false, created_at: nowIso_(),
      updated_at: nowIso_(), updated_by: user.email }));
    history_(no, 'เพิ่มเข้าระบบโดย ' + user.name, user);
    return { target: no, msg: 'เพิ่ม ' + no + ' แล้ว' };
  }
  if (!old || bool_(old.deleted)) throw new Error('ไม่พบครุภัณฑ์เลข ' + no);
  setAsset_(old, row, user);
  history_(no, 'แก้ไขข้อมูลโดย ' + user.name, user);
  return { target: no, msg: 'บันทึกแล้ว' };
}

function deleteAsset_(user, p) {
  requireRole_(user, ['staff']);
  const a = asset_(str_(p.no, 40));
  if (a.status === 'ถูกยืม' || a.status === 'จองแล้ว') throw new Error(a.asset_no + ' ' + a.status + ' อยู่ ลบไม่ได้จนกว่าจะคืนหรือยกเลิกคำขอ');
  const why = str_(p.reason, 200) || 'ไม่ระบุ';
  setAsset_(a, { deleted: true, deleted_reason: why, deleted_at: nowIso_() }, user);
  history_(a.asset_no, 'ลบออกจากทะเบียน (' + why + ') โดย ' + user.name, user);
  return { target: a.asset_no, detail: why, msg: 'ลบ ' + a.asset_no + ' แล้ว (' + why + ')' };
}

function restoreAsset_(user, p) {
  requireRole_(user, ['staff']);
  const a = asset_(str_(p.no, 40), true);
  setAsset_(a, { deleted: false, deleted_reason: '', deleted_at: '' }, user);
  history_(a.asset_no, 'กู้คืนเข้าทะเบียนโดย ' + user.name, user);
  return { target: a.asset_no, msg: 'กู้คืนแล้ว' };
}

function markLabeled_(user, p) {
  requireRole_(user, ['staff']);
  let n = 0;
  (p.nos || []).forEach(no => {
    const a = find_('Assets', 'asset_no', no);
    if (a && !bool_(a.deleted) && !bool_(a.labeled)) {
      setAsset_(a, { labeled: true }, user);
      history_(a.asset_no, 'ติดฉลากเลขครุภัณฑ์และ QR', user);
      n++;
    }
  });
  return { target: n + ' รายการ', msg: 'บันทึกการติดฉลากแล้ว' };
}

/* ---------------- ซ่อมบำรุง ---------------- */

function reportRepair_(user, p) {
  requireRole_(user, ['teacher', 'staff']);
  const a = asset_(str_(p.no, 40));
  const issue = str_(p.issue, 1000);
  if (!issue) throw new Error('กรอกอาการที่พบ');
  const id = nextId_('Repairs', 'repair_id', 'M-', 3);
  insert_('Repairs', {
    repair_id: id, asset_no: a.asset_no, issue: issue, urgency: str_(p.urgency, 100), reported_by_email: user.email,
    reported_by_name: user.name, reported_at: nowIso_(), status: 'แจ้งแล้ว', cost: 0, updated_at: nowIso_(),
  });
  history_(a.asset_no, 'แจ้งชำรุดโดย ' + user.name, user);
  return { target: id, msg: 'ส่งแจ้งชำรุดแล้ว เจ้าหน้าที่แลปจะได้รับรายการในเมนูซ่อมบำรุง' };
}

function setRepairStatus_(user, p) {
  requireRole_(user, ['staff']);
  const r = find_('Repairs', 'repair_id', p.id);
  if (!r) throw new Error('ไม่พบงานซ่อม ' + p.id);
  if (REPAIR_STATUS.indexOf(p.status) < 0) throw new Error('สถานะงานซ่อมไม่ถูกต้อง');
  const patch = { status: p.status, updated_at: nowIso_() };
  if (p.cost !== undefined) patch.cost = num_(p.cost);
  update_('Repairs', r, patch);
  const a = find_('Assets', 'asset_no', r.asset_no);
  if (a) {
    if (p.status === 'ซ่อมเสร็จ') {
      setAsset_(a, { status: 'ว่าง', condition: 'พอใช้' }, user);
      history_(a.asset_no, 'ซ่อมเสร็จ (' + r.repair_id + ')', user);
    } else if (p.status.indexOf('ซ่อมไม่ได้') === 0) {
      setAsset_(a, { status: 'รอจำหน่าย' }, user);
    } else {
      setAsset_(a, { status: 'ส่งซ่อม' }, user);
    }
  }
  return { target: r.repair_id, detail: p.status, msg: r.repair_id + ': ' + p.status };
}

/* ---------------- ตรวจนับประจำปี ---------------- */

function countAsset_(user, p) {
  requireRole_(user, ['staff']);
  const a = asset_(str_(p.no, 40));
  const year = new Date().getFullYear() + 543;
  const old = rows_('AnnualCount').find(c => num_(c.year) === year && c.asset_no === a.asset_no);
  const row = { result: 'พบ', counted_at: nowIso_(), by_email: user.email, room: a.room, cabinet: a.cabinet };
  if (old && old.result === 'พบ') return { target: a.asset_no, msg: 'ตรวจพบ ' + a.name + ' (นับไปแล้ว)' };
  if (old) update_('AnnualCount', old, row);
  else insert_('AnnualCount', Object.assign({ year: year, asset_no: a.asset_no }, row));
  history_(a.asset_no, 'ตรวจนับประจำปี ' + year + ' พบที่ ' + a.room + ' ' + a.cabinet, user);
  return { target: a.asset_no, msg: 'ตรวจพบ ' + a.name };
}
