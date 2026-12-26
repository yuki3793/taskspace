# Taskspace — Frontend prototype + Backend foundation

## เปิดใช้งาน Frontend
1. แตกไฟล์ ZIP
2. เปิดโฟลเดอร์ `taskspace-web` ด้วย VS Code
3. เปิด `index.html` ด้วย Live Server

## หน้าเว็บ
- `login.html` — เข้าสู่ระบบ (ตัวอย่างเท่านั้น)
- `signin.html` — สมัครสมาชิก (ตัวอย่างเท่านั้น)
- `forgotpassword.html` — ลืมรหัสผ่าน (ตัวอย่างเท่านั้น)
- `index.html` — Home / รายการโปรเจกต์
- `project.html?id=1` — ปฏิทิน งาน และสมาชิกโปรเจกต์
- `user.html` — โปรไฟล์

## สิ่งที่เพิ่มใน V2 update
- ปุ่มกลับหน้า Home อยู่ด้านขวาสุดของแถวหัวหน้า Project โดยแยกจากชื่อและรายละเอียด
- เพิ่มหน้าต่างจัดการสมาชิกใน Project
- เพิ่มสมาชิกด้วยอีเมล เลือกบทบาท Admin/Member เปลี่ยนบทบาท และนำสมาชิกออก
- แสดง Owner และสถานะคำเชิญ
- ข้อมูลสมาชิกตัวอย่างเก็บใน `localStorage` แยกตาม Project

> **ข้อจำกัด:** การเชิญสมาชิกในหน้าเว็บตอนนี้เป็นเพียง UI Prototype ไม่ได้ส่งอีเมล ไม่ได้สร้างบัญชีผู้ใช้ และไม่ได้แชร์ข้อมูลข้ามอุปกรณ์ การเปลี่ยนบทบาท/นำสมาชิกออกยังไม่มีระบบยืนยันสิทธิ์จริง

## ฟีเจอร์เดิมที่ยังคงอยู่
- สร้าง Project และปักหมุด Favorite
- สร้าง/แก้ไข/ลบ Task
- Calendar แสดงช่วงวันที่ของ Task
- To-do list และ Upcoming deadlines
- แก้ไขโปรไฟล์
- เก็บข้อมูลตัวอย่างใน Browser `localStorage`

## Backend foundation
ไฟล์ที่เตรียมไว้:
- `supabase/migrations/001_initial_schema.sql` — PostgreSQL schema, constraints, triggers, helper functions และ RLS policies
- `docs/ERD.md` — Entity Relationship Diagram ด้วย Mermaid
- `docs/BACKEND_PLAN.md` — สถาปัตยกรรม Backend, Invitation Flow และขั้นตอนตั้งค่า Supabase

### วิธีเตรียมฐานข้อมูล
1. สร้างโปรเจกต์ที่ [Supabase](https://supabase.com/)
2. เปิด SQL Editor
3. นำเนื้อหา `supabase/migrations/001_initial_schema.sql` ไปรัน
4. ตั้งค่า Auth email confirmation และ redirect URLs
5. ก่อนเปิดใช้การเชิญสมาชิกจริง ต้องพัฒนา Edge Functions สำหรับสร้าง/ตอบรับ/ยกเลิกคำเชิญ

**ยังไม่ได้เชื่อม Supabase:** ยังไม่มี Supabase URL/anon key ของโปรเจกต์ และยังไม่ได้รัน Migration บนฐานข้อมูลจริง

## Security
- ใช้ Supabase Auth สำหรับบัญชีผู้ใช้
- ใช้ RLS เป็นตัวบังคับสิทธิ์ข้อมูลจริง
- ห้ามใส่ `service_role` key ใน Frontend
- การเปลี่ยนสมาชิกและคำเชิญต้องทำผ่าน Edge Functions ฝั่ง Server หลังตรวจสิทธิ์ Owner/Admin

## โครงสร้าง
```text
taskspace-web/
├── index.html
├── project.html
├── user.html
├── login.html
├── signin.html
├── forgotpassword.html
├── style.css
├── app.js
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql
└── docs/
    ├── ERD.md
    └── BACKEND_PLAN.md
```
