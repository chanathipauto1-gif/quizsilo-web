// Consolidated Serverless Function for Vercel: Admin Operations
// Routes via ?op=... (or body.op):
//   - GET  ?op=stats         (formerly /api/admin-stats)
//   - POST ?op=set_role      (formerly /api/admin-set-role: role + ADD_QUOTA / RESET_QUOTA)
//   - POST ?op=reset_stats   (formerly /api/admin-reset-stats)
//   - GET/POST ?op=activity_logs (formerly /api/activity-logs)

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');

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
    const [profilesRes, attemptsRes, batchesRes, rolesRes, quotasRes, examLogsRes] = await Promise.all([
      fetch(SUPABASE_URL + '/rest/v1/profiles?select=*&order=created_at.desc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/exam_attempts?select=*', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/batches?select=*', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/scan_ledger?status=like.SYSTEM_ROLE*&select=user_id,status,created_at&order=created_at.asc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/scan_ledger?status=like.SYSTEM_QUOTA*&select=user_id,status,created_at&order=created_at.asc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/scan_ledger?status=like.LOG*%22EXAM_ATTEMPT%22*&select=*&order=created_at.desc&limit=500', { headers })
    ]);

    const profiles = await profilesRes.json();
    const attempts = await attemptsRes.json();
    const batches = await batchesRes.json();
    const roles = await rolesRes.json();
    const quotas = await quotasRes.json();
    const examLogs = await examLogsRes.json();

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
        isGuest: false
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

  return res.status(400).json({ success: false, error: `Invalid or missing op parameter: "${op}"` });
};
