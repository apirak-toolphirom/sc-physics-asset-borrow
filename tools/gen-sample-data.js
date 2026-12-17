// สร้าง apps-script/SampleData.gs จากข้อมูลตัวอย่างใน index.html (ให้ข้อมูลตัวอย่างของ mockup กับชีตตรงกัน)
// ใช้: node tools/gen-sample-data.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const a = html.indexOf('/* ---------- sample data ---------- */'), b = html.indexOf('const KEY=');
if (a < 0 || b < 0) throw new Error('ไม่พบบล็อกข้อมูลตัวอย่างใน index.html');
const code = html.slice(a, b) + '\n;out={USERS,MAIL,CATS,ROOMS,COURSES,data:seed()};';
const ctx = { dd: n => n, BY: 2569, out: null };
vm.runInNewContext(code.replace(/^const /gm, 'var '), ctx);
const { USERS, MAIL, CATS, ROOMS, COURSES, data } = ctx.out;
const RL = { teacher: 'อาจารย์ประจำวิชา', staff: 'เจ้าหน้าที่แลป', exec: 'ผู้บริหาร' };
// อีเมลตัวอย่างเปลี่ยนเป็น @example.com กันส่งอีเมลจริงถึงใครโดยบังเอิญ
const fake = m => m.split('@')[0] + '@example.com';
const mail = {};
Object.keys(MAIL).forEach(n => { mail[n] = fake(MAIL[n]); });
['staff', 'exec'].forEach(r => { mail[USERS[r].name] = fake(USERS[r].mail); });
const users = Object.keys(MAIL).map(n => ({ email: mail[n], name: n, role: RL.teacher, position: 'อาจารย์ (ตัวอย่าง)', active: 'FALSE' }))
  .concat(['staff', 'exec'].map(r => ({ email: mail[USERS[r].name], name: USERS[r].name, role: RL[r], position: USERS[r].pos + ' (ตัวอย่าง)', active: 'FALSE' })));
const SAMPLE = {
  cats: CATS, rooms: ROOMS, courses: COURSES, mail, users,
  items: data.items.map(({ hist, ...i }) => i),
  kits: data.kits,
  reqs: data.reqs, // use/ret/back = จำนวนวันจากวันนี้
  repairs: data.repairs, // d = จำนวนวันจากวันนี้
  counted: data.audit.counted, missing: data.audit.missing,
};
const out = '/**\n * SampleData.gs — ข้อมูลตัวอย่างชุดเดียวกับ mockup (สร้างอัตโนมัติจาก tools/gen-sample-data.js ห้ามแก้มือ)\n' +
  ' * วันที่ในคำขอ/งานซ่อมเป็นจำนวนวันนับจากวันที่รัน loadSampleData\n */\nconst SAMPLE = ' + JSON.stringify(SAMPLE, null, 1) + ';\n';
fs.writeFileSync(path.join(root, 'apps-script', 'SampleData.gs'), out);
console.log('เขียน apps-script/SampleData.gs แล้ว:', SAMPLE.items.length, 'items,', SAMPLE.kits.length, 'kits,', SAMPLE.reqs.length, 'reqs');
