# ☁ ตั้งค่า Google Calendar (ทำครั้งเดียว ~10 นาที)

แอปต้องมี **OAuth Client ID** ของคุณเอง เพื่อให้คุณล็อกอิน Google และลงนัดในปฏิทินได้
ใช้ฟรี ไม่ต้องใส่บัตร ทำบนคอมพิวเตอร์จะง่ายกว่า

## 1. สร้างโปรเจกต์
1. เปิด https://console.cloud.google.com/ แล้วล็อกอินด้วยบัญชี Google ที่ใช้ปฏิทิน
2. ด้านบนซ้าย กดเลือกโปรเจกต์ → **New Project** → ตั้งชื่อ `Pixel Office` → **Create**

## 2. เปิด Google Calendar API
1. เมนู ☰ → **APIs & Services → Library**
2. ค้นหา **Google Calendar API** → กด **Enable**

## 3. ตั้งหน้ายินยอม (OAuth consent)
1. เมนู ☰ → **Google Auth Platform** (หรือ APIs & Services → OAuth consent screen) → **Get started**
2. App name: `Pixel Office` · User support email: อีเมลของคุณ → Next
3. Audience: **External** → Next
4. Contact email: อีเมลของคุณ → Next → ติ๊กยอมรับ → **Create**
5. ไปที่ **Audience** → **Test users** → **Add users** → ใส่อีเมล Google ของคุณเอง → Save
   (โหมด Testing ใช้ได้แค่บัญชีที่เพิ่มไว้ ซึ่งพอสำหรับใช้คนเดียว)

## 4. สร้าง Client ID
1. ไปที่ **Clients** → **Create client**
2. Application type: **Web application** · Name: `Pixel Office web`
3. **Authorized JavaScript origins** → Add URI → ใส่ที่อยู่เว็บของแอป *เฉพาะโดเมน ไม่มี path ไม่มี / ท้าย*
   - ตัวอย่าง: `https://ชื่อบัญชี.github.io`
4. กด **Create** → คัดลอก **Client ID** (ลงท้ายด้วย `.apps.googleusercontent.com`)

> Client ID ไม่ใช่รหัสลับ แต่ก็ไม่ต้องใส่ไว้ใน repo · ใส่ในแอปอย่างเดียว

## 5. ใส่ในแอป
1. เปิดแอป → 🚪 **ตั้งค่า** → วาง Client ID → **🔑 เชื่อม Google**
2. Google จะเตือนว่า "แอปยังไม่ผ่านการตรวจสอบ" → กด **Continue** (เพราะเป็นแอปของคุณเอง)
3. อนุญาตสิทธิ์ "ดูและแก้ไขนัดในปฏิทิน" → เสร็จ
4. ไปที่ 🔔 **เตือน** → ตั้งเวลาสรุปงานทุกเช้า → **ตั้งใน Google**

## หมายเหตุ
- ต้องกด "เชื่อม Google" ใหม่ทุกครั้งที่เปิดแอป (token อยู่ในหน่วยความจำเท่านั้น ปลอดภัยกว่า) ถ้าไม่เชื่อม แอปก็ยังบันทึกในเครื่องได้ แล้วค่อยกด "☁ ลงรายการที่ค้าง" ทีหลัง
- การแจ้งเตือนเด้งจากแอป **Google Calendar** ในมือถือ → ต้องติดตั้งและเปิดการแจ้งเตือนไว้
