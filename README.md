NONG LING — LINE + Gemini + Notion Reminder Bot
บอท “น้องลิง” สำหรับใช้ในกลุ่ม LINE เพื่อจดงาน/นัดหมายจากข้อความภาษาไทย แล้วบันทึกลง Notion พร้อมตั้งแจ้งเตือนกลับใน LINE
ตัวอย่างข้อความที่รองรับ:
```text
ping
ลิง ไปซื้อของ 5ทุ่ม
ลิงไปซื้อของพรุ่งนี้สี่ทุ่ม
ลิง ไปซื้อของ 23:00
ทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง
มาร์ช สอบAdvHydro 5/5 บ่ายโมง
ซักผ้า อีก 15 นาที
```
---
1. ระบบนี้ทำอะไรได้บ้าง
รับข้อความจาก LINE ผ่าน Webhook
ใช้ Gemini ช่วยแยกข้อมูลจากภาษาไทย เช่น คนรับผิดชอบ งาน วันที่ เวลา
ถ้า Gemini ใช้ไม่ได้ ระบบจะใช้ Backup Parser อัตโนมัติ
บันทึกงานลง Notion Database
ส่งข้อความยืนยันกลับใน LINE
ตั้งแจ้งเตือน 2 แบบ:
แจ้งเตือนล่วงหน้ากลางทาง
แจ้งเตือนตรงเวลา
มีคำสั่ง `ping` สำหรับทดสอบว่า LINE Webhook ใช้งานได้
มีคำสั่ง `check config` สำหรับตรวจว่าตั้งค่า Token ครบหรือยัง
---
2. สิ่งที่ผู้ใช้ต้องเตรียมเอง
ผู้ใช้ต้องมีบัญชี/ข้อมูลจาก 4 ระบบนี้:
2.1 LINE Developers
ต้องเตรียม:
```text
LINE_CHANNEL_ACCESS_TOKEN
```
เอามาจาก LINE Developers > Messaging API Channel > Messaging API > Channel access token
สิ่งที่ต้องเปิด/ตั้งค่าใน LINE Developers:
```text
Use webhook: Enabled
Webhook URL: URL ของ Apps Script Web App
```
และต้องเพิ่มบอทเข้า LINE group ที่ต้องการใช้งาน
---
2.2 Google Apps Script
ใช้เป็นตัวกลางรับ Webhook และรันโค้ด
ต้องทำ:
```text
1. สร้าง Google Apps Script project
2. วางโค้ดทั้งหมดในไฟล์ Code.gs
3. ตั้ง Script Properties
4. Deploy เป็น Web App
```
Deploy setting ที่แนะนำ:
```text
Execute as: Me
Who has access: Anyone
```
หลังแก้โค้ดทุกครั้ง ต้อง Deploy เป็น New version ใหม่เสมอ
---
2.3 Gemini API
ต้องเตรียม:
```text
GEMINI_API_KEY
```
เอามาจาก Google AI Studio หรือ Google Cloud ที่เปิดใช้งาน Gemini API แล้ว
ในโค้ดตั้งค่า model ไว้ที่:
```js
GEMINI_MODEL: 'gemini-2.5-flash'
```
ถ้าบัญชีใช้ model นี้ไม่ได้ สามารถเปลี่ยนเป็น:
```js
GEMINI_MODEL: 'gemini-1.5-flash-latest'
```
---
2.4 Notion Integration + Database
ต้องเตรียม:
```text
NOTION_API_KEY
NOTION_DATABASE_ID
```
สิ่งที่ต้องทำใน Notion:
```text
1. สร้าง Notion Integration
2. Copy Internal Integration Token มาใช้เป็น NOTION_API_KEY
3. Share / Connect database ให้ Integration เข้าถึงได้
4. เตรียม Database ให้มี Property ตามที่โค้ดใช้
```
Notion Database ต้องมี Property อย่างน้อย:
Property name	Type	จำเป็นไหม
Task Name	Title	จำเป็น
Date	Date	จำเป็น
Assignee	Select	แนะนำให้มี
ถ้าชื่อ Property ใน Notion ไม่ตรงกับโค้ด เช่นใช้ชื่อ `Name` แทน `Task Name` จะบันทึกไม่สำเร็จ ต้องแก้ชื่อใน Notion หรือแก้ในโค้ดให้ตรงกัน
---
3. Script Properties ที่ต้องกรอก
ไปที่:
```text
Apps Script > Project Settings > Script Properties
```
เพิ่ม 4 แถวนี้:
Property	Value
LINE_CHANNEL_ACCESS_TOKEN	ใส่ LINE Channel access token จริง
GEMINI_API_KEY	ใส่ Gemini API key จริง
NOTION_API_KEY	ใส่ Notion integration token จริง
NOTION_DATABASE_ID	ใส่ Notion database id จริง
ข้อสำคัญ:
```text
ไม่ต้องใส่ ''
ไม่ต้องใส่ =
ไม่ต้องใส่ ;
ไม่ต้องใส่คำว่า Value:
```
ตัวอย่างรูปแบบที่ถูก:
```text
Property: LINE_CHANNEL_ACCESS_TOKEN
Value: FX2uWBy60UVVBAxxxxxxxxxxxxxxxx
```
ใน Code.gs ห้ามใส่ Token จริงลงไป ให้ใช้แบบนี้เท่านั้น:
```js
LINE_TOKEN: () => getScriptProp_('LINE_CHANNEL_ACCESS_TOKEN'),
GEMINI_KEY: () => getScriptProp_('GEMINI_API_KEY'),
NOTION_KEY: () => getScriptProp_('NOTION_API_KEY'),
NOTION_DB: () => getScriptProp_('NOTION_DATABASE_ID'),
```
---
4. ขั้นตอนติดตั้งตั้งแต่ต้น
Step 1: วางโค้ด
นำโค้ดทั้งหมดไปวางในไฟล์ `Code.gs` ของ Google Apps Script
---
Step 2: ตั้ง Script Properties
กรอก 4 ค่า:
```text
LINE_CHANNEL_ACCESS_TOKEN
GEMINI_API_KEY
NOTION_API_KEY
NOTION_DATABASE_ID
```
---
Step 3: Run เพื่อขอ Permission
ใน Apps Script เลือกฟังก์ชัน:
```js
testConfigOnce
```
แล้วกด Run
ถ้าถูกต้อง Log ควรขึ้นประมาณนี้:
```text
CONFIG CHECK 🐒
✅ LINE_CHANNEL_ACCESS_TOKEN: found
✅ GEMINI_API_KEY: found
✅ NOTION_API_KEY: found
✅ NOTION_DATABASE_ID: found
```
---
Step 4: Deploy Web App
ไปที่:
```text
Deploy > Manage deployments > Edit > New version > Deploy
```
หรือถ้ายังไม่เคย Deploy:
```text
Deploy > New deployment > Web app
```
ตั้งค่า:
```text
Execute as: Me
Who has access: Anyone
```
Copy Web App URL ไปใส่ใน LINE Developers เป็น Webhook URL
---
Step 5: ทดสอบใน LINE
ส่งข้อความใน LINE:
```text
ping
```
ถ้าสำเร็จควรตอบ:
```text
pong 🐒 LINE webhook + reply/push ใช้งานได้ครับ
```
จากนั้นลองข้อความงาน:
```text
ทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง
```
ควรได้ผลลัพธ์ประมาณ:
```text
✅ บันทึกงานแล้วนะครับ! 🐒
👤 ผู้รับผิดชอบ: ทุกคน
📋 งาน: สอบAdvHydro
⏰ กำหนด: Tue 5 May 2026, 13:00 น.
```
---
5. คำสั่งที่มีในระบบ
`ping`
ใช้ทดสอบว่า LINE Webhook ตอบกลับได้
```text
ping
```
`check config`
ใช้ตรวจว่า Script Properties ครบไหม
```text
check config
```
`ขอไอดี`
ใช้ดู groupId / userId / roomId ของแชทนั้น
```text
ขอไอดี
```
`back up`
ให้ระบบลองอ่านข้อความก่อนหน้าด้วย Backup Parser
```text
back up
```
---
6. รูปแบบข้อความที่รองรับ
งานแบบมีชื่อ เว้นวรรค
```text
ลิง ไปซื้อของ 5ทุ่ม
มาร์ช สอบAdvHydro 5 พ.ค. บ่ายโมง
ทุกคน สอบAdvHydro 5/5 บ่ายโมง
```
งานแบบชื่อกับงานติดกัน
```text
ลิงไปซื้อของพรุ่งนี้สี่ทุ่ม
```
ระบบจะแยกเป็น:
```text
ผู้รับผิดชอบ: ลิง
งาน: ไปซื้อของ
```
ชื่อที่ระบบรู้จักอยู่ในโค้ดส่วนนี้:
```js
const KNOWN_ASSIGNEES = [
  'ลิง',
  'ลิ',
  'ทุกคน',
  'มาร์ช',
  'March',
  'บิ้ก',
  'บิ๊ก',
  'ก',
  'เขม',
  'บอส',
  'ชมภู'
];
```
ถ้าจะเพิ่มชื่อคนในกลุ่ม ให้เพิ่มใน list นี้
---
7. รูปแบบเวลาที่รองรับ
ตัวอย่างเวลาที่ระบบอ่านได้:
```text
5ทุ่ม
ห้าทุ่ม
สี่ทุ่ม
สามทุ่มครึ่ง
บ่ายโมง
บ่ายสอง
บ่ายโมงครึ่ง
ตีห้า
แปดโมงเช้า
เที่ยง
เที่ยงคืน
23:00
23.00
อีก 15 นาที
อีก 2 ชั่วโมง
```
ตัวอย่างวันที่ที่รองรับ:
```text
วันนี้
พรุ่งนี้
มะรืน
5 พ.ค.
5 พฤษภาคม
5 พ.ค. 2026
5 พ.ค. 2569
5/5
05/05/2026
```
---
8. จุดที่ผู้ใช้แก้เพิ่มได้เอง
8.1 เปลี่ยนชื่อคนในกลุ่ม
แก้ที่ฟังก์ชัน `extractNameAndTask_`
```js
const KNOWN_ASSIGNEES = [
  'ลิง',
  'ทุกคน',
  'มาร์ช'
];
```
เพิ่มชื่อใหม่ได้ เช่น:
```js
const KNOWN_ASSIGNEES = [
  'ลิง',
  'ทุกคน',
  'มาร์ช',
  'แพร',
  'ฟ้า',
  'นนท์'
];
```
---
8.2 เปลี่ยนข้อความตอบกลับเวลาอ่านไม่ออก
หาในโค้ดข้อความนี้:
```text
เจี๊ยก! ลิงยังอ่านงานกับเวลาไม่ออกครับ
```
แล้วแก้ข้อความตัวอย่างได้ตามต้องการ
---
8.3 เปลี่ยนชื่อ Property ของ Notion
ถ้า Notion ใช้ชื่อ Property ไม่เหมือนในโค้ด ให้แก้ในฟังก์ชัน `createNotionTask_`
ค่าเดิม:
```js
'Task Name'
'Date'
'Assignee'
```
ถ้า Notion ใช้ชื่ออื่น ต้องเปลี่ยนให้ตรงกัน
---
8.4 เปลี่ยน Gemini model
แก้ที่ CONFIG:
```js
GEMINI_MODEL: 'gemini-2.5-flash'
```
ถ้าใช้ไม่ได้ เปลี่ยนเป็น:
```js
GEMINI_MODEL: 'gemini-1.5-flash-latest'
```
---
9. Troubleshooting
LINE ไม่ตอบ แต่ Web App ขึ้น complete
สาเหตุที่พบบ่อย:
```text
1. ยังไม่ได้ใส่ LINE_CHANNEL_ACCESS_TOKEN
2. Token ผิด หรือหมดอายุ
3. ยังไม่ได้ Deploy New version
4. LINE Webhook URL ไม่ใช่ URL ล่าสุด
5. Bot ไม่ได้อยู่ในกลุ่ม
```
ให้ลองพิมพ์:
```text
ping
```
ถ้าไม่ตอบ ให้ดูที่:
```text
Apps Script > Executions > Logs
```
มองหา:
```text
[replyLine] HTTP ...
[pushLine] HTTP ...
```
ความหมาย:
```text
HTTP 200 = ส่ง LINE สำเร็จ
HTTP 401 = LINE token ผิด/ว่าง
HTTP 403 = ไม่มีสิทธิ์ push หรือ channel ไม่ตรง
HTTP 400 = payload หรือ replyToken มีปัญหา
NO_LINE_TOKEN = ไม่ได้ตั้ง LINE_CHANNEL_ACCESS_TOKEN
```
---
บันทึกลง Notion ไม่สำเร็จ
สาเหตุที่พบบ่อย:
```text
1. NOTION_API_KEY ผิด
2. NOTION_DATABASE_ID ผิด
3. ยังไม่ได้ Share / Connect database ให้ Integration
4. ชื่อ Property ใน Notion ไม่ตรงกับโค้ด
5. Assignee ไม่ใช่ Select property
```
---
Gemini ใช้ไม่ได้ แต่ Backup ใช้ได้
ถ้าเห็นข้อความ:
```text
⚙️ Backup อัตโนมัติ: Gemini ใช้ไม่ได้ชั่วคราว
```
แปลว่า Gemini API เรียกไม่สำเร็จ แต่ระบบยังอ่านด้วย Backup Parser ได้
ให้เช็ก:
```text
1. GEMINI_API_KEY ถูกไหม
2. เปิดใช้งาน Gemini API แล้วหรือยัง
3. Model ที่ใช้ได้กับบัญชีหรือไม่
4. มี quota หรือ billing limit ไหม
```
---
ข้อความไม่มีเวลา
เช่น:
```text
มาร์ช ไปซื้อของพรุ่งนี้
```
ระบบจะไม่บันทึก เพราะงานเตือนต้องมีเวลา
ควรพิมพ์เป็น:
```text
มาร์ช ไปซื้อของพรุ่งนี้ 5ทุ่ม
```
หรือ:
```text
มาร์ช ไปซื้อของ 23:00
```
---
พิมพ์วันนี้แต่เวลาผ่านไปแล้ว
เช่น ตอนนี้ 22:40 แล้วพิมพ์:
```text
ลิงไปซื้อของวันนี้สี่ทุ่ม
```
ระบบจะไม่เลื่อนไปพรุ่งนี้เอง แต่จะตอบว่าผ่านเวลาแล้ว เพื่อกันการบันทึกผิดวัน
---
10. Security Notes
ห้ามส่ง Token จริงให้คนอื่น และห้ามใส่ Token จริงไว้ใน Code.gs
ถ้า Token เคยหลุดในรูปภาพหรือแชทแล้ว ควร Regenerate / Revoke ใหม่ทั้งหมด:
```text
LINE Channel Access Token
Gemini API Key
Notion Integration Token
```
แล้วเอาค่าใหม่ไปใส่ใน Script Properties
---
11. Flow การทำงานของระบบ
```text
LINE message
   ↓
Apps Script doPost
   ↓
ตรวจคำสั่งพิเศษ เช่น ping / check config / back up
   ↓
ตรวจว่าเป็นคำถามไหม
   ↓
ลองใช้ Gemini แยกงาน
   ↓
ถ้า Gemini ไม่สำเร็จ ใช้ Backup Parser
   ↓
สร้าง Notion page
   ↓
ตั้ง Time Trigger สำหรับแจ้งเตือน
   ↓
Reply กลับ LINE
```
---
12. สิ่งที่ควรพัฒนาต่อ
เพิ่มระบบลบ/แก้ไขงานจาก LINE
เพิ่มการแจ้งเตือนก่อนเวลาแบบกำหนดเอง เช่น ก่อน 30 นาที
เพิ่มรายชื่อสมาชิกใน Notion หรือ Google Sheet
เพิ่มการรองรับวันในสัปดาห์ เช่น วันจันทร์หน้า
เพิ่มระบบตรวจงานซ้ำ
เพิ่มระบบเลือก group เฉพาะที่อนุญาตให้ใช้บอท
เพิ่ม logging ลง Google Sheet เพื่อดูประวัติการใช้งาน