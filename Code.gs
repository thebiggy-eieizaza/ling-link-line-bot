// ============================================================
// 🐒 NONG LING — LINE + Gemini + Notion Reminder Bot
// Google Apps Script (GAS) — Code.gs
// Version: Full Fixed + Thai Date Parser
//
// รองรับตัวอย่าง:
// - ping
// - ลิง ไปซื้อของ 5ทุ่ม
// - ลิงไปซื้อของพรุ่งนี้สี่ทุ่ม
// - ลิง ไปซื้อของ 23:00
// - ทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง
// - มาร์ช สอบAdvHydro 5 พ.ค. บ่ายโมง
// - ทุกคน สอบAdvHydro 5/5 บ่ายโมง
//
// วิธีใช้:
// 1) วางโค้ดนี้ทั้งไฟล์ใน Apps Script
// 2) ไป Project Settings > Script Properties
// 3) เพิ่ม 4 ค่า:
//    LINE_CHANNEL_ACCESS_TOKEN
//    GEMINI_API_KEY
//    NOTION_API_KEY
//    NOTION_DATABASE_ID
// 4) Save
// 5) Run ฟังก์ชัน testConfigOnce เพื่อขอ permission
// 6) Deploy > Manage deployments > Edit > New version > Deploy
// 7) ไป LINE แล้วพิมพ์ ping
// ============================================================


// ============================================================
// ⚙️ CONFIG — ห้ามใส่ Token จริงตรงนี้
// ให้ใส่ Token จริงใน Script Properties เท่านั้น
// ============================================================
const CONFIG = {
  LINE_TOKEN:      () => getScriptProp_('LINE_CHANNEL_ACCESS_TOKEN'),
  GEMINI_KEY:      () => getScriptProp_('GEMINI_API_KEY'),
  NOTION_KEY:      () => getScriptProp_('NOTION_API_KEY'),
  NOTION_DB:       () => getScriptProp_('NOTION_DATABASE_ID'),

  TIMEZONE:        'Asia/Bangkok',

  // ถ้า gemini-2.5-flash ใช้ไม่ได้ในบัญชีคุณ ให้เปลี่ยนกลับเป็น gemini-1.5-flash-latest
  GEMINI_MODEL:    'gemini-2.5-flash',
  GEMINI_ENDPOINT: 'https://generativelanguage.googleapis.com/v1beta/models/',

  NOTION_BASE:     'https://api.notion.com/v1',
  NOTION_VERSION:  '2022-06-28',

  MAX_TRIGGERS:    18
};

const PROP_PENDING  = (id) => `PENDING_MSG_${id}`;
const PROP_REMINDER = (id) => `REMINDER_${id}`;


// ============================================================
// 🌐 doGet — เปิด Web App URL เช็กสถานะ
// ============================================================
function doGet() {
  return ContentService
    .createTextOutput('NONG LING WEB APP OK')
    .setMimeType(ContentService.MimeType.TEXT);
}


// ============================================================
// 📥 doPost — Main LINE Webhook
// ============================================================
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      Logger.log('[doPost] No postData');
      return ok_();
    }

    const body = JSON.parse(e.postData.contents);
    Logger.log('[doPost] RAW BODY: ' + JSON.stringify(body).substring(0, 2000));

    const events = body.events || [];

    if (events.length === 0) {
      Logger.log('[doPost] No events. Normal when LINE verifies webhook.');
      return ok_();
    }

    events.forEach(event => {
      try {
        handleLineEvent_(event);
      } catch (err) {
        Logger.log('[doPost:event] ERROR: ' + (err.stack || err.message || err));
      }
    });

  } catch (err) {
    Logger.log('[doPost] FATAL: ' + (err.stack || err.message || err));
  }

  return ok_();
}

function ok_() {
  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok' }))
    .setMimeType(ContentService.MimeType.JSON);
}


// ============================================================
// 📌 Handle LINE event
// ============================================================
function handleLineEvent_(event) {
  if (!event) return;

  Logger.log('[handleLineEvent] type=' + event.type);

  if (event.type !== 'message') {
    Logger.log('[handleLineEvent] Ignore non-message event');
    return;
  }

  if (!event.message || event.message.type !== 'text') {
    Logger.log('[handleLineEvent] Ignore non-text message');
    return;
  }

  const text = (event.message.text || '').trim();
  const replyToken = event.replyToken;
  const source = event.source || {};
  const sessionId = source.groupId || source.roomId || source.userId;

  Logger.log(`[handleLineEvent] session=${sessionId} replyToken=${replyToken} text="${text}"`);

  if (!sessionId) {
    Logger.log('[handleLineEvent] No sessionId');
    return;
  }

  // คำสั่งทดสอบ LINE
  if (/^(ping|test|ทดสอบ)$/i.test(text)) {
    sendLine_(replyToken, sessionId, 'pong 🐒 LINE webhook + reply/push ใช้งานได้ครับ');
    return;
  }

  // เช็ก config ผ่าน LINE
  if (/^(check config|เช็กคอนฟิก|เช็คคอนฟิก)$/i.test(text)) {
    sendLine_(replyToken, sessionId, buildConfigReport_());
    return;
  }

  // ขอ ID ห้อง
  if (text === 'ขอไอดี') {
    sendLine_(replyToken, sessionId, 'ID แชทนี้คือ: ' + sessionId);
    return;
  }

  // manual backup
  if (/^back\s*up$/i.test(text)) {
    handleBackUp_(sessionId, replyToken);
    return;
  }

  // เก็บข้อความล่าสุดไว้ เผื่อพิมพ์ back up
  PropertiesService.getScriptProperties().setProperty(PROP_PENDING(sessionId), text);

  handleMessage_(text, sessionId, replyToken, source);
}


// ============================================================
// 🧠 Main message handler: AI First + Backup
// ============================================================
function handleMessage_(text, sessionId, replyToken, source) {
  // กันประโยคคำถามก่อน ไม่ให้ Backup ไปจับเวลาข้างในแล้วบันทึกงานมั่ว
  if (looksLikeQuestion_(text)) {
    const aiAnswer = callGeminiChat_(text);

    if (aiAnswer) {
      sendLine_(replyToken, sessionId, aiAnswer);
    } else {
      sendLine_(replyToken, sessionId, 'อันนี้เป็นคำถามครับ ไม่ได้บันทึกเป็นงานนะ 🐒');
    }

    return;
  }

  let taskData = null;
  let systemStatus = '';

  const aiResult = callGeminiTaskParser_(text);

  // Gemini ตอบว่าไม่ใช่งาน
  if (aiResult && aiResult.is_task === false) {
    sendLine_(replyToken, sessionId, aiResult.reply || 'มีอะไรให้ลิงช่วยจดไหมครับ? 🐒');
    return;
  }

  // Gemini อ่านงานครบ
  if (
    aiResult &&
    aiResult.is_task === true &&
    aiResult.hour !== null &&
    aiResult.hour !== undefined &&
    aiResult.task
  ) {
    taskData = normalizeTaskData_(aiResult, text);

    if (taskData && taskData.is_task === false && taskData.reply) {
      sendLine_(replyToken, sessionId, taskData.reply);
      return;
    }

    systemStatus = '✨ AI อ่านงานให้';
  }

  // ถ้า Gemini พัง / อ่านไม่ครบ ให้ใช้ Backup
  if (!taskData) {
    const backup = extractStrictTask_(text);

    if (backup) {
      if (backup.is_task === false && backup.reply) {
        sendLine_(replyToken, sessionId, backup.reply);
        return;
      }

      taskData = backup;
      systemStatus = aiResult
        ? '⚙️ Backup อัตโนมัติ: AI อ่านไม่ครบ'
        : '⚙️ Backup อัตโนมัติ: Gemini ใช้ไม่ได้ชั่วคราว';
    } else {
      sendLine_(
        replyToken,
        sessionId,
        'เจี๊ยก! ลิงยังอ่านงานกับเวลาไม่ออกครับ 🐒\n\nลองพิมพ์แบบนี้:\nลิง ไปซื้อของ 5ทุ่ม\nลิงไปซื้อของพรุ่งนี้สี่ทุ่ม\nทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง\nมาร์ช สอบAdvHydro 5/5 บ่ายโมง\n\nหมายเหตุ: งานเตือนต้องมีเวลา เช่น 5ทุ่ม / บ่ายโมง / 23:00'
      );
      return;
    }
  }

  saveTaskAndNotify_(taskData, sessionId, replyToken, source, systemStatus);
}


// ============================================================
// ❓ Question detector
// ============================================================
function looksLikeQuestion_(text) {
  text = String(text || '').trim();

  // คำถามที่ขึ้นต้นชัด ๆ
  if (/^(ทำไม|เพราะอะไร|คืออะไร|อะไรคือ|ยังไง|ทำไง|ต้องทำยังไง|ช่วยอธิบาย|อธิบาย|ถาม|สงสัย|ทำไมAI|ทำไม AI)/i.test(text)) {
    return true;
  }

  // มีเครื่องหมาย ?
  if (/[?？]$/.test(text)) {
    return true;
  }

  // ประโยคที่มี "ทำไม" ข้างใน
  if (/ทำไม/.test(text)) {
    return true;
  }

  return false;
}


// ============================================================
// 🔁 Manual Backup
// ============================================================
function handleBackUp_(sessionId, replyToken) {
  const props = PropertiesService.getScriptProperties();
  const pending = props.getProperty(PROP_PENDING(sessionId));

  if (!pending) {
    sendLine_(replyToken, sessionId, '🐒 ลิงหาข้อความก่อนหน้าไม่เจอครับ ลองพิมพ์งานใหม่ได้เลยนะครับ!');
    return;
  }

  Logger.log(`[handleBackUp] pending="${pending}"`);

  const result = extractStrictTask_(pending);

  if (!result) {
    sendLine_(
      replyToken,
      sessionId,
      '🙊 Backup ก็ยังอ่านไม่ออกครับ\n\nลองพิมพ์แบบนี้:\nลิง ไปซื้อของ 5ทุ่ม\nลิงไปซื้อของพรุ่งนี้สี่ทุ่ม\nทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง'
    );
    return;
  }

  if (result.is_task === false && result.reply) {
    sendLine_(replyToken, sessionId, result.reply);
    return;
  }

  props.deleteProperty(PROP_PENDING(sessionId));
  saveTaskAndNotify_(result, sessionId, replyToken, null, '⚙️ Backup manual');
}


// ============================================================
// 💾 Save Notion + Reply LINE
// ============================================================
function saveTaskAndNotify_(taskData, sessionId, replyToken, source, systemStatus) {
  try {
    if (!taskData.date_iso) {
      const target = buildTargetDate_(taskData.hour, taskData.minute || 0, /วันนี้/.test(taskData.raw_text || ''));

      if (!target) {
        sendLine_(replyToken, sessionId, 'เวลาที่พิมพ์มาผ่านไปแล้วครับ ถ้าจะจดงานวันนี้ให้ระบุเวลาที่ยังไม่ถึง หรือพิมพ์เป็นพรุ่งนี้แทนนะครับ 🐒');
        return;
      }

      taskData.date_iso = toIso_(target);
    }

    const notionPageId = createNotionTask_(taskData);
    const reminders = setupReminders_(taskData, sessionId, source);
    const dateStr = formatThaiDateTime_(taskData.date_iso);

    const confirmMsg =
      `✅ บันทึกงานแล้วนะครับ! 🐒\n` +
      `👤 ผู้รับผิดชอบ: ${taskData.assignee || 'ไม่ระบุ'}\n` +
      `📋 งาน: ${taskData.task}\n` +
      `⏰ กำหนด: ${dateStr}\n` +
      `⏳ แจ้งเตือนล่วงหน้า: ${reminders.midLabel}\n` +
      `🔔 แจ้งเตือนตรงเวลา: ${dateStr}\n\n` +
      `${systemStatus || ''}`;

    sendLine_(replyToken, sessionId, confirmMsg);
    Logger.log(`[saveTaskAndNotify] Saved Notion page=${notionPageId}`);

  } catch (err) {
    Logger.log('[saveTaskAndNotify] ERROR: ' + (err.stack || err.message || err));

    sendLine_(
      replyToken,
      sessionId,
      '❌ อ่านงานได้แล้ว แต่บันทึกลง Notion ไม่สำเร็จครับ\n\nสาเหตุจากระบบ:\n' +
      (err.message || err)
    );
  }
}


// ============================================================
// 🤖 Gemini: Task parser
// ============================================================
function callGeminiTaskParser_(userText) {
  const apiKey = CONFIG.GEMINI_KEY();

  if (!apiKey) {
    Logger.log('[callGeminiTaskParser] Missing GEMINI_API_KEY');
    return null;
  }

  const now = getNowBangkok_();
  const nowIso = Utilities.formatDate(now, CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
  const nowDisplay = Utilities.formatDate(now, CONFIG.TIMEZONE, 'EEEE d MMMM yyyy HH:mm');

  const systemPrompt = `
คุณคือ "น้องลิง" ผู้ช่วยบันทึกงานสำหรับกลุ่ม LINE ที่เชี่ยวชาญภาษาไทย
เวลาปัจจุบัน Bangkok: ${nowDisplay} (${nowIso})

ตอบกลับเป็น JSON object ล้วนๆ เท่านั้น ห้ามมี markdown หรือข้อความอื่น

Schema:
{"is_task": boolean, "task": string|null, "assignee": string|null, "hour": number|null, "minute": number, "date_iso": string|null, "reply": string|null}

กฎ:
- ถ้าเป็นคำสั่งให้ทำงาน/เตือนงานพร้อมเวลา ให้ is_task=true
- ถ้าเป็นการคุยเล่น/ทักทาย/คำถาม ให้ is_task=false และใส่ reply
- ห้ามบันทึกประโยคคำถามเป็นงาน เช่น "ทำไมAIใช้ไม่ได้กับคำว่า..."
- hour เป็น 0-23
- minute default = 0
- date_iso เป็น ISO 8601 พร้อม +07:00 หรือ null ก็ได้ถ้าไม่แน่ใจ
- ถ้าระบุ "วันนี้" แต่เวลานั้นผ่านไปแล้ว ให้ is_task=false และ reply ว่าเวลาผ่านไปแล้ว
- ถ้าไม่มีเวลา ให้ is_task=false และ reply ขอเวลาเพิ่ม
- ถ้าชื่อคนติดกับงาน เช่น "ลิงไปซื้อของพรุ่งนี้สี่ทุ่ม" ให้ assignee="ลิง", task="ไปซื้อของ"
- ถ้ามีวันที่ เช่น "5 พ.ค.", "5 พฤษภาคม", "5/5" ให้ใช้วันที่นั้น

การแปลงเวลา:
- บ่ายโมง = 13:00
- สี่โมง = 16:00 ถ้าไม่ได้เขียนว่าเช้า
- 5ทุ่ม / ห้าทุ่ม = 23:00
- สี่ทุ่ม = 22:00
- สามทุ่มครึ่ง = 21:30
- บ่ายสอง = 14:00
- ตีห้า = 05:00
- แปดโมงเช้า = 08:00
- เที่ยง = 12:00
- เที่ยงคืน = 00:00
- อีก 15 นาที = เพิ่มจากเวลาปัจจุบัน
- พรุ่งนี้ = วันถัดไป

ตัวอย่าง:
"ไง" -> {"is_task":false,"task":null,"assignee":null,"hour":null,"minute":0,"date_iso":null,"reply":"ไงครับ! มีอะไรให้น้องลิงช่วยจดไหมครับ 🐒"}
"ทำไมAIใช้ไม่ได้กับคำว่า ลิงไปซื้อของวันนี้สี่ทุ่ม" -> {"is_task":false,"task":null,"assignee":null,"hour":null,"minute":0,"date_iso":null,"reply":"อันนี้เป็นคำถามครับ ไม่ได้บันทึกเป็นงานนะ 🐒"}
"ลิงไปซื้อของพรุ่งนี้สี่ทุ่ม" -> {"is_task":true,"task":"ไปซื้อของ","assignee":"ลิง","hour":22,"minute":0,"date_iso":null,"reply":null}
"ทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง" -> {"is_task":true,"task":"สอบAdvHydro","assignee":"ทุกคน","hour":13,"minute":0,"date_iso":null,"reply":null}
"มาร์ช สอบAdvHydro 5/5 บ่ายโมง" -> {"is_task":true,"task":"สอบAdvHydro","assignee":"มาร์ช","hour":13,"minute":0,"date_iso":null,"reply":null}
`;

  try {
    const url = `${CONFIG.GEMINI_ENDPOINT}${CONFIG.GEMINI_MODEL}:generateContent?key=${apiKey}`;

    const payload = {
      contents: [
        {
          parts: [
            {
              text: `${systemPrompt}\n\nข้อความ: "${userText}"`
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 512
      }
    };

    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const raw = response.getContentText();

    Logger.log(`[callGeminiTaskParser] HTTP ${code}: ${raw.substring(0, 1000)}`);

    if (code < 200 || code >= 300) {
      return null;
    }

    const json = JSON.parse(raw);
    const content =
      json &&
      json.candidates &&
      json.candidates[0] &&
      json.candidates[0].content &&
      json.candidates[0].content.parts &&
      json.candidates[0].content.parts[0] &&
      json.candidates[0].content.parts[0].text
        ? json.candidates[0].content.parts[0].text
        : '';

    return parseGeminiJson_(content);

  } catch (err) {
    Logger.log('[callGeminiTaskParser] EXCEPTION: ' + (err.stack || err.message || err));
    return null;
  }
}


// ============================================================
// 🤖 Gemini: Chat answer for questions / casual
// ============================================================
function callGeminiChat_(userText) {
  const apiKey = CONFIG.GEMINI_KEY();

  if (!apiKey) {
    Logger.log('[callGeminiChat] Missing GEMINI_API_KEY');
    return null;
  }

  const prompt = `
คุณคือ "น้องลิง" บอทในกลุ่ม LINE
ตอบภาษาไทยสั้น ๆ เป็นกันเอง
ถ้าผู้ใช้ถามเรื่องระบบ ให้ตอบว่าอาจเกิดจาก AI parser อ่านไม่ครบหรือ fallback จับเวลาในประโยค แต่ตอนนี้จะไม่บันทึกคำถามเป็นงานแล้ว
ข้อความผู้ใช้: "${userText}"
`;

  try {
    const url = `${CONFIG.GEMINI_ENDPOINT}${CONFIG.GEMINI_MODEL}:generateContent?key=${apiKey}`;

    const payload = {
      contents: [
        {
          parts: [
            {
              text: prompt
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 256
      }
    };

    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const raw = response.getContentText();

    Logger.log(`[callGeminiChat] HTTP ${code}: ${raw.substring(0, 1000)}`);

    if (code < 200 || code >= 300) {
      return null;
    }

    const json = JSON.parse(raw);
    const content =
      json &&
      json.candidates &&
      json.candidates[0] &&
      json.candidates[0].content &&
      json.candidates[0].content.parts &&
      json.candidates[0].content.parts[0] &&
      json.candidates[0].content.parts[0].text
        ? json.candidates[0].content.parts[0].text
        : '';

    return content.trim() || null;

  } catch (err) {
    Logger.log('[callGeminiChat] EXCEPTION: ' + (err.stack || err.message || err));
    return null;
  }
}

function parseGeminiJson_(raw) {
  if (!raw) return null;

  const cleaned = raw
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch (e1) {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (e2) {
        Logger.log('[parseGeminiJson] Failed after regex: ' + raw.substring(0, 300));
      }
    }
  }

  return null;
}


// ============================================================
// 🧩 Normalize AI task result
// ============================================================
function normalizeTaskData_(data, rawText) {
  if (data.is_task === false) {
    return data;
  }

  let dateIso = data.date_iso;
  const hour = Number(data.hour);
  const minute = Number(data.minute || 0);

  if (!dateIso && data.hour !== null && data.hour !== undefined) {
    const explicitDate = parseExplicitThaiDate_(rawText || '', hour, minute);

    if (explicitDate) {
      dateIso = toIso_(explicitDate.date);
    } else {
      const forceToday = /วันนี้/.test(rawText || '');
      const target = buildTargetDate_(hour, minute, forceToday);

      if (!target) {
        return {
          is_task: false,
          reply: 'เวลาที่พิมพ์มาผ่านไปแล้วครับ ถ้าจะจดงานวันนี้ให้ระบุเวลาที่ยังไม่ถึง หรือพิมพ์เป็นพรุ่งนี้แทนนะครับ 🐒'
        };
      }

      applyDateWords_(target, rawText, hour, minute);
      dateIso = toIso_(target);
    }
  }

  return {
    is_task: true,
    task: data.task || 'Untitled Task',
    assignee: data.assignee || null,
    hour: hour,
    minute: minute,
    date_iso: dateIso,
    raw_text: rawText || '',
    reply: null
  };
}


// ============================================================
// 🔧 Backup Parser
// ============================================================
function extractStrictTask_(text) {
  if (!text) return null;

  const cleanText = normalizeThaiDigits_(String(text).trim());

  if (looksLikeQuestion_(cleanText)) {
    return {
      is_task: false,
      reply: 'อันนี้เป็นคำถามครับ ไม่ได้บันทึกเป็นงานนะ 🐒'
    };
  }

  // relative time: อีก 15 นาที / อีก 2 ชั่วโมง
  const relative = cleanText.match(/อีก\s*(\d+(?:\.\d+)?)\s*(นาที|ชั่วโมง)/);
  if (relative) {
    return buildRelativeTask_(cleanText, relative);
  }

  const timeInfo = parseThaiTime_(cleanText);

  if (!timeInfo) {
    Logger.log(`[extractStrictTask] No time found: ${cleanText}`);
    return null;
  }

  const explicitDate = parseExplicitThaiDate_(cleanText, timeInfo.hour, timeInfo.minute);

  let workText = cleanText
    .replace(timeInfo.matchedText, ' ')
    .replace(explicitDate ? explicitDate.matchedText : '', ' ')
    .replace(/วันนี้|พรุ่งนี้|มะรืนนี้|มะรืน/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!workText) return null;

  const nameTask = extractNameAndTask_(workText);

  let target;

  if (explicitDate) {
    target = explicitDate.date;
  } else {
    const forceToday = /วันนี้/.test(cleanText);
    target = buildTargetDate_(timeInfo.hour, timeInfo.minute, forceToday);

    if (!target) {
      return {
        is_task: false,
        reply: 'เวลาที่พิมพ์มาผ่านไปแล้วครับ ถ้าจะจดงานวันนี้ให้ระบุเวลาที่ยังไม่ถึง หรือพิมพ์เป็นพรุ่งนี้แทนนะครับ 🐒'
      };
    }

    applyDateWords_(target, cleanText, timeInfo.hour, timeInfo.minute);
  }

  return {
    is_task: true,
    assignee: nameTask.assignee,
    task: nameTask.task,
    hour: timeInfo.hour,
    minute: timeInfo.minute,
    date_iso: toIso_(target),
    raw_text: cleanText,
    reply: null
  };
}

function buildRelativeTask_(text, match) {
  const amount = parseFloat(match[1]);
  const unit = match[2];

  const now = getNowBangkok_();
  const addMs = unit === 'ชั่วโมง' ? amount * 3600000 : amount * 60000;
  const target = new Date(now.getTime() + addMs);

  const cleaned = text
    .replace(match[0], ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const nameTask = extractNameAndTask_(cleaned);

  return {
    is_task: true,
    assignee: nameTask.assignee,
    task: nameTask.task,
    hour: target.getHours(),
    minute: target.getMinutes(),
    date_iso: toIso_(target),
    raw_text: text,
    reply: null
  };
}

function extractNameAndTask_(text) {
  text = String(text || '').trim();

  // เพิ่มชื่อคนในกลุ่มตรงนี้ได้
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

  const parts = text.split(/\s+/).filter(Boolean);

  // แบบมีเว้นวรรค เช่น "มาร์ช สอบAdvHydro"
  if (parts.length >= 2 && parts[0].length <= 8) {
    return {
      assignee: parts[0],
      task: parts.slice(1).join(' ')
    };
  }

  // แบบไม่มีเว้นวรรค เช่น "ลิงไปซื้อของ"
  for (const name of KNOWN_ASSIGNEES) {
    if (text.startsWith(name) && text.length > name.length) {
      return {
        assignee: name,
        task: text.slice(name.length).trim()
      };
    }
  }

  return {
    assignee: null,
    task: text
  };
}

function parseThaiTime_(text) {
  let m, h, minute;

  // 23:00 / 23.00
  m = text.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
  if (m) {
    h = parseInt(m[1], 10);
    minute = parseInt(m[2], 10);

    if (h >= 0 && h <= 23 && minute >= 0 && minute <= 59) {
      return { hour: h, minute: minute, matchedText: m[0] };
    }
  }

  // 23 นาฬิกา / 8 นาฬิกา
  m = text.match(/(\d{1,2})\s*นาฬิกา/);
  if (m) {
    h = parseInt(m[1], 10);

    if (h >= 0 && h <= 23) {
      return { hour: h, minute: 0, matchedText: m[0] };
    }
  }

  // เที่ยงคืน
  m = text.match(/เที่ยงคืน/);
  if (m) {
    return { hour: 0, minute: 0, matchedText: m[0] };
  }

  // เที่ยง / เที่ยงตรง
  m = text.match(/เที่ยง(?:ตรง)?/);
  if (m) {
    return { hour: 12, minute: 0, matchedText: m[0] };
  }

  // บ่ายโมง / บ่ายโมงครึ่ง = 13:00 / 13:30
  m = text.match(/บ่าย\s*โมง\s*(ครึ่ง)?/);
  if (m) {
    return { hour: 13, minute: m[1] ? 30 : 0, matchedText: m[0] };
  }

  // 5ทุ่ม / ห้าทุ่ม / สามทุ่มครึ่ง
  m = text.match(/(\d{1,2}|หนึ่ง|นึง|สอง|สาม|สี่|ห้า)\s*ทุ่ม\s*(ครึ่ง)?/);
  if (m) {
    h = thaiNumberToInt_(m[1]);
    minute = m[2] ? 30 : 0;

    if (h >= 1 && h <= 5) {
      return { hour: h + 18, minute: minute, matchedText: m[0] };
    }
  }

  // ตีห้า / ตี 5 / ตีห้าครึ่ง
  m = text.match(/ตี\s*(\d{1,2}|หนึ่ง|นึง|สอง|สาม|สี่|ห้า|หก)\s*(ครึ่ง)?/);
  if (m) {
    h = thaiNumberToInt_(m[1]);
    minute = m[2] ? 30 : 0;

    if (h >= 1 && h <= 6) {
      return { hour: h, minute: minute, matchedText: m[0] };
    }
  }

  // บ่ายสอง / บ่าย 2 / บ่ายสองครึ่ง
  m = text.match(/บ่าย\s*(\d{1,2}|หนึ่ง|นึง|สอง|สาม|สี่|ห้า)\s*(โมง)?\s*(ครึ่ง)?/);
  if (m) {
    h = thaiNumberToInt_(m[1]);
    minute = m[3] ? 30 : 0;

    if (h >= 1 && h <= 5) {
      return { hour: h + 12, minute: minute, matchedText: m[0] };
    }
  }

  // หกโมงเย็น / สี่โมงเย็น / แปดโมงเช้า / สี่โมง / 4โมงครึ่ง
  m = text.match(/(\d{1,2}|หนึ่ง|นึง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|สิบเอ็ด|สิบสอง)\s*โมง\s*(เช้า|เย็น|ค่ำ)?\s*(ครึ่ง)?/);
  if (m) {
    h = thaiNumberToInt_(m[1]);
    const period = m[2] || '';
    minute = m[3] ? 30 : 0;

    if (h === null) return null;

    if (period === 'เช้า') {
      if (h >= 1 && h <= 11) {
        return { hour: h, minute: minute, matchedText: m[0] };
      }
    }

    if (period === 'เย็น' || period === 'ค่ำ') {
      if (h >= 1 && h <= 6) h += 12;
      return { hour: h, minute: minute, matchedText: m[0] };
    }

    // heuristic:
    // สี่โมง = 16:00, ห้าโมง = 17:00, หกโมง = 18:00
    // เจ็ดโมง/แปดโมง/เก้าโมง = เช้า
    if (h >= 1 && h <= 6) {
      h += 12;
    }

    if (h >= 0 && h <= 23) {
      return { hour: h, minute: minute, matchedText: m[0] };
    }
  }

  return null;
}


// ============================================================
// 📅 Thai explicit date parser
// รองรับ:
// - 5 พ.ค.
// - 5 พฤษภาคม
// - 5 พ.ค. 2026
// - 5 พ.ค. 2569
// - 5/5
// - 05/05/2026
// ============================================================
function parseExplicitThaiDate_(text, hour, minute) {
  text = normalizeThaiDigits_(String(text || ''));

  const monthPattern =
    '(ม\\.?ค\\.?|ก\\.?พ\\.?|มี\\.?ค\\.?|เม\\.?ย\\.?|พ\\.?ค\\.?|มิ\\.?ย\\.?|ก\\.?ค\\.?|ส\\.?ค\\.?|ก\\.?ย\\.?|ต\\.?ค\\.?|พ\\.?ย\\.?|ธ\\.?ค\\.?|' +
    'มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)';

  // 5 พ.ค. / 5 พฤษภาคม / 5 พ.ค. 2026
  let re = new RegExp('(\\d{1,2})\\s*' + monthPattern + '\\s*(\\d{2,4})?', 'i');
  let m = text.match(re);

  if (m) {
    const day = parseInt(m[1], 10);
    const month = thaiMonthToNumber_(m[2]);
    let year = m[3] ? parseInt(m[3], 10) : null;

    if (!month || day < 1 || day > 31) return null;

    if (year && year < 100) year += 2000;
    if (year && year > 2400) year -= 543; // เผื่อใส่ พ.ศ.

    const now = getNowBangkok_();
    if (!year) year = now.getFullYear();

    let target = new Date(now);
    target.setFullYear(year, month - 1, day);
    target.setHours(Number(hour), Number(minute || 0), 0, 0);

    // ถ้าไม่ใส่ปี แล้ววันนั้นผ่านไปแล้ว ให้ข้ามไปปีหน้า
    if (!m[3] && target.getTime() < now.getTime() - 60000) {
      target.setFullYear(year + 1, month - 1, day);
    }

    return {
      date: target,
      matchedText: m[0]
    };
  }

  // 5/5 หรือ 05/05
  m = text.match(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/);

  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    let year = m[3] ? parseInt(m[3], 10) : null;

    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    if (year && year < 100) year += 2000;
    if (year && year > 2400) year -= 543;

    const now = getNowBangkok_();
    if (!year) year = now.getFullYear();

    let target = new Date(now);
    target.setFullYear(year, month - 1, day);
    target.setHours(Number(hour), Number(minute || 0), 0, 0);

    if (!m[3] && target.getTime() < now.getTime() - 60000) {
      target.setFullYear(year + 1, month - 1, day);
    }

    return {
      date: target,
      matchedText: m[0]
    };
  }

  return null;
}

function thaiMonthToNumber_(monthText) {
  const key = String(monthText || '').replace(/\./g, '').trim();

  const map = {
    'มค': 1,
    'กพ': 2,
    'มีค': 3,
    'เมย': 4,
    'พค': 5,
    'มิย': 6,
    'กค': 7,
    'สค': 8,
    'กย': 9,
    'ตค': 10,
    'พย': 11,
    'ธค': 12,

    'มกราคม': 1,
    'กุมภาพันธ์': 2,
    'มีนาคม': 3,
    'เมษายน': 4,
    'พฤษภาคม': 5,
    'มิถุนายน': 6,
    'กรกฎาคม': 7,
    'สิงหาคม': 8,
    'กันยายน': 9,
    'ตุลาคม': 10,
    'พฤศจิกายน': 11,
    'ธันวาคม': 12
  };

  return map[key] || null;
}

function normalizeThaiDigits_(text) {
  const map = {
    '๐': '0',
    '๑': '1',
    '๒': '2',
    '๓': '3',
    '๔': '4',
    '๕': '5',
    '๖': '6',
    '๗': '7',
    '๘': '8',
    '๙': '9'
  };

  return text.replace(/[๐-๙]/g, d => map[d]);
}

function thaiNumberToInt_(raw) {
  if (!raw) return null;

  raw = normalizeThaiDigits_(String(raw).trim());

  if (/^\d+$/.test(raw)) {
    return parseInt(raw, 10);
  }

  const map = {
    'ศูนย์': 0,
    'หนึ่ง': 1,
    'นึง': 1,
    'เอ็ด': 1,
    'สอง': 2,
    'สาม': 3,
    'สี่': 4,
    'ห้า': 5,
    'หก': 6,
    'เจ็ด': 7,
    'แปด': 8,
    'เก้า': 9,
    'สิบ': 10,
    'สิบเอ็ด': 11,
    'สิบสอง': 12
  };

  return map[raw] !== undefined ? map[raw] : null;
}


// ============================================================
// 📦 Notion
// ============================================================
function createNotionTask_(taskData) {
  const token = CONFIG.NOTION_KEY();
  const db = CONFIG.NOTION_DB();

  if (!token) throw new Error('Missing Script Property: NOTION_API_KEY');
  if (!db) throw new Error('Missing Script Property: NOTION_DATABASE_ID');

  const url = `${CONFIG.NOTION_BASE}/pages`;

  const properties = {
    'Task Name': {
      title: [
        {
          text: {
            content: taskData.task || 'Untitled Task'
          }
        }
      ]
    },
    'Date': {
      date: {
        start: taskData.date_iso
      }
    }
  };

  if (taskData.assignee) {
    properties['Assignee'] = {
      select: {
        name: taskData.assignee
      }
    };
  }

  const payload = {
    parent: {
      database_id: db
    },
    properties: properties
  };

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': CONFIG.NOTION_VERSION
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  const raw = response.getContentText();

  Logger.log(`[createNotionTask] HTTP ${code}: ${raw.substring(0, 1000)}`);

  let body = {};
  try {
    body = JSON.parse(raw);
  } catch (e) {}

  if (code < 200 || code >= 300) {
    throw new Error(`Notion API error ${code}: ${body.message || raw}`);
  }

  return body.id || 'unknown';
}


// ============================================================
// ⏰ Reminders
// ============================================================
function setupReminders_(taskData, sessionId, source) {
  const targetDate = new Date(taskData.date_iso);
  const now = getNowBangkok_();
  const diffMs = targetDate.getTime() - now.getTime();

  const MIN_MS = 2 * 60 * 1000;

  let midTrigger = null;
  let finalTrigger = null;
  let midLabel = 'ทันที (เวลาใกล้มาก)';

  cleanupOldTriggersIfTooMany_();

  if (diffMs > MIN_MS * 2) {
    const midDate = new Date(now.getTime() + diffMs / 2);
    midLabel = formatThaiDateTime_(toIso_(midDate));
    midTrigger = ScriptApp.newTrigger('fireReminderMid')
      .timeBased()
      .at(midDate)
      .create();
  }

  if (diffMs > MIN_MS) {
    finalTrigger = ScriptApp.newTrigger('fireReminderFinal')
      .timeBased()
      .at(targetDate)
      .create();
  }

  const meta = {
    assignee: taskData.assignee,
    task: taskData.task,
    date_iso: taskData.date_iso,
    sessionId: sessionId,
    source: source ? { userId: source.userId, groupId: source.groupId, roomId: source.roomId } : null,
    midId: midTrigger ? midTrigger.getUniqueId() : null,
    finalId: finalTrigger ? finalTrigger.getUniqueId() : null
  };

  if (midTrigger) {
    PropertiesService.getScriptProperties()
      .setProperty(PROP_REMINDER(midTrigger.getUniqueId()), JSON.stringify(meta));
  }

  if (finalTrigger) {
    PropertiesService.getScriptProperties()
      .setProperty(PROP_REMINDER(finalTrigger.getUniqueId()), JSON.stringify(meta));
  }

  Logger.log(`[setupReminders] mid=${meta.midId} final=${meta.finalId}`);

  return { midLabel };
}

function fireReminderMid(e) {
  const triggerId = e && e.triggerUid;
  const meta = getReminderMeta_(triggerId);
  if (!meta) return;

  const timeStr = formatThaiDateTime_(meta.date_iso);
  const msg =
    `⏳ แจ้งเตือนล่วงหน้าครับ! 🐒\n` +
    `👤 ${meta.assignee || 'ทีม'} อย่าลืมงาน: ${meta.task}\n` +
    `⏰ กำหนด: ${timeStr}`;

  pushLine_(meta.sessionId, msg);
  cleanupTrigger_(triggerId);
}

function fireReminderFinal(e) {
  const triggerId = e && e.triggerUid;
  const meta = getReminderMeta_(triggerId);
  if (!meta) return;

  const timeStr = formatThaiDateTime_(meta.date_iso);
  const msg =
    `🔔 ถึงเวลาแล้วครับ! 🐒\n` +
    `👤 ${meta.assignee || 'ทีม'} ถึงเวลาแล้วสำหรับ: ${meta.task}\n` +
    `⏰ ${timeStr}`;

  pushLine_(meta.sessionId, msg);
  cleanupTrigger_(triggerId);
}

function getReminderMeta_(triggerId) {
  if (!triggerId) return null;

  const raw = PropertiesService.getScriptProperties().getProperty(PROP_REMINDER(triggerId));

  if (!raw) {
    Logger.log(`[getReminderMeta] No meta for trigger ${triggerId}`);
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (err) {
    Logger.log('[getReminderMeta] JSON error: ' + err.message);
    return null;
  }
}

function cleanupTrigger_(triggerId) {
  try {
    ScriptApp.getProjectTriggers()
      .filter(t => t.getUniqueId() === triggerId)
      .forEach(t => ScriptApp.deleteTrigger(t));

    PropertiesService.getScriptProperties().deleteProperty(PROP_REMINDER(triggerId));

  } catch (err) {
    Logger.log('[cleanupTrigger] ' + err.message);
  }
}

function cleanupOldTriggersIfTooMany_() {
  const triggers = ScriptApp.getProjectTriggers();

  if (triggers.length <= CONFIG.MAX_TRIGGERS) return;

  let deleted = 0;

  triggers.forEach(t => {
    if (deleted >= 5) return;

    const fn = t.getHandlerFunction();

    if (fn === 'fireReminderMid' || fn === 'fireReminderFinal') {
      ScriptApp.deleteTrigger(t);
      deleted++;
    }
  });

  Logger.log(`[cleanupOldTriggersIfTooMany] deleted=${deleted}`);
}


// ============================================================
// 📡 LINE helpers
// ============================================================
function sendLine_(replyToken, fallbackTarget, message) {
  const replyResult = replyLine_(replyToken, message);

  if (replyResult.ok) {
    return;
  }

  Logger.log(`[sendLine] reply failed, fallback to push. reason=${replyResult.statusCode} ${replyResult.body}`);

  if (fallbackTarget) {
    pushLine_(fallbackTarget, message);
  }
}

function replyLine_(replyToken, message) {
  if (!replyToken) {
    Logger.log('[replyLine] Missing replyToken');
    return { ok: false, statusCode: 'NO_REPLY_TOKEN', body: '' };
  }

  const token = CONFIG.LINE_TOKEN();

  if (!token) {
    Logger.log('[replyLine] Missing LINE_CHANNEL_ACCESS_TOKEN in Script Properties');
    return { ok: false, statusCode: 'NO_LINE_TOKEN', body: '' };
  }

  try {
    const response = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: `Bearer ${token}`
      },
      payload: JSON.stringify({
        replyToken: replyToken,
        messages: [
          {
            type: 'text',
            text: String(message).slice(0, 4900)
          }
        ]
      }),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const body = response.getContentText();

    Logger.log(`[replyLine] HTTP ${code}: ${body}`);

    return {
      ok: code >= 200 && code < 300,
      statusCode: code,
      body: body
    };

  } catch (err) {
    Logger.log('[replyLine] EXCEPTION: ' + (err.stack || err.message || err));
    return {
      ok: false,
      statusCode: 'EXCEPTION',
      body: err.message || String(err)
    };
  }
}

function pushLine_(target, message) {
  if (!target) {
    Logger.log('[pushLine] Missing target');
    return { ok: false, statusCode: 'NO_TARGET', body: '' };
  }

  const token = CONFIG.LINE_TOKEN();

  if (!token) {
    Logger.log('[pushLine] Missing LINE_CHANNEL_ACCESS_TOKEN in Script Properties');
    return { ok: false, statusCode: 'NO_LINE_TOKEN', body: '' };
  }

  try {
    const response = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: `Bearer ${token}`
      },
      payload: JSON.stringify({
        to: target,
        messages: [
          {
            type: 'text',
            text: String(message).slice(0, 4900)
          }
        ]
      }),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const body = response.getContentText();

    Logger.log(`[pushLine] HTTP ${code}: ${body}`);

    return {
      ok: code >= 200 && code < 300,
      statusCode: code,
      body: body
    };

  } catch (err) {
    Logger.log('[pushLine] EXCEPTION: ' + (err.stack || err.message || err));
    return {
      ok: false,
      statusCode: 'EXCEPTION',
      body: err.message || String(err)
    };
  }
}


// ============================================================
// 🕐 Date helpers
// ============================================================
function getNowBangkok_() {
  return new Date(
    new Date().toLocaleString('en-US', { timeZone: CONFIG.TIMEZONE })
  );
}

function buildTargetDate_(hour, minute, forceToday) {
  const now = getNowBangkok_();
  const target = new Date(now);

  target.setHours(Number(hour), Number(minute || 0), 0, 0);

  if (target.getTime() < now.getTime() - 60000) {
    if (forceToday) {
      return null;
    }

    target.setDate(target.getDate() + 1);
  }

  return target;
}

function applyDateWords_(target, text, hour, minute) {
  const now = getNowBangkok_();

  if (/พรุ่งนี้/.test(text || '')) {
    target.setFullYear(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    target.setHours(Number(hour), Number(minute || 0), 0, 0);
  }

  if (/มะรืน|มะรืนนี้/.test(text || '')) {
    target.setFullYear(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    target.setHours(Number(hour), Number(minute || 0), 0, 0);
  }
}

function toIso_(date) {
  return Utilities.formatDate(date, CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss'+07:00'");
}

function formatThaiDateTime_(isoStr) {
  if (!isoStr) return 'ไม่ระบุ';

  try {
    const d = new Date(isoStr);
    return Utilities.formatDate(d, CONFIG.TIMEZONE, "EEE d MMM yyyy, HH:mm 'น.'");
  } catch (err) {
    return isoStr;
  }
}


// ============================================================
// ⚙️ Script Properties helpers / Tests
// ============================================================
function getScriptProp_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function buildConfigReport_() {
  const names = [
    'LINE_CHANNEL_ACCESS_TOKEN',
    'GEMINI_API_KEY',
    'NOTION_API_KEY',
    'NOTION_DATABASE_ID'
  ];

  const lines = names.map(name => {
    const value = getScriptProp_(name);
    return `${value ? '✅' : '❌'} ${name}: ${value ? 'found' : 'missing'}`;
  });

  return 'CONFIG CHECK 🐒\n' + lines.join('\n');
}

// Run manually from Apps Script editor first.
function testConfigOnce() {
  Logger.log(buildConfigReport_());
  testBackupParser();
}

// Run manually from Apps Script editor.
function testBackupParser() {
  const samples = [
    'ลิง ไปซื้อของ 5ทุ่ม',
    'ลิงไปซื้อของพรุ่งนี้สี่ทุ่ม',
    'ลิง ไปซื้อของ 23:00',
    'ทุกคน สอบAdvHydro 5 พ.ค. บ่ายโมง',
    'มาร์ช สอบAdvHydro 5 พ.ค. บ่ายโมง',
    'ทุกคน สอบAdvHydro 5/5 บ่ายโมง',
    'ก ไปซื้อน้องคิว พรุ่งนี้สามทุ่มครึ่ง',
    'ซักผ้า อีก 15 นาที',
    'ทำไมAIใช้ไม่ได้กับคำว่า ลิงไปซื้อของวันนี้สี่ทุ่ม'
  ];

  samples.forEach(s => {
    Logger.log(s + ' => ' + JSON.stringify(extractStrictTask_(s)));
  });
}

// Optional manual push test.
// ใส่ groupId/userId จริงแทน TARGET_ID ก่อนกด Run
function testPushLineManual() {
  const TARGET_ID = 'PASTE_GROUP_OR_USER_ID_HERE';
  pushLine_(TARGET_ID, 'ทดสอบ push จาก Apps Script 🐒');
}
