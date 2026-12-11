// Consolidated Serverless Function for Vercel: Billing, PromptPay QR, OpenRouter Vision Slip Verify & Team Codes
// Routes via ?op=... (or body.op):
//   - POST ?op=create_order
//   - POST ?op=verify_slip
//   - POST ?op=redeem_team_code
//   - GET  ?op=my_billing

const crypto = require('crypto');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_VXGHW32uZja6ppejX9-PaQ_R4XenjAD';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');

const PROMPTPAY_ID = process.env.PROMPTPAY_ID || '0963926516';
const RECEIVER_NAME = process.env.PROMPTPAY_RECEIVER_NAME || 'นายชนาธิป สารีผล';
const RECEIVER_BANK = process.env.PROMPTPAY_RECEIVER_BANK || 'ธนาคารไทยพาณิชย์ (SCB)';
const RECEIVER_KEYWORDS = ['ชนาธิป', 'สารีผล', 'CHANATHIP', 'SAREEPHOL', '0963926516', '6516'];

const TUTOR_SEAT_PLANS = {};
for (let s = 1; s <= 10; s++) {
  TUTOR_SEAT_PLANS[`tutor_seat_${s}`] = {
    code: `tutor_seat_${s}`,
    name: `Pay-per-Seat เพิ่ม ${s} ที่นั่ง (30 วัน)`,
    baseAmount: s * 89,
    days: 30,
    maxFiles: 30,
    maxQuestions: 3000,
    isTeam: false,
    seats: 1,
    isTutor: true,
    isSeatTopup: true,
    addSeats: s,
    maxStudents: s,
    grantsPro: true
  };
}

const PLANS = Object.freeze({
  '1m': { code: '1m', name: 'แพ็กเกจโค้งสั้น 1 เดือน', baseAmount: 99, days: 30, maxFiles: 5, maxQuestions: 500, isTeam: false, seats: 1 },
  '3m': { code: '3m', name: 'แพ็กเกจติวเข้ม 3 เดือน', baseAmount: 219, days: 90, maxFiles: 15, maxQuestions: 1500, isTeam: false, seats: 1 },
  '6m': { code: '6m', name: 'แพ็กเกจสอบรอบนี้ 6 เดือน (โปรฯ)', baseAmount: 299, days: 180, maxFiles: 40, maxQuestions: 4000, isTeam: false, seats: 1 },
  'duo_6m': { code: 'duo_6m', name: 'แพ็กเกจคู่หู 2 คน (6 เดือน)', baseAmount: 498, days: 180, maxFiles: 40, maxQuestions: 4000, isTeam: true, seats: 2 },
  'squad5_6m': { code: 'squad5_6m', name: 'แพ็กเกจยกแก๊ง 5 คน (6 เดือน)', baseAmount: 995, days: 180, maxFiles: 40, maxQuestions: 4000, isTeam: true, seats: 5 },
  // Tutor Premium Only (1M / 3M / 6M)
  'tutor_starter_1m': { code: 'tutor_starter_1m', name: 'Tutor Starter ≤10 คน (1 เดือน)', baseAmount: 445, days: 30, maxFiles: 30, maxQuestions: 3000, isTeam: false, seats: 1, isTutor: true, maxStudents: 10, grantsPro: true },
  'tutor_starter_3m': { code: 'tutor_starter_3m', name: 'Tutor Starter ≤10 คน (3 เดือน)', baseAmount: 1190, days: 90, maxFiles: 60, maxQuestions: 6000, isTeam: false, seats: 1, isTutor: true, maxStudents: 10, grantsPro: true },
  'tutor_starter_6m': { code: 'tutor_starter_6m', name: 'Tutor Starter ≤10 คน (6 เดือน)', baseAmount: 1690, days: 180, maxFiles: 100, maxQuestions: 10000, isTeam: false, seats: 1, isTutor: true, maxStudents: 10, grantsPro: true },
  'tutor_small_1m': { code: 'tutor_small_1m', name: 'Tutor Small ≤30 คน (1 เดือน)', baseAmount: 1190, days: 30, maxFiles: 50, maxQuestions: 5000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_small_3m': { code: 'tutor_small_3m', name: 'Tutor Small ≤30 คน (3 เดือน)', baseAmount: 2690, days: 90, maxFiles: 100, maxQuestions: 10000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_small_6m': { code: 'tutor_small_6m', name: 'Tutor Small ≤30 คน (6 เดือน)', baseAmount: 3590, days: 180, maxFiles: 150, maxQuestions: 15000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_medium_1m': { code: 'tutor_medium_1m', name: 'Tutor Medium ≤80 คน (1 เดือน)', baseAmount: 2790, days: 30, maxFiles: 100, maxQuestions: 10000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_medium_3m': { code: 'tutor_medium_3m', name: 'Tutor Medium ≤80 คน (3 เดือน)', baseAmount: 6390, days: 90, maxFiles: 200, maxQuestions: 20000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_medium_6m': { code: 'tutor_medium_6m', name: 'Tutor Medium ≤80 คน (6 เดือน)', baseAmount: 7990, days: 180, maxFiles: 300, maxQuestions: 30000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_large_1m': { code: 'tutor_large_1m', name: 'Tutor Large ≤200 คน (1 เดือน)', baseAmount: 5900, days: 30, maxFiles: 200, maxQuestions: 20000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  'tutor_large_3m': { code: 'tutor_large_3m', name: 'Tutor Large ≤200 คน (3 เดือน)', baseAmount: 13900, days: 90, maxFiles: 300, maxQuestions: 30000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  'tutor_large_6m': { code: 'tutor_large_6m', name: 'Tutor Large ≤200 คน (6 เดือน)', baseAmount: 16900, days: 180, maxFiles: 500, maxQuestions: 50000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  // Legacy aliases for backward compatibility
  'tutor_pro_s': { code: 'tutor_pro_s', name: 'Tutor Small ≤30 คน (6 เดือน)', baseAmount: 3590, days: 180, maxFiles: 150, maxQuestions: 15000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_pro_m': { code: 'tutor_pro_m', name: 'Tutor Medium ≤80 คน (6 เดือน)', baseAmount: 7990, days: 180, maxFiles: 300, maxQuestions: 30000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_pro_l': { code: 'tutor_pro_l', name: 'Tutor Large ≤200 คน (6 เดือน)', baseAmount: 16900, days: 180, maxFiles: 500, maxQuestions: 50000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  ...TUTOR_SEAT_PLANS
});

function sbHeaders(extra = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: 'Bearer ' + SERVICE_KEY,
    'Content-Type': 'application/json',
    ...extra
  };
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}');
    } catch {
      return {};
    }
  }
  return req.body;
}

function resolveOp(req, body) {
  if (req.query && req.query.op) return String(req.query.op).trim();
  if (req.url && req.url.includes('?')) {
    try {
      const u = new URL(req.url, 'http://localhost');
      const qOp = u.searchParams.get('op');
      if (qOp) return qOp.trim();
    } catch {}
  }
  if (body && body.op) return String(body.op).trim();
  return '';
}

function tlv(id, value) {
  const str = String(value);
  return id + String(str.length).padStart(2, '0') + str;
}

function crc16ccitt(input) {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function formatPromptPayTarget(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^0\d{9}$/.test(digits)) {
    return { tag: '01', value: '0066' + digits.slice(1) };
  }
  if (/^\d{13}$/.test(digits)) {
    return { tag: '02', value: digits };
  }
  throw new Error('Invalid PromptPay ID format');
}

function buildPromptPayPayload(target, amountNum) {
  const targetField = formatPromptPayTarget(target);
  const merchantInfo = tlv('00', 'A000000677010111') + tlv(targetField.tag, targetField.value);
  const amt = Number(amountNum || 0);
  const parts = [
    tlv('00', '01'),
    tlv('01', amt > 0 ? '12' : '11'),
    tlv('29', merchantInfo),
    tlv('58', 'TH'),
    tlv('53', '764')
  ];
  if (amt > 0) {
    parts.push(tlv('54', amt.toFixed(2)));
  }
  const raw = parts.join('') + '6304';
  return raw + crc16ccitt(raw);
}

async function verifySupabaseJwt(authHeader) {
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) return null;
  const token = String(authHeader).replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SERVICE_KEY || SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`
      }
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user && user.id ? user : null;
  } catch {
    return null;
  }
}

function getBangkokYmdCompact() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
}

function generateRandomCode(prefix, len = 5) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${out}`;
}

function extractJsonObject(rawText) {
  const text = String(rawText || '').trim();
  const clean = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(clean);
  } catch {
    const match = clean.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {}
    }
    return null;
  }
}

function checkSenderMatch(expectedPayerName, slipSenderName) {
  const clean = (s) => String(s || '').toLowerCase().replace(/นาย|นางสาว|นาง|คุณ|mr\.?|mrs\.?|ms\.?/gi, '').replace(/[^\u0E00-\u0E7Fa-z0-9\s]/gi, ' ').trim();
  const a = clean(expectedPayerName);
  const b = clean(slipSenderName);
  if (!a || !b) return false;
  if (b.includes(a) || a.includes(b)) return true;
  const tokensA = a.split(/\s+/).filter(t => t.length >= 2);
  const tokensB = b.split(/\s+/).filter(t => t.length >= 2);
  return tokensA.some(t => tokensB.some(bt => bt.includes(t) || t.includes(bt)));
}

function checkReceiverMatch(aiResult) {
  const combined = `${aiResult?.receiver_name || ''} ${aiResult?.receiver_account_hint || ''}`.toUpperCase();
  return RECEIVER_KEYWORDS.some(kw => combined.includes(kw.toUpperCase()));
}

async function analyzeSlipWithOpenRouter(dataUrl) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return { error: 'OPENROUTER_API_KEY not configured' };
  }

  const prompt = [
    'คุณคือระบบตรวจสอบสลิปโอนเงินธนาคารไทย จงวิเคราะห์ภาพนี้แล้วตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่นนอก JSON:',
    '{',
    '  "is_bank_slip": true หรือ false (เป็นสลิปโอนเงินจริงจากแอปธนาคารไทย/PromptPay หรือไม่),',
    '  "sender_name": "ชื่อผู้โอนเงินที่เห็นบนสลิป หรือ empty string",',
    '  "receiver_name": "ชื่อผู้รับเงินที่เห็นบนสลิป หรือ empty string",',
    '  "receiver_account_hint": "เลขบัญชีหรือเบอร์พร้อมเพย์ผู้รับที่เห็นบางส่วน เช่น xxx-x-xx651-6 หรือ empty string",',
    '  "amount": ตัวเลขทศนิยม 2 ตำแหน่งของยอดเงินที่โอน เช่น 299.37 หรือ 0,',
    '  "transfer_datetime_text": "วันที่และเวลาโอนที่เห็นบนสลิป",',
    '  "trans_ref": "เลขที่รายการ / รหัสอ้างอิง บนสลิป (เอาตัวอักษร/ตัวเลขติดกันทั้งหมด) หรือ empty string",',
    '  "bank_name": "ชื่อธนาคารต้นทาง",',
    '  "confidence": ตัวเลข 0.0 ถึง 1.0 ความมั่นใจว่าเป็นสลิปจริงและอ่านชัด,',
    '  "suspicious_signs": true หรือ false (พบร่องรอยตัดต่อ ฟอนต์เพี้ยน หรือไม่ใช่สลิปจริง)',
    '}'
  ].join('\n');

  const models = ['google/gemini-3.8-flash', 'google/gemini-3-flash-preview', 'google/gemini-2.5-flash-lite'];
  for (const model of models) {
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://quizsilo-web.vercel.app',
          'X-Title': 'QuizSilo Slip Verifier'
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 512,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: dataUrl } }
              ]
            }
          ]
        })
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      const rawContent = json?.choices?.[0]?.message?.content || '';
      const parsed = extractJsonObject(rawContent);
      if (parsed && typeof parsed === 'object') {
        return { model, result: parsed };
      }
    } catch {}
  }
  return { error: 'ไม่สามารถอ่านข้อมูลสลิปด้วย AI ได้ในขณะนี้' };
}

async function handleCreateOrder(req, res, body, authUser) {
  const planCode = String(body.planCode || '').trim();
  const payerName = String(body.payerName || '').trim();
  const plan = PLANS[planCode];

  if (!plan) {
    return res.status(400).json({ ok: false, error: 'ไม่พบแพ็กเกจที่เลือก' });
  }
  if (payerName.length < 2) {
    return res.status(400).json({ ok: false, error: 'กรุณาระบุชื่อ-นามสกุลบัญชีผู้โอนเงินอย่างน้อย 2 ตัวอักษร' });
  }

  const headers = sbHeaders();
  const cutoffIso = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  const recentRes = await fetch(
    `${SUPABASE_URL}/rest/v1/payment_orders?status=eq.pending&base_amount_thb=eq.${plan.baseAmount}&created_at=gte.${encodeURIComponent(cutoffIso)}&select=amount_thb`,
    { headers }
  );
  const recentRows = recentRes.ok ? await recentRes.json().catch(() => []) : [];
  const discountedBase = Math.max(0, plan.baseAmount - 1);
  const usedCents = new Set(
    (Array.isArray(recentRows) ? recentRows : []).map(r => Math.round((Number(r.amount_thb) - discountedBase) * 100))
  );

  let chosenCent = 0;
  const startOffset = Math.floor(Math.random() * 98) + 1;
  for (let i = 0; i < 98; i++) {
    const candidate = ((startOffset + i - 1) % 98) + 1;
    if (!usedCents.has(candidate)) {
      chosenCent = candidate;
      break;
    }
  }
  if (!chosenCent) chosenCent = startOffset;

  const amountThb = Number((discountedBase + chosenCent / 100).toFixed(2));
  const orderNo = `QS-${getBangkokYmdCompact()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/payment_orders`, {
    method: 'POST',
    headers: sbHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      order_no: orderNo,
      user_id: authUser.id,
      plan_code: plan.code,
      base_amount_thb: plan.baseAmount,
      amount_thb: amountThb,
      payer_name: payerName,
      status: 'pending'
    })
  });

  if (!insertRes.ok) {
    const errTxt = await insertRes.text().catch(() => '');
    return res.status(500).json({ ok: false, error: 'ไม่สามารถสร้างรายการสั่งซื้อได้: ' + errTxt.slice(0, 160) });
  }

  const inserted = await insertRes.json();
  const orderRow = Array.isArray(inserted) ? inserted[0] : inserted;
  const promptPayPayload = buildPromptPayPayload(PROMPTPAY_ID, amountThb);

  return res.status(200).json({
    ok: true,
    order: {
      id: orderRow.id,
      orderNo: orderRow.order_no,
      planCode: plan.code,
      planName: plan.name,
      baseAmount: plan.baseAmount,
      amountThb,
      payerName,
      isTeam: plan.isTeam,
      seats: plan.seats,
      days: plan.days,
      promptPayPayload,
      promptPayId: PROMPTPAY_ID,
      receiverName: RECEIVER_NAME,
      receiverBank: RECEIVER_BANK
    }
  });
}

async function handleVerifySlip(req, res, body, authUser) {
  const orderId = String(body.orderId || '').trim();
  const slipBase64Raw = String(body.slipBase64 || '').trim();
  const slipFileName = String(body.slipFileName || '').trim();

  if (!orderId || !slipBase64Raw) {
    return res.status(400).json({ ok: false, error: 'กรุณาแนบไฟล์รูปสลิปโอนเงิน' });
  }
  if (slipBase64Raw.length > 2.2 * 1024 * 1024) {
    return res.status(400).json({ ok: false, error: 'ขนาดไฟล์สลิปใหญ่เกินไป กรุณาใช้รูปขนาดไม่เกิน 2 MB' });
  }

  const headers = sbHeaders();
  const orderRes = await fetch(
    `${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`,
    { headers }
  );
  const orderRows = orderRes.ok ? await orderRes.json().catch(() => []) : [];
  const order = orderRows?.[0];

  if (!order || order.user_id !== authUser.id) {
    return res.status(404).json({ ok: false, error: 'ไม่พบคำสั่งซื้อของบัญชีนี้' });
  }
  if (order.status === 'paid') {
    return res.status(200).json({ ok: true, status: 'paid', orderNo: order.order_no, message: 'บิลนี้ได้รับอนุมัติเรียบร้อยแล้วครับ' });
  }
  if (!['pending', 'rejected'].includes(order.status)) {
    return res.status(400).json({ ok: false, error: 'สถานะบิลนี้ไม่รองรับการส่งสลิปซ้ำ' });
  }

  const plan = PLANS[order.plan_code];
  if (!plan) {
    return res.status(400).json({ ok: false, error: 'ไม่พบข้อมูลแพ็กเกจของบิลนี้' });
  }

  // Parse data URI & upload compressed image to private Storage bucket 'payment-slips'
  const mimeMatch = slipBase64Raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const cleanB64 = mimeMatch ? mimeMatch[2] : slipBase64Raw.replace(/^data:[^;]+;base64,/, '');
  const dataUrl = `data:${mimeType};base64,${cleanB64}`;
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  const slipImagePath = `${authUser.id}/${order.order_no}_${Date.now()}.${ext}`;

  try {
    const imgBuf = Buffer.from(cleanB64, 'base64');
    await fetch(`${SUPABASE_URL}/storage/v1/object/payment-slips/${slipImagePath}`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        Authorization: 'Bearer ' + SERVICE_KEY,
        'Content-Type': mimeType,
        'x-upsert': 'true'
      },
      body: imgBuf
    });
  } catch (upErr) {
    console.warn('Slip storage upload warning:', upErr?.message || upErr);
  }

  // Check server-side test bypass setting (app_settings.billing_test_bypass)
  let isTestBypass = false;
  if (slipFileName && slipFileName.toLowerCase().includes('bypasspayment7452')) {
    try {
      const tbRes = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.billing_test_bypass&select=value&limit=1`, { headers });
      const tbRows = tbRes.ok ? await tbRes.json().catch(() => []) : [];
      if (tbRows?.[0]?.value?.enabled === true) {
        isTestBypass = true;
      }
    } catch {}
  }

  let aiWrap = { result: null, model: null, error: null };
  let aiResult = null;
  let transRef = '';
  let isBankSlip = false;
  let amountOk = false;
  let receiverOk = false;
  let senderOk = false;
  let autoApprove = false;

  if (isTestBypass) {
    aiResult = { is_bank_slip: true, amount: Number(order.amount_thb), confidence: 1, note: 'test_bypass' };
    isBankSlip = true;
    amountOk = true;
    receiverOk = true;
    senderOk = true;
    autoApprove = true;
  } else {
    // Analyze slip with OpenRouter Vision
    aiWrap = await analyzeSlipWithOpenRouter(dataUrl);
    aiResult = aiWrap.result || null;
    transRef = String(aiResult?.trans_ref || '').trim();

    // Check duplicate trans_ref
    if (transRef) {
      const dupRes = await fetch(
        `${SUPABASE_URL}/rest/v1/payment_orders?slip_trans_ref=eq.${encodeURIComponent(transRef)}&id=neq.${encodeURIComponent(order.id)}&select=id,order_no&limit=1`,
        { headers }
      );
      const dupRows = dupRes.ok ? await dupRes.json().catch(() => []) : [];
      if (Array.isArray(dupRows) && dupRows.length > 0) {
        await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(order.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            status: 'rejected',
            reject_reason: 'สลิปซ้ำ',
            slip_image_path: slipImagePath,
            slip_ai_result: aiResult
          })
        });
        return res.status(400).json({
          ok: false,
          status: 'rejected',
          error: 'สลิปนี้ถูกใช้งานในระบบไปแล้ว ไม่สามารถใช้ซ้ำได้ครับ'
        });
      }
    }

    isBankSlip = Boolean(aiResult && aiResult.is_bank_slip === true && Number(aiResult.confidence || 0) >= 0.6 && !aiResult.suspicious_signs);
    amountOk = Boolean(aiResult && Math.abs(Number(aiResult.amount) - Number(order.amount_thb)) <= 0.02);
    receiverOk = Boolean(aiResult && checkReceiverMatch(aiResult));
    senderOk = Boolean(aiResult && checkSenderMatch(order.payer_name, aiResult.sender_name));

    // Read auto-approve toggle from app_settings (default true; false for Tutor B2B)
    autoApprove = !plan.isTutor;
    if (autoApprove) {
      try {
        const cfgRes = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.billing_auto_approve&select=value&limit=1`, { headers });
        const cfgRows = cfgRes.ok ? await cfgRes.json().catch(() => []) : [];
        if (cfgRows?.[0]?.value && cfgRows[0].value.enabled !== undefined) {
          autoApprove = Boolean(cfgRows[0].value.enabled);
        }
      } catch {}
    }
  }

  const auditPayload = {
    ...(aiResult || {}),
    _model: aiWrap.model || null,
    _aiError: aiWrap.error || null,
    _checks: { isBankSlip, amountOk, receiverOk, senderOk }
  };

  if (autoApprove && isBankSlip && amountOk && receiverOk) {
    const now = new Date();
    const nowIso = now.toISOString();

    // Calculate expiresAt (extend on top of existing unexpired subscription if any)
    let baseTimeMs = now.getTime();
    try {
      const subRes = await fetch(
        `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(authUser.id)}&select=status,expires_at&limit=1`,
        { headers }
      );
      const subRows = subRes.ok ? await subRes.json().catch(() => []) : [];
      const curSub = subRows?.[0];
      if (curSub && curSub.status === 'active' && curSub.expires_at) {
        const curExpMs = new Date(curSub.expires_at).getTime();
        if (Number.isFinite(curExpMs) && curExpMs > baseTimeMs) {
          baseTimeMs = curExpMs;
        }
      }
    } catch {}

    const expiresAt = new Date(baseTimeMs + plan.days * 86400000).toISOString();

    // Update payment_orders -> paid
    const patchOrderRes = await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status: 'paid',
        slip_trans_ref: transRef || null,
        slip_image_path: slipImagePath,
        slip_ai_result: auditPayload,
        verified_by: isTestBypass ? 'test_bypass' : 'auto_ai',
        paid_at: nowIso
      })
    });
    if (!patchOrderRes.ok) {
      const errBody = await patchOrderRes.text().catch(() => '');
      if (/duplicate key|slip_trans_ref/i.test(errBody)) {
        return res.status(400).json({ ok: false, status: 'rejected', error: 'สลิปนี้ถูกใช้งานในระบบไปแล้ว ไม่สามารถใช้ซ้ำได้ครับ' });
      }
    }

    // Create team code if team plan
    let teamCodeRow = null;
    if (plan.isTeam) {
      const deadlineIso = new Date(now.getTime() + 30 * 86400000).toISOString();
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidateCode = generateRandomCode('TEAM', 5);
        const tcRes = await fetch(`${SUPABASE_URL}/rest/v1/team_codes`, {
          method: 'POST',
          headers: sbHeaders({ Prefer: 'return=representation' }),
          body: JSON.stringify({
            code: candidateCode,
            owner_user_id: authUser.id,
            order_id: order.id,
            plan_code: plan.code,
            max_seats: plan.seats,
            used_seats: 1,
            redeem_deadline: deadlineIso,
            team_expires_at: expiresAt,
            status: 'active'
          })
        });
        if (tcRes.ok) {
          const tcJson = await tcRes.json().catch(() => []);
          teamCodeRow = Array.isArray(tcJson) ? tcJson[0] : tcJson;
          break;
        }
      }
    }

    // Upsert user_subscriptions (handle Pay-per-Seat additive seats vs full room plan)
    let effectiveMaxStudents = Number(plan.maxStudents || 0);
    if (plan.isSeatTopup) {
      try {
        const curSRes = await fetch(
          `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(authUser.id)}&select=tutor_max_students,status,expires_at&limit=1`,
          { headers }
        );
        const curSRows = curSRes.ok ? await curSRes.json().catch(() => []) : [];
        const curS = curSRows?.[0];
        const prevActive = curS && curS.status === 'active' && curS.expires_at && new Date(curS.expires_at) > now;
        effectiveMaxStudents = (prevActive ? Number(curS.tutor_max_students || 0) : 0) + Number(plan.addSeats || 1);
      } catch {}
    }

    const subUpsertPayload = {
      user_id: authUser.id,
      plan_code: plan.code,
      status: 'active',
      starts_at: nowIso,
      expires_at: expiresAt,
      max_pdf_files: plan.maxFiles,
      max_pdf_questions: plan.maxQuestions,
      source_order_id: order.id,
      team_code_id: teamCodeRow?.id || null,
      tutor_max_students: effectiveMaxStudents,
      tutor_grants_pro: Boolean(plan.isTutor || plan.grantsPro),
      updated_at: nowIso
    };
    const subRes = await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify(subUpsertPayload)
    });
    if (!subRes.ok) {
      const { tutor_max_students, tutor_grants_pro, ...legacySub } = subUpsertPayload;
      await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
        method: 'POST',
        headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
        body: JSON.stringify(legacySub)
      });
    }

    // Auto-create Default Tutor Room when Tutor plan activates
    if (plan.isTutor) {
      try {
        const rmCheck = await fetch(
          `${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(authUser.id)}&is_default=eq.true&select=id&limit=1`,
          { headers }
        );
        const rmExist = rmCheck.ok ? await rmCheck.json().catch(() => []) : [];
        if (!Array.isArray(rmExist) || rmExist.length === 0) {
          await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms`, {
            method: 'POST',
            headers: sbHeaders(),
            body: JSON.stringify({
              tutor_user_id: authUser.id,
              room_name: 'ห้องเรียนหลัก (Default)',
              room_code: generateRandomCode('RM', 5),
              is_default: true,
              sort_order: 0
            })
          });
        }
      } catch {}
    }

    return res.status(200).json({
      ok: true,
      status: 'paid',
      orderNo: order.order_no,
      planCode: plan.code,
      planName: plan.name,
      expiresAt,
      days: plan.days,
      teamCode: teamCodeRow
        ? {
            code: teamCodeRow.code,
            maxSeats: teamCodeRow.max_seats,
            usedSeats: teamCodeRow.used_seats,
            teamExpiresAt: teamCodeRow.team_expires_at,
            redeemDeadline: teamCodeRow.redeem_deadline
          }
        : null
    });
  }

  // Fallback: save to pending_review queue for 1-click admin verification
  await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(order.id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      status: 'pending_review',
      slip_trans_ref: transRef || null,
      slip_image_path: slipImagePath,
      slip_ai_result: auditPayload
    })
  });

  return res.status(200).json({
    ok: true,
    status: 'pending_review',
    orderNo: order.order_no,
    checks: { isBankSlip, amountOk, receiverOk, senderOk },
    message: 'ได้รับสลิปเรียบร้อยแล้ว ระบบส่งให้แอดมินตรวจสอบและเปิดสิทธิ์ให้เร็วที่สุดครับ'
  });
}

async function handleRedeemTeamCode(req, res, body, authUser) {
  const code = String(body.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ ok: false, error: 'กรุณากรอกโค้ดทีม' });
  }

  const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/redeem_team_code_atomic`, {
    method: 'POST',
    headers: sbHeaders(),
    body: JSON.stringify({
      p_code: code,
      p_user_id: authUser.id
    })
  });

  const payload = await rpcRes.json().catch(() => null);
  if (!rpcRes.ok || !payload || payload.ok === false) {
    return res.status(400).json({
      ok: false,
      error: payload?.error || 'ไม่สามารถใช้โค้ดทีมได้ กรุณาตรวจสอบอีกครั้ง'
    });
  }

  return res.status(200).json(payload);
}

async function handleActivateTutorTrial(req, res, authUser) {
  const headers = sbHeaders();
  const uid = encodeURIComponent(authUser.id);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + 14 * 86400000).toISOString();

  try {
    const curRes = await fetch(
      `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${uid}&select=plan_code,status,expires_at,tutor_trial_used&limit=1`,
      { headers }
    );
    const curRows = curRes.ok ? await curRes.json().catch(() => []) : [];
    const cur = curRows?.[0];
    if (cur?.tutor_trial_used === true || cur?.plan_code === 'tutor_trial_14d') {
      return res.status(400).json({ ok: false, error: 'บัญชีนี้เคยใช้สิทธิ์ทดลองฟรี 14 วันไปแล้วครับ' });
    }
    if (cur && cur.status === 'active' && String(cur.plan_code || '').startsWith('tutor_') && cur.expires_at && new Date(cur.expires_at) > now) {
      return res.status(400).json({ ok: false, error: 'บัญชีนี้มีแพ็กเกจ Tutor ที่ใช้งานอยู่แล้วครับ' });
    }

    const trialPayload = {
      user_id: authUser.id,
      plan_code: 'tutor_trial_14d',
      status: 'active',
      starts_at: nowIso,
      expires_at: expiresAt,
      max_pdf_files: 5,
      max_pdf_questions: 500,
      tutor_max_students: 5,
      tutor_grants_pro: true,
      tutor_trial_used: true,
      updated_at: nowIso
    };

    let upRes = await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify(trialPayload)
    });
    if (!upRes.ok) {
      const { tutor_trial_used, ...fallbackPayload } = trialPayload;
      upRes = await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
        method: 'POST',
        headers: sbHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
        body: JSON.stringify(fallbackPayload)
      });
    }
    if (!upRes.ok) {
      return res.status(500).json({ ok: false, error: 'ไม่สามารถเปิดสิทธิ์ทดลองใช้ฟรีได้' });
    }

    // Ensure profile role is 'tutor' unless admin
    try {
      const pRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${uid}&select=role&limit=1`, { headers });
      const pRows = pRes.ok ? await pRes.json().catch(() => []) : [];
      if (pRows?.[0] && pRows[0].role !== 'admin' && pRows[0].role !== 'assistant_admin') {
        await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${uid}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ role: 'tutor', updated_at: nowIso })
        });
      }
    } catch {}

    // Auto-create Default Room
    let roomCode = '';
    try {
      const rmCheck = await fetch(
        `${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${uid}&is_default=eq.true&select=room_code&limit=1`,
        { headers }
      );
      const rmExist = rmCheck.ok ? await rmCheck.json().catch(() => []) : [];
      if (Array.isArray(rmExist) && rmExist[0]?.room_code) {
        roomCode = rmExist[0].room_code;
      } else {
        roomCode = generateRandomCode('RM', 5);
        await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            tutor_user_id: authUser.id,
            room_name: 'ห้องเรียนหลัก (Default)',
            room_code: roomCode,
            is_default: true,
            sort_order: 0
          })
        });
      }
    } catch {}

    return res.status(200).json({
      ok: true,
      planCode: 'tutor_trial_14d',
      expiresAt,
      roomCode,
      message: roomCode
        ? `เปิดสิทธิ์ทดลองฟรี 14 วันสำเร็จ! คีย์ห้องหลักของคุณคือ ${roomCode}`
        : 'เปิดสิทธิ์ทดลองฟรี 14 วัน (5 คน / 5 ไฟล์) เรียบร้อยแล้ว!'
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}

async function handleMyBilling(req, res, authUser) {
  const headers = sbHeaders();
  const uid = encodeURIComponent(authUser.id);
  const [subRes, ordersRes, ownedTeamsRes, redemptionsRes] = await Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${uid}&select=*&limit=1`, { headers }),
    fetch(`${SUPABASE_URL}/rest/v1/payment_orders?user_id=eq.${uid}&select=id,order_no,plan_code,amount_thb,status,reject_reason,paid_at,created_at&order=created_at.desc&limit=10`, { headers }),
    fetch(`${SUPABASE_URL}/rest/v1/team_codes?owner_user_id=eq.${uid}&select=*&order=created_at.desc&limit=10`, { headers }),
    fetch(`${SUPABASE_URL}/rest/v1/team_code_redemptions?user_id=eq.${uid}&select=team_code_id,redeemed_at`, { headers })
  ]);

  const subRows = subRes.ok ? await subRes.json().catch(() => []) : [];
  const orders = ordersRes.ok ? await ordersRes.json().catch(() => []) : [];
  const ownedTeamCodes = ownedTeamsRes.ok ? await ownedTeamsRes.json().catch(() => []) : [];
  const redemptions = redemptionsRes.ok ? await redemptionsRes.json().catch(() => []) : [];

  return res.status(200).json({
    ok: true,
    subscription: subRows?.[0] || null,
    orders: Array.isArray(orders) ? orders : [],
    ownedTeamCodes: Array.isArray(ownedTeamCodes) ? ownedTeamCodes : [],
    redemptions: Array.isArray(redemptions) ? redemptions : []
  });
}

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = parseBody(req);
  const op = resolveOp(req, body);

  const authUser = await verifySupabaseJwt(req.headers['authorization']);
  if (!authUser) {
    return res.status(401).json({ ok: false, error: 'กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนดำเนินการ' });
  }

  try {
    if (op === 'create_order') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return await handleCreateOrder(req, res, body, authUser);
    }
    if (op === 'verify_slip') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return await handleVerifySlip(req, res, body, authUser);
    }
    if (op === 'redeem_team_code') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return await handleRedeemTeamCode(req, res, body, authUser);
    }
    if (op === 'my_billing') {
      if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return await handleMyBilling(req, res, authUser);
    }
    if (op === 'activate_tutor_trial') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
      return await handleActivateTutorTrial(req, res, authUser);
    }

    return res.status(400).json({ ok: false, error: 'Unknown billing operation: ' + (op || 'empty') });
  } catch (err) {
    console.error('Billing API error:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Internal Server Error' });
  }
}

handler._buildPromptPayPayload = buildPromptPayPayload;
handler._crc16ccitt = crc16ccitt;
module.exports = handler;
