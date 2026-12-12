// Consolidated Serverless Function for Vercel: Admin Operations
// Routes via ?op=... (or body.op):
//   - GET  ?op=stats         (formerly /api/admin-stats)
//   - POST ?op=set_role      (formerly /api/admin-set-role: role + ADD_QUOTA / RESET_QUOTA)
//   - POST ?op=reset_stats   (formerly /api/admin-reset-stats)
//   - GET/POST ?op=activity_logs (formerly /api/activity-logs)

const crypto = require('crypto');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_VXGHW32uZja6ppejX9-PaQ_R4XenjAD';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');
const ADMIN_EMAIL = 'chanathipauto1@gmail.com';

const ADMIN_PLANS = Object.freeze({
  '1m': { code: '1m', name: '1 เดือน (฿99)', days: 30, maxFiles: 5, maxQuestions: 500, isTeam: false, seats: 1 },
  '3m': { code: '3m', name: '3 เดือน (฿219)', days: 90, maxFiles: 15, maxQuestions: 1500, isTeam: false, seats: 1 },
  '6m': { code: '6m', name: '6 เดือน (฿299)', days: 180, maxFiles: 40, maxQuestions: 4000, isTeam: false, seats: 1 },
  'duo_6m': { code: 'duo_6m', name: 'คู่หู 2 คน (฿498)', days: 180, maxFiles: 40, maxQuestions: 4000, isTeam: true, seats: 2 },
  'squad5_6m': { code: 'squad5_6m', name: 'ยกแก๊ง 5 คน (฿995)', days: 180, maxFiles: 40, maxQuestions: 4000, isTeam: true, seats: 5 },
  'tutor_trial_14d': { code: 'tutor_trial_14d', name: 'Tutor ทดลองฟรี 14 วัน (≤5 คน)', days: 14, maxFiles: 5, maxQuestions: 500, isTeam: false, seats: 1, isTutor: true, maxStudents: 5, grantsPro: true },
  'tutor_starter_1m': { code: 'tutor_starter_1m', name: 'Tutor Starter ≤10 คน (1M ฿445)', days: 30, maxFiles: 30, maxQuestions: 3000, isTeam: false, seats: 1, isTutor: true, maxStudents: 10, grantsPro: true },
  'tutor_starter_3m': { code: 'tutor_starter_3m', name: 'Tutor Starter ≤10 คน (3M ฿1,190)', days: 90, maxFiles: 60, maxQuestions: 6000, isTeam: false, seats: 1, isTutor: true, maxStudents: 10, grantsPro: true },
  'tutor_starter_6m': { code: 'tutor_starter_6m', name: 'Tutor Starter ≤10 คน (6M ฿1,690)', days: 180, maxFiles: 100, maxQuestions: 10000, isTeam: false, seats: 1, isTutor: true, maxStudents: 10, grantsPro: true },
  'tutor_small_1m': { code: 'tutor_small_1m', name: 'Tutor Small ≤30 คน (1M ฿1,190)', days: 30, maxFiles: 50, maxQuestions: 5000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_small_3m': { code: 'tutor_small_3m', name: 'Tutor Small ≤30 คน (3M ฿2,690)', days: 90, maxFiles: 100, maxQuestions: 10000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_small_6m': { code: 'tutor_small_6m', name: 'Tutor Small ≤30 คน (6M ฿3,590)', days: 180, maxFiles: 150, maxQuestions: 15000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_medium_1m': { code: 'tutor_medium_1m', name: 'Tutor Medium ≤80 คน (1M ฿2,790)', days: 30, maxFiles: 100, maxQuestions: 10000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_medium_3m': { code: 'tutor_medium_3m', name: 'Tutor Medium ≤80 คน (3M ฿6,390)', days: 90, maxFiles: 200, maxQuestions: 20000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_medium_6m': { code: 'tutor_medium_6m', name: 'Tutor Medium ≤80 คน (6M ฿7,990)', days: 180, maxFiles: 300, maxQuestions: 30000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_large_1m': { code: 'tutor_large_1m', name: 'Tutor Large ≤200 คน (1M ฿5,900)', days: 30, maxFiles: 200, maxQuestions: 20000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  'tutor_large_3m': { code: 'tutor_large_3m', name: 'Tutor Large ≤200 คน (3M ฿13,900)', days: 90, maxFiles: 300, maxQuestions: 30000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  'tutor_large_6m': { code: 'tutor_large_6m', name: 'Tutor Large ≤200 คน (6M ฿16,900)', days: 180, maxFiles: 500, maxQuestions: 50000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true },
  'tutor_pro_s': { code: 'tutor_pro_s', name: 'Tutor Small ≤30 คน (6M ฿3,590)', days: 180, maxFiles: 150, maxQuestions: 15000, isTeam: false, seats: 1, isTutor: true, maxStudents: 30, grantsPro: true },
  'tutor_pro_m': { code: 'tutor_pro_m', name: 'Tutor Medium ≤80 คน (6M ฿7,990)', days: 180, maxFiles: 300, maxQuestions: 30000, isTeam: false, seats: 1, isTutor: true, maxStudents: 80, grantsPro: true },
  'tutor_pro_l': { code: 'tutor_pro_l', name: 'Tutor Large ≤200 คน (6M ฿16,900)', days: 180, maxFiles: 500, maxQuestions: 50000, isTeam: false, seats: 1, isTutor: true, maxStudents: 200, grantsPro: true }
});

function getHeaders(extra = {}) {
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

async function handleStats(req, res) {
  const headers = {
    apikey: SERVICE_KEY,
    Authorization: 'Bearer ' + SERVICE_KEY
  };

  try {
    const todayBangkok = getBangkokDateStr(new Date());
    const [profilesRes, attemptsRes, batchesRes, rolesRes, quotasRes, examLogsRes, subsRes, dailyRes] = await Promise.all([
      fetch(SUPABASE_URL + '/rest/v1/profiles?select=id,email,nickname,display_name,avatar,role,target_exams,major_subject,occupation,age_group,referral_source,last_seen_at,created_at&order=created_at.desc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/exam_attempts?select=id,user_id,batch_id,score,total_questions,percent,created_at', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/batches?select=id,user_id,total_questions,created_at', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/scan_ledger?status=like.SYSTEM_ROLE*&select=user_id,status,created_at&order=created_at.asc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/scan_ledger?status=like.SYSTEM_QUOTA*&select=user_id,status,created_at&order=created_at.asc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/scan_ledger?status=like.LOG*%22EXAM_ATTEMPT%22*&select=id,user_id,questions_scanned,status,created_at&order=created_at.desc&limit=500', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/user_subscriptions?select=user_id,plan_code,status,expires_at,max_pdf_files,max_pdf_questions', { headers }),
      fetch(SUPABASE_URL + `/rest/v1/daily_usage?usage_date=eq.${encodeURIComponent(todayBangkok)}&select=user_id,questions_done,ai_explains_done`, { headers })
    ]);

    const profiles = await profilesRes.json();
    const attempts = await attemptsRes.json();
    const batches = await batchesRes.json();
    const roles = await rolesRes.json();
    const quotas = await quotasRes.json();
    const examLogs = await examLogsRes.json();
    const subsRows = subsRes.ok ? await subsRes.json().catch(() => []) : [];
    const dailyRows = dailyRes.ok ? await dailyRes.json().catch(() => []) : [];

    const nowMsForSub = Date.now();
    const subMap = {};
    (Array.isArray(subsRows) ? subsRows : []).forEach(s => {
      if (!s?.user_id) return;
      const expMs = s.expires_at ? new Date(s.expires_at).getTime() : 0;
      const isPaidActive = Boolean(
        s.plan_code &&
        s.plan_code !== 'free' &&
        s.status === 'active' &&
        (!s.expires_at || (Number.isFinite(expMs) && expMs > nowMsForSub))
      );
      const daysLeft = isPaidActive && expMs > nowMsForSub ? Math.max(1, Math.ceil((expMs - nowMsForSub) / 86400000)) : 0;
      subMap[s.user_id] = {
        planCode: isPaidActive ? s.plan_code : 'free',
        status: isPaidActive ? 'active' : (s.status || 'expired'),
        isPaidActive,
        expiresAt: s.expires_at || null,
        daysLeft,
        maxPdfFiles: isPaidActive ? Number(s.max_pdf_files || 40) : 2,
        maxPdfQuestions: isPaidActive ? Number(s.max_pdf_questions || 4000) : 100
      };
    });

    const dailyMap = {};
    (Array.isArray(dailyRows) ? dailyRows : []).forEach(d => {
      if (!d?.user_id) return;
      dailyMap[d.user_id] = {
        questionsDone: Number(d.questions_done || 0),
        aiExplainsDone: Number(d.ai_explains_done || 0)
      };
    });

    const roleOverrideMap = {};
    (Array.isArray(roles) ? roles : []).forEach(r => {
      if (r.user_id && r.status) {
        roleOverrideMap[r.user_id] = r.status.replace('SYSTEM_ROLE:', '');
      }
    });

    const quotaMap = {};
    (Array.isArray(quotas) ? quotas : []).forEach(q => {
      if (q.user_id && q.status) {
        try {
          const raw = q.status.replace('SYSTEM_QUOTA:', '');
          const parsed = JSON.parse(raw);
          quotaMap[q.user_id] = {
            bonusFiles: Number(parsed.bonusFiles || 0),
            bonusQuestions: Number(parsed.bonusQuestions || 0),
            resetAt: parsed.resetAt || null
          };
        } catch (e) {}
      }
    });

    const now = Date.now();
    const fiveMinsMs = 5 * 60 * 1000;
    let activeNowCount = 0;

    const targetExamsMap = {};
    const referralMap = {};
    const userStatsMap = {};

    (Array.isArray(profiles) ? profiles : []).forEach(p => {
      const lastSeen = p.last_seen_at ? new Date(p.last_seen_at).getTime() : 0;
      const isOnline = (now - lastSeen) < fiveMinsMs;
      if (isOnline) activeNowCount++;

      if (p.target_exams) {
        const t = p.target_exams.trim();
        targetExamsMap[t] = (targetExamsMap[t] || 0) + 1;
      }
      if (p.referral_source) {
        const r = p.referral_source.trim();
        referralMap[r] = (referralMap[r] || 0) + 1;
      }

      const assignedRole = roleOverrideMap[p.id] || p.role || 'student';

      userStatsMap[p.id] = {
        id: p.id,
        name: p.nickname || p.display_name || (p.email ? p.email.split('@')[0] : 'ผู้ใช้'),
        email: p.email || '',
        avatar: p.avatar,
        role: assignedRole,
        bonusFiles: quotaMap[p.id]?.bonusFiles || 0,
        bonusQuestions: quotaMap[p.id]?.bonusQuestions || 0,
        resetAt: quotaMap[p.id]?.resetAt || null,
        targetExams: p.target_exams || 'ยังไม่ระบุ',
        occupation: p.occupation || 'ยังไม่ระบุ',
        ageGroup: p.age_group || 'ยังไม่ระบุ',
        referralSource: p.referral_source || 'ยังไม่ระบุ',
        createdAt: new Date(p.created_at).toLocaleDateString('th-TH'),
        lastSeenStr: isOnline ? 'ออนไลน์' : (p.last_seen_at ? new Date(p.last_seen_at).toLocaleDateString('th-TH') : '-'),
        isOnline: isOnline,
        attemptsCount: 0,
        questionsCount: 0,
        totalScore: 0,
        uploadBatches: 0,
        uploadQuestions: 0,
        categoriesDone: {},
        isGuest: false,
        subscription: subMap[p.id] || {
          planCode: 'free',
          status: 'active',
          isPaidActive: false,
          expiresAt: null,
          daysLeft: 0,
          maxPdfFiles: 2,
          maxPdfQuestions: 100
        },
        dailyUsage: dailyMap[p.id] || { questionsDone: 0, aiExplainsDone: 0 }
      };
    });

    let totalQuestionsAllUsers = 0;
    let totalScoreAllUsers = 0;
    let totalAttemptsCount = 0;

    (Array.isArray(attempts) ? attempts : []).forEach(a => {
      if (a.user_id && userStatsMap[a.user_id]) {
        userStatsMap[a.user_id].attemptsCount++;
        userStatsMap[a.user_id].questionsCount += (a.total_questions || 0);
        userStatsMap[a.user_id].totalScore += (a.score || 0);
        totalQuestionsAllUsers += (a.total_questions || 0);
        totalScoreAllUsers += (a.score || 0);
        totalAttemptsCount++;
      }
    });

    const guestStatsMap = {};
    (Array.isArray(examLogs) ? examLogs : []).forEach(l => {
      try {
        const rawStatus = (l.status || '').replace(/^LOG:s*/, '');
        const logData = JSON.parse(rawStatus);
        if (logData.action === 'EXAM_ATTEMPT') {
          const isGuest = logData.user_role === 'guest' || !l.user_id;
          if (isGuest) {
            const rawName = (logData.user_name || 'ผู้เยี่ยมชม (Guest)').trim();
            const guestKey = 'guest_' + rawName.toLowerCase();
            const logQCount = Number(logData.question_count || l.questions_scanned || 0);

            let logScore = Number(logData.score);
            if (isNaN(logScore) && logData.details && typeof logData.details === 'string') {
              const slashParts = logData.details.split('/');
              if (slashParts.length >= 2) {
                const sNum = slashParts[0].replace(/[^0-9]/g, '');
                if (sNum) logScore = parseInt(sNum, 10);
              }
            }
            if (isNaN(logScore)) logScore = 0;

            const createdDate = l.created_at ? new Date(l.created_at) : new Date();
            const isRecent = (now - createdDate.getTime()) < fiveMinsMs;
            if (isRecent) activeNowCount++;

            if (!guestStatsMap[guestKey]) {
              guestStatsMap[guestKey] = {
                id: guestKey,
                name: rawName,
                email: 'โหมดผู้เยี่ยมชม (Guest)',
                avatar: logData.user_avatar || '👤',
                role: 'guest',
                bonusFiles: 0,
                bonusQuestions: 0,
                resetAt: null,
                targetExams: 'โหมดผู้เยี่ยมชม',
                occupation: 'ผู้เยี่ยมชม',
                ageGroup: '-',
                referralSource: '-',
                createdAt: createdDate.toLocaleDateString('th-TH'),
                lastSeenStr: isRecent ? 'ออนไลน์' : createdDate.toLocaleDateString('th-TH'),
                isOnline: isRecent,
                attemptsCount: 0,
                questionsCount: 0,
                totalScore: 0,
                uploadBatches: 0,
                uploadQuestions: 0,
                categoriesDone: {},
                isGuest: true
              };
            }

            guestStatsMap[guestKey].attemptsCount++;
            guestStatsMap[guestKey].questionsCount += logQCount;
            guestStatsMap[guestKey].totalScore += logScore;

            totalQuestionsAllUsers += logQCount;
            totalScoreAllUsers += logScore;
            totalAttemptsCount++;
          }
        }
      } catch (e) {}
    });

    (Array.isArray(batches) ? batches : []).forEach(b => {
      if (b.user_id && userStatsMap[b.user_id]) {
        const uQuota = quotaMap[b.user_id];
        const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
        const resetTime = uQuota?.resetAt ? new Date(uQuota.resetAt).getTime() : 0;
        if (bTime >= resetTime) {
          userStatsMap[b.user_id].uploadBatches++;
          userStatsMap[b.user_id].uploadQuestions += (b.total_questions || 0);
        }
      }
    });

    const allUsersCombined = [...Object.values(userStatsMap), ...Object.values(guestStatsMap)];

    const userList = allUsersCombined.map(u => {
      const accuracy = u.questionsCount > 0 ? ((u.totalScore / u.questionsCount) * 100).toFixed(1) + '%' : '-';
      return { ...u, accuracy };
    });

    const systemAvgAccuracy = totalQuestionsAllUsers > 0 ? ((totalScoreAllUsers / totalQuestionsAllUsers) * 100).toFixed(1) + '%' : '0%';

    const SIX_CATS = [
      'ความสามารถในการคิดวิเคราะห์',
      'ทักษะภาษาอังกฤษ',
      'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
      'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
      'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
      'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา'
    ];
    const catIdxMap = {};
    SIX_CATS.forEach((c, idx) => { catIdxMap[c] = idx; });

    const THAI_OFFSET_MS = 7 * 60 * 60 * 1000;
    const toThaiDateKey = (ms) => new Date(ms + THAI_OFFSET_MS).toISOString().slice(0, 10);
    const DAYS_WINDOW = 30;
    const days30 = [];
    const dayIdxMap = {};
    for (let i = DAYS_WINDOW - 1; i >= 0; i--) {
      const key = toThaiDateKey(now - i * 86400000);
      dayIdxMap[key] = days30.length;
      days30.push(key);
    }
    const series = SIX_CATS.map(() => Array(DAYS_WINDOW).fill(0));
    const sinceIso = new Date(now - (DAYS_WINDOW + 1) * 86400000).toISOString();

    try {
      let qOffset = 0;
      const PAGE_SIZE = 1000;
      for (let page = 0; page < 10; page++) {
        const qRes = await fetch(
          `${SUPABASE_URL}/rest/v1/questions?select=category,created_at&created_at=gte.${encodeURIComponent(sinceIso)}&order=created_at.desc&limit=${PAGE_SIZE}&offset=${qOffset}`,
          { headers }
        );
        const qRows = await qRes.json();
        if (!Array.isArray(qRows) || qRows.length === 0) break;
        for (let i = 0; i < qRows.length; i++) {
          const qr = qRows[i];
          const cIdx = catIdxMap[qr.category];
          if (cIdx === undefined || !qr.created_at) continue;
          const dKey = toThaiDateKey(new Date(qr.created_at).getTime());
          const dIdx = dayIdxMap[dKey];
          if (dIdx !== undefined) {
            series[cIdx][dIdx]++;
          }
        }
        if (qRows.length < PAGE_SIZE) break;
        qOffset += PAGE_SIZE;
      }
    } catch (qTrendErr) {
      console.warn('Upload trend query warning:', qTrendErr);
    }

    const todayIdx = DAYS_WINDOW - 1;
    const todayCounts = series.map(arr => arr[todayIdx] || 0);
    const todayTotal = todayCounts.reduce((a, b) => a + b, 0);

    return res.status(200).json({
      success: true,
      kpis: {
        totalUsers: (profiles || []).length + Object.keys(guestStatsMap).length,
        totalRegisteredUsers: (profiles || []).length,
        totalGuests: Object.keys(guestStatsMap).length,
        activeUsers: activeNowCount,
        totalAttempts: totalAttemptsCount,
        totalQuestionsDone: totalQuestionsAllUsers,
        avgAccuracy: systemAvgAccuracy
      },
      insights: {
        targetExams: Object.keys(targetExamsMap).map(k => ({ label: k, count: targetExamsMap[k] })),
        referrals: Object.keys(referralMap).map(k => ({ label: k, count: referralMap[k] }))
      },
      uploadTrend: {
        days: days30,
        categories: SIX_CATS,
        series,
        todayCounts,
        todayTotal
      },
      users: userList
    });
  } catch (err) {
    console.error('Admin Stats API Error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleSetRole(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const { targetUserId, newRole, action, files, questions } = body;
  if (!targetUserId) return res.status(400).json({ error: 'Missing targetUserId' });

  const headers = getHeaders({ Prefer: 'return=representation' });

  try {
    if (action === 'ADD_QUOTA' || action === 'RESET_QUOTA') {
      const qRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?user_id=eq.${encodeURIComponent(targetUserId)}&status=like.SYSTEM_QUOTA*&select=status&order=created_at.desc&limit=1`, { headers });
      const qList = await qRes.json();
      let currentBonusFiles = 0;
      let currentBonusQuestions = 0;
      if (Array.isArray(qList) && qList.length > 0) {
        try {
          const raw = qList[0].status.replace('SYSTEM_QUOTA:', '');
          const p = JSON.parse(raw);
          currentBonusFiles = Number(p.bonusFiles || 0);
          currentBonusQuestions = Number(p.bonusQuestions || 0);
        } catch (e) {}
      }

      let newBonusFiles = currentBonusFiles;
      let newBonusQuestions = currentBonusQuestions;
      let resetAt = null;
      let detailsText = '';

      if (action === 'ADD_QUOTA') {
        const addF = parseInt(files, 10) || 5;
        const addQ = parseInt(questions, 10) || 200;
        newBonusFiles += addF;
        newBonusQuestions += addQ;
        detailsText = `เพิ่มโควต้าพิเศษ +${addF} ไฟล์ (+${addQ} ข้อ)`;
      } else if (action === 'RESET_QUOTA') {
        newBonusFiles = 0;
        newBonusQuestions = 0;
        resetAt = new Date().toISOString();
        detailsText = `รีเซ็ตโควต้าอัปโหลด ล้างสถิติเป็น 0 คืนสิทธิ์พื้นฐานเต็มจำนวน`;
      }

      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: targetUserId,
          batch_id: null,
          questions_scanned: 0,
          status: 'SYSTEM_QUOTA:' + JSON.stringify({
            bonusFiles: newBonusFiles,
            bonusQuestions: newBonusQuestions,
            resetAt: resetAt,
            updatedAt: new Date().toISOString()
          })
        })
      });

      try {
        const uRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(targetUserId)}&select=nickname,display_name,email,avatar,role`, { headers });
        const uList = await uRes.json();
        const targetUser = Array.isArray(uList) && uList.length > 0 ? uList[0] : null;
        const targetName = targetUser?.nickname || targetUser?.display_name || targetUser?.email || 'สมาชิก';

        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: targetUserId,
            batch_id: null,
            questions_scanned: 0,
            status: 'LOG: ' + JSON.stringify({
              action: 'SET_QUOTA',
              user_name: targetName,
              user_avatar: targetUser?.avatar || '👤',
              user_role: targetUser?.role || 'member',
              batch_name: 'การจัดการโควต้าอัปโหลด',
              batch_category: 'ระบบจัดการ',
              question_count: newBonusQuestions,
              details: detailsText,
              timestamp: new Date().toISOString()
            })
          })
        });
      } catch (le) {
        console.warn('Audit log quota warning:', le);
      }

      return res.status(200).json({
        success: true,
        targetUserId,
        bonusFiles: newBonusFiles,
        bonusQuestions: newBonusQuestions,
        resetAt: resetAt
      });
    }

    if (!newRole) return res.status(400).json({ error: 'Missing newRole or valid action' });

    let updatedProfile = null;
    try {
      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(targetUserId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ role: newRole })
      });
      if (updateRes.ok) {
        const uJson = await updateRes.json();
        if (Array.isArray(uJson) && uJson.length > 0) updatedProfile = uJson[0];
      }
    } catch (pe) {
      console.warn('Native role update error (fallback to SYSTEM_ROLE):', pe);
    }

    await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: targetUserId,
        batch_id: null,
        questions_scanned: 0,
        status: 'SYSTEM_ROLE:' + newRole
      })
    });

    if (!updatedProfile) {
      try {
        const uRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(targetUserId)}&select=id,nickname,display_name,email,avatar`, { headers });
        const uList = await uRes.json();
        if (Array.isArray(uList) && uList.length > 0) updatedProfile = uList[0];
      } catch (fe) {}
    }

    try {
      const targetName = updatedProfile?.nickname || updatedProfile?.display_name || updatedProfile?.email || 'สมาชิก';
      const roleTxt = newRole === 'assistant_admin' ? 'แต่งตั้งเป็นผู้ช่วย Admin ⭐' : (newRole === 'admin' ? 'แต่งตั้งเป็น Super Admin 👑' : 'ปรับเป็นสมาชิกทั่วไป 🎓');
      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: targetUserId,
          batch_id: null,
          questions_scanned: 0,
          status: 'LOG: ' + JSON.stringify({
            action: 'SET_ROLE',
            user_name: targetName,
            user_avatar: updatedProfile?.avatar || '👤',
            user_role: newRole,
            batch_name: 'การจัดการสิทธิ์สมาชิก',
            batch_category: 'ระบบจัดการ',
            question_count: 0,
            details: roleTxt,
            timestamp: new Date().toISOString()
          })
        })
      });
    } catch (le) {}

    return res.status(200).json({ success: true, role: newRole, user: updatedProfile });
  } catch (err) {
    console.error('Set role error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleResetStats(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const { batchId, adminProfile } = body;
  if (!batchId) return res.status(400).json({ error: 'Missing batchId' });

  const headers = getHeaders();

  try {
    const bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=batch_name,batch_category,total_questions`, { headers });
    const batches = await bRes.json();
    const batchInfo = (Array.isArray(batches) && batches.length > 0) ? batches[0] : null;

    await fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?batch_id=eq.${encodeURIComponent(batchId)}`, {
      method: 'DELETE',
      headers
    });

    try {
      const logPayload = {
        action: 'RESET_STATS',
        user_name: adminProfile?.name || 'Super Admin',
        user_avatar: adminProfile?.avatar || '👑',
        user_role: 'admin',
        batch_id: batchId,
        batch_name: batchInfo?.batch_name || 'ชุดข้อสอบ',
        batch_category: batchInfo?.batch_category || 'ทั่วไป',
        question_count: batchInfo?.total_questions || 0,
        details: 'ล้างสถิติและประวัติการทำข้อสอบทั้งหมดของชุดนี้'
      };
      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: adminProfile?.uuid || null,
          batch_id: batchId,
          questions_scanned: batchInfo?.total_questions || 0,
          status: 'RESET_STATS: ' + JSON.stringify(logPayload)
        })
      });
    } catch (le) {
      console.warn('Could not log reset stats:', le);
    }

    return res.status(200).json({ success: true, message: 'ล้างสถิติชุดข้อสอบเรียบร้อยแล้ว' });
  } catch (err) {
    console.error('Admin reset stats error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleActivityLogs(req, res, body) {
  const headers = getHeaders();

  if (req.method === 'POST') {
    try {
      const isUuid = body.user_id && typeof body.user_id === 'string' && body.user_id.length === 36 && body.user_id.indexOf('-') !== -1;
      const ledgerEntry = {
        user_id: isUuid ? body.user_id : null,
        batch_id: body.batch_id || null,
        questions_scanned: body.question_count || 0,
        status: 'LOG: ' + JSON.stringify({
          action: body.action || 'ACTIVITY',
          user_name: body.user_name || 'ผู้ใช้',
          user_avatar: body.user_avatar || '👤',
          user_role: body.user_role || 'member',
          guest_id: body.guest_id || null,
          score: body.score != null ? body.score : null,
          percent: body.percent != null ? body.percent : null,
          batch_name: body.batch_name || 'ชุดข้อสอบ',
          batch_category: body.batch_category || 'ทั่วไป',
          question_count: body.question_count || 0,
          details: body.details || '-',
          timestamp: new Date().toISOString()
        })
      };

      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify(ledgerEntry)
      });

      return res.status(200).json({ success: true });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  try {
    const [ledgerRes, batchesRes, profilesRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?select=*&order=created_at.desc&limit=80`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/batches?select=id,batch_name,batch_category,total_questions,created_at,user_id&order=created_at.desc&limit=80`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/profiles?select=id,nickname,display_name,avatar,role`, { headers })
    ]);

    const ledger = await ledgerRes.json();
    const batches = await batchesRes.json();
    const profiles = await profilesRes.json();

    const profMap = {};
    (Array.isArray(profiles) ? profiles : []).forEach(p => { profMap[p.id] = p; });

    const logs = [];

    (Array.isArray(ledger) ? ledger : []).forEach(item => {
      const statusStr = String(item.status || '');
      if (statusStr.startsWith('LOG: ') || statusStr.startsWith('RESET_STATS: ')) {
        try {
          const jsonStr = statusStr.replace(/^(LOG: |RESET_STATS: )/, '');
          const parsed = JSON.parse(jsonStr);
          const uName = parsed.user_name || profMap[item.user_id]?.nickname || profMap[item.user_id]?.display_name || 'ผู้ใช้';
          const uAvatar = parsed.user_avatar || profMap[item.user_id]?.avatar || '👤';
          const uRole = parsed.user_role || profMap[item.user_id]?.role || 'member';
          const bName = parsed.batch_name || 'ชุดข้อสอบ';
          const bCat = parsed.batch_category || 'ทั่วไป';
          const qCount = parsed.question_count || item.questions_scanned || 0;
          logs.push({
            id: item.id,
            timestamp: item.created_at,
            created_at: item.created_at,
            userName: uName,
            user_name: uName,
            userAvatar: uAvatar,
            user_avatar: uAvatar,
            userRole: uRole,
            user_role: uRole,
            action: parsed.action || 'ACTIVITY',
            batchName: bName,
            batch_name: bName,
            category: bCat,
            batch_category: bCat,
            questionCount: qCount,
            question_count: qCount,
            details: parsed.details || ''
          });
        } catch (e) {}
      }
    });

    (Array.isArray(batches) ? batches : []).forEach(b => {
      const u = profMap[b.user_id];
      const uName = u?.nickname || u?.display_name || 'ผู้ใช้';
      const uAvatar = u?.avatar || '👤';
      const uRole = u?.role || 'member';
      const bName = b.batch_name || 'ชุดข้อสอบ';
      const bCat = b.batch_category || 'ทั่วไป';
      const qCount = b.total_questions || 0;
      logs.push({
        id: 'BATCH-LOG-' + b.id,
        timestamp: b.created_at,
        created_at: b.created_at,
        userName: uName,
        user_name: uName,
        userAvatar: uAvatar,
        user_avatar: uAvatar,
        userRole: uRole,
        user_role: uRole,
        action: 'UPLOAD_BATCH',
        batchName: bName,
        batch_name: bName,
        category: bCat,
        batch_category: bCat,
        questionCount: qCount,
        question_count: qCount,
        details: 'นำเข้าชุดข้อสอบใหม่สู่ระบบ'
      });
    });

    const uniqueLogs = [];
    const seen = new Set();
    logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    logs.forEach(l => {
      const key = `${l.action}_${l.batchName}_${new Date(l.timestamp).getMinutes()}`;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueLogs.push(l);
      }
    });

    return res.status(200).json({ success: true, logs: uniqueLogs.slice(0, 50) });
  } catch (err) {
    console.error('Activity logs error:', err);
    return res.status(500).json({ success: false, error: err.message, logs: [] });
  }
}

async function verifyAdminJwt(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return { ok: false, status: 401, error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ' };
  }
  const token = String(authHeader).replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Token ไม่ถูกต้อง' };
  }
  try {
    const authRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SERVICE_KEY || SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`
      }
    });
    if (!authRes.ok) {
      return { ok: false, status: 401, error: 'Session หมดอายุ กรุณารีเฟรชหน้าเว็บแล้วลองใหม่' };
    }
    const user = await authRes.json();
    if (!user?.id) {
      return { ok: false, status: 401, error: 'ไม่พบข้อมูลผู้ใช้' };
    }

    const email = String(user.email || '').toLowerCase();
    const headers = getHeaders();
    const [profRes, roleRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,email&limit=1`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?user_id=eq.${encodeURIComponent(user.id)}&status=like.SYSTEM_ROLE:*&order=created_at.desc&limit=1`, { headers })
    ]);
    const profRows = profRes.ok ? await profRes.json().catch(() => []) : [];
    const roleRows = roleRes.ok ? await roleRes.json().catch(() => []) : [];
    const baseRole = profRows?.[0]?.role || 'student';
    const overrideRole = roleRows?.[0]?.status ? roleRows[0].status.replace('SYSTEM_ROLE:', '') : '';
    const effectiveRole = overrideRole || baseRole;

    if (effectiveRole !== 'admin' && effectiveRole !== 'assistant_admin' && email !== ADMIN_EMAIL) {
      return { ok: false, status: 403, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถเข้าถึงข้อมูลการเงินได้' };
    }
    return { ok: true, user };
  } catch (err) {
    return { ok: false, status: 401, error: err?.message || 'Auth check failed' };
  }
}

function getBangkokDateStr(d = new Date()) {
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function generateAdminRandomCode(prefix, len = 5) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${out}`;
}

async function activateSubscriptionForUser(userId, plan, opts = {}) {
  const headers = getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' });
  const now = new Date();
  const nowIso = now.toISOString();
  const customDays = Number(opts.days || plan.days || 30);

  let baseMs = now.getTime();
  try {
    const curRes = await fetch(
      `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=status,expires_at&limit=1`,
      { headers: getHeaders() }
    );
    const curRows = curRes.ok ? await curRes.json().catch(() => []) : [];
    const cur = curRows?.[0];
    if (cur && cur.status === 'active' && cur.expires_at) {
      const expMs = new Date(cur.expires_at).getTime();
      if (Number.isFinite(expMs) && expMs > baseMs) {
        baseMs = expMs;
      }
    }
  } catch {}

  const expiresAt = new Date(baseMs + customDays * 86400000).toISOString();

  const subPayload = {
    user_id: userId,
    plan_code: plan.code,
    status: 'active',
    starts_at: nowIso,
    expires_at: expiresAt,
    max_pdf_files: plan.maxFiles,
    max_pdf_questions: plan.maxQuestions,
    source_order_id: opts.orderId || null,
    team_code_id: opts.teamCodeId || null,
    tutor_max_students: Number(plan.maxStudents || 0),
    tutor_grants_pro: Boolean(plan.grantsPro),
    updated_at: nowIso
  };

  let subRes = await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
    method: 'POST',
    headers,
    body: JSON.stringify(subPayload)
  });
  if (!subRes.ok) {
    const errTxt = await subRes.text().catch(() => '');
    if (errTxt.includes('tutor_max_students') || errTxt.includes('tutor_grants_pro')) {
      const { tutor_max_students, tutor_grants_pro, ...legacyPayload } = subPayload;
      await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
        method: 'POST',
        headers,
        body: JSON.stringify(legacyPayload)
      });
    }
  }

  if (plan.isTutor) {
    try {
      const rmCheck = await fetch(
        `${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(userId)}&is_default=eq.true&select=id&limit=1`,
        { headers: getHeaders() }
      );
      const rmExist = rmCheck.ok ? await rmCheck.json().catch(() => []) : [];
      if (!Array.isArray(rmExist) || rmExist.length === 0) {
        await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({
            tutor_user_id: userId,
            room_name: 'ห้องเรียนหลัก (Default)',
            room_code: generateAdminRandomCode('RM', 5),
            is_default: true,
            sort_order: 0
          })
        });
      }
    } catch {}
  }

  return { nowIso, expiresAt };
}

async function handleBillingOverview(req, res) {
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const headers = getHeaders();
  try {
    const [ordersRes, subsRes, teamsRes, redempRes, profRes, settingRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/payment_orders?select=*&order=created_at.desc&limit=200`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?select=*&order=updated_at.desc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/team_codes?select=*&order=created_at.desc&limit=100`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/team_code_redemptions?select=team_code_id,user_id,redeemed_at`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/profiles?select=id,display_name,nickname,email`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.billing_auto_approve&select=value&limit=1`, { headers })
    ]);

    const ordersRaw = ordersRes.ok ? await ordersRes.json().catch(() => []) : [];
    const subsRaw = subsRes.ok ? await subsRes.json().catch(() => []) : [];
    const teamsRaw = teamsRes.ok ? await teamsRes.json().catch(() => []) : [];
    const redempRaw = redempRes.ok ? await redempRes.json().catch(() => []) : [];
    const profilesRaw = profRes.ok ? await profRes.json().catch(() => []) : [];
    const settingRows = settingRes.ok ? await settingRes.json().catch(() => []) : [];

    const autoApprove = settingRows?.[0]?.value?.enabled !== undefined ? Boolean(settingRows[0].value.enabled) : true;

    const profMap = {};
    (Array.isArray(profilesRaw) ? profilesRaw : []).forEach(p => {
      profMap[p.id] = {
        name: p.nickname || p.display_name || (p.email ? p.email.split('@')[0] : 'ผู้ใช้'),
        email: p.email || ''
      };
    });

    const todayStr = getBangkokDateStr(new Date());
    const monthStr = todayStr.slice(0, 7);

    let revenueToday = 0;
    let revenueThisMonth = 0;
    let revenueTotal = 0;
    let paidOrdersCount = 0;
    let pendingReviewCount = 0;

    const orders = (Array.isArray(ordersRaw) ? ordersRaw : []).map(o => {
      const amt = Number(o.amount_thb || 0);
      if (o.status === 'paid') {
        revenueTotal += amt;
        paidOrdersCount += 1;
        const paidDateStr = getBangkokDateStr(new Date(o.paid_at || o.created_at));
        if (paidDateStr === todayStr) revenueToday += amt;
        if (paidDateStr.slice(0, 7) === monthStr) revenueThisMonth += amt;
      } else if (o.status === 'pending_review') {
        pendingReviewCount += 1;
      }
      const u = profMap[o.user_id] || { name: 'ผู้ใช้', email: '' };
      return {
        ...o,
        userName: u.name,
        userEmail: u.email
      };
    });

    const planBreakdown = { '1m': 0, '3m': 0, '6m': 0, duo_6m: 0, squad5_6m: 0, expired: 0, free: 0 };
    let activePaidUsersCount = 0;
    const nowMs = Date.now();
    const paidUserIdSet = new Set();

    const subscriptions = (Array.isArray(subsRaw) ? subsRaw : []).map(s => {
      const expMs = s.expires_at ? new Date(s.expires_at).getTime() : 0;
      const isPaidActive = Boolean(
        s.plan_code &&
        s.plan_code !== 'free' &&
        s.status === 'active' &&
        (!s.expires_at || (Number.isFinite(expMs) && expMs > nowMs))
      );
      const daysLeft = isPaidActive && expMs > nowMs ? Math.max(1, Math.ceil((expMs - nowMs) / 86400000)) : 0;
      if (isPaidActive) {
        activePaidUsersCount += 1;
        paidUserIdSet.add(s.user_id);
        planBreakdown[s.plan_code] = (planBreakdown[s.plan_code] || 0) + 1;
      } else if (s.plan_code && s.plan_code !== 'free') {
        planBreakdown.expired += 1;
      }
      const u = profMap[s.user_id] || { name: 'ผู้ใช้', email: '' };
      return {
        ...s,
        userName: u.name,
        userEmail: u.email,
        isPaidActive,
        daysLeft
      };
    });

    planBreakdown.free = Math.max(0, (Array.isArray(profilesRaw) ? profilesRaw.length : 0) - paidUserIdSet.size);

    const redempByTeam = {};
    (Array.isArray(redempRaw) ? redempRaw : []).forEach(r => {
      if (!redempByTeam[r.team_code_id]) redempByTeam[r.team_code_id] = [];
      const u = profMap[r.user_id] || { name: 'ผู้ใช้', email: '' };
      redempByTeam[r.team_code_id].push(u.email || u.name);
    });

    const teamCodes = (Array.isArray(teamsRaw) ? teamsRaw : []).map(tc => {
      const owner = profMap[tc.owner_user_id] || { name: 'ผู้ใช้', email: '' };
      return {
        ...tc,
        ownerName: owner.name,
        ownerEmail: owner.email,
        memberEmails: redempByTeam[tc.id] || []
      };
    });

    return res.status(200).json({
      success: true,
      autoApprove,
      kpi: {
        revenueToday: Number(revenueToday.toFixed(2)),
        revenueThisMonth: Number(revenueThisMonth.toFixed(2)),
        revenueTotal: Number(revenueTotal.toFixed(2)),
        paidOrdersCount,
        pendingReviewCount,
        activePaidUsersCount
      },
      planBreakdown,
      orders,
      subscriptions,
      teamCodes
    });
  } catch (err) {
    console.error('Billing overview error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to load billing overview' });
  }
}

async function handleSlipSignedUrl(req, res) {
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  let slipPath = '';
  try {
    const u = new URL(req.url, 'http://localhost');
    slipPath = (req.query?.path || u.searchParams.get('path') || '').trim();
  } catch {}

  if (!slipPath || slipPath.includes('..')) {
    return res.status(400).json({ success: false, error: 'Missing or invalid slip path' });
  }

  try {
    const signRes = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/payment-slips/${slipPath}`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ expiresIn: 300 })
    });
    if (!signRes.ok) {
      const txt = await signRes.text().catch(() => '');
      return res.status(signRes.status).json({ success: false, error: 'ไม่สามารถดึงลิงก์สลิปได้: ' + txt.slice(0, 120) });
    }
    const data = await signRes.json();
    const signedUrl = data?.signedURL ? `${SUPABASE_URL}/storage/v1${data.signedURL}` : '';
    return res.status(200).json({ success: true, signedUrl });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Sign URL error' });
  }
}

async function handleApproveOrder(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const orderId = String(body.orderId || '').trim();
  if (!orderId) return res.status(400).json({ success: false, error: 'Missing orderId' });

  const headers = getHeaders();
  const orderRes = await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`, { headers });
  const rows = orderRes.ok ? await orderRes.json().catch(() => []) : [];
  const order = rows?.[0];
  if (!order) return res.status(404).json({ success: false, error: 'ไม่พบคำสั่งซื้อ' });
  if (order.status === 'paid') return res.status(200).json({ success: true, message: 'บิลนี้ชำระแล้วก่อนหน้านี้' });

  const plan = ADMIN_PLANS[order.plan_code] || ADMIN_PLANS['6m'];
  const nowIso = new Date().toISOString();

  await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      status: 'paid',
      verified_by: auth.user.email || 'admin',
      reject_reason: null,
      paid_at: nowIso
    })
  });

  // Check if team plan & no team_code exists yet for this order
  let teamCodeRow = null;
  if (plan.isTeam) {
    const existingTcRes = await fetch(
      `${SUPABASE_URL}/rest/v1/team_codes?order_id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`,
      { headers }
    );
    const existingTcRows = existingTcRes.ok ? await existingTcRes.json().catch(() => []) : [];
    teamCodeRow = existingTcRows?.[0] || null;
  }

  const subRes = await activateSubscriptionForUser(order.user_id, plan, {
    orderId: order.id,
    teamCodeId: teamCodeRow?.id || null
  });

  if (plan.isTeam && !teamCodeRow) {
    const deadlineIso = new Date(Date.now() + 30 * 86400000).toISOString();
    const tcRes = await fetch(`${SUPABASE_URL}/rest/v1/team_codes`, {
      method: 'POST',
      headers: getHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        code: generateAdminRandomCode('TEAM', 5),
        owner_user_id: order.user_id,
        order_id: order.id,
        plan_code: plan.code,
        max_seats: plan.seats,
        used_seats: 1,
        redeem_deadline: deadlineIso,
        team_expires_at: subRes.expiresAt,
        status: 'active'
      })
    });
    if (tcRes.ok) {
      const tcRows = await tcRes.json().catch(() => []);
      teamCodeRow = tcRows?.[0] || null;
      if (teamCodeRow?.id) {
        await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(order.user_id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ team_code_id: teamCodeRow.id })
        });
      }
    }
  }

  return res.status(200).json({
    success: true,
    orderNo: order.order_no,
    expiresAt: subRes.expiresAt,
    teamCode: teamCodeRow?.code || null
  });
}

async function handleRejectOrder(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const orderId = String(body.orderId || '').trim();
  const reason = String(body.reason || 'ข้อมูลสลิปไม่ถูกต้องหรือไม่ตรงยอด').trim();
  if (!orderId) return res.status(400).json({ success: false, error: 'Missing orderId' });

  await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: getHeaders(),
    body: JSON.stringify({
      status: 'rejected',
      verified_by: auth.user.email || 'admin',
      reject_reason: reason
    })
  });

  return res.status(200).json({ success: true });
}

async function handleRevokeOrder(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const orderId = String(body.orderId || '').trim();
  const reason = String(body.reason || 'ระงับสิทธิ์โดยแอดมิน').trim();
  if (!orderId) return res.status(400).json({ success: false, error: 'Missing orderId' });

  const headers = getHeaders();
  const nowIso = new Date().toISOString();

  const orderRes = await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`, { headers });
  const orderRows = orderRes.ok ? await orderRes.json().catch(() => []) : [];
  const order = orderRows?.[0];
  if (!order) return res.status(404).json({ success: false, error: 'ไม่พบบิลที่ต้องการระงับ' });

  await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      status: 'revoked',
      verified_by: auth.user.email || 'admin',
      reject_reason: reason
    })
  });

  // Revoke owner subscription tied to this order
  await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(order.user_id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status: 'revoked', expires_at: nowIso, updated_at: nowIso })
  });

  // Revoke any linked team_codes and teammates' subscriptions
  const tcRes = await fetch(`${SUPABASE_URL}/rest/v1/team_codes?order_id=eq.${encodeURIComponent(orderId)}&select=id`, { headers });
  const tcRows = tcRes.ok ? await tcRes.json().catch(() => []) : [];
  for (const tc of Array.isArray(tcRows) ? tcRows : []) {
    await fetch(`${SUPABASE_URL}/rest/v1/team_codes?id=eq.${encodeURIComponent(tc.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'revoked' })
    });
    await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?team_code_id=eq.${encodeURIComponent(tc.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'revoked', expires_at: nowIso, updated_at: nowIso })
    });
  }

  return res.status(200).json({ success: true });
}

async function handleDeleteOrder(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const orderId = String(body.orderId || '').trim();
  const revertSubscription = body.revertSubscription !== false;
  if (!orderId) return res.status(400).json({ success: false, error: 'Missing orderId' });

  const headers = getHeaders();
  const orderRes = await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`, { headers });
  const orderRows = orderRes.ok ? await orderRes.json().catch(() => []) : [];
  const order = orderRows?.[0];
  if (!order) return res.status(404).json({ success: false, error: 'ไม่พบบิลที่ต้องการลบ' });

  // 1. Clean up any linked team codes, redemptions, and teammate subscriptions
  const tcRes = await fetch(`${SUPABASE_URL}/rest/v1/team_codes?order_id=eq.${encodeURIComponent(orderId)}&select=id`, { headers });
  const tcRows = tcRes.ok ? await tcRes.json().catch(() => []) : [];
  for (const tc of Array.isArray(tcRows) ? tcRows : []) {
    await fetch(`${SUPABASE_URL}/rest/v1/team_code_redemptions?team_code_id=eq.${encodeURIComponent(tc.id)}`, {
      method: 'DELETE',
      headers
    });
    if (revertSubscription) {
      await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?team_code_id=eq.${encodeURIComponent(tc.id)}`, {
        method: 'DELETE',
        headers
      });
    } else {
      await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?team_code_id=eq.${encodeURIComponent(tc.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ team_code_id: null })
      });
    }
    await fetch(`${SUPABASE_URL}/rest/v1/team_codes?id=eq.${encodeURIComponent(tc.id)}`, {
      method: 'DELETE',
      headers
    });
  }

  // 2. Delete the payment order row itself
  const delRes = await fetch(`${SUPABASE_URL}/rest/v1/payment_orders?id=eq.${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
    headers
  });
  if (!delRes.ok) {
    const errTxt = await delRes.text().catch(() => '');
    return res.status(500).json({ success: false, error: 'ลบบิลไม่สำเร็จ: ' + errTxt.slice(0, 160) });
  }

  // 3. If requested and owner has no other paid orders, remove their subscription so paid member count recalculates accurately
  if (revertSubscription && order.user_id && order.status === 'paid') {
    const otherPaidRes = await fetch(
      `${SUPABASE_URL}/rest/v1/payment_orders?user_id=eq.${encodeURIComponent(order.user_id)}&status=eq.paid&select=id&limit=1`,
      { headers }
    );
    const otherPaid = otherPaidRes.ok ? await otherPaidRes.json().catch(() => []) : [];
    if (!Array.isArray(otherPaid) || otherPaid.length === 0) {
      await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(order.user_id)}`, {
        method: 'DELETE',
        headers
      });
    }
  }

  // 4. Best-effort cleanup of uploaded slip image in storage
  if (order.slip_image_path) {
    try {
      await fetch(`${SUPABASE_URL}/storage/v1/object/payment-slips/${encodeURI(String(order.slip_image_path))}`, {
        method: 'DELETE',
        headers: { apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY }
      });
    } catch (_) {}
  }

  return res.status(200).json({ success: true });
}

async function handleGrantPackage(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const planCode = String(body.planCode || '6m').trim();
  const plan = ADMIN_PLANS[planCode] || ADMIN_PLANS['6m'];
  const days = Math.max(1, Number(body.days || plan.days || 180));
  const createGiftCode = Boolean(body.createGiftCode);
  const headers = getHeaders();

  if (createGiftCode) {
    const seats = Math.max(1, Math.min(50, Number(body.seats || 1)));
    const code = generateAdminRandomCode('GIFT', 6);
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    const deadlineIso = new Date(Date.now() + 30 * 86400000).toISOString();

    const tcRes = await fetch(`${SUPABASE_URL}/rest/v1/team_codes`, {
      method: 'POST',
      headers: getHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        code,
        owner_user_id: auth.user.id,
        order_id: null,
        plan_code: plan.code,
        max_seats: seats,
        used_seats: 0,
        redeem_deadline: deadlineIso,
        team_expires_at: expiresAt,
        status: 'active'
      })
    });
    if (!tcRes.ok) {
      const errTxt = await tcRes.text().catch(() => '');
      return res.status(500).json({ success: false, error: 'ไม่สามารถสร้างโค้ดแจกได้: ' + errTxt.slice(0, 140) });
    }
    return res.status(200).json({ success: true, mode: 'gift_code', code, seats, days, expiresAt });
  }

  const email = String(body.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ success: false, error: 'กรุณาระบุอีเมลผู้ใช้' });

  const profRes = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?email=ilike.${encodeURIComponent(email)}&select=id,email&limit=1`,
    { headers }
  );
  const profRows = profRes.ok ? await profRes.json().catch(() => []) : [];
  const targetUser = profRows?.[0];
  if (!targetUser) {
    return res.status(404).json({ success: false, error: `ไม่พบบัญชีอีเมล ${email} ในระบบ (ผู้ใช้ต้องล็อกอินอย่างน้อย 1 ครั้งก่อน)` });
  }

  const subRes = await activateSubscriptionForUser(targetUser.id, plan, { days });
  return res.status(200).json({ success: true, mode: 'direct_grant', email: targetUser.email, planCode: plan.code, days, expiresAt: subRes.expiresAt });
}

async function handleToggleAutoApprove(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const enabled = Boolean(body.enabled);
  const nowIso = new Date().toISOString();
  await fetch(`${SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, {
    method: 'POST',
    headers: getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify({
      key: 'billing_auto_approve',
      value: { enabled },
      updated_at: nowIso
    })
  });

  return res.status(200).json({ success: true, enabled });
}

async function handleToggleTestBypass(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const enabled = Boolean(body.enabled);
  const nowIso = new Date().toISOString();
  await fetch(`${SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, {
    method: 'POST',
    headers: getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify({
      key: 'billing_test_bypass',
      value: { enabled },
      updated_at: nowIso
    })
  });

  return res.status(200).json({ success: true, enabled });
}

async function handleResetDailyQuota(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const userId = String(body.userId || '').trim();
  if (!userId) return res.status(400).json({ success: false, error: 'Missing userId' });

  const todayBangkok = getBangkokDateStr(new Date());
  const nowIso = new Date().toISOString();
  const upRes = await fetch(`${SUPABASE_URL}/rest/v1/daily_usage?on_conflict=user_id,usage_date`, {
    method: 'POST',
    headers: getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify({
      user_id: userId,
      usage_date: todayBangkok,
      questions_done: 0,
      ai_explains_done: 0,
      updated_at: nowIso
    })
  });
  if (!upRes.ok) {
    const errTxt = await upRes.text().catch(() => '');
    return res.status(500).json({ success: false, error: 'ไม่สามารถรีเซ็ตโควต้าข้อสอบวันนี้ได้: ' + errTxt.slice(0, 140) });
  }
  return res.status(200).json({ success: true, userId, usageDate: todayBangkok });
}

async function handleSetUserTier(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  const auth = await verifyAdminJwt(req);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const actorEmail = String(auth.user?.email || '').toLowerCase();
  let isSuperAdmin = actorEmail === ADMIN_EMAIL;
  if (!isSuperAdmin) {
    const roleCheckRes = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(auth.user.id)}&select=role&limit=1`,
      { headers: getHeaders() }
    );
    const roleRows = roleCheckRes.ok ? await roleCheckRes.json().catch(() => []) : [];
    if (roleRows?.[0]?.role === 'admin') isSuperAdmin = true;
  }
  if (!isSuperAdmin) {
    return res.status(403).json({ success: false, error: 'เฉพาะ Super Admin เท่านั้นที่สามารถปรับแพ็กเกจสมาชิกได้' });
  }

  const userId = String(body.userId || '').trim();
  const planCode = String(body.planCode || '').trim();
  if (!userId) return res.status(400).json({ success: false, error: 'Missing userId' });

  const now = new Date();
  const nowIso = now.toISOString();
  const headers = getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' });

  if (planCode === 'free') {
    await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: userId,
        plan_code: 'free',
        status: 'expired',
        starts_at: null,
        expires_at: nowIso,
        max_pdf_files: 2,
        max_pdf_questions: 100,
        updated_at: nowIso
      })
    });
    return res.status(200).json({ success: true, userId, planCode: 'free', expiresAt: nowIso });
  }

  const plan = ADMIN_PLANS[planCode];
  if (!plan || !['1m', '3m', '6m'].includes(planCode)) {
    return res.status(400).json({ success: false, error: 'แพ็กเกจที่เลือกไม่ถูกต้อง (รองรับ free, 1m, 3m, 6m)' });
  }

  const expiresAt = new Date(now.getTime() + plan.days * 86400000).toISOString();
  const subRes = await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      user_id: userId,
      plan_code: plan.code,
      status: 'active',
      starts_at: nowIso,
      expires_at: expiresAt,
      max_pdf_files: plan.maxFiles,
      max_pdf_questions: plan.maxQuestions,
      updated_at: nowIso
    })
  });
  if (!subRes.ok) {
    const errTxt = await subRes.text().catch(() => '');
    return res.status(500).json({ success: false, error: 'ไม่สามารถอัปเดตแพ็กเกจได้: ' + errTxt.slice(0, 140) });
  }

  return res.status(200).json({ success: true, userId, planCode: plan.code, days: plan.days, expiresAt });
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const body = parseBody(req);
  const op = resolveOp(req, body);

  if (op === 'stats') return handleStats(req, res);
  if (op === 'set_role') return handleSetRole(req, res, body);
  if (op === 'reset_stats') return handleResetStats(req, res, body);
  if (op === 'activity_logs') return handleActivityLogs(req, res, body);
  if (op === 'billing_overview') return handleBillingOverview(req, res);
  if (op === 'slip_signed_url') return handleSlipSignedUrl(req, res);
  if (op === 'approve_order') return handleApproveOrder(req, res, body);
  if (op === 'reject_order') return handleRejectOrder(req, res, body);
  if (op === 'revoke_order') return handleRevokeOrder(req, res, body);
  if (op === 'delete_order') return handleDeleteOrder(req, res, body);
  if (op === 'grant_package') return handleGrantPackage(req, res, body);
  if (op === 'toggle_auto_approve') return handleToggleAutoApprove(req, res, body);
  if (op === 'toggle_test_bypass') return handleToggleTestBypass(req, res, body);
  if (op === 'reset_daily_quota') return handleResetDailyQuota(req, res, body);
  if (op === 'set_user_tier') return handleSetUserTier(req, res, body);

  return res.status(400).json({ success: false, error: `Invalid or missing op parameter: "${op}"` });
};
