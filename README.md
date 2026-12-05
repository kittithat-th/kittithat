# Personal Web

เว็บแอปส่วนตัว: หน้าแรกเป็น Login / สร้างบัญชี (username + password) และหน้า Home เป็น Dashboard
(สถิติงาน, นาฬิกา, รายการสิ่งที่ต้องทำ, ข้อมูลบัญชี, เปลี่ยน Password)

- Node.js + Express, ฐานข้อมูล PostgreSQL
- Password เข้ารหัสด้วย bcrypt, session เก็บในฐานข้อมูล (cookie httpOnly / secure)
- จำกัดจำนวนครั้งที่ลอง login ผิด, กัน CSRF

## Deploy ขึ้น Render (ฟรี) + Neon (ฐานข้อมูลฟรี)

1. **Neon**: สมัครที่ https://neon.tech → สร้าง Project → คัดลอก *Connection string* (ขึ้นต้นด้วย `postgresql://...`)
2. **GitHub**: เอาโฟลเดอร์นี้ขึ้น GitHub repo (แบบ private ได้)
3. **Render**: สมัครที่ https://render.com → New → **Blueprint** → เลือก repo นี้
   (Render จะอ่าน `render.yaml` ให้เอง) → ใส่ `DATABASE_URL` เป็น connection string จาก Neon → Apply
4. รอ build เสร็จ จะได้ลิงก์ `https://personal-web-xxxx.onrender.com` เปิดได้จากทุกที่

> แผนฟรีของ Render เว็บจะหลับเมื่อไม่มีคนใช้ 15 นาที เปิดครั้งแรกหลังหลับจะช้าประมาณ 30–60 วินาที
> ข้อมูลบัญชีเก็บใน Neon จึงไม่หาย

### ปิดรับสมัครคนอื่น (แนะนำ)
หลังสร้างบัญชีของตัวเองแล้ว ไปที่ Render → Environment → เพิ่ม `ALLOW_SIGNUP` = `false`
จะไม่มีใครสร้างบัญชีใหม่ได้อีก

## รันบนเครื่องตัวเอง
```bash
npm install
DATABASE_URL=postgres://user:pass@localhost/dbname SESSION_SECRET=อะไรก็ได้ยาวๆ npm start
# เปิด http://localhost:3000
```
