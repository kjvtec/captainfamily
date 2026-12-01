# Family LINE Photo Gallery

เว็บแอปพลิเคชันและ LINE Bot สำหรับเก็บรูปภาพและวิดีโอจากกลุ่ม LINE ครอบครัวขึ้น Google Drive อัตโนมัติ พร้อมหน้าเว็บแกลเลอรีสำหรับดูและแชร์อัลบั้ม

- **Production URL**: https://ctalbum.vercel.app
- **GitHub Repository**: https://github.com/kjvtec/captainfamily
- **Hosting**: Vercel (`family-line-gallery`)

---

## Tech Stack

- **Framework**: Next.js 16.4.6 (App Router, Turbopack, `cacheComponents` enabled)
- **Language / UI**: TypeScript, React 19, Tailwind CSS v4, `lucide-react`
- **Database**: Supabase (PostgreSQL + RLS enabled, server-only access via `SUPABASE_SERVICE_ROLE_KEY`)
- **Storage**: Google Drive API v3 (`googleapis`, OAuth 2.0 `drive.file` scope)
- **Messaging**: LINE Messaging API (`@line/bot-sdk`)

---

## Architecture & Key Design Decisions

### 1. Google Drive Isolation (`drive.file` Scope)
- ใช้ Google OAuth 2.0 scope `https://www.googleapis.com/auth/drive.file` เท่านั้น (ใน [src/lib/google-drive.ts](src/lib/google-drive.ts))
- **Security Guarantee**: แอปสามารถเข้าถึงได้**เฉพาะโฟลเดอร์หลัก (`Family Line Photos`) และโฟลเดอร์ย่อย/ไฟล์ที่แอปสร้างขึ้นเองเท่านั้น** ไม่สามารถ list หรือเปิดดูโฟลเดอร์อื่นใน Google Drive ของผู้ใช้ได้เด็ดขาด
- `refresh_token` ถูกเข้ารหัสด้วย AES-256-GCM ([src/lib/crypto.ts](src/lib/crypto.ts)) ก่อนเก็บลงตาราง `app_settings`
- มี In-memory cache สำหรับ OAuth2 client (5 นาที) และ `thumbnailLink` (10 นาที) เพื่อลด latency

### 2. LINE Bot Webhook & Auto-Album Grouping
- Endpoint: `POST /api/line/webhook` ([src/app/api/line/webhook/route.ts](src/app/api/line/webhook/route.ts))
- ตรวจสอบ `x-line-signature` และอนุญาตเฉพาะ `groupId` ที่อยู่ใน `ALLOWED_LINE_GROUP_IDS` (คั่นด้วย `,`)
- รองรับทั้ง `image` และ `video` โดยสตรีมจาก LINE Content API ขึ้น Google Drive โดยตรง
- **PDF & Excel Silent Backup**: ไฟล์เอกสาร `.pdf`, `.xls`, `.xlsx`, `.xlsm`, `.csv` ที่ส่งในกลุ่มจะถูกเก็บแยกไว้ในโฟลเดอร์ `Family Line Photos/ไฟล์เอกสาร/<YYYY-MM-DD>/` บน Google Drive อัตโนมัติโดยไม่แจ้งเตือนในแชทและไม่ปนกับอัลบั้มรูป
- **Slip / Receipt Filter**: ตรวจกรองสลิปโอนเงิน/ใบเสร็จรับเงินก่อนอัปโหลดด้วย [src/lib/media-filter.ts](src/lib/media-filter.ts) (ตรวจจับ QR มาตรฐาน Bank of Thailand e-Slip / PromptPay EMVCo ด้วย `jsqr` อัตโนมัติ และรองรับ AI Vision ผ่าน `GEMINI_API_KEY` เพิ่มเติมสำหรับสลิปที่ไม่มี QR) หากเป็นสลิปจะข้ามไม่สร้างอัลบั้มและไม่บันทึกลง Drive
- **Daily Grouping (1 วัน 1 อัลบั้ม)**: เรียก PostgreSQL RPC `get_or_create_active_album` ([supabase/schema.sql](supabase/schema.sql)) ที่ใช้ `pg_advisory_xact_lock` เพื่อป้องกัน race condition เมื่อส่งหลายรูปพร้อมกัน — รูปและวิดีโอทั้งหมดที่ส่งภายในวันเดียวกัน (เขตเวลา `Asia/Bangkok`) จะรวมเข้าอัลบั้มเดียวกันอัตโนมัติ (ตั้งชื่อเริ่มต้นตามวันที่ เช่น `อัลบั้ม 1 ธ.ค. 2569`)
- ตอบกลับในแชท LINE **1 ครั้ง** ด้วย Flex Message + ลิงก์ `/album/[shareToken]` เมื่อเริ่มสร้างอัลบั้มใหม่
- รองรับคำสั่งข้อความในกลุ่ม: `#ชื่อ <ชื่ออัลบั้มใหม่>` หรือ `#rename <ชื่ออัลบั้มใหม่>` และแท็ก `@ชื่อบอท` หรือพิมพ์ `ขอดูรูปวันนี้` / `ดูรูปวันนี้` / `#ลิงก์` เพื่อขอลิงก์อัลบั้มของวันนั้นๆ

### 3. Media Proxy & Performance
- Endpoint: `GET /api/media/[mediaId]` ([src/app/api/media/[mediaId]/route.ts](src/app/api/media/[mediaId]/route.ts))
- ตรวจสอบสิทธิ์ผ่าน `?token=<shareToken>` (เมื่อ `is_share_enabled = true`) หรือ Admin session cookie (`family_gallery_admin`)
- รองรับ `?thumb=1`, `?download=1`, และ HTTP `Range` (`206 Partial Content`) สำหรับเล่นวิดีโอ
- ส่ง `Cache-Control: private, max-age=86400, immutable`
- **Lightbox** ([src/components/MediaLightbox.tsx](src/components/MediaLightbox.tsx)): ใช้ native `<dialog>` (`showModal()`, `closedby="any"` + pointer fallback), แสดง Thumbnail ทันทีระหว่างรอภาพความละเอียดเต็มโหลด และ Preload รูปถัดไป/ก่อนหน้าอัตโนมัติ

### 4. Access Control
- **Unlisted Album Link (`/album/[shareToken]`)**: เปิดดูได้ทันทีโดยไม่ต้องล็อกอิน หากแอดมินล็อกอินอยู่จะสามารถแก้ไขชื่ออัลบั้ม, อัปโหลดรูป/วิดีโอเพิ่ม, ลบ หรือย้ายไฟล์ได้จากหน้านี้ทันที
- **Full Gallery (`/`) & Admin (`/admin`, `/admin/albums/[albumId]`)**: ป้องกันด้วย `ADMIN_PIN` (Signed `HttpOnly` cookie)

---

## Project Structure

```text
├── .env.example
├── supabase/
│   └── schema.sql                       # ตาราง app_settings, albums, media_items + RPC
└── src/
    ├── lib/
    │   ├── env.ts                       # Environment helpers
    │   ├── crypto.ts                    # AES-256-GCM, PIN & HMAC session cookie
    │   ├── supabase.ts                  # Server-only Supabase admin client
    │   ├── google-drive.ts              # OAuth2 (drive.file), upload/stream/cache
    │   ├── album-service.ts             # Album creation & media insertion
    │   └── line.ts                      # LINE signature, content stream, Flex reply
    ├── components/
    │   ├── LoginForm.tsx                # PIN login form (supports ?next=)
    │   ├── AdminDashboard.tsx           # Drive status, Group IDs, album management
    │   ├── AlbumTitleEditor.tsx         # Inline album rename (syncs Drive folder)
    │   ├── MediaGallery.tsx             # Responsive grid & web upload
    │   └── MediaLightbox.tsx            # Native <dialog> lightbox & preloader
    └── app/
        ├── page.tsx                     # Protected full gallery
        ├── login/page.tsx               # PIN login page
        ├── album/[shareToken]/page.tsx  # Public unlisted album page
        ├── admin/page.tsx               # Admin dashboard
        ├── admin/albums/[albumId]/page.tsx
        └── api/
            ├── auth/login/route.ts
            ├── auth/logout/route.ts
            ├── auth/google/connect/route.ts
            ├── auth/google/callback/route.ts
            ├── line/webhook/route.ts
            ├── albums/route.ts
            ├── albums/[albumId]/route.ts
            ├── albums/[albumId]/upload/route.ts
            └── media/[mediaId]/
                ├── route.ts
                └── move/route.ts
```

---

## Environment Variables

ดูรายการทั้งหมดใน [.env.example](.env.example) (ห้าม commit `.env.local` หรือ `.vercel` ขึ้น Git — ใช้ `vercel env pull .env.local` เมื่อย้ายเครื่อง):

- `NEXT_PUBLIC_APP_URL`
- `ADMIN_PIN`
- `APP_ENCRYPTION_KEY`
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`, `ALLOWED_LINE_GROUP_IDS`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`

---

## Notes for Next.js 16.4.6 (Important for Future AI / Developers)

- โปรเจกต์นี้ใช้ **Next.js 16.4.6** ที่เปิด `cacheComponents` ไว้:
  - **ห้ามใช้** `export const dynamic = "force-dynamic"` หรือ `export const runtime = "nodejs"` ในไฟล์ route/page (Turbopack build จะ error)
  - หน้า Server Component ที่ใช้ `cookies()`, `searchParams`, `params`, หรือ `Date.now()` ให้ใส่ `export const instant = false;` และเรียก `await connection();` จาก `"next/server"` ที่ต้นฟังก์ชัน
  - `params` และ `searchParams` เป็น `Promise` ต้อง `await` ก่อนใช้งาน

---

## Development & Deployment Commands

```bash
# ดึง env จาก Vercel มาทดสอบในเครื่อง
vercel env pull .env.local

# รัน Dev server
npm run dev

# ตรวจสอบ TypeScript, ESLint และ Build
npx tsc --noEmit
npm run lint
npm run build

# Deploy ขึ้น Production
vercel deploy --prod --yes
```
