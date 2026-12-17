# Pixel Office — คู่มือสำหรับ Claude Code

เว็บแอปมือถือ (แนวตั้ง) ออฟฟิศพิกเซล 2.5D มีพนักงาน AI 5 คน · แถบล่าง 4 ปุ่ม + ลิ้นชัก ☰:
- **กฐิน** (เลขา) นัดหมาย/เดดไลน์ → Google Calendar
- **มะยม** (ฝ่ายเอกสาร) สำรอง/นำเข้า Excel (.xlsx)
- **เป็นสุข** (ฝ่ายแจ้งเตือน) สรุปงาน + นัด "☀️ สรุปงานวันนี้" ทุกเช้าใน Google Calendar
- **บังเอิญ** (ฝ่ายรายงาน) เช็กอิน PT/คลาส/BF-BS/ยอดขาย → ฟอร์ม Fluke → db `reports/<YYYY-MM-DD>` → หักชั่วโมงเมมเบอร์ + ลงปฏิทิน · แตะชื่อ = การ์ดเมมเบอร์ 2 หน้า (`personSheet`: ① โปรไฟล์+รูป ② แพ็กเกจ/➕เพิ่มแพ็กเกจ/Book/Train Yes-No) · รูปเก็บใน assets (`c.photo` = asset id) · 🏋️ เทรนแล้ว = หักทันที (`row.charged`, ส่งรายงานไม่หักซ้ำ, ↩️ คืนได้) · เมมเบอร์มี code/note/pkgs ใน `office/members`
- **ออมสิน** (ฝ่ายบัญชี) `js/money.js` ถามรายจ่ายทุกครั้งที่เปิดแอป (จนจด/ไม่ได้ใช้/ข้าม) · db `money/<YYYY-MM>` + `office/money` (งบ, รายจ่ายประจำ)
  · 📈 เป้า (`js/progress.js`, แทน Fluke Tracker เดิม): MTD = `office/months[m].offset` + ผลรวมรายงานของเดือน · เป้า/BG ต่อเดือนใน `office/goals` · อัตรารายได้ใน `office/rates`

## ทำงานเอง
- ในแอป: เดินเล่นเอง (idle) · กฐินเช็กนัดชน/นอกกะ (`checkConflicts`) · มะยมสำเนา db ทุก 7 วัน → `backups/<date>` (เก็บ 8) · บังเอิญโหลด `drafts/<date>`
- เบื้องหลัง: scheduled tasks (สรุปเช้า, เตือนก่อนเลิก+เตรียม drafts, ออมสินค่ำ, สรุปสัปดาห์) เขียน/อ่าน db ผ่าน ArtifactData

## ⚠️ ฐานข้อมูล
- เอกสารที่สร้างจากฝั่ง Claude (ArtifactData) แอปเขียนทับไม่ได้ (write ค้าง) → แอปใช้เอกสารที่สร้างเองเสมอ: `office/members` ← `office/clients`, `office/goals` ← `office/months`, `office/rates` ← `office/pay` (`DBX.migrate` คัดลอกครั้งแรก) · ทุกการเขียนผ่าน `DBX.write` (timeout 10 วิ) · **อย่าสร้างเอกสารใหม่ให้แอปจากฝั่ง Claude** ถ้าจำเป็นให้เขียนลงเอกสารที่แอปสร้างแล้ว

## 2 โหมด (ผู้ใช้เลือกใช้ GitHub Pages เป็นหลักตั้งแต่ v1.0)
- **GitHub Pages (ตัวหลัก):** localStorage คีย์ `po_*` · ย้าย/สำรองด้วย ☰ → ตั้งค่า → 🧹 ข้อมูล → 📦 สำรอง/นำเข้า (.json) · ไฟล์ข้อมูลผู้ใช้ห้ามเข้า repo
- **claude.ai artifact (สำรอง):** `python3 tools/build_artifact.py` → `dist/office-artifact.html` → publish · ใช้ db (`office/state`, `office/members`, `office/goals`, `office/rates`, `office/money`, `money/*`, `reports/*`) + Google Calendar ผ่าน connector (`mcp`) + `downloads` + `assets` (รูปเมมเบอร์)

## กฎ
1. ตอบภาษาไทย สั้น ตรง อ่านบนมือถือ · งานภาพส่งภาพให้ดูก่อน
2. โหมด **ทำเองแล้วแจ้งทีหลัง** (`settings.auto`, ค่าเริ่มต้นเปิดตามที่ผู้ใช้เลือก): บันทึก/ลงปฏิทิน/หักชั่วโมงไม่ถามก่อน แต่ต้องแจ้งรายการที่ทำ · การลบ/กู้คืน/ล้าง ยังต้องถามเสมอ
3. ข้อมูลอยู่ในเครื่องผู้ใช้ (localStorage `po_v1`) · ไม่มีเซิร์ฟเวอร์ · token Google อยู่ในหน่วยความจำเท่านั้น
4. ห้ามใส่ Client ID / อีเมล / ข้อมูลส่วนตัวของผู้ใช้ลงในไฟล์ใน repo · **ชื่อลูกค้า แพ็กเกจ ราคา เป้า อัตรารายได้ อยู่ใน db เท่านั้น** (repo เป็น public)
5. ภาพทั้งหมดเป็นพิกเซลที่วาดเองด้วยโค้ด (`js/iso.js`) ภาพจากที่อื่นใช้เป็นแนวทางเท่านั้น
6. ออกเวอร์ชันใหม่ → อัป `VERSION` ใน `sw.js`

## โครงสร้าง (ไม่มีขั้น build)
```
index.html  css/style.css  manifest.webmanifest  sw.js  icons/
js/iso.js    ฉากไอโซเมตริก: rasterizer, เฟอร์นิเจอร์, ตัวละคร, STAFF/DESKS/HOT
js/thai.js   วันที่ไทย + parse("พรุ่งนี้ บ่าย 2 ประชุม")
js/store.js  ข้อมูลในเครื่อง
js/gcal.js   Google Identity Services + Calendar REST
js/platform.js  ตรวจโหมด (claude.use)
js/gcal-mcp.js Google Calendar ผ่าน connector ของ claude.ai
js/dbx.js      DBX.write (timeout) · DBX.migrate
js/ui.js       หน้าจอเดียว: UI.list (แบ่งหน้าอัตโนมัติ) · UI.tabs · UI.fit
js/progress.js บังเอิญ: ยอดเดือน/เป้า/รายได้/นำเข้า Fluke Tracker
js/report.js   บังเอิญ: เช็กอิน/Fluke/ลูกค้า/ส่งรายงาน
js/money.js    ออมสิน: รายจ่าย/งบ/รายจ่ายประจำ
js/app.js    เดิน/คำพูด/หน้าต่างๆ · hook ทดสอบ window.__po
vendor/xlsx.full.min.js  SheetJS 0.18.5 (Apache-2.0)
```

## ทดสอบ
```bash
python3 -m http.server 8765   # แล้วเปิด http://localhost:8765/
for f in js/*.js; do node --check $f; done
```
