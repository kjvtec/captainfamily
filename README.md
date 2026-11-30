# Family LINE Photo Gallery

LINE Bot สำหรับเก็บรูปภาพและวิดีโอจากกลุ่มไลน์ครอบครัวลง Google Drive (จำกัดสิทธิ์เฉพาะโฟลเดอร์ที่แอปสร้างด้วย `drive.file` scope) พร้อมหน้าเว็บแกลเลอรีสำหรับดูและแชร์อัลบั้ม

## ขั้นตอนการตั้งค่า (Setup)

### 1. Supabase
1. สร้างโปรเจกต์ใหม่บน [Supabase](https://supabase.com/)
2. เปิด **SQL Editor** แล้วรันคำสั่งทั้งหมดจากไฟล์ `supabase/schema.sql`
3. คัดลอก `Project URL` (`SUPABASE_URL`) และ `service_role` key (`SUPABASE_SERVICE_ROLE_KEY`)

### 2. Google Cloud Console (Google Drive API)
1. สร้างโปรเจกต์ใน [Google Cloud Console](https://console.cloud.google.com/)
2. เปิดใช้งาน **Google Drive API**
3. ตั้งค่า **OAuth consent screen** (เลือก External, เพิ่มบัญชี Gmail ของคุณใน Test Users หากยังไม่ Publish)
4. สร้าง **OAuth 2.0 Client ID** (ประเภท Web application)
   - Authorized redirect URI: `https://<your-domain>/api/auth/google/callback` (และ `http://localhost:3000/api/auth/google/callback` สำหรับทดสอบในเครื่อง)
5. คัดลอก `Client ID` และ `Client Secret`

### 3. LINE Developers Console
1. สร้าง **Messaging API Channel** ใน [LINE Developers](https://developers.line.biz/)
2. เปิดใช้งาน **Allow bot to join group chats**
3. ตั้งค่า Webhook URL เป็น `https://<your-domain>/api/line/webhook` และเปิด **Use webhook**
4. คัดลอก `Channel secret` (`LINE_CHANNEL_SECRET`) และออก `Channel access token` (`LINE_CHANNEL_ACCESS_TOKEN`)
5. เชิญบอทเข้ากลุ่มครอบครัว แล้วดู `groupId` จาก Logs เมื่อมีข้อความส่งเข้ามา จากนั้นนำมาใส่ใน `ALLOWED_LINE_GROUP_IDS`

### 4. Environment Variables (`.env.local` หรือ Vercel)
ดูตัวอย่างทั้งหมดใน `.env.example`

### 5. เชื่อมต่อ Google Drive ครั้งแรก
1. เข้าเว็บที่ `/login` แล้วกรอก `ADMIN_PIN`
2. ไปที่ `/admin` แล้วกด **เชื่อมต่อ Google Drive**
3. ระบบจะสร้างโฟลเดอร์ `Family Line Photos` ใน Drive ของคุณให้อัตโนมัติ และจำกัดสิทธิ์เฉพาะโฟลเดอร์นี้เท่านั้น
