# คู่มือติดตั้งฐานข้อมูล Google Sheets + Apps Script

ระบบตอนนี้ใช้ **Google Sheets เป็นฐานข้อมูล** และ **Google Apps Script เป็น API** หน้าเว็บบน GitHub Pages คุยกับ API ผ่านไฟล์ `config.js` ภายหลังย้ายไป PHP + MySQL บนเซิร์ฟเวอร์มหาวิทยาลัยได้โดยเปลี่ยนแค่ `apiUrl` (ดู [API.md](API.md) และ [mysql-schema.sql](mysql-schema.sql))

ใช้เวลาประมาณ 30–45 นาที ทำครั้งเดียว ควรใช้บัญชี **@ubu.ac.th** ที่เป็นบัญชีกลางของภาควิชา (ถ้ามี) เพราะอีเมลแจ้งเตือนจะส่งในนามบัญชีนี้ และชีตเป็นของบัญชีนี้

> ถ้ายังไม่ตั้งค่า หน้าเว็บยังทำงานเป็นโหมดตัวอย่าง (mock) เหมือนเดิม และเปิด `?mock=1` ดูโหมดตัวอย่างได้เสมอ

---

## ขั้นที่ 1 สร้าง Google Sheet

1. เปิด https://sheets.new ด้วยบัญชี @ubu.ac.th
2. ตั้งชื่อไฟล์ เช่น `ฐานข้อมูลครุภัณฑ์ภาควิชาฟิสิกส์`
3. แชร์ไฟล์ให้เฉพาะเจ้าหน้าที่แลปที่ต้องดูแลข้อมูล (ทุกคนที่แก้ชีตได้ แก้ข้อมูลได้โดยตรง ระบบไม่ได้กันการแก้ในชีต)

## ขั้นที่ 2 ใส่โค้ด Apps Script

เลือกวิธีใดวิธีหนึ่ง

### วิธี ก. คัดลอกวาง (ง่ายสุด)
1. ในชีต เมนู **ส่วนขยาย (Extensions) → Apps Script**
2. ตั้งชื่อโปรเจกต์ เช่น `asset-api`
3. สร้างไฟล์สคริปต์ (ปุ่ม + → Script) ให้ครบตามโฟลเดอร์ `apps-script/` ใน repo แล้ววางเนื้อหาให้ตรงชื่อ
   `Api.gs`, `Auth.gs`, `Code.gs`, `Db.gs`, `Notify.gs`, `SampleData.gs`, `Setup.gs` (ลบโค้ดเดิมใน `Code.gs` ก่อนวาง)
4. ⚙️ **Project Settings** → ติ๊ก **Show "appsscript.json" manifest file in editor** → กลับไปที่ Editor เปิด `appsscript.json` แล้ววางเนื้อหาจาก repo
5. กด 💾 บันทึก

### วิธี ข. ใช้ clasp (สำหรับคนที่ใช้ Terminal)
```bash
npm install -g @google/clasp
clasp login                       # ล็อกอินบัญชีเดียวกับเจ้าของชีต
# เปิด https://script.google.com/home/usersettings แล้วเปิด Google Apps Script API
cd apps-script
cp .clasp.json.example .clasp.json   # ใส่ scriptId จาก Apps Script → Project Settings → IDs
clasp push                        # อัปโหลดทุกไฟล์ (ตอบ y ถ้าถามเรื่อง manifest)
```

## ขั้นที่ 3 สร้างชีตตาราง

1. ใน Apps Script เลือกฟังก์ชัน **`setupSheets`** ที่แถบด้านบน → **Run**
2. ครั้งแรก Google จะขอสิทธิ์ → **Review permissions** → เลือกบัญชี → **Allow**
   (ขอสิทธิ์ชีต, ส่งอีเมล, เรียก Google เพื่อตรวจการล็อกอิน, ตั้งเวลา)
3. กลับไปดูชีต จะมี 14 แท็บ: `Assets`, `AssetHistory`, `Categories`, `Locations`, `Courses`, `Kits`, `KitItems`, `Loans`, `LoanItems`, `Repairs`, `Users`, `AnnualCount`, `Notifications`, `AuditLog`
   - หัวคอลัมน์เป็นภาษาอังกฤษ **ห้ามเปลี่ยนชื่อ** (ชี้เมาส์ที่หัวคอลัมน์เพื่อดูคำอธิบายภาษาไทย)
   - บัญชีที่รันถูกเพิ่มในชีต `Users` เป็น **เจ้าหน้าที่แลป** คนแรกให้อัตโนมัติ
   - `Categories`, `Locations`, `Courses` ใส่ค่าเริ่มต้นจาก mockup ให้ แก้ได้ตามจริง

**(ไม่บังคับ) ข้อมูลตัวอย่าง:** รัน **`loadSampleData`** เพื่อใส่ข้อมูลชุดเดียวกับ mockup (36 รายการ) ไว้ลองระบบ ฟังก์ชันนี้ตั้ง `MAIL_TEST_TO` เป็นอีเมลของคุณให้ด้วย อีเมลทุกฉบับจึงมาหาคุณคนเดียว เมื่อจะใช้งานจริงให้ลบแถวตัวอย่างออก (เลือกแถวทั้งหมดใต้หัวคอลัมน์ → ลบแถว) และลบ `MAIL_TEST_TO`

## ขั้นที่ 4 กำหนดผู้ใช้และสิทธิ์ (ชีต `Users`)

| email | name | role | position | active |
|---|---|---|---|---|
| ชื่อ.น@ubu.ac.th | ชื่อ-สกุล | เลือก: อาจารย์ประจำวิชา / เจ้าหน้าที่แลป / ผู้บริหาร | ตำแหน่ง | TRUE |

- คนที่ล็อกอินด้วย @ubu.ac.th ได้ แต่**ไม่มีชื่อในชีตนี้** จะได้ข้อความให้ติดต่อเจ้าหน้าที่ และยังดูหน้าสาธารณะได้
- ระงับสิทธิ์ = ตั้ง `active` เป็น `FALSE`
- อีเมลเตือนเกินกำหนดส่ง **สำเนาถึงเจ้าหน้าที่แลปทุกคน** และรายงานรายสัปดาห์ส่งถึง **ผู้บริหารทุกคน** ที่ active

## ขั้นที่ 5 สร้าง OAuth Client ID (ปุ่ม "เข้าสู่ระบบด้วย Google")

1. เปิด https://console.cloud.google.com ด้วยบัญชี @ubu.ac.th → สร้างโปรเจกต์ใหม่ เช่น `physics-asset`
2. เมนู **Google Auth Platform** (หรือ APIs & Services → OAuth consent screen) → **Get started**
   - App name: `ระบบครุภัณฑ์ภาควิชาฟิสิกส์` · Support email: อีเมลของคุณ
   - **Audience: Internal** (เฉพาะบัญชีในองค์กร ubu.ac.th) → Create
3. เมนู **Clients → Create client**
   - Application type: **Web application**
   - **Authorized JavaScript origins**: `https://apirak-toolphirom.github.io`
     (ถ้าจะทดสอบบนเครื่อง เพิ่ม `http://localhost:8787`)
   - ไม่ต้องใส่ Redirect URI → Create
4. คัดลอก **Client ID** (ลงท้าย `.apps.googleusercontent.com`)

> ถ้าเลือก Internal ไม่ได้ (โปรเจกต์ไม่อยู่ใต้องค์กร ubu.ac.th) เลือก External ก็ได้ ระบบยังตรวจโดเมน @ubu.ac.th ที่ฝั่งเซิร์ฟเวอร์ทุกคำขอ

## ขั้นที่ 6 ตั้งค่าสคริปต์ (Script properties)

Apps Script → ⚙️ **Project Settings** → **Script Properties** → Add script property

| Property | ค่า | จำเป็น |
|---|---|---|
| `CLIENT_ID` | Client ID จากขั้นที่ 5 | ✔ |
| `ALLOWED_DOMAIN` | `ubu.ac.th` | ไม่ต้องใส่ (ค่าเริ่มต้น) |
| `MAIL_TEST_TO` | อีเมลของคุณ ระหว่างทดลอง (ทุกฉบับส่งมาที่นี่แทน) | ช่วงทดลอง |
| `NOTIFY_DECISIONS` | `false` ถ้าไม่ต้องการอีเมลแจ้งผลอนุมัติ/ไม่อนุมัติ | ไม่บังคับ |
| `SHEET_ID` | ID ของชีต (ใช้เฉพาะเมื่อสคริปต์ไม่ได้สร้างจากเมนูของชีต เช่นสร้างด้วย clasp แบบแยก) | ไม่บังคับ |

## ขั้นที่ 7 เผยแพร่เป็น Web App

1. **Deploy → New deployment** → ⚙️ เลือกประเภท **Web app**
2. Description: `v1` · **Execute as: Me** · **Who has access: Anyone**
3. **Deploy** → คัดลอก **Web app URL** (ลงท้าย `/exec`)

ทำไมต้อง "Anyone": หน้าสาธารณะต้องเปิดดูได้โดยไม่ล็อกอิน และเบราว์เซอร์ส่งคุกกี้ Google ข้ามโดเมนไม่ได้ ความปลอดภัยจึงอยู่ที่โค้ด: ทุกคำสั่งที่แก้ข้อมูลต้องมี Google ID token ที่ตรวจกับ Google แล้วว่าเป็น @ubu.ac.th และมีสิทธิ์ตามชีต `Users` ส่วนคนไม่ล็อกอินได้แค่ข้อมูลสาธารณะ (ไม่มีราคา ไม่มีชื่อผู้ยืม)

> ถ้าไม่มีตัวเลือก "Anyone" แปลว่าผู้ดูแล Google Workspace ของมหาวิทยาลัยปิดไว้ ต้องขอให้ฝ่ายไอทีอนุญาตการแชร์ Web App นอกโดเมน

**แก้โค้ดภายหลัง:** Deploy → **Manage deployments** → ✏️ Edit → Version: **New version** → Deploy (URL เดิม ไม่ต้องแก้ config.js)

## ขั้นที่ 8 ตั้งเวลาส่งอีเมล

รันฟังก์ชัน **`setupTriggers`** หนึ่งครั้ง จะได้ 2 งาน (ดูได้ที่เมนู ⏰ Triggers)
- `dailyOverdue` ทุกวัน 08:00–09:00 น. แจ้งผู้ยืมที่เลยกำหนดคืน (วันแรกที่เลยกำหนด แล้วเตือนซ้ำทุก 3 วันจนกว่าจะคืน) สำเนาเจ้าหน้าที่แลป
- `weeklySummary` ทุกวันจันทร์ 08:00–09:00 น. ส่งสรุปถึงผู้บริหาร: รายการค้างคืน (ผู้ยืม วันที่ยืม กำหนดคืน เกินกี่วัน แจ้งไปกี่ครั้ง) + รายการคืนล่าช้าในสัปดาห์ก่อน

ทดลองส่งทันทีได้โดยเลือก `dailyOverdue` หรือ `weeklySummary` แล้วกด Run (ตั้ง `MAIL_TEST_TO` ไว้ก่อน)
โควตาอีเมลของบัญชี Google Workspace ประมาณ 1,500 ผู้รับต่อวัน เพียงพอสำหรับภาควิชา

## ขั้นที่ 9 เชื่อมหน้าเว็บ

แก้ไฟล์ `config.js` ใน repo (แก้บน GitHub ได้เลย: เปิดไฟล์ → ✏️ → Commit)

```js
window.ASSET_CONFIG = {
  apiUrl: 'https://script.google.com/macros/s/xxxxxxxx/exec',
  googleClientId: 'xxxxxxxx.apps.googleusercontent.com',
  domain: 'ubu.ac.th',
};
```

รอ GitHub Pages อัปเดต 1–2 นาที แล้วเปิด https://apirak-toolphirom.github.io/sc-physics-asset-borrow/
- แถบ "มุมมองสาธิต" จะหายไป สิทธิ์มาจากบัญชีที่ล็อกอินจริง
- เมนูซ้ายล่างขึ้นว่า "เชื่อมต่อฐานข้อมูลของภาควิชา (Google Sheets)"

## ขั้นที่ 10 ตรวจความพร้อม

รันฟังก์ชัน **`checkSetup`** แล้วดู Execution log ทุกบรรทัดควรขึ้น ✓ จากนั้นลองตามลำดับ
1. เปิดหน้าเว็บแบบไม่ล็อกอิน → เห็นรายการครุภัณฑ์
2. ล็อกอินด้วยบัญชีอาจารย์ (ที่มีชื่อในชีต Users) → ยืมชุดอุปกรณ์ → ชีต `Loans` มีแถวใหม่
3. ล็อกอินด้วยบัญชีเจ้าหน้าที่แลป → อนุมัติ / ไม่อนุมัติ (ต้องใส่เหตุผล) → ส่งมอบ → รับคืน
4. ลองล็อกอินด้วย Gmail ส่วนตัว → ต้องถูกปฏิเสธ

---

## นำเข้าทะเบียนจริง (685 หมายเลข)

วางข้อมูลลงชีต `Assets` ได้เลย (คัดลอกจาก Excel ทีละคอลัมน์ให้ตรงหัว)

| คอลัมน์ | ใส่อะไร |
|---|---|
| `asset_no` | เลขทะเบียน เช่น `6625-001-0012/57` (ห้ามซ้ำ) |
| `name`, `model` | ชื่อ, ยี่ห้อ/รุ่น |
| `category_id` | เลขหมวดหมู่ตามชีต `Categories` (0, 1, 2, …) |
| `budget_year`, `price` | ปีงบประมาณ (พ.ศ.), ราคา |
| `room`, `cabinet`, `box` | ห้องตามชีต `Locations`, ตู้/ชั้น, กล่อง (ไม่มีใส่ `—`) |
| `status` | `ว่าง` (ค่าปกติ) |
| `condition` | `ดี` / `พอใช้` / `ชำรุด` |
| `labeled` | `FALSE` ถ้ายังไม่ติดฉลาก QR |
| `qr_content` | เท่ากับ `asset_no` (ข้อความใน QR) |
| `deleted` | `FALSE` |

ชุดอุปกรณ์: ใส่ชีต `Kits` (รหัส K-xxx) และจับคู่ครุภัณฑ์ในชีต `KitItems` หนึ่งแถวต่อหนึ่งชิ้น

## ข้อควรรู้

- **ความเร็ว:** แต่ละคำสั่งใช้เวลาประมาณ 1–3 วินาที (ข้อจำกัดของ Apps Script) เหมาะกับผู้ใช้ระดับภาควิชา
- **ประวัติ:** ทุกการแก้ไขผ่านหน้าเว็บถูกบันทึกในชีต `AuditLog` (ใคร ทำอะไร เมื่อไร) การลบครุภัณฑ์เป็นการซ่อน (`deleted = TRUE`) ไม่ได้ลบแถวจริง
- **การแก้ในชีตโดยตรง:** ทำได้ แต่ไม่ผ่านการตรวจสิทธิ์และไม่ลง AuditLog จึงควรจำกัดคนที่แก้ชีตได้
- **สำรองข้อมูล:** ไฟล์ → ประวัติเวอร์ชัน มีให้อยู่แล้ว หรือ ไฟล์ → ดาวน์โหลด .xlsx เป็นระยะ
- **ย้ายไป MySQL:** โครงสร้างตารางเดียวกันอยู่ใน [mysql-schema.sql](mysql-schema.sql) ส่งออกแต่ละชีตเป็น CSV แล้ว `LOAD DATA` ได้ จากนั้นเขียน API ภาษา PHP ตาม [API.md](API.md) แล้วเปลี่ยน `apiUrl` ใน config.js
