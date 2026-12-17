# สัญญา API ของระบบครุภัณฑ์ (ใช้ร่วมกันทั้ง Apps Script และ PHP/MySQL)

หน้าเว็บ (`index.html`) คุยกับเซิร์ฟเวอร์ผ่าน data layer ตัวเดียว (`DB` + `commit()` ใน index.html) จึงเปลี่ยนเซิร์ฟเวอร์ได้โดยแก้แค่ `apiUrl` ใน `config.js` ตราบใดที่เซิร์ฟเวอร์ใหม่ตอบตามสัญญานี้

- ตอนนี้: Google Apps Script (`apps-script/`) + Google Sheets
- อนาคต: PHP + MySQL บนเซิร์ฟเวอร์มหาวิทยาลัย (โครงตาราง [mysql-schema.sql](mysql-schema.sql))

## รูปแบบคำขอ

```
POST {apiUrl}
Content-Type: text/plain;charset=utf-8        ← ใช้ text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง CORS preflight (Apps Script ไม่รองรับ OPTIONS)
Body: {"action":"approveLoan","token":"<Google ID token>","id":"R-0419"}
```

ตอบกลับเสมอเป็น HTTP 200 + JSON

```json
{"ok": true,  "msg": "อนุมัติ R-0419 แล้ว", "data": { ...snapshot... }}
{"ok": false, "error": "ข้อความภาษาไทยสำหรับแสดงผู้ใช้", "code": "AUTH"}
```

- `code: "AUTH"` = token ไม่ถูกต้อง/หมดอายุ/ไม่ใช่ @ubu.ac.th → หน้าเว็บออกจากระบบให้อัตโนมัติ
- ทุกคำสั่งที่เขียนข้อมูล ตอบ `data` เป็น snapshot ล่าสุดของผู้ใช้คนนั้น หน้าเว็บไม่ต้องเรียกซ้ำ
- `GET {apiUrl}?action=snapshot` = snapshot ของผู้เยี่ยมชม · `?action=ping` = ตรวจว่าเซิร์ฟเวอร์ทำงาน

## การยืนยันตัวตน

1. หน้าเว็บใช้ Google Identity Services ได้ **ID token (JWT)** ของผู้ใช้
2. ส่ง token ในฟิลด์ `token` ทุกคำขอ (ไม่ส่งทาง URL)
3. เซิร์ฟเวอร์ตรวจเองทุกครั้ง:
   - `aud` = Client ID ของระบบ, `iss` = accounts.google.com, ยังไม่หมดอายุ, `email_verified`
   - `hd` = `ubu.ac.th` **และ** อีเมลลงท้าย `@ubu.ac.th`
   - หาอีเมลในตาราง `users` (active) → ได้ role: `teacher` / `staff` / `exec`
4. ไม่มี token = ผู้เยี่ยมชม

PHP: ใช้ `google/apiclient` → `$client->verifyIdToken($token)` แล้วตรวจ `hd` เหมือนกัน

## snapshot (ข้อมูลที่หน้าเว็บใช้)

```js
{
  version, today,                       // "2026-12-15"
  me: {email, name, role, pos} | null,  // role = null ถ้าล็อกอินได้แต่ไม่มีสิทธิ์
  cats: ["เครื่องมือวัดไฟฟ้า", ...],      // index = category_id
  rooms: {"PHY101": "ห้องปฏิบัติการฟิสิกส์ 1", ...},
  courses: ["ปฏิบัติการฟิสิกส์ 1", ...],
  items: [{no, name, cat, model, year, price*, room, cab, box, status, cond, lbl, hist:[{d, t}]}],
  kits:  [{id, name, course, box, sets, items:[asset_no]}],
  reqs:  [{id, by, mail, course, sec, room, n, use, ret, rett, back, items, kits, status, note, mails:[วันที่ส่งอีเมลเตือน]}],
  repairs: [{id, no, issue, by, d, status, cost}],
  audit: {year, counted:[asset_no], missing:[asset_no]}
}
```

ข้อมูลที่แต่ละสิทธิ์ได้รับ (กรองที่เซิร์ฟเวอร์ ไม่ใช่ซ่อนที่หน้าเว็บ)

| ข้อมูล | ผู้เยี่ยมชม | อาจารย์ | เจ้าหน้าที่แลป / ผู้บริหาร |
|---|---|---|---|
| ครุภัณฑ์ ชุดอุปกรณ์ ตำแหน่ง | ✔ | ✔ | ✔ |
| ราคา (`price`) | — | — | ✔ |
| คำขอยืม | เฉพาะที่กำลังจอง/ยืม ไม่มีชื่อผู้ยืม | ของตัวเองครบ + ของคนอื่นแบบไม่มีชื่อ | ทั้งหมด |
| งานซ่อม | — | ที่ตัวเองแจ้ง | ทั้งหมด |
| ผลตรวจนับ | — | — | ✔ |

## คำสั่ง (action)

| action | ข้อมูลที่ส่ง | สิทธิ์ | กฎที่ตรวจ |
|---|---|---|---|
| `snapshot` | – | ทุกคน | – |
| `createLoan` | `course, sec, room, n, use, ret, rett, items[], kits[], note` | อาจารย์ | วันที่ใช้ไม่ย้อนหลัง, กำหนดคืน ≥ วันที่ใช้, ของต้องมีในทะเบียน และไม่ส่งซ่อม/รอจำหน่าย, รวมของในชุดให้เอง |
| `approveLoan` | `id` | เจ้าหน้าที่แลป | ต้องสถานะรออนุมัติ → ครุภัณฑ์ที่ว่างเป็น "จองแล้ว" + อีเมลแจ้งผู้ยืม |
| `rejectLoan` | `id, reason` | เจ้าหน้าที่แลป | **ต้องมีเหตุผล** → ผู้ยืมเห็นเหตุผล + อีเมลแจ้ง |
| `handOutLoan` | `id` | เจ้าหน้าที่แลป | ต้องอนุมัติแล้ว → ครุภัณฑ์ "ถูกยืม" |
| `receiveLoan` | `id, results:[{no, cond, note}]` | เจ้าหน้าที่แลป | cond ชำรุด/สูญหาย → เปิดงานซ่อมอัตโนมัติ, บันทึกวันคืนจริง |
| `saveAsset` | `item:{no,name,cat,model,year,price,room,cab,box,status,cond,lbl}, isNew` | เจ้าหน้าที่แลป | เลขรูปแบบ `0000-000-0000/00`, ห้ามซ้ำ, QR = เลขทะเบียน |
| `deleteAsset` | `no, reason` | เจ้าหน้าที่แลป | ห้ามลบของที่ถูกยืม/จอง, ลบแบบซ่อน |
| `restoreAsset` | `no` | เจ้าหน้าที่แลป | – |
| `markLabeled` | `nos[]` | เจ้าหน้าที่แลป | – |
| `reportRepair` | `no, issue, urgency` | อาจารย์, เจ้าหน้าที่แลป | – |
| `setRepairStatus` | `id, status, cost?` | เจ้าหน้าที่แลป | ซ่อมเสร็จ → ครุภัณฑ์ว่าง, ซ่อมไม่ได้ → รอจำหน่าย |
| `countAsset` | `no` | เจ้าหน้าที่แลป | บันทึกพบในปีปัจจุบัน (พ.ศ.) |

ผู้บริหารดูได้ทุกอย่าง แต่แก้ไขไม่ได้ ทุกคำสั่งที่เขียนข้อมูลบันทึกลง `AuditLog` / `audit_log`

## งานตั้งเวลา

| งาน | เวลา | Apps Script | PHP/MySQL |
|---|---|---|---|
| แจ้งผู้ยืมเกินกำหนด (วันแรก แล้วทุก 3 วัน, cc เจ้าหน้าที่แลป) | ทุกวัน 08:00 | `dailyOverdue` (time trigger) | cron `0 8 * * *` |
| สรุปรายสัปดาห์ถึงผู้บริหาร | จันทร์ 08:00 | `weeklySummary` | cron `0 8 * * 1` |

ทั้งสองแบบใช้ตาราง `notifications` เพื่อไม่ให้ส่งซ้ำ: ส่งฉบับใหม่เมื่อยังไม่เคยส่ง หรือฉบับล่าสุดผ่านมาแล้ว ≥ 3 วัน

## LINE OA webhook

LINE ส่ง webhook มาที่ URL เดียวกับ API โดยต่อท้าย `?line=<LINE_WEBHOOK_KEY>` (ดู `apps-script/Line.gs` และ [SETUP-LINE-OA.md](SETUP-LINE-OA.md))
ตอนย้ายไป PHP ให้แยกเป็น `line-webhook.php` และ **ตรวจ `X-Line-Signature` (HMAC-SHA256 ด้วย Channel secret)** ซึ่ง Apps Script ทำไม่ได้เพราะอ่าน header ไม่ได้
กฎสิทธิ์ต้องเหมือนเดิม: ผู้ใช้ไม่ผูกบัญชีและทุกข้อความในกลุ่มได้ข้อมูลระดับผู้เยี่ยมชม, ผูกบัญชีด้วยรหัส 6 หลักทางอีเมล, ตอบด้วย reply token เท่านั้น

## ทดสอบบนเครื่อง

```bash
node tools/test-api.js                 # ทดสอบกฎทั้งหมดของ API ด้วยตัวจำลอง Apps Script
node tools/test-line.js                # ทดสอบแชตบอต LINE OA (คำถาม สิทธิ์ การผูกบัญชี)
node tools/dev-server.js               # เปิด http://localhost:8787 (หน้าเว็บ + API จำลอง)
node tools/test-ui.js                  # ทดสอบหน้าเว็บโหมดใช้งานจริงด้วย Playwright
node tools/gen-sample-data.js          # สร้าง apps-script/SampleData.gs ใหม่จากข้อมูลตัวอย่างใน index.html
```
