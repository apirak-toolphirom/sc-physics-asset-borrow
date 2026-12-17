-- ระบบบริหารจัดการครุภัณฑ์ ภาควิชาฟิสิกส์ — โครงสร้าง MySQL สำหรับย้ายจาก Google Sheets (แผนอนาคต)
-- ตารางตรงกับชีตใน apps-script/Db.gs ทีละตาราง (ชื่อคอลัมน์เดียวกัน) ส่งออกชีตเป็น CSV แล้ว LOAD DATA ได้
-- MySQL 8.0+ / MariaDB 10.5+ · utf8mb4

SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS physics_asset CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE physics_asset;

CREATE TABLE categories (
  category_id  SMALLINT UNSIGNED PRIMARY KEY,
  name         VARCHAR(150) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE locations (
  room         VARCHAR(20) PRIMARY KEY,               -- PHY101
  name         VARCHAR(150) NOT NULL,
  building     VARCHAR(150) NOT NULL DEFAULT 'อาคารฟิสิกส์'
) ENGINE=InnoDB;

CREATE TABLE courses (
  course       VARCHAR(200) PRIMARY KEY
) ENGINE=InnoDB;

CREATE TABLE users (
  email        VARCHAR(190) PRIMARY KEY,              -- ต้องลงท้าย @ubu.ac.th
  name         VARCHAR(200) NOT NULL,
  role         ENUM('teacher','staff','exec') NOT NULL, -- อาจารย์ประจำวิชา / เจ้าหน้าที่แลป / ผู้บริหาร
  position     VARCHAR(200) NULL,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT chk_users_domain CHECK (email LIKE '%@ubu.ac.th')
) ENGINE=InnoDB;

CREATE TABLE assets (
  asset_no       VARCHAR(20) PRIMARY KEY,             -- 6625-001-0012/57
  name           VARCHAR(300) NOT NULL,
  category_id    SMALLINT UNSIGNED NOT NULL,
  model          VARCHAR(200) NOT NULL DEFAULT '—',
  budget_year    SMALLINT UNSIGNED NULL,              -- พ.ศ.
  price          DECIMAL(12,2) NOT NULL DEFAULT 0,
  room           VARCHAR(20) NULL,
  cabinet        VARCHAR(100) NOT NULL DEFAULT '—',
  box            VARCHAR(100) NOT NULL DEFAULT '—',
  status         ENUM('ว่าง','ถูกยืม','จองแล้ว','ส่งซ่อม','รอจำหน่าย') NOT NULL DEFAULT 'ว่าง',
  `condition`    ENUM('ดี','พอใช้','ชำรุด') NOT NULL DEFAULT 'ดี',
  labeled        BOOLEAN NOT NULL DEFAULT FALSE,
  qr_content     VARCHAR(40) GENERATED ALWAYS AS (asset_no) STORED,  -- ข้อความใน QR = เลขทะเบียน
  deleted        BOOLEAN NOT NULL DEFAULT FALSE,      -- ลบแบบซ่อน
  deleted_reason VARCHAR(200) NULL,
  deleted_at     DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by     VARCHAR(190) NULL,
  CONSTRAINT chk_asset_no CHECK (asset_no REGEXP '^[0-9]{4}-[0-9]{3}-[0-9]{4}/[0-9]{2}$'),
  FOREIGN KEY (category_id) REFERENCES categories(category_id),
  FOREIGN KEY (room) REFERENCES locations(room),
  KEY idx_assets_room (room, cabinet),
  KEY idx_assets_status (status, deleted)
) ENGINE=InnoDB;

CREATE TABLE asset_history (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ts         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  asset_no   VARCHAR(20) NOT NULL,
  text       VARCHAR(500) NOT NULL,
  by_email   VARCHAR(190) NULL,
  FOREIGN KEY (asset_no) REFERENCES assets(asset_no),
  KEY idx_hist_asset (asset_no, ts)
) ENGINE=InnoDB;

CREATE TABLE kits (
  kit_id     VARCHAR(20) PRIMARY KEY,                 -- K-M01 (ข้อความใน QR ของกล่อง)
  name       VARCHAR(300) NOT NULL,
  course     VARCHAR(200) NULL,
  location   VARCHAR(200) NULL,
  sets       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  qr_content VARCHAR(40) GENERATED ALWAYS AS (kit_id) STORED,
  FOREIGN KEY (course) REFERENCES courses(course) ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE kit_items (
  kit_id     VARCHAR(20) NOT NULL,
  asset_no   VARCHAR(20) NOT NULL,
  PRIMARY KEY (kit_id, asset_no),
  FOREIGN KEY (kit_id) REFERENCES kits(kit_id) ON DELETE CASCADE,
  FOREIGN KEY (asset_no) REFERENCES assets(asset_no)
) ENGINE=InnoDB;

CREATE TABLE loans (
  loan_id        VARCHAR(20) PRIMARY KEY,             -- R-0419
  borrower_email VARCHAR(190) NOT NULL,
  borrower_name  VARCHAR(200) NOT NULL,
  course         VARCHAR(200) NULL,
  section        VARCHAR(100) NULL,
  room           VARCHAR(20) NULL,
  students       SMALLINT UNSIGNED NULL,
  use_date       DATE NOT NULL,                       -- วันที่ยืม/ใช้
  due_date       DATE NOT NULL,                       -- กำหนดคืน (วันที่)
  due_time       TIME NOT NULL DEFAULT '16:30:00',    -- กำหนดคืน (เวลา)
  kits           VARCHAR(300) NULL,                   -- รหัสชุด คั่นด้วยจุลภาค (หรือแยกตาราง loan_kits)
  status         ENUM('รออนุมัติ','อนุมัติแล้ว','กำลังยืม','คืนแล้ว','ไม่อนุมัติ') NOT NULL DEFAULT 'รออนุมัติ',
  note           VARCHAR(1000) NULL,
  reject_reason  VARCHAR(1000) NULL,                  -- บังคับเมื่อ status = ไม่อนุมัติ
  return_summary VARCHAR(300) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_by     VARCHAR(190) NULL,
  decided_at     DATETIME NULL,
  handed_out_at  DATETIME NULL,
  handed_out_by  VARCHAR(190) NULL,
  returned_at    DATETIME NULL,
  received_by    VARCHAR(190) NULL,
  CONSTRAINT chk_due CHECK (due_date >= use_date),
  CONSTRAINT chk_reject_reason CHECK (status <> 'ไม่อนุมัติ' OR CHAR_LENGTH(TRIM(reject_reason)) > 0),
  FOREIGN KEY (borrower_email) REFERENCES users(email),
  KEY idx_loans_overdue (status, due_date),
  KEY idx_loans_borrower (borrower_email)
) ENGINE=InnoDB;

CREATE TABLE loan_items (
  loan_id          VARCHAR(20) NOT NULL,
  asset_no         VARCHAR(20) NOT NULL,
  return_condition ENUM('ดี','พอใช้','ชำรุด','สูญหาย') NULL,
  return_note      VARCHAR(500) NULL,
  PRIMARY KEY (loan_id, asset_no),
  FOREIGN KEY (loan_id) REFERENCES loans(loan_id) ON DELETE CASCADE,
  FOREIGN KEY (asset_no) REFERENCES assets(asset_no)
) ENGINE=InnoDB;

CREATE TABLE repairs (
  repair_id         VARCHAR(20) PRIMARY KEY,          -- M-076
  asset_no          VARCHAR(20) NOT NULL,
  issue             VARCHAR(1000) NOT NULL,
  urgency           VARCHAR(100) NULL,
  reported_by_email VARCHAR(190) NULL,
  reported_by_name  VARCHAR(200) NULL,
  reported_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status            ENUM('แจ้งแล้ว','กำลังซ่อม','ซ่อมเสร็จ','ซ่อมไม่ได้ เสนอจำหน่าย') NOT NULL DEFAULT 'แจ้งแล้ว',
  cost              DECIMAL(12,2) NOT NULL DEFAULT 0,
  updated_at        DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (asset_no) REFERENCES assets(asset_no),
  KEY idx_repairs_status (status)
) ENGINE=InnoDB;

CREATE TABLE annual_count (
  year       SMALLINT UNSIGNED NOT NULL,              -- พ.ศ.
  asset_no   VARCHAR(20) NOT NULL,
  result     ENUM('พบ','ไม่พบ') NOT NULL,
  counted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  by_email   VARCHAR(190) NULL,
  room       VARCHAR(20) NULL,
  cabinet    VARCHAR(100) NULL,
  PRIMARY KEY (year, asset_no),
  FOREIGN KEY (asset_no) REFERENCES assets(asset_no)
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ts           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  type         ENUM('overdue','weekly','decision') NOT NULL,
  loan_id      VARCHAR(20) NULL,
  `to`         VARCHAR(1000) NOT NULL,
  cc           VARCHAR(1000) NULL,
  days_overdue SMALLINT NULL,
  subject      VARCHAR(300) NOT NULL,
  KEY idx_notif_loan (loan_id, type, ts)
) ENGINE=InnoDB;

CREATE TABLE audit_log (
  id       BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ts       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  email    VARCHAR(190) NULL,
  role     VARCHAR(20) NULL,
  action   VARCHAR(50) NOT NULL,
  target   VARCHAR(100) NULL,
  detail   TEXT NULL,
  KEY idx_audit_ts (ts),
  KEY idx_audit_target (target)
) ENGINE=InnoDB;

-- บัญชี LINE ที่ผูกกับอีเมล @ubu.ac.th (แชตบอต LINE OA ดู docs/SETUP-LINE-OA.md)
CREATE TABLE line_links (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  line_user_id VARCHAR(64) NOT NULL,
  email        VARCHAR(190) NOT NULL,
  linked_at    DATETIME NOT NULL,
  unlinked_at  DATETIME NULL,
  KEY idx_line_user (line_user_id),
  KEY idx_line_email (email)
) ENGINE=InnoDB;

-- รายการที่ต้องส่งอีเมลเตือนวันนี้ (ใช้ใน cron 08:00 แทน dailyOverdue)
CREATE OR REPLACE VIEW v_overdue_to_notify AS
SELECT l.*, DATEDIFF(CURDATE(), l.due_date) AS days_overdue,
       (SELECT MAX(n.ts) FROM notifications n WHERE n.loan_id = l.loan_id AND n.type = 'overdue') AS last_sent,
       (SELECT COUNT(*) FROM notifications n WHERE n.loan_id = l.loan_id AND n.type = 'overdue') AS times_sent
FROM loans l
WHERE l.status = 'กำลังยืม' AND l.due_date < CURDATE()
HAVING last_sent IS NULL OR DATEDIFF(CURDATE(), DATE(last_sent)) >= 3;
