# Pixel Office — คู่มือสำหรับ Claude Code

เว็บแอปมือถือ (แนวตั้ง) ออฟฟิศพิกเซล 2.5D มีพนักงาน AI 3 คน:
- **กฐิน** (เลขา) นัดหมาย/เดดไลน์ → Google Calendar
- **มะยม** (ฝ่ายเอกสาร) สำรอง/นำเข้า Excel (.xlsx)
- **เป็นสุข** (ฝ่ายแจ้งเตือน) สรุปงาน + นัด "☀️ สรุปงานวันนี้" ทุกเช้าใน Google Calendar

## กฎ
1. ตอบภาษาไทย สั้น ตรง อ่านบนมือถือ · งานภาพส่งภาพให้ดูก่อน
2. **ทุกการเขียนลง Google Calendar ต้องให้ผู้ใช้กดยืนยันก่อน** (ผ่าน `say(..., YES)`)
3. ข้อมูลอยู่ในเครื่องผู้ใช้ (localStorage `po_v1`) · ไม่มีเซิร์ฟเวอร์ · token Google อยู่ในหน่วยความจำเท่านั้น
4. ห้ามใส่ Client ID / อีเมล / ข้อมูลส่วนตัวของผู้ใช้ลงในไฟล์ใน repo
5. ภาพทั้งหมดเป็นพิกเซลที่วาดเองด้วยโค้ด (`js/iso.js`) ภาพจากที่อื่นใช้เป็นแนวทางเท่านั้น
6. ออกเวอร์ชันใหม่ → อัป `VERSION` ใน `sw.js`

## โครงสร้าง (ไม่มีขั้น build)
```
index.html  css/style.css  manifest.webmanifest  sw.js  icons/
js/iso.js    ฉากไอโซเมตริก: rasterizer, เฟอร์นิเจอร์, ตัวละคร, STAFF/DESKS/HOT
js/thai.js   วันที่ไทย + parse("พรุ่งนี้ บ่าย 2 ประชุม")
js/store.js  ข้อมูลในเครื่อง
js/gcal.js   Google Identity Services + Calendar REST
js/app.js    เดิน/คำพูด/หน้าต่างๆ · hook ทดสอบ window.__po
vendor/xlsx.full.min.js  SheetJS 0.18.5 (Apache-2.0)
```

## ทดสอบ
```bash
python3 -m http.server 8765   # แล้วเปิด http://localhost:8765/
for f in js/*.js; do node --check $f; done
```
