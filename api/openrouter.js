// Serverless Function for Vercel: OpenRouter AI Proxy with Server-Side Entitlement & Daily Quota Guard
// Securely enforces Free (30 AI/day, small model) vs Paid (unlimited Perplexity) vs Admin tiers

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_VXGHW32uZja6ppejX9-PaQ_R4XenjAD';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');
const ADMIN_EMAIL = 'chanathipauto1@gmail.com';
const FREE_MODELS = ['google/gemini-2.5-flash-lite', 'google/gemini-3.1-flash-lite', 'google/gemini-3-flash-preview'];
const PRO_MODEL = 'perplexity/sonar';
const FREE_AI_DAILY_LIMIT = 30;

// In-memory fair-use rate limiter (per userId or client IP: max 15 requests / 60s)
const rateBuckets = new Map();

function checkFairUseRateLimit(key, maxReqs = 15, windowMs = 60000) {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (now - v.start > windowMs) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    rateBuckets.set(key, { start: now, count: 1 });
    return true;
  }
  if (bucket.count >= maxReqs) return false;
  bucket.count += 1;
  return true;
}

function getBangkokDateStr() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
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
  return { ...req.body };
}

function sbHeaders() {
  return {
    apikey: SERVICE_KEY,
    Authorization: 'Bearer ' + SERVICE_KEY,
    'Content-Type': 'application/json'
  };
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

async function resolveUserEntitlement(user, bangkokDate) {
  if (!user || !user.id) {
    return { tier: 'guest', isAdmin: false, isPaidActive: false, aiUsedToday: 0 };
  }

  const userId = user.id;
  const userEmail = String(user.email || '').toLowerCase();
  const headers = sbHeaders();

  try {
    const [profRes, roleRes, subRes, usageRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=role,email&limit=1`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?user_id=eq.${encodeURIComponent(userId)}&status=like.SYSTEM_ROLE:*&order=created_at.desc&limit=1`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=plan_code,status,expires_at&limit=1`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/daily_usage?user_id=eq.${encodeURIComponent(userId)}&usage_date=eq.${encodeURIComponent(bangkokDate)}&select=ai_explains_done&limit=1`, { headers })
    ]);

    const profRows = profRes.ok ? await profRes.json().catch(() => []) : [];
    const roleRows = roleRes.ok ? await roleRes.json().catch(() => []) : [];
    const subRows = subRes.ok ? await subRes.json().catch(() => []) : [];
    const usageRows = usageRes.ok ? await usageRes.json().catch(() => []) : [];

    const baseRole = profRows?.[0]?.role || 'student';
    const overrideRole = roleRows?.[0]?.status ? roleRows[0].status.replace('SYSTEM_ROLE:', '') : '';
    const effectiveRole = overrideRole || baseRole;
    const isAdmin =
      effectiveRole === 'admin' ||
      effectiveRole === 'assistant_admin' ||
      userEmail === ADMIN_EMAIL;

    const sub = subRows?.[0] || null;
    const expiresMs = sub?.expires_at ? new Date(sub.expires_at).getTime() : 0;
    const isPaidActive = Boolean(
      !isAdmin &&
      sub &&
      sub.plan_code &&
      sub.plan_code !== 'free' &&
      sub.status === 'active' &&
      (!sub.expires_at || (Number.isFinite(expiresMs) && expiresMs > Date.now()))
    );

    const aiUsedToday = Number(usageRows?.[0]?.ai_explains_done || 0);
    const tier = isAdmin ? 'admin' : (isPaidActive ? 'paid' : 'free');
    return { tier, isAdmin, isPaidActive, aiUsedToday };
  } catch {
    const isAdmin = userEmail === ADMIN_EMAIL;
    return { tier: isAdmin ? 'admin' : 'free', isAdmin, isPaidActive: false, aiUsedToday: 0 };
  }
}

async function incrementDailyAiUsage(userId, bangkokDate) {
  if (!userId) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/increment_daily_usage`, {
      method: 'POST',
      headers: sbHeaders(),
      body: JSON.stringify({
        p_user_id: userId,
        p_usage_date: bangkokDate,
        p_questions: 0,
        p_ai_explains: 1
      })
    });
    if (!res.ok) return null;
    const rows = await res.json().catch(() => []);
    if (Array.isArray(rows) && rows[0]) {
      return Number(rows[0].ai_explains_done || 0);
    }
    return null;
  } catch {
    return null;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Title, X-QS-Purpose, X-QS-Layer');
  res.setHeader('Access-Control-Expose-Headers', 'X-QS-Tier, X-QS-AI-Used, X-QS-AI-Limit');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'ยังไม่ได้ตั้งค่า OPENROUTER_API_KEY ใน Vercel Environment Variables (กรุณาไปที่ Project Settings > Environment Variables บน Vercel)'
    });
  }

  const purpose = String(req.headers['x-qs-purpose'] || 'general').trim().toLowerCase();
  const clientIp = getClientIp(req);
  const authUser = await verifySupabaseJwt(req.headers['authorization']);
  const bangkokDate = getBangkokDateStr();
  let entitlement = { tier: 'guest', isAdmin: false, isPaidActive: false, aiUsedToday: 0 };

  if (purpose === 'ai_tutor' || purpose === 'admin_crosscheck') {
    entitlement = await resolveUserEntitlement(authUser, bangkokDate);
  }

  const rateKey = authUser?.id ? `user:${authUser.id}` : `ip:${clientIp}`;
  const rateMax = entitlement.isAdmin ? 120 : 15;
  if (!checkFairUseRateLimit(rateKey, rateMax, 60000)) {
    return res.status(429).json({
      error: 'คุณเรียกใช้งาน AI ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้งครับ',
      code: 'RATE_LIMITED'
    });
  }

  const reqPayload = parseBody(req);

  if (purpose === 'ai_tutor') {

    if (entitlement.tier === 'admin') {
      // Admin keeps full control over requested model (Claude / Gemini / Perplexity)
    } else if (entitlement.tier === 'paid') {
      const requestedLayer = String(req.headers['x-qs-layer'] || '').trim();
      const wantsLayer1 = requestedLayer === '1' || String(reqPayload.model || '').includes('gemini-3.1-flash-lite');
      if (wantsLayer1) {
        // Paid Layer 1: Gemini 3.1 Flash Lite (unlimited, auto-builds shared short explanation cache)
        reqPayload.model = 'google/gemini-3.1-flash-lite';
        delete reqPayload.web_search_options;
        delete reqPayload.reasoning;
      } else {
        // Paid Layer 2: Perplexity Sonar (deep dive with citations, unlimited)
        reqPayload.model = PRO_MODEL;
        reqPayload.web_search_options = reqPayload.web_search_options || { search_context_size: 'low' };
        delete reqPayload.reasoning;
      }
    } else {
      // Free / Guest users use the lightweight model & Free logged-in accounts are capped at 30/day
      reqPayload.model = FREE_MODELS[0];
      delete reqPayload.web_search_options;
      delete reqPayload.reasoning;

      if (authUser?.id && entitlement.aiUsedToday >= FREE_AI_DAILY_LIMIT) {
        return res.status(429).json({
          error: `คุณใช้สิทธิ์เฉลย AI ฟรีครบ ${FREE_AI_DAILY_LIMIT} ข้อสำหรับวันนี้แล้ว อัปเกรดแพ็กเกจเพื่อปลดล็อกเฉลย AI (Perplexity) ไม่จำกัด!`,
          code: 'AI_DAILY_LIMIT_REACHED',
          used: entitlement.aiUsedToday,
          limit: FREE_AI_DAILY_LIMIT
        });
      }
    }
  }

  const candidateModels =
    purpose === 'ai_tutor' && (entitlement.tier === 'free' || entitlement.tier === 'guest')
      ? FREE_MODELS
      : [reqPayload.model];

  try {
    let lastStatus = 502;
    let lastData = {};
    let lastRaw = '';
    let succeeded = false;

    for (let i = 0; i < candidateModels.length; i++) {
      const attemptPayload = { ...reqPayload, model: candidateModels[i] };
      const upstreamRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'HTTP-Referer': req.headers['referer'] || 'https://quizsilo.vercel.app',
          'X-Title': req.headers['x-title'] || 'QuizSilo'
        },
        body: JSON.stringify(attemptPayload)
      });

      lastStatus = upstreamRes.status;
      lastRaw = await upstreamRes.text();
      try {
        lastData = lastRaw ? JSON.parse(lastRaw) : {};
      } catch (_) {
        lastData = null;
      }

      if (upstreamRes.ok && lastData) {
        succeeded = true;
        break;
      }

      // Retry with next model candidate only when fallback models remain and error is model/upstream related
      const hasMore = i < candidateModels.length - 1;
      if (!hasMore || ![400, 404, 429, 500, 502, 503].includes(upstreamRes.status)) {
        break;
      }
    }

    if (!lastData) {
      return res.status(lastStatus || 502).json({
        error: `OpenRouter HTTP ${lastStatus}: ${lastRaw.slice(0, 200) || 'Invalid JSON response'}`
      });
    }

    if (!succeeded) {
      const errMsg = typeof lastData?.error === 'string'
        ? lastData.error
        : (lastData?.error?.message || lastData?.message || `OpenRouter HTTP ${lastStatus}`);
      return res.status(lastStatus).json({ error: errMsg, rawError: lastData?.error || null });
    }

    const data = lastData;

    if (purpose === 'ai_tutor') {
      let updatedUsed = entitlement.aiUsedToday;
      if (authUser?.id) {
        const nextUsed = await incrementDailyAiUsage(authUser.id, bangkokDate);
        if (nextUsed !== null) updatedUsed = nextUsed;
        else if (entitlement.tier === 'free') updatedUsed += 1;
      }
      res.setHeader('X-QS-Tier', entitlement.tier);
      res.setHeader('X-QS-AI-Used', String(updatedUsed));
      res.setHeader('X-QS-AI-Limit', entitlement.tier === 'free' || entitlement.tier === 'guest' ? String(FREE_AI_DAILY_LIMIT) : 'unlimited');
    }

    return res.status(lastStatus || 200).json(data);
  } catch (err) {
    console.error('OpenRouter Proxy Error:', err);
    return res.status(500).json({ error: err.message || 'Internal Proxy Error' });
  }
};
