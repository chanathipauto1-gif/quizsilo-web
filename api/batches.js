// Consolidated Serverless Function for Vercel: Batch Operations
// Routes via ?op=... (or body.op):
//   - GET  ?op=list         (formerly /api/batches-list)
//   - GET  ?op=attempts     (formerly /api/batch-attempts)
//   - POST ?op=save         (formerly /api/batch-save)
//   - POST ?op=review_save  (formerly /api/batch-review-save)
//   - POST ?op=delete       (formerly /api/batch-delete)

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');

function getHeaders(withJson = true) {
  const h = {
    apikey: SERVICE_KEY,
    Authorization: 'Bearer ' + SERVICE_KEY
  };
  if (withJson) h['Content-Type'] = 'application/json';
  return h;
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

async function handleList(req, res) {
  const headers = getHeaders(false);

  try {
    const [bRes, pRes, rolesRes, quotasRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?select=*&order=created_at.desc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/profiles?select=id,nickname,display_name,avatar,role`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?status=like.SYSTEM_ROLE*&select=user_id,status,created_at&order=created_at.asc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?status=like.SYSTEM_QUOTA*&select=user_id,status,created_at&order=created_at.asc`, { headers })
    ]);

    const batches = await bRes.json();
    const profiles = await pRes.json();
    const roles = await rolesRes.json();
    const quotas = await quotasRes.json();

    const roleMap = {};
    (Array.isArray(roles) ? roles : []).forEach(r => {
      if (r.user_id && r.status) {
        roleMap[r.user_id] = r.status.replace('SYSTEM_ROLE:', '');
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

    const profileMap = {};
    (Array.isArray(profiles) ? profiles : []).forEach(p => {
      profileMap[p.id] = {
        ...p,
        role: roleMap[p.id] || p.role || 'student'
      };
    });

    return res.status(200).json({
      success: true,
      batches: Array.isArray(batches) ? batches : [],
      profileMap,
      quotaMap,
      roleMap
    });
  } catch (err) {
    console.error('batches-list error:', err);
    return res.status(500).json({ success: false, error: err.message, batches: [] });
  }
}

async function handleAttempts(req, res) {
  const headers = getHeaders(false);

  try {
    const [attemptsRes, profilesRes] = await Promise.all([
      fetch(SUPABASE_URL + '/rest/v1/exam_attempts?select=batch_id,user_id,score,total_questions,percent,created_at&order=created_at.desc', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/profiles?select=id,nickname,display_name,avatar', { headers })
    ]);

    const attempts = await attemptsRes.json();
    const profiles = await profilesRes.json();

    const profMap = {};
    (Array.isArray(profiles) ? profiles : []).forEach(p => { profMap[p.id] = p; });

    const batchMap = {};
    (Array.isArray(attempts) ? attempts : []).forEach(a => {
      if (!a.batch_id || !a.user_id) return;
      if (!batchMap[a.batch_id]) batchMap[a.batch_id] = {};
      const existing = batchMap[a.batch_id][a.user_id];
      const p = profMap[a.user_id];
      const scorePct = Number(a.percent || 0).toFixed(0) + '%';
      const scoreTxt = `${a.score || 0}/${a.total_questions || 0}`;

      if (!existing || (Number(a.percent || 0) > (existing._rawPercent || 0))) {
        batchMap[a.batch_id][a.user_id] = {
          name: p?.nickname || p?.display_name || 'ผู้ใช้',
          avatar: p?.avatar || '👤',
          percent: scorePct,
          scoreText: scoreTxt,
          _rawPercent: Number(a.percent || 0)
        };
      }
    });

    const result = {};
    Object.keys(batchMap).forEach(bId => {
      result[bId] = Object.values(batchMap[bId]);
    });

    return res.status(200).json({ success: true, batchAttempts: result });
  } catch (err) {
    console.error('Batch Attempts API Error:', err);
    return res.status(500).json({ success: false, error: err.message, batchAttempts: {} });
  }
}

async function handleSave(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const { batch, questions } = body;
  if (!batch || !batch.id) return res.status(400).json({ error: 'Missing batch info' });

  const headers = getHeaders(true);

  try {
    const bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches`, {
      method: 'POST',
      headers,
      body: JSON.stringify(batch)
    });
    if (!bRes.ok) {
      const bErr = await bRes.text();
      console.error('Batch save error:', bErr);
      return res.status(500).json({ success: false, error: bErr });
    }

    const rawList = Array.isArray(questions) ? questions : [];
    const qList = rawList.map(q => {
      const item = {
        id: q.id,
        batch_id: q.batch_id,
        question_no: q.question_no,
        question_text: q.question_text,
        choice_a: q.choice_a || '',
        choice_b: q.choice_b || '',
        choice_c: q.choice_c || '',
        choice_d: q.choice_d || '',
        choice_e: q.choice_e || '',
        choice_f: q.choice_f || '',
        choice_g: q.choice_g || '',
        choice_h: q.choice_h || '',
        answer: q.answer || 'ก',
        explanation: q.explanation || '',
        is_free_question: q.is_free_question || false,
        source_type: q.source_type || 'เฉลยไฟล์'
      };
      if (q.category) item.category = q.category;
      if (q.sub_category) item.sub_category = q.sub_category;
      return item;
    });

    for (let i = 0; i < qList.length; i += 50) {
      const chunk = qList.slice(i, i + 50);
      let qRes = await fetch(`${SUPABASE_URL}/rest/v1/questions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(chunk)
      });
      if (!qRes.ok) {
        const errText = await qRes.text();
        console.warn('Chunk question insert error, retrying without category fallback:', errText);
        if (errText.includes('category')) {
          const fallbackChunk = chunk.map(({ category, sub_category, ...rest }) => rest);
          await fetch(`${SUPABASE_URL}/rest/v1/questions`, {
            method: 'POST',
            headers,
            body: JSON.stringify(fallbackChunk)
          });
        }
      }
    }

    try {
      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: batch.user_id || null,
          batch_id: batch.id,
          questions_scanned: qList.length,
          status: 'SUCCESS'
        })
      });
    } catch (le) {}

    return res.status(200).json({ success: true, batchId: batch.id });
  } catch (err) {
    console.error('Save batch API error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleReviewSave(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const { batchId, updatedData, verifiedRows, extraMeta, userProfile } = body;
  if (!batchId) return res.status(400).json({ error: 'Missing batchId' });

  const headers = getHeaders(true);

  try {
    const verifiedSet = new Set((verifiedRows || []).map(r => String(r)));
    const verifiedCount = verifiedSet.size;
    const totalQ = (updatedData || []).length;
    const isBatchAllVerified = (verifiedCount === totalQ && totalQ > 0);

    const batchUpdatePayload = {
      is_verified: isBatchAllVerified,
      total_questions: totalQ,
      updated_at: new Date().toISOString()
    };
    if (extraMeta) {
      if (extraMeta.batchName) batchUpdatePayload.batch_name = extraMeta.batchName;
      if (extraMeta.batchCategory) batchUpdatePayload.batch_category = extraMeta.batchCategory;
    }

    let wasAutoHidden = false;
    if (isBatchAllVerified) {
      try {
        const curBatchRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,batch_name,batch_category,source_files,total_questions&limit=1`, { headers });
        const curBatchList = await curBatchRes.json();
        const curBatch = (Array.isArray(curBatchList) && curBatchList.length > 0) ? curBatchList[0] : null;
        if (curBatch) {
          const sFiles = Array.isArray(curBatch.source_files) ? [...curBatch.source_files] : [];
          const mIdx = sFiles.findIndex(f => f && f._meta);
          const cMeta = mIdx >= 0 ? sFiles[mIdx] : { _meta: true };
          if (cMeta.auto_hidden || Number(cMeta.flag_count) > 0 || cMeta.is_hidden) {
            wasAutoHidden = Boolean(cMeta.auto_hidden || Number(cMeta.flag_count) >= 10);
            const upMeta = { ...cMeta, is_hidden: false, auto_hidden: false, flag_count: 0, _meta: true };
            if (mIdx >= 0) sFiles[mIdx] = upMeta;
            else sFiles.push(upMeta);
            batchUpdatePayload.source_files = sFiles;
          }
        }
      } catch (errB) {}
    }

    const bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(batchUpdatePayload)
    });
    if (!bRes.ok) {
      console.warn('Batch update error:', await bRes.text());
    }

    const questionsList = Array.isArray(updatedData) ? updatedData : [];
    for (const q of questionsList) {
      const qNo = parseInt(q.row, 10);
      const isVer = verifiedSet.has(String(q.row));
      const updatePayload = {
        ...(q.category ? { category: q.category } : {}),
        ...(q.subCategory !== undefined && q.subCategory !== '' ? { sub_category: q.subCategory } : {}),
        question_text: q.text || '',
        choice_a: q.a || '',
        choice_b: q.b || '',
        choice_c: q.c || '',
        choice_d: q.d || '',
        choice_e: q.e || '',
        choice_f: q.f || '',
        choice_g: q.g || '',
        choice_h: q.h || '',
        answer: q.answer || q.ans || 'ก',
        explanation: q.explanation || q.exp || '',
        is_free_question: !!q.isFreeQuestion || !!q.isFree || (q.answer === 'FREE'),
        source_type: isVer ? 'ยืนยันแล้ว' : (q.sourceType || 'รอตรวจ')
      };

      const qUrl = q.id
        ? `${SUPABASE_URL}/rest/v1/questions?id=eq.${encodeURIComponent(q.id)}`
        : `${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(batchId)}&question_no=eq.${qNo}`;

      let qUpRes = await fetch(qUrl, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(updatePayload)
      });
      if (!qUpRes.ok) {
        const upErr = await qUpRes.text();
        if (upErr.includes('category')) {
          const { category, sub_category, ...cleanPayload } = updatePayload;
          await fetch(qUrl, { method: 'PATCH', headers, body: JSON.stringify(cleanPayload) });
        }
      }
    }

    if (isBatchAllVerified) {
      try {
        const uName = userProfile?.nickname || userProfile?.name || 'ผู้ตรวจทาน';
        const uAvatar = userProfile?.avatar || '👤';
        const uRole = userProfile?.role || 'member';

        try {
          const flagLedgerRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?batch_id=eq.${encodeURIComponent(batchId)}&status=like.FLAG_QUESTION*&select=id`, { headers });
          const flagRows = await flagLedgerRes.json();
          if (Array.isArray(flagRows) && flagRows.length > 0) {
            for (const fl of flagRows) {
              await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  user_id: userProfile?.uuid || null,
                  batch_id: batchId,
                  questions_scanned: 0,
                  status: 'RESOLVE_FLAG:' + JSON.stringify({
                    flag_ledger_id: fl.id,
                    resolution_note: 'ตรวจทานเฉลยครบ 100% ทั้งชุดเรียบร้อยแล้ว',
                    resolved_by: uName,
                    resolved_at: new Date().toISOString()
                  })
                })
              });
            }
          }
        } catch (fErr) {}

        const logPayload = {
          action: wasAutoHidden ? 'UNHIDE_BATCH' : 'VERIFY_BATCH',
          user_name: uName,
          user_avatar: uAvatar,
          user_role: uRole,
          batch_id: batchId,
          batch_name: extraMeta?.batchName || 'ชุดข้อสอบ',
          batch_category: extraMeta?.batchCategory || 'ทั่วไป',
          question_count: totalQ,
          details: wasAutoHidden
            ? 'ตรวจสอบเฉลยครบ 100% ปลดการระงับและเผยแพร่สู่คลังข้อสอบอีกครั้ง'
            : 'ตรวจสอบเฉลยครบทุกข้อและเผยแพร่สู่คลังข้อสอบ'
        };
        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: userProfile?.uuid || null,
            batch_id: batchId,
            questions_scanned: totalQ,
            status: 'LOG: ' + JSON.stringify(logPayload)
          })
        });
      } catch (le) {
        console.warn('Verify log error:', le);
      }
    }

    return res.status(200).json({
      success: true,
      message: wasAutoHidden
        ? 'ตรวจทานครบ 100% เรียบร้อย! ปลดการระงับและเผยแพร่สู่คลังแล้ว'
        : 'บันทึกการตรวจสอบและแก้ไขเรียบร้อยแล้ว',
      updatedBatchName: extraMeta?.batchName,
      updatedBatchCategory: extraMeta?.batchCategory,
      verifiedSummary: `${verifiedCount}/${totalQ}`,
      isBatchAllVerified,
      wasAutoHidden,
      unhidden: wasAutoHidden
    });
  } catch (err) {
    console.error('batch-review-save error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleDelete(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const { batchId, userProfile } = body;
  if (!batchId) return res.status(400).json({ error: 'Missing batchId' });

  const headers = getHeaders(true);

  try {
    const bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=batch_name,batch_category,total_questions,user_id`, { headers });
    const batches = await bRes.json();
    const batchInfo = (Array.isArray(batches) && batches.length > 0) ? batches[0] : null;

    await fetch(`${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(batchId)}`, { method: 'DELETE', headers });
    await fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?batch_id=eq.${encodeURIComponent(batchId)}`, { method: 'DELETE', headers });
    await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, { method: 'DELETE', headers });

    try {
      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?or=(status.like.FLAG_QUESTION*%22${encodeURIComponent(batchId)}%22*,status.like.RESOLVE_FLAG*%22${encodeURIComponent(batchId)}%22*)`, { method: 'DELETE', headers });
    } catch (fe) {}

    try {
      const uName = userProfile?.nickname || userProfile?.name || 'ผู้ใช้';
      const uAvatar = userProfile?.avatar || '👤';
      const uRole = userProfile?.role || 'member';
      const logPayload = {
        action: 'DELETE_BATCH',
        user_name: uName,
        user_avatar: uAvatar,
        user_role: uRole,
        batch_id: batchId,
        batch_name: batchInfo?.batch_name || 'ชุดข้อสอบ',
        batch_category: batchInfo?.batch_category || 'ทั่วไป',
        question_count: batchInfo?.total_questions || 0,
        details: 'ลบชุดข้อสอบและคำถามทั้งหมดออกจากระบบถาวร'
      };
      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: userProfile?.uuid || null,
          batch_id: null,
          questions_scanned: batchInfo?.total_questions || 0,
          status: 'LOG: ' + JSON.stringify(logPayload)
        })
      });
    } catch (le) {
      console.warn('Could not record delete audit log:', le);
    }

    return res.status(200).json({ success: true, message: 'ลบชุดข้อสอบเรียบร้อยแล้ว' });
  } catch (err) {
    console.error('Batch delete error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const body = parseBody(req);
  const op = resolveOp(req, body);

  if (op === 'list') return handleList(req, res);
  if (op === 'attempts') return handleAttempts(req, res);
  if (op === 'save') return handleSave(req, res, body);
  if (op === 'review_save') return handleReviewSave(req, res, body);
  if (op === 'delete') return handleDelete(req, res, body);

  return res.status(400).json({ success: false, error: `Invalid or missing op parameter: "${op}"` });
};
