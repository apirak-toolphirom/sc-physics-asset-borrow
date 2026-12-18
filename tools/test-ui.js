// ทดสอบหน้าเว็บโหมด LIVE กับ API จำลอง ด้วย Playwright (node tools/test-ui.js)
const { chromium } = require('playwright');
const assert = require('assert');
const { testToken } = require('./gas-emulator');
require('./dev-server');
const BASE = 'http://localhost:8787/';
const GIS = `window.google={accounts:{id:{initialize(o){this.o=o},disableAutoSelect(){},
  renderButton(el){const b=document.createElement('button');b.id='gsiStub';b.textContent='Sign in with Google';b.onclick=()=>this.o.callback({credential:window.__tok});el.appendChild(b)}}}};`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|jsdelivr/.test(m.text())) errors.push(m.text()); });
  // CDN อาจถูกบล็อกในเครื่องทดสอบ: ใช้ไฟล์จาก npm (ถ้ามี CDN_DIR)
  if (process.env.CDN_DIR) await page.route(/cdn\.jsdelivr\.net/, r => {
    const f = /jsqr/i.test(r.request().url()) ? 'jsqr/dist/jsQR.js' : 'qrcode-generator/qrcode.js';
    r.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: require('fs').readFileSync(require('path').join(process.env.CDN_DIR, f)) });
  });
  await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: GIS }));
  const toast = async re => { await page.waitForFunction(r => new RegExp(r).test(document.querySelector('#toastBox').textContent), re.source, { timeout: 5000 }); };
  const login = async (email, hd = 'ubu.ac.th') => {
    await page.evaluate(t => { window.__tok = t; }, testToken(email, hd));
    if (await page.locator('#authBtn').textContent() !== 'เข้าสู่ระบบด้วย Google') { await page.click('#authBtn'); await toast(/ออกจากระบบ/); }
    await page.click('#authBtn');
    await page.click('#gsiStub');
  };
  let n = 0; const ok = m => console.log('✓', m, ++n && '');

  await page.goto(BASE);
  await page.waitForSelector('text=ค้นหาครุภัณฑ์');
  assert.strictEqual(await page.locator('.demo').isVisible(), false);
  assert.match(await page.locator('nav').textContent(), /Google Sheets/);
  assert.strictEqual(await page.locator('#tbl tr.click').count(), 36);
  ok('ผู้เยี่ยมชม: โหลดข้อมูลจาก API แถบสลับสิทธิ์สาธิตถูกซ่อน');

  await login('x@gmail.com', '');
  await page.waitForSelector('#loginErr:not([hidden])');
  assert.match(await page.locator('#loginErr').textContent(), /ubu\.ac\.th/);
  await page.click('dialog [data-close]');
  ok('บัญชีนอก @ubu.ac.th ถูกปฏิเสธจากเซิร์ฟเวอร์');

  await login('nobody@ubu.ac.th');
  await page.waitForSelector('#loginErr:not([hidden])');
  assert.match(await page.locator('#loginErr').textContent(), /ยังไม่ได้รับสิทธิ์/);
  await page.click('dialog [data-close]');
  ok('บัญชี @ubu.ac.th ที่ไม่มีในรายชื่อ ได้ข้อความให้ติดต่อเจ้าหน้าที่');

  await login('teacher@ubu.ac.th');
  await toast(/สิทธิ์ อาจารย์ประจำวิชา/);
  assert.match(await page.locator('#who').textContent(), /อ\.ทดสอบ ระบบ/);
  await page.click('[data-go="t-kits"]');
  await page.click('[data-kit="K-T01"]');
  await page.click('#cart');
  await page.fill('#b-note', 'ทดสอบจาก UI');
  await page.click('#submitB');
  await toast(/ยื่นคำขอ R-0419/);
  await page.waitForSelector('main >> text=R-0419');
  assert.ok(await page.locator('#cart').isHidden());
  ok('อาจารย์ยื่นคำขอชุด K-T01 → บันทึกลงชีต (R-0419)');

  await login('staff@ubu.ac.th');
  await toast(/สิทธิ์ เจ้าหน้าที่แลป/);
  await page.click('[data-go="s-reqs"]');
  await page.click('[data-act="approve"][data-r="R-0419"]');
  await toast(/อนุมัติ R-0419/);
  await page.click('[data-act="reject"][data-r="R-0418"]');
  await page.click('#doReject');
  await toast(/ใส่เหตุผล/);
  await page.fill('#rejWhy', 'เซนเซอร์ส่งสอบเทียบ');
  await page.click('#doReject');
  await toast(/ไม่อนุมัติ R-0418/);
  ok('เจ้าหน้าที่แลปอนุมัติ / ไม่อนุมัติ (ต้องมีเหตุผล)');

  await page.click('[data-go="s-assets"]');
  await page.click('#addItem');
  await page.fill('#i-no', '6625-001-0099/68'); await page.fill('#i-name', 'มัลติมิเตอร์ทดสอบ');
  await page.click('#saveItem');
  await toast(/พิมพ์ฉลาก QR/);
  await page.click('#markLbl');
  await toast(/บันทึกการติดฉลาก/);
  ok('เพิ่มครุภัณฑ์ + บันทึกติดฉลาก');
  const n0 = await page.locator('#tbl tr.click').count();
  await page.click('#tbl tr[data-item="6625-001-0099/68"]'); await page.click('dialog [data-del]'); await page.click('#doDel');
  await toast(/ลบ 6625-001-0099\/68 แล้ว/);
  assert.strictEqual(await page.locator('#tbl tr.click').count(), n0 - 1);
  await page.click('#undo'); await toast(/กู้คืนแล้ว/);
  assert.strictEqual(await page.locator('#tbl tr.click').count(), n0);
  ok('ลบครุภัณฑ์ (ลบแบบซ่อน) แล้วกด "เลิกทำ" กู้คืนจากเซิร์ฟเวอร์');

  await login('teacher@ubu.ac.th');
  await page.click('[data-go="t-reqs"]');
  await page.waitForSelector('main >> text=เซนเซอร์ส่งสอบเทียบ', { state: 'attached' }).catch(() => {});
  const txt = await page.locator('main').textContent();
  assert.match(txt, /R-0419/); assert.match(txt, /อนุมัติแล้ว/);
  ok('อาจารย์เห็นผลอนุมัติของคำขอตัวเอง');

  // token หมดอายุ/ปลอม → กลับเป็นผู้เยี่ยมชม
  await page.evaluate(() => sessionStorage.setItem('physAsset.idToken', 'forged'));
  await page.reload(); await page.waitForSelector('text=ค้นหาครุภัณฑ์');
  assert.strictEqual(await page.locator('#authBtn').textContent(), 'เข้าสู่ระบบด้วย Google');
  ok('token ไม่ถูกต้องตอนเปิดหน้า → กลับเป็นผู้เยี่ยมชม');

  await page.goto(BASE + '?mock=1');
  await page.waitForSelector('text=ค้นหาครุภัณฑ์');
  assert.strictEqual(await page.locator('.demo').isVisible(), true);
  ok('?mock=1 ยังใช้โหมดตัวอย่างได้');

  await page.goto(BASE);
  await page.waitForSelector('text=ค้นหาครุภัณฑ์');
  await page.screenshot({ path: '/tmp/live-guest.png' });
  assert.deepStrictEqual(errors, []);
  ok('ไม่มี error ใน console');
  await browser.close();
  console.log(`\nผ่าน ${n} ขั้น`); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
