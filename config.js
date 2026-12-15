// ตั้งค่าการเชื่อมต่อฐานข้อมูลของหน้าเว็บ
// - apiUrl ว่าง  = โหมดตัวอย่าง (mock) ข้อมูลอยู่ในเบราว์เซอร์ ใช้สาธิตได้ทันที
// - apiUrl มีค่า = ใช้ฐานข้อมูลจริง (ตอนนี้ Google Apps Script + Google Sheets, ภายหลัง PHP + MySQL ที่ใช้สัญญา API เดียวกัน)
// เปิดหน้าเว็บด้วย ?mock=1 เพื่อดูโหมดตัวอย่างได้เสมอ แม้ตั้ง apiUrl แล้ว
// ดูวิธีตั้งค่าใน docs/SETUP-GOOGLE-SHEETS.md
window.ASSET_CONFIG = {
  apiUrl: '',          // URL ของ Web App ที่ลงท้ายด้วย /exec
  googleClientId: '',  // OAuth Client ID ที่ลงท้ายด้วย .apps.googleusercontent.com
  domain: 'ubu.ac.th', // โดเมนอีเมลที่อนุญาต (เซิร์ฟเวอร์ตรวจซ้ำเสมอ)
};
