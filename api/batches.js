// Consolidated Serverless Function for Vercel: Batch Operations
// Routes via ?op=... (or body.op):
//   - GET  ?op=list               (Public batches only — Edge-cached s-maxage=60)
//   - GET  ?op=private_list       (Owner's private/tutor batches + student's unlocked batches — no-store)
//   - GET  ?op=attempts           (formerly /api/batch-attempts)
//   - GET  ?op=pool_meta          (Edge-cached deduplicated public question pool index — cuts Supabase Egress ~95%)
//   - POST ?op=save               (Save batch + questions with server-side visibility enforcement)
//   - POST ?op=review_save        (formerly /api/batch-review-save)
//   - POST ?op=delete             (formerly /api/batch-delete)
//   - POST ?op=redeem_batch_code  (Student redeems Tutor Share Code -> tutor_batch_access + optional PRO grant)
//   - POST ?op=update_visibility  (Owner/Admin toggles private / tutor_code / public + share_code)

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

function generateRoomCode(prefix = 'RM') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = prefix + '-';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function generateShareCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'QS-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

const BATCH_SLIM_COLS = 'id,user_id,batch_name,batch_category,total_questions,is_verified,file_type,created_at,updated_at,public_folder,personal_folder,visibility,share_code,room_ids,batch_meta';

function buildBatchMetaFromSourceFiles(sourceFiles) {
  const arr = Array.isArray(sourceFiles) ? sourceFiles : [];
  const metaEntry = arr.find(f => f && f._meta) || {};
  const fileIds = arr.filter(f => f && f.id).map(f => f.id);
  const { _meta, ...cleanMeta } = metaEntry;
  return { ...cleanMeta, file_ids: fileIds };
}

function slimBatchRow(b, includeShareCode = false) {
  if (!b || typeof b !== 'object') return b;
  let out = { ...b };
  if (Array.isArray(out.source_files)) {
    out.source_files = out.source_files.map(f => {
      if (!f || typeof f !== 'object') return f;
      if (f._meta) return f;
      const { base64, dataUrl, content, ...rest } = f;
      return rest;
    });
  } else if (out.batch_meta && typeof out.batch_meta === 'object') {
    // Reconstruct lightweight source_files metadata array (~150 bytes) so all existing UI/adapters work identically without pulling heavy base64 blobs
    const { file_ids, ...metaFields } = out.batch_meta;
    const reconstructed = [{ _meta: true, ...metaFields }];
    if (Array.isArray(file_ids)) {
      file_ids.forEach(fid => { if (fid) reconstructed.push({ id: fid }); });
    }
    out.source_files = reconstructed;
  }
  if (!includeShareCode) {
    delete out.share_code;
  }
  return out;
}

async function resolveUserRoleServer(userId, headers) {
  if (!userId) return 'student';
  try {
    const [pRes, rRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,role&limit=1`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?user_id=eq.${encodeURIComponent(userId)}&status=like.SYSTEM_ROLE*&select=status,created_at&order=created_at.desc&limit=1`, { headers })
    ]);
    const pArr = pRes.ok ? await pRes.json() : [];
    const rArr = rRes.ok ? await rRes.json() : [];
    if (Array.isArray(rArr) && rArr[0]?.status) {
      return String(rArr[0].status).replace('SYSTEM_ROLE:', '').trim();
    }
    if (Array.isArray(pArr) && pArr[0]?.role) {
      return String(pArr[0].role).trim();
    }
  } catch {}
  return 'student';
}

async function handleList(req, res) {
  const headers = getHeaders(false);

  try {
    const [bResInit, pRes, rolesRes, quotasRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?visibility=eq.public&select=${BATCH_SLIM_COLS}&order=created_at.desc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/profiles?select=id,nickname,display_name,avatar,role`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?status=like.SYSTEM_ROLE*&select=user_id,status,created_at&order=created_at.asc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?status=like.SYSTEM_QUOTA*&select=user_id,status,created_at&order=created_at.asc`, { headers })
    ]);

    let batches;
    if (bResInit.ok) {
      batches = await bResInit.json();
    } else {
      // Graceful fallback before step7_batch_meta_egress_fix.sql or step4_private_tutor_batches.sql is run
      const fallbackRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?visibility=eq.public&select=*&order=created_at.desc`, { headers });
      if (fallbackRes.ok) {
        batches = await fallbackRes.json();
      } else {
        const legacyRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?select=*&order=created_at.desc`, { headers });
        batches = await legacyRes.json();
      }
    }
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

    const slimBatches = (Array.isArray(batches) ? batches : []).map(b => slimBatchRow(b, false));

    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    return res.status(200).json({
      success: true,
      batches: slimBatches,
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
          avatar: p?.avatar || '',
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

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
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
    // Enforce server-side visibility rules: only admin/assistant_admin can publish 'public'
    const callerRole = await resolveUserRoleServer(batch.user_id, getHeaders(false));
    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    const requestedVis = String(batch.visibility || '').trim().toLowerCase();
    let finalVis = 'private';
    if (isPrivileged && (requestedVis === 'public' || !requestedVis)) {
      finalVis = 'public';
    } else if (requestedVis === 'tutor_code') {
      finalVis = 'tutor_code';
    } else {
      finalVis = 'private';
    }

    const batchToSave = {
      ...batch,
      visibility: finalVis
    };
    if (finalVis === 'tutor_code' && !batchToSave.share_code) {
      batchToSave.share_code = generateShareCode();
    }
    // Newly uploaded Tutor batches land in Staging Room (room_ids = [] unless tutor explicitly checked rooms)
    if (!Array.isArray(batchToSave.room_ids)) {
      batchToSave.room_ids = [];
    }
    batchToSave.batch_meta = buildBatchMetaFromSourceFiles(batchToSave.source_files);

    let bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches`, {
      method: 'POST',
      headers,
      body: JSON.stringify(batchToSave)
    });
    if (!bRes.ok) {
      const bErr = await bRes.text();
      if (bErr.includes('batch_meta') || bErr.includes('visibility') || bErr.includes('share_code')) {
        const legacyBatch = { ...batchToSave };
        if (bErr.includes('batch_meta')) delete legacyBatch.batch_meta;
        if (bErr.includes('visibility')) delete legacyBatch.visibility;
        if (bErr.includes('share_code')) delete legacyBatch.share_code;
        bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches`, {
          method: 'POST',
          headers,
          body: JSON.stringify(legacyBatch)
        });
      } else {
        console.error('Batch save error:', bErr);
        return res.status(500).json({ success: false, error: bErr });
      }
    }
    if (!bRes.ok) {
      const bErr2 = await bRes.text();
      console.error('Batch save error (fallback):', bErr2);
      return res.status(500).json({ success: false, error: bErr2 });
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

    if (finalVis === 'public') {
      await invalidatePublicPoolMetaCache(headers);
    }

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
        const curBatchRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,batch_name,batch_category,batch_meta,total_questions&limit=1`, { headers });
        if (curBatchRes.ok) {
          const curBatchList = await curBatchRes.json();
          const curBatch = (Array.isArray(curBatchList) && curBatchList.length > 0) ? curBatchList[0] : null;
          if (curBatch && curBatch.batch_meta && typeof curBatch.batch_meta === 'object') {
            const cMeta = curBatch.batch_meta;
            if (cMeta.auto_hidden || Number(cMeta.flag_count) > 0 || cMeta.is_hidden) {
              wasAutoHidden = Boolean(cMeta.auto_hidden || Number(cMeta.flag_count) >= 10);
              batchUpdatePayload.batch_meta = { ...cMeta, is_hidden: false, auto_hidden: false, flag_count: 0 };
            }
          }
        } else {
          // Fallback before step7_batch_meta_egress_fix.sql
          const legRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,batch_name,batch_category,source_files,total_questions&limit=1`, { headers });
          const curBatchList = await legRes.json();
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
        const uAvatar = userProfile?.avatar || '';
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

    await invalidatePublicPoolMetaCache(headers);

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
      const uAvatar = userProfile?.avatar || '';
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

    await invalidatePublicPoolMetaCache(headers);

    return res.status(200).json({ success: true, message: 'ลบชุดข้อสอบเรียบร้อยแล้ว' });
  } catch (err) {
    console.error('Batch delete error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

function getQuestionFingerprintServer(q) {
  if (!q) return '';
  const rawQuestionText = String(q.question_text || '');
  const hasImg = /\[IMG:[^\]]*\]/i.test(rawQuestionText);
  const cleanedQ = rawQuestionText
    .replace(/\[IMG:[^\]]*\]/gi, '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '')
    .trim()
    .replace(/^(?:ข้อ(?:ที่)?\s*[\d๐-๙]+(?:\s*[.):](?!\d))?\s*|(?:\(\s*[\d๐-๙]+\s*\)|(?:q\.?\s*)?[\d๐-๙]+\s*[.):](?!\d))\s*)/i, '');
  const normQ = cleanedQ.replace(/\s+/g, '').toLowerCase();
  const normA = String(q.choice_a || '')
    .replace(/\[IMG:[^\]]*\]/gi, '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
  const normB = String(q.choice_b || '')
    .replace(/\[IMG:[^\]]*\]/gi, '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();

  const meaningfulLen = normQ.length + normA.length + normB.length;
  if (meaningfulLen < 8 || (hasImg && normQ.length < 8)) {
    return `id:${q.id ?? ''}`;
  }
  return `${normQ}|${normA}|${normB}`;
}

async function invalidatePublicPoolMetaCache(headers) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/system_cache?cache_key=eq.public_pool_meta`, {
      method: 'DELETE',
      headers: headers || getHeaders(true)
    });
  } catch (_) {}
}

function encodePoolMetaV2(rawPayload) {
  if (!rawPayload) return rawPayload;
  if (rawPayload.v === 2 && Array.isArray(rawPayload.cats) && Array.isArray(rawPayload.subs) && Array.isArray(rawPayload.bIds)) {
    return rawPayload;
  }
  const cats = [];
  const subs = [];
  const bIds = [];
  const catIdx = new Map();
  const subIdx = new Map();
  const bIdxMap = new Map();
  const intern = (arr, map, val) => {
    const k = String(val || '');
    let idx = map.get(k);
    if (idx === undefined) {
      idx = arr.length;
      arr.push(k);
      map.set(k, idx);
    }
    return idx;
  };
  const srcItems = Array.isArray(rawPayload.items) ? rawPayload.items : [];
  const v2Items = new Array(srcItems.length);
  let outLen = 0;
  for (let i = 0; i < srcItems.length; i++) {
    const it = srcItems[i];
    if (!it) continue;
    const bi = intern(bIds, bIdxMap, it.b);
    const ci = intern(cats, catIdx, it.c || 'ทั่วไป');
    const si = intern(subs, subIdx, it.s || 'ทั่วไป');
    const tup = [it.i, bi, it.q != null ? Number(it.q) : null, ci, si];
    if (Array.isArray(it.d) && it.d.length > 0) {
      const dups = new Array(it.d.length);
      for (let j = 0; j < it.d.length; j++) {
        const d = it.d[j];
        dups[j] = [d[0], intern(bIds, bIdxMap, d[1]), d[2] != null ? Number(d[2]) : null];
      }
      tup.push(dups);
    }
    v2Items[outLen++] = tup;
  }
  v2Items.length = outLen;
  return {
    success: true,
    v: 2,
    generatedAt: rawPayload.generatedAt || new Date().toISOString(),
    duplicateCount: Number(rawPayload.duplicateCount || 0),
    batches: rawPayload.batches || {},
    cats,
    subs,
    bIds,
    items: v2Items
  };
}

async function handlePoolMeta(req, res) {
  const headers = getHeaders(false);
  const writeHeaders = getHeaders(true);

  let forceRebuild = false;
  if (req.query && req.query.rebuild === '1') {
    forceRebuild = true;
  } else if (req.url && req.url.includes('rebuild=1')) {
    forceRebuild = true;
  }

  let appendBatchId = '';
  if (req.query && req.query.append_batch) {
    appendBatchId = String(req.query.append_batch).trim();
  } else if (req.url && req.url.includes('append_batch=')) {
    try {
      const u = new URL(req.url, 'https://quizsilo.app');
      appendBatchId = String(u.searchParams.get('append_batch') || '').trim();
    } catch (_) {}
  }

  try {
    // Fast Incremental Append path (~203 KB vs ~12 MB full scan — cuts Egress ~98%)
    if (appendBatchId && !forceRebuild) {
      try {
        const cacheRes = await fetch(
          `${SUPABASE_URL}/rest/v1/system_cache?cache_key=eq.public_pool_meta&select=payload,updated_at&limit=1`,
          { headers }
        );
        const cacheRows = cacheRes.ok ? await cacheRes.json() : [];
        const row = Array.isArray(cacheRows) && cacheRows.length > 0 ? cacheRows[0] : null;
        if (row && row.payload && Array.isArray(row.payload.items)) {
          let bRes = await fetch(
            `${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(appendBatchId)}&is_verified=eq.true&select=id,batch_name,batch_category,visibility&limit=1`,
            { headers }
          );
          if (!bRes.ok) {
            bRes = await fetch(
              `${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(appendBatchId)}&is_verified=eq.true&select=id,batch_name,batch_category&limit=1`,
              { headers }
            );
          }
          const bRows = bRes.ok ? await bRes.json() : [];
          const batch = Array.isArray(bRows) && bRows.length > 0 ? bRows[0] : null;
          if (!batch || (batch.visibility && batch.visibility !== 'public')) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({
              success: true,
              mode: 'append_skipped',
              reason: 'batch_not_public_or_unverified',
              batchId: appendBatchId,
              appended: 0,
              totalItems: row.payload.items.length
            });
          }

          const qRes = await fetch(
            `${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(appendBatchId)}&select=id,batch_id,question_no,category,sub_category&order=question_no.asc&limit=1000`,
            { headers }
          );
          if (!qRes.ok) {
            throw new Error(`Append questions fetch failed (${qRes.status})`);
          }
          const qRows = await qRes.json();
          const payload = encodePoolMetaV2(row.payload);
          if (!payload.batches || typeof payload.batches !== 'object') {
            payload.batches = {};
          }
          const batchCat = (batch.batch_category || 'ทั่วไป').split('|')[0].trim() || 'ทั่วไป';
          payload.batches[batch.id] = {
            n: batch.batch_name || 'ชุดข้อสอบ',
            c: batchCat
          };

          const catIdx = new Map(payload.cats.map((v, idx) => [v, idx]));
          const subIdx = new Map(payload.subs.map((v, idx) => [v, idx]));
          const bIdxMap = new Map(payload.bIds.map((v, idx) => [v, idx]));
          const intern = (arr, map, val) => {
            const k = String(val || '');
            let idx = map.get(k);
            if (idx === undefined) {
              idx = arr.length;
              arr.push(k);
              map.set(k, idx);
            }
            return idx;
          };

          const existingIds = new Set();
          for (let i = 0; i < payload.items.length; i++) {
            const it = payload.items[i];
            if (!it) continue;
            if (Array.isArray(it)) {
              if (it[0]) existingIds.add(it[0]);
              if (Array.isArray(it[5])) {
                for (let j = 0; j < it[5].length; j++) {
                  if (it[5][j] && it[5][j][0]) existingIds.add(it[5][j][0]);
                }
              }
            } else {
              if (it.i) existingIds.add(it.i);
              if (Array.isArray(it.d)) {
                for (let j = 0; j < it.d.length; j++) {
                  if (it.d[j] && it.d[j][0]) existingIds.add(it.d[j][0]);
                }
              }
            }
          }

          let appended = 0;
          if (Array.isArray(qRows)) {
            for (let i = 0; i < qRows.length; i++) {
              const q = qRows[i];
              if (!q || !q.id || existingIds.has(q.id)) continue;
              existingIds.add(q.id);
              const bi = intern(payload.bIds, bIdxMap, q.batch_id);
              const ci = intern(payload.cats, catIdx, (q.category || batchCat || 'ทั่วไป').trim());
              const si = intern(payload.subs, subIdx, (q.sub_category || 'ทั่วไป').trim());
              payload.items.push([
                q.id,
                bi,
                q.question_no != null ? Number(q.question_no) : null,
                ci,
                si
              ]);
              appended++;
            }
          }

          payload.generatedAt = new Date().toISOString();
          await fetch(`${SUPABASE_URL}/rest/v1/system_cache?on_conflict=cache_key`, {
            method: 'POST',
            headers: {
              ...writeHeaders,
              Prefer: 'resolution=merge-duplicates,return=minimal'
            },
            body: JSON.stringify({
              cache_key: 'public_pool_meta',
              payload,
              updated_at: payload.generatedAt
            })
          });

          res.setHeader('Cache-Control', 'no-store');
          return res.status(200).json({
            success: true,
            mode: 'append',
            batchId: appendBatchId,
            appended,
            totalItems: payload.items.length
          });
        }
      } catch (appendErr) {
        console.warn('pool_meta append fallback to full rebuild:', appendErr?.message || appendErr);
      }
    }

    // Step 0: Fast DB-backed cache read (~200 KB single row vs ~12 MB full questions scan!)
    // Survives Vercel deployments and Edge CDN purges.
    if (!forceRebuild) {
      try {
        const cacheRes = await fetch(
          `${SUPABASE_URL}/rest/v1/system_cache?cache_key=eq.public_pool_meta&select=payload,updated_at&limit=1`,
          { headers }
        );
        if (cacheRes.ok) {
          const cacheRows = await cacheRes.json();
          const row = Array.isArray(cacheRows) && cacheRows.length > 0 ? cacheRows[0] : null;
          if (row && row.payload && Array.isArray(row.payload.items)) {
            res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
            return res.status(200).json({
              ...row.payload,
              cacheSource: 'db_cache'
            });
          }
        }
      } catch (cacheErr) {
        console.warn('system_cache read skipped:', cacheErr?.message || cacheErr);
      }
    }

    let bRes = await fetch(
      `${SUPABASE_URL}/rest/v1/batches?is_verified=eq.true&visibility=eq.public&select=id,batch_name,batch_category,user_id`,
      { headers }
    );
    if (!bRes.ok) {
      // Graceful fallback before step4_private_tutor_batches.sql is run
      bRes = await fetch(
        `${SUPABASE_URL}/rest/v1/batches?is_verified=eq.true&select=id,batch_name,batch_category,user_id`,
        { headers }
      );
    }
    const verifiedBatches = await bRes.json();
    if (!Array.isArray(verifiedBatches) || verifiedBatches.length === 0) {
      res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=7200');
      return res.status(200).json({
        success: true,
        generatedAt: new Date().toISOString(),
        duplicateCount: 0,
        batches: {},
        items: []
      });
    }

    const batchMap = Object.create(null);
    const batchIds = [];
    verifiedBatches.forEach((b) => {
      if (!b || !b.id) return;
      batchIds.push(b.id);
      batchMap[b.id] = {
        n: b.batch_name || 'ชุดข้อสอบ',
        c: (b.batch_category || 'ทั่วไป').split('|')[0].trim() || 'ทั่วไป'
      };
    });

    // Fetch all verified questions server-side in pages (cached at Vercel Edge CDN!)
    const allQ = [];
    const batchIdFilter = batchIds.map((id) => encodeURIComponent(id)).join(',');
    let from = 0;
    const pageSize = 1000;
    while (true) {
      const qRes = await fetch(
        `${SUPABASE_URL}/rest/v1/questions?batch_id=in.(${batchIdFilter})&select=id,batch_id,question_no,category,sub_category,question_text,choice_a,choice_b,explanation&order=id.asc`,
        {
          headers: {
            ...headers,
            Range: `${from}-${from + pageSize - 1}`
          }
        }
      );
      if (!qRes.ok) {
        const errText = await qRes.text().catch(() => '');
        throw new Error(`Questions fetch failed (${qRes.status}): ${errText.slice(0, 180)}`);
      }
      const chunk = await qRes.json();
      if (!Array.isArray(chunk) || chunk.length === 0) break;
      allQ.push(...chunk);
      if (chunk.length < pageSize) break;
      from += pageSize;
    }

    // Deduplicate server-side using identical logic to client deduplicateQuestionsPool
    const groups = new Map();
    for (let i = 0; i < allQ.length; i++) {
      const q = allQ[i];
      if (!q) continue;
      const fp = getQuestionFingerprintServer(q);
      let grp = groups.get(fp);
      if (!grp) {
        grp = [];
        groups.set(fp, grp);
      }
      grp.push(q);
    }

    const items = [];
    groups.forEach((grp) => {
      let canonical = grp[0];
      let bestExplLen = String(canonical.explanation || '').trim().length;
      for (let i = 1; i < grp.length; i++) {
        const cand = grp[i];
        const explLen = String(cand.explanation || '').trim().length;
        if (explLen > 0 && (bestExplLen === 0 || explLen > bestExplLen)) {
          canonical = cand;
          bestExplLen = explLen;
        }
      }
      const cat = (canonical.category || batchMap[canonical.batch_id]?.c || 'ทั่วไป').trim();
      const sub = (canonical.sub_category || 'ทั่วไป').trim();
      const entry = {
        i: canonical.id,
        b: canonical.batch_id,
        q: canonical.question_no != null ? Number(canonical.question_no) : null,
        c: cat,
        s: sub
      };
      if (grp.length > 1) {
        const dups = [];
        for (let i = 0; i < grp.length; i++) {
          if (grp[i].id === canonical.id) continue;
          dups.push([
            grp[i].id,
            grp[i].batch_id,
            grp[i].question_no != null ? Number(grp[i].question_no) : null
          ]);
        }
        if (dups.length > 0) entry.d = dups;
      }
      items.push(entry);
    });

    const duplicateCount = Math.max(0, allQ.length - items.length);
    const resultPayload = encodePoolMetaV2({
      success: true,
      generatedAt: new Date().toISOString(),
      duplicateCount,
      batches: batchMap,
      items
    });

    // Persist compact v2 pool_meta into system_cache (~350 KB vs ~1.72 MB v1 / ~12 MB full scan)
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/system_cache?on_conflict=cache_key`, {
        method: 'POST',
        headers: {
          ...writeHeaders,
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          cache_key: 'public_pool_meta',
          payload: resultPayload,
          updated_at: new Date().toISOString()
        })
      });
    } catch (saveCacheErr) {
      console.warn('system_cache write skipped:', saveCacheErr?.message || saveCacheErr);
    }

    res.setHeader(
      'Cache-Control',
      forceRebuild ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=600'
    );
    return res.status(200).json(resultPayload);
  } catch (err) {
    console.error('pool_meta error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handlePrivateList(req, res) {
  const headers = getHeaders(false);
  res.setHeader('Cache-Control', 'private, no-store');

  let userId = '';
  if (req.query && req.query.userId) userId = String(req.query.userId).trim();
  else if (req.url && req.url.includes('?')) {
    try {
      const u = new URL(req.url, 'http://localhost');
      userId = String(u.searchParams.get('userId') || '').trim();
    } catch {}
  }

  if (!userId || userId.startsWith('guest_')) {
    return res.status(200).json({
      success: true,
      ownedBatches: [],
      unlockedBatches: [],
      studentCounts: {},
      profileMap: {}
    });
  }

  try {
    let [ownedRes, accessRes, tutorStatsRes, myRoomsRes, joinedMembersRes, myRoomMembersRes, mySubRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?user_id=eq.${encodeURIComponent(userId)}&visibility=neq.public&select=${BATCH_SLIM_COLS}&order=created_at.desc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/tutor_batch_access?user_id=eq.${encodeURIComponent(userId)}&select=batch_id,tutor_user_id,granted_pro,granted_at&order=granted_at.desc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/tutor_batch_access?tutor_user_id=eq.${encodeURIComponent(userId)}&select=batch_id,user_id`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(userId)}&select=*&order=sort_order.asc,created_at.asc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?student_user_id=eq.${encodeURIComponent(userId)}&select=room_id,tutor_user_id,granted_pro,joined_at&order=joined_at.desc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?tutor_user_id=eq.${encodeURIComponent(userId)}&select=room_id,student_user_id,granted_pro,joined_at`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=plan_code,status,expires_at,tutor_max_students,tutor_grants_pro&limit=1`, { headers })
    ]);

    // Fallback if batch_meta column hasn't been migrated yet
    if (!ownedRes.ok) {
      ownedRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?user_id=eq.${encodeURIComponent(userId)}&visibility=neq.public&select=*&order=created_at.desc`, { headers });
    }

    // Graceful empty response if migration SQL hasn't been executed yet
    if (!ownedRes.ok) {
      return res.status(200).json({
        success: true,
        migrationPending: true,
        ownedBatches: [],
        unlockedBatches: [],
        tutorRooms: [],
        joinedRooms: [],
        roomMembers: [],
        studentCounts: {},
        profileMap: {}
      });
    }

    const ownedRaw = await ownedRes.json();
    const accessRows = accessRes.ok ? await accessRes.json() : [];
    const tutorStatsRows = tutorStatsRes.ok ? await tutorStatsRes.json() : [];
    let myRooms = myRoomsRes.ok ? await myRoomsRes.json() : [];
    const joinedMemberRows = joinedMembersRes.ok ? await joinedMembersRes.json() : [];
    const myRoomMemberRows = myRoomMembersRes.ok ? await myRoomMembersRes.json() : [];
    const mySubRows = mySubRes.ok ? await mySubRes.json() : [];
    const mySub = Array.isArray(mySubRows) && mySubRows[0] ? mySubRows[0] : null;

    // Auto-ensure 1 Default Room if user has active tutor subscription or is admin
    const callerRole = await resolveUserRoleServer(userId, headers);
    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    const isPaidTutor = Boolean(
      mySub && mySub.status === 'active' &&
      (!mySub.expires_at || new Date(mySub.expires_at) > new Date()) &&
      (String(mySub.plan_code || '').startsWith('tutor_') || Number(mySub.tutor_max_students || 0) > 0)
    );
    const hasDefaultRoom = Array.isArray(myRooms) && myRooms.some(r => r.is_default);
    if ((isPaidTutor || isPrivileged) && !hasDefaultRoom) {
      try {
        const crRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms`, {
          method: 'POST',
          headers: getHeaders(true),
          body: JSON.stringify({
            tutor_user_id: userId,
            room_name: 'ห้องเรียนหลัก (Default)',
            room_code: generateRoomCode('RM'),
            is_default: true,
            sort_order: 0
          })
        });
        if (crRes.ok) {
          const refetchRm = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(userId)}&select=*&order=sort_order.asc,created_at.asc`, { headers });
          if (refetchRm.ok) myRooms = await refetchRm.json();
        }
      } catch {}
    }

    const studentCounts = {};
    const distinctTutorStudents = new Set();
    (Array.isArray(tutorStatsRows) ? tutorStatsRows : []).forEach(r => {
      if (r.batch_id) studentCounts[r.batch_id] = (studentCounts[r.batch_id] || 0) + 1;
      if (r.user_id) distinctTutorStudents.add(r.user_id);
    });

    const roomMemberCountMap = {};
    const memberRoomIdsByStudent = {};
    (Array.isArray(myRoomMemberRows) ? myRoomMemberRows : []).forEach(m => {
      if (m.room_id) roomMemberCountMap[m.room_id] = (roomMemberCountMap[m.room_id] || 0) + 1;
      if (m.student_user_id) {
        distinctTutorStudents.add(m.student_user_id);
        if (!memberRoomIdsByStudent[m.student_user_id]) memberRoomIdsByStudent[m.student_user_id] = [];
        if (m.room_id && !memberRoomIdsByStudent[m.student_user_id].includes(m.room_id)) {
          memberRoomIdsByStudent[m.student_user_id].push(m.room_id);
        }
      }
    });

    const tutorRooms = (Array.isArray(myRooms) ? myRooms : []).map(r => ({
      id: r.id,
      roomName: r.room_name,
      roomCode: r.room_code,
      isDefault: Boolean(r.is_default),
      sortOrder: Number(r.sort_order || 0),
      memberCount: roomMemberCountMap[r.id] || 0
    }));

    // Fetch joined rooms info & batches assigned to those rooms
    let joinedRooms = [];
    const joinedRoomIds = (Array.isArray(joinedMemberRows) ? joinedMemberRows : []).map(m => m.room_id).filter(Boolean);
    const joinedByRoomId = {};
    (Array.isArray(joinedMemberRows) ? joinedMemberRows : []).forEach(m => {
      if (m.room_id) joinedByRoomId[m.room_id] = m;
    });

    let roomBatchesRaw = [];
    if (joinedRoomIds.length > 0) {
      const rmFilter = joinedRoomIds.map(id => encodeURIComponent(id)).join(',');
      const jrRes = await fetch(
        `${SUPABASE_URL}/rest/v1/tutor_rooms?id=in.(${rmFilter})&select=id,tutor_user_id,room_name,is_default,sort_order&order=sort_order.asc`,
        { headers }
      );
      if (jrRes.ok) {
        const jrList = await jrRes.json();
        joinedRooms = (Array.isArray(jrList) ? jrList : []).map(r => ({
          id: r.id,
          tutorUserId: r.tutor_user_id,
          roomName: r.room_name,
          isDefault: Boolean(r.is_default),
          grantedPro: Boolean(joinedByRoomId[r.id]?.granted_pro),
          joinedAt: joinedByRoomId[r.id]?.joined_at || null
        }));
      }

      // Query ONLY reviewed/verified batches where room_ids overlaps joinedRoomIds
      // Students will NOT see newly uploaded batches until Tutor completes Review & Edit (is_verified = true)
      const ovFilter = `{${joinedRoomIds.join(',')}}`;
      let rbRes = await fetch(
        `${SUPABASE_URL}/rest/v1/batches?room_ids=ov.${encodeURIComponent(ovFilter)}&visibility=neq.public&is_verified=eq.true&select=${BATCH_SLIM_COLS}&order=created_at.desc`,
        { headers }
      );
      if (!rbRes.ok) {
        rbRes = await fetch(
          `${SUPABASE_URL}/rest/v1/batches?room_ids=ov.${encodeURIComponent(ovFilter)}&visibility=neq.public&is_verified=eq.true&select=*&order=created_at.desc`,
          { headers }
        );
      }
      if (rbRes.ok) {
        roomBatchesRaw = await rbRes.json();
      }
    }

    let unlockedBatches = [];
    const accessByBatch = {};
    const unlockedIds = [];
    (Array.isArray(accessRows) ? accessRows : []).forEach(a => {
      if (a.batch_id) {
        unlockedIds.push(a.batch_id);
        accessByBatch[a.batch_id] = a;
      }
    });

    const unlockedMap = new Map();
    if (unlockedIds.length > 0) {
      const idFilter = unlockedIds.map(id => encodeURIComponent(id)).join(',');
      let uRes = await fetch(
        `${SUPABASE_URL}/rest/v1/batches?id=in.(${idFilter})&visibility=eq.tutor_code&select=${BATCH_SLIM_COLS}&order=created_at.desc`,
        { headers }
      );
      if (!uRes.ok) {
        uRes = await fetch(
          `${SUPABASE_URL}/rest/v1/batches?id=in.(${idFilter})&visibility=eq.tutor_code&select=*&order=created_at.desc`,
          { headers }
        );
      }
      if (uRes.ok) {
        const uRaw = await uRes.json();
        (Array.isArray(uRaw) ? uRaw : [])
          .filter(b => b.user_id !== userId)
          .forEach(b => {
            unlockedMap.set(b.id, {
              ...slimBatchRow(b, false),
              _unlockedViaTutorCode: true,
              _grantedPro: Boolean(accessByBatch[b.id]?.granted_pro),
              _grantedAt: accessByBatch[b.id]?.granted_at || null
            });
          });
      }
    }

    (Array.isArray(roomBatchesRaw) ? roomBatchesRaw : [])
      .filter(b => b.user_id !== userId)
      .forEach(b => {
        if (!unlockedMap.has(b.id)) {
          const matchingRoom = joinedRooms.find(jr => Array.isArray(b.room_ids) && b.room_ids.includes(jr.id));
          unlockedMap.set(b.id, {
            ...slimBatchRow(b, false),
            _unlockedViaTutorCode: true,
            _grantedPro: Boolean(matchingRoom?.grantedPro),
            _grantedAt: matchingRoom?.joinedAt || null
          });
        }
      });

    unlockedBatches = [...unlockedMap.values()];

    const ownedBatches = (Array.isArray(ownedRaw) ? ownedRaw : []).map(b => ({
      ...slimBatchRow(b, true),
      _studentCount: studentCounts[b.id] || 0
    }));

    const studentMemberIds = Object.keys(memberRoomIdsByStudent);
    const authorIds = [...new Set([
      ...ownedBatches.map(b => b.user_id),
      ...unlockedBatches.map(b => b.user_id),
      ...joinedRooms.map(r => r.tutorUserId),
      ...studentMemberIds
    ].filter(Boolean))];

    const profileMap = {};
    const tutorHomeMap = {};
    const homeIds = [...new Set([userId, ...authorIds].filter(Boolean))];
    const parallelMeta = [];
    if (authorIds.length > 0) {
      const pFilter = authorIds.map(id => encodeURIComponent(id)).join(',');
      parallelMeta.push(
        fetch(`${SUPABASE_URL}/rest/v1/profiles?id=in.(${pFilter})&select=id,nickname,display_name,email,avatar,role`, { headers })
          .then(r => (r.ok ? r.json() : []))
          .then(pList => {
            (Array.isArray(pList) ? pList : []).forEach(p => { profileMap[p.id] = p; });
          })
          .catch(() => {})
      );
    }
    if (homeIds.length > 0) {
      const homeKeys = homeIds.map(id => encodeURIComponent(`tutor_home_${id}`)).join(',');
      parallelMeta.push(
        fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=in.(${homeKeys})&select=key,value`, { headers })
          .then(r => (r.ok ? r.json() : []))
          .then(rows => {
            (Array.isArray(rows) ? rows : []).forEach(row => {
              if (row && row.key && row.value) {
                const tId = String(row.key).replace('tutor_home_', '');
                tutorHomeMap[tId] = row.value;
              }
            });
          })
          .catch(() => {})
      );
    }
    if (parallelMeta.length > 0) await Promise.all(parallelMeta);

    const roomMembers = studentMemberIds.map(stId => {
      const p = profileMap[stId];
      return {
        userId: stId,
        name: p?.nickname || p?.display_name || 'นักเรียน',
        email: p?.email || '',
        avatar: p?.avatar || '',
        roomIds: memberRoomIdsByStudent[stId] || []
      };
    });

    const enrichedJoinedRooms = joinedRooms.map(jr => {
      const tProf = profileMap[jr.tutorUserId];
      return {
        ...jr,
        tutorName: tutorHomeMap[jr.tutorUserId]?.tutorTitle || tProf?.nickname || tProf?.display_name || 'ติวเตอร์'
      };
    });

    return res.status(200).json({
      success: true,
      ownedBatches,
      unlockedBatches,
      tutorRooms,
      joinedRooms: enrichedJoinedRooms,
      roomMembers,
      studentCounts,
      totalDistinctStudents: distinctTutorStudents.size,
      profileMap,
      tutorHomeMap
    });
  } catch (err) {
    console.error('private_list error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleRedeemBatchCode(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);

  const userId = String(body.userId || '').trim();
  const rawCode = String(body.shareCode || '').trim().toUpperCase();

  if (!userId || userId.startsWith('guest_')) {
    return res.status(401).json({ success: false, error: 'กรุณาเข้าสู่ระบบด้วย Google ก่อนกรอกรหัสชุดข้อสอบ' });
  }
  if (!rawCode || rawCode.length < 4) {
    return res.status(400).json({ success: false, error: 'กรุณากรอกรหัสชุดข้อสอบให้ถูกต้อง (เช่น QS-XXXXXX)' });
  }

  try {
    const bRes = await fetch(
      `${SUPABASE_URL}/rest/v1/batches?share_code=ilike.${encodeURIComponent(rawCode)}&visibility=eq.tutor_code&select=*&limit=1`,
      { headers: readHeaders }
    );
    if (!bRes.ok) {
      return res.status(500).json({ success: false, error: 'ระบบยังไม่ได้รัน Migration Step 4 (visibility/share_code)' });
    }
    const bList = await bRes.json();
    const targetBatch = Array.isArray(bList) && bList.length > 0 ? bList[0] : null;

    if (!targetBatch) {
      return res.status(404).json({ success: false, error: 'ไม่พบรหัสชุดข้อสอบนี้ หรือติวเตอร์ปิดการแชร์แล้ว' });
    }

    if (targetBatch.user_id === userId) {
      return res.status(200).json({
        success: true,
        alreadyOwner: true,
        message: 'คุณเป็นเจ้าของชุดข้อสอบนี้อยู่แล้ว',
        batch: slimBatchRow(targetBatch, true)
      });
    }

    // Check if student already unlocked this batch
    const existRes = await fetch(
      `${SUPABASE_URL}/rest/v1/tutor_batch_access?user_id=eq.${encodeURIComponent(userId)}&batch_id=eq.${encodeURIComponent(targetBatch.id)}&select=id,granted_pro&limit=1`,
      { headers: readHeaders }
    );
    const existList = existRes.ok ? await existRes.json() : [];
    if (Array.isArray(existList) && existList.length > 0) {
      return res.status(200).json({
        success: true,
        alreadyUnlocked: true,
        grantedPro: Boolean(existList[0].granted_pro),
        message: `คุณมีสิทธิ์เข้าถึงชุดข้อสอบ "${targetBatch.batch_name}" อยู่แล้ว`,
        batch: slimBatchRow(targetBatch, false)
      });
    }

    // Check Tutor's subscription for seat limit & PRO grant
    let grantedPro = false;
    if (targetBatch.user_id) {
      const subRes = await fetch(
        `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(targetBatch.user_id)}&select=plan_code,status,expires_at,tutor_max_students,tutor_grants_pro&limit=1`,
        { headers: readHeaders }
      );
      const subList = subRes.ok ? await subRes.json() : [];
      const tutorSub = Array.isArray(subList) && subList.length > 0 ? subList[0] : null;
      const tutorActive = tutorSub && tutorSub.status === 'active' && (!tutorSub.expires_at || new Date(tutorSub.expires_at) > new Date());

      if (tutorSub && Number(tutorSub.tutor_max_students || 0) > 0) {
        const maxSeats = Number(tutorSub.tutor_max_students);
        const curStudentsRes = await fetch(
          `${SUPABASE_URL}/rest/v1/tutor_batch_access?tutor_user_id=eq.${encodeURIComponent(targetBatch.user_id)}&select=user_id`,
          { headers: readHeaders }
        );
        const curStudents = curStudentsRes.ok ? await curStudentsRes.json() : [];
        const uniqueStudentIds = new Set((Array.isArray(curStudents) ? curStudents : []).map(r => r.user_id).filter(Boolean));
        if (!uniqueStudentIds.has(userId) && uniqueStudentIds.size >= maxSeats) {
          return res.status(403).json({
            success: false,
            error: `ห้องเรียนของติวเตอร์เต็มจำนวนแล้ว (${uniqueStudentIds.size}/${maxSeats} คน) กรุณาติดต่อติวเตอร์เพื่อขยายขนาดห้อง`
          });
        }
      }

      // Tutor Premium Only: ALL active Tutor plans grant PRO automatically to joined students
    if (tutorActive && tutorSub.expires_at) {
        // Grant student PRO up to tutor's expiration date (only if student doesn't already have a longer paid sub)
        const stSubRes = await fetch(
          `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=status,expires_at,plan_code&limit=1`,
          { headers: readHeaders }
        );
        const stSubList = stSubRes.ok ? await stSubRes.json() : [];
        const stSub = Array.isArray(stSubList) && stSubList.length > 0 ? stSubList[0] : null;
        const tutorExpMs = new Date(tutorSub.expires_at).getTime();
        const stExpMs = stSub?.expires_at ? new Date(stSub.expires_at).getTime() : 0;

        if (!stSub || stSub.status !== 'active' || stExpMs < tutorExpMs) {
          await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions`, {
            method: 'POST',
            headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
            body: JSON.stringify({
              user_id: userId,
              plan_code: 'tutor_student_pro',
              status: 'active',
              starts_at: new Date().toISOString(),
              expires_at: tutorSub.expires_at,
              max_pdf_files: 40,
              max_pdf_questions: 4000,
              granted_by_tutor_id: targetBatch.user_id,
              updated_at: new Date().toISOString()
            })
          });
        }
        grantedPro = true;
      }
    }

    const insRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_batch_access`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: userId,
        batch_id: targetBatch.id,
        tutor_user_id: targetBatch.user_id || null,
        share_code_used: rawCode,
        granted_pro: grantedPro
      })
    });
    if (!insRes.ok) {
      const insErr = await insRes.text();
      return res.status(500).json({ success: false, error: 'ไม่สามารถบันทึกสิทธิ์เข้าถึงได้: ' + insErr });
    }

    return res.status(200).json({
      success: true,
      grantedPro,
      message: grantedPro
        ? `ปลดล็อกชุดข้อสอบ "${targetBatch.batch_name}" พร้อมรับสิทธิ์ PRO จากติวเตอร์แล้ว!`
        : `ปลดล็อกชุดข้อสอบ "${targetBatch.batch_name}" เรียบร้อยแล้ว!`,
      batch: slimBatchRow(targetBatch, false)
    });
  } catch (err) {
    console.error('redeem_batch_code error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleUpdateVisibility(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);

  const batchId = String(body.batchId || '').trim();
  const userId = String(body.userId || '').trim();
  const targetVisibility = String(body.visibility || '').trim().toLowerCase();
  const regenerateCode = Boolean(body.regenerateCode);

  if (!batchId || !userId) {
    return res.status(400).json({ success: false, error: 'Missing batchId or userId' });
  }
  if (!['public', 'private', 'tutor_code'].includes(targetVisibility)) {
    return res.status(400).json({ success: false, error: 'Invalid visibility value' });
  }

  try {
    const [bRes, callerRole] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,user_id,visibility,share_code&limit=1`, { headers: readHeaders }),
      resolveUserRoleServer(userId, readHeaders)
    ]);

    const bList = bRes.ok ? await bRes.json() : [];
    const curBatch = Array.isArray(bList) && bList.length > 0 ? bList[0] : null;
    if (!curBatch) {
      return res.status(404).json({ success: false, error: 'ไม่พบชุดข้อสอบนี้' });
    }

    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    const isBatchOwner = curBatch.user_id === userId;

    if (!isBatchOwner && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์แก้ไขการมองเห็นของชุดข้อสอบนี้' });
    }
    if (targetVisibility === 'public' && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'เฉพาะ Admin เท่านั้นที่เผยแพร่ชุดข้อสอบเข้าคลังกลางได้' });
    }

    let nextShareCode = curBatch.share_code || null;
    if (targetVisibility === 'tutor_code' && (!nextShareCode || regenerateCode)) {
      nextShareCode = generateShareCode();
    }

    const patchPayload = {
      visibility: targetVisibility,
      share_code: nextShareCode,
      updated_at: new Date().toISOString()
    };

    const upRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patchPayload)
    });
    if (!upRes.ok) {
      const upErr = await upRes.text();
      return res.status(500).json({ success: false, error: upErr });
    }

    if (targetVisibility === 'public' || curBatch.visibility === 'public') {
      await invalidatePublicPoolMetaCache(headers);
    }

    return res.status(200).json({
      success: true,
      batchId,
      visibility: targetVisibility,
      shareCode: nextShareCode
    });
  } catch (err) {
    console.error('update_visibility error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleTutorHomeSave(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const userId = String(body.userId || '').trim();
  const config = body.config && typeof body.config === 'object' ? body.config : {};

  if (!userId || userId.startsWith('guest_')) {
    return res.status(401).json({ success: false, error: 'กรุณาเข้าสู่ระบบก่อนบันทึกข้อมูล' });
  }

  const validThemes = new Set(['indigo', 'emerald', 'ocean', 'rose', 'amber', 'obsidian']);
  const cleanRoomConfigs = {};
  if (config.roomConfigs && typeof config.roomConfigs === 'object') {
    Object.entries(config.roomConfigs).slice(0, 12).forEach(([rid, rc]) => {
      const cleanId = String(rid || '').trim();
      if (!cleanId || !rc || typeof rc !== 'object') return;
      const th = String(rc.theme || 'indigo').trim().toLowerCase();
      cleanRoomConfigs[cleanId] = {
        title: String(rc.title || '').trim().slice(0, 80),
        subtitle: String(rc.subtitle || '').trim().slice(0, 300),
        announcement: String(rc.announcement || '').trim().slice(0, 300),
        theme: validThemes.has(th) ? th : 'indigo'
      };
    });
  }

  const sanitized = {
    tutorTitle: String(config.tutorTitle || '').trim().slice(0, 80),
    welcomeNote: String(config.welcomeNote || '').trim().slice(0, 300),
    announcement: String(config.announcement || '').trim().slice(0, 300),
    pinnedBatchIds: Array.isArray(config.pinnedBatchIds)
      ? config.pinnedBatchIds.map(id => String(id).trim()).filter(Boolean).slice(0, 10)
      : [],
    roomConfigs: cleanRoomConfigs,
    updatedAt: new Date().toISOString()
  };

  try {
    const upRes = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        key: `tutor_home_${userId}`,
        value: sanitized,
        updated_at: new Date().toISOString()
      })
    });
    if (!upRes.ok) {
      const errTxt = await upRes.text().catch(() => '');
      return res.status(500).json({ success: false, error: errTxt });
    }
    return res.status(200).json({ success: true, config: sanitized });
  } catch (err) {
    console.error('tutor_home_save error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleSetBatchFolder(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);

  const batchId = String(body.batchId || '').trim();
  const userId = String(body.userId || '').trim();
  const folderName = String(body.folderName || '').trim().slice(0, 60) || null;

  if (!batchId || !userId) {
    return res.status(400).json({ success: false, error: 'Missing batchId or userId' });
  }

  try {
    const [bRes, callerRole] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,user_id&limit=1`, { headers: readHeaders }),
      resolveUserRoleServer(userId, readHeaders)
    ]);
    const bList = bRes.ok ? await bRes.json() : [];
    const curBatch = Array.isArray(bList) && bList.length > 0 ? bList[0] : null;
    if (!curBatch) return res.status(404).json({ success: false, error: 'ไม่พบชุดข้อสอบนี้' });

    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    if (curBatch.user_id !== userId && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์จัดโฟลเดอร์ชุดข้อสอบนี้' });
    }

    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        personal_folder: folderName,
        updated_at: new Date().toISOString()
      })
    });
    if (!patchRes.ok) {
      const errTxt = await patchRes.text().catch(() => '');
      return res.status(500).json({ success: false, error: errTxt });
    }
    return res.status(200).json({ success: true, batchId, folderName });
  } catch (err) {
    console.error('set_batch_folder error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleBatchAnalytics(req, res) {
  const headers = getHeaders(false);
  res.setHeader('Cache-Control', 'private, no-store');

  let batchId = '';
  let userId = '';
  if (req.query) {
    batchId = String(req.query.batchId || '').trim();
    userId = String(req.query.userId || '').trim();
  }
  if ((!batchId || !userId) && req.url && req.url.includes('?')) {
    try {
      const u = new URL(req.url, 'http://localhost');
      if (!batchId) batchId = String(u.searchParams.get('batchId') || '').trim();
      if (!userId) userId = String(u.searchParams.get('userId') || '').trim();
    } catch {}
  }

  if (!batchId || !userId || userId.startsWith('guest_')) {
    return res.status(400).json({ success: false, error: 'Missing batchId or authenticated userId' });
  }

  try {
    const [bRes, callerRole, qRes, attRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,user_id,batch_name,batch_category,total_questions,visibility,room_ids&limit=1`, { headers }),
      resolveUserRoleServer(userId, headers),
      fetch(`${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(batchId)}&select=id,question_no,question_text,category,sub_category,answer&order=question_no.asc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?batch_id=eq.${encodeURIComponent(batchId)}&select=id,user_id,score,total_questions,percent,time_spent_str,answers_json,created_at&order=created_at.desc`, { headers })
    ]);

    const bList = bRes.ok ? await bRes.json() : [];
    const batch = Array.isArray(bList) && bList.length > 0 ? bList[0] : null;
    if (!batch) return res.status(404).json({ success: false, error: 'ไม่พบชุดข้อสอบนี้' });

    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    const isOwner = batch.user_id === userId;
    const isTutorView = isOwner || isPrivileged;

    if (!isTutorView && batch.visibility !== 'public') {
      let hasAccess = false;
      // 1. Check tutor_room_members for any room_id assigned to this batch
      const batchRoomIds = Array.isArray(batch.room_ids) ? batch.room_ids.filter(Boolean) : [];
      if (batchRoomIds.length > 0) {
        const rmFilter = batchRoomIds.map(id => encodeURIComponent(id)).join(',');
        const rmMemRes = await fetch(
          `${SUPABASE_URL}/rest/v1/tutor_room_members?student_user_id=eq.${encodeURIComponent(userId)}&room_id=in.(${rmFilter})&select=id&limit=1`,
          { headers }
        );
        const rmMemList = rmMemRes.ok ? await rmMemRes.json() : [];
        if (Array.isArray(rmMemList) && rmMemList.length > 0) hasAccess = true;
      }
      // 2. Fallback: check legacy tutor_batch_access
      if (!hasAccess) {
        const accRes = await fetch(
          `${SUPABASE_URL}/rest/v1/tutor_batch_access?user_id=eq.${encodeURIComponent(userId)}&batch_id=eq.${encodeURIComponent(batchId)}&select=id&limit=1`,
          { headers }
        );
        const accList = accRes.ok ? await accRes.json() : [];
        if (Array.isArray(accList) && accList.length > 0) hasAccess = true;
      }
      if (!hasAccess) {
        return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์ดูข้อมูลวิเคราะห์ของชุดข้อสอบนี้' });
      }
    }

    const questions = qRes.ok ? await qRes.json() : [];
    const attemptsRaw = attRes.ok ? await attRes.json() : [];

    const qById = new Map();
    const qByNo = new Map();
    (Array.isArray(questions) ? questions : []).forEach(q => {
      if (q.id) qById.set(q.id, q);
      if (q.question_no != null) qByNo.set(Number(q.question_no), q);
    });

    const parseAnswers = (raw) => {
      if (Array.isArray(raw)) return raw;
      if (typeof raw === 'string') {
        try { const p = JSON.parse(raw); return Array.isArray(p) ? p : []; } catch {}
      }
      return [];
    };

    // Student personal view (returns only caller's latest attempt analysis)
    if (!isTutorView) {
      const myAtt = (Array.isArray(attemptsRaw) ? attemptsRaw : []).find(a => a.user_id === userId) || null;
      if (!myAtt) {
        return res.status(200).json({
          success: true,
          mode: 'student',
          batch: { id: batch.id, batchName: batch.batch_name, totalQuestions: batch.total_questions },
          hasAttempt: false,
          mySubCategoryStats: [],
          myWrongQuestions: []
        });
      }

      const items = parseAnswers(myAtt.answers_json);
      const subMap = new Map();
      const wrongQuestions = [];
      items.forEach((it, idx) => {
        if (!it) return;
        const qObj = (it.questionId && qById.get(it.questionId)) || (it.row != null && qByNo.get(Number(it.row))) || null;
        const subCat = String(it.subCategory || qObj?.sub_category || 'ทั่วไป').trim() || 'ทั่วไป';
        const cur = subMap.get(subCat) || { subCategory: subCat, total: 0, wrong: 0 };
        cur.total += 1;
        if (!it.isCorrect) {
          cur.wrong += 1;
          wrongQuestions.push({
            questionId: qObj?.id || it.questionId || null,
            questionNo: qObj?.question_no ?? it.row ?? (idx + 1),
            questionText: String(qObj?.question_text || '').replace(/\s+/g, ' ').trim().slice(0, 180),
            subCategory: subCat,
            userChoice: String(it.userChoice || '-'),
            correctAnswer: String(qObj?.answer || '-')
          });
        }
        subMap.set(subCat, cur);
      });

      const mySubCategoryStats = [...subMap.values()]
        .map(s => ({
          ...s,
          accuracyPct: s.total > 0 ? Math.round(((s.total - s.wrong) / s.total) * 100) : 0
        }))
        .sort((a, b) => a.accuracyPct - b.accuracyPct);

      return res.status(200).json({
        success: true,
        mode: 'student',
        batch: { id: batch.id, batchName: batch.batch_name, totalQuestions: batch.total_questions },
        hasAttempt: true,
        myLatestAttempt: {
          score: myAtt.score,
          totalQuestions: myAtt.total_questions,
          percent: Number(myAtt.percent || 0),
          timeSpentStr: myAtt.time_spent_str || '-',
          createdAt: myAtt.created_at
        },
        mySubCategoryStats,
        myWrongQuestions: wrongQuestions.sort((a, b) => Number(a.questionNo) - Number(b.questionNo))
      });
    }

    // Tutor / Admin full class analytics
    // Use latest attempt per student for fair class distribution
    const latestByStudent = new Map();
    (Array.isArray(attemptsRaw) ? attemptsRaw : []).forEach(a => {
      if (!a.user_id) return;
      if (!latestByStudent.has(a.user_id)) latestByStudent.set(a.user_id, a);
    });

    const studentIds = [...latestByStudent.keys()];
    const profileMap = {};
    if (studentIds.length > 0) {
      const pFilter = studentIds.map(id => encodeURIComponent(id)).join(',');
      const pRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=in.(${pFilter})&select=id,nickname,display_name,avatar`, { headers });
      if (pRes.ok) {
        const pList = await pRes.json();
        (Array.isArray(pList) ? pList : []).forEach(p => { profileMap[p.id] = p; });
      }
    }

    const classSubMap = new Map();
    const qAggMap = new Map();
    const students = [];
    let pctSum = 0;
    let maxPct = 0;
    let minPct = 100;

    latestByStudent.forEach((att, stId) => {
      const pct = Number(att.percent || 0);
      pctSum += pct;
      if (pct > maxPct) maxPct = pct;
      if (pct < minPct) minPct = pct;

      const items = parseAnswers(att.answers_json);
      const stSubMap = new Map();
      const wrongRows = [];

      items.forEach((it, idx) => {
        if (!it) return;
        const qObj = (it.questionId && qById.get(it.questionId)) || (it.row != null && qByNo.get(Number(it.row))) || null;
        const qKey = qObj?.id || it.questionId || `row:${it.row ?? (idx + 1)}`;
        const qNo = qObj?.question_no ?? it.row ?? (idx + 1);
        const subCat = String(it.subCategory || qObj?.sub_category || 'ทั่วไป').trim() || 'ทั่วไป';

        // Class sub-category aggregation
        const cSub = classSubMap.get(subCat) || { subCategory: subCat, total: 0, wrong: 0 };
        cSub.total += 1;
        if (!it.isCorrect) cSub.wrong += 1;
        classSubMap.set(subCat, cSub);

        // Student sub-category aggregation
        const sSub = stSubMap.get(subCat) || { subCategory: subCat, total: 0, wrong: 0 };
        sSub.total += 1;
        if (!it.isCorrect) sSub.wrong += 1;
        stSubMap.set(subCat, sSub);

        // Question aggregation
        const qAgg = qAggMap.get(qKey) || {
          questionId: qObj?.id || it.questionId || null,
          questionNo: Number(qNo),
          questionText: String(qObj?.question_text || '').replace(/\s+/g, ' ').trim().slice(0, 140),
          subCategory: subCat,
          answer: String(qObj?.answer || '-'),
          totalAttempts: 0,
          wrongCount: 0,
          distractors: {}
        };
        qAgg.totalAttempts += 1;
        if (!it.isCorrect) {
          qAgg.wrongCount += 1;
          wrongRows.push(Number(qNo));
          const ch = String(it.userChoice || '').trim();
          if (ch) qAgg.distractors[ch] = (qAgg.distractors[ch] || 0) + 1;
        }
        qAggMap.set(qKey, qAgg);
      });

      // Find student's weakest sub_category
      let weakestSub = '-';
      let lowestAcc = 101;
      stSubMap.forEach(s => {
        const acc = s.total > 0 ? Math.round(((s.total - s.wrong) / s.total) * 100) : 100;
        if (acc < lowestAcc) {
          lowestAcc = acc;
          weakestSub = `${s.subCategory} (${acc}%)`;
        }
      });

      const prof = profileMap[stId];
      students.push({
        userId: stId,
        name: prof?.nickname || prof?.display_name || 'นักเรียน',
        avatar: prof?.avatar || '',
        score: Number(att.score || 0),
        totalQuestions: Number(att.total_questions || 0),
        percent: Math.round(pct * 10) / 10,
        timeSpentStr: att.time_spent_str || '-',
        createdAt: att.created_at,
        weakestSubCategory: weakestSub,
        wrongRows: wrongRows.sort((a, b) => a - b)
      });
    });

    const uniqueStudents = latestByStudent.size;
    const subCategoryStats = [...classSubMap.values()]
      .map(s => ({
        ...s,
        accuracyPct: s.total > 0 ? Math.round(((s.total - s.wrong) / s.total) * 100) : 0
      }))
      .sort((a, b) => a.accuracyPct - b.accuracyPct);

    const topWrongQuestions = [...qAggMap.values()]
      .filter(q => q.wrongCount > 0)
      .map(q => {
        let topDist = '';
        let topDistCnt = 0;
        Object.entries(q.distractors).forEach(([ch, cnt]) => {
          if (cnt > topDistCnt) {
            topDistCnt = cnt;
            topDist = ch;
          }
        });
        return {
          questionId: q.questionId,
          questionNo: q.questionNo,
          questionText: q.questionText,
          subCategory: q.subCategory,
          answer: q.answer,
          totalAttempts: q.totalAttempts,
          wrongCount: q.wrongCount,
          wrongRatePct: q.totalAttempts > 0 ? Math.round((q.wrongCount / q.totalAttempts) * 100) : 0,
          topDistractor: topDist ? `${topDist} (${topDistCnt} คน)` : '-'
        };
      })
      .sort((a, b) => b.wrongRatePct - a.wrongRatePct || b.wrongCount - a.wrongCount)
      .slice(0, 10);

    return res.status(200).json({
      success: true,
      mode: 'tutor',
      batch: { id: batch.id, batchName: batch.batch_name, totalQuestions: batch.total_questions },
      summary: {
        totalAttempts: Array.isArray(attemptsRaw) ? attemptsRaw.length : 0,
        uniqueStudents,
        avgPercent: uniqueStudents > 0 ? Math.round((pctSum / uniqueStudents) * 10) / 10 : 0,
        maxPercent: uniqueStudents > 0 ? Math.round(maxPct * 10) / 10 : 0,
        minPercent: uniqueStudents > 0 ? Math.round(minPct * 10) / 10 : 0
      },
      subCategoryStats,
      topWrongQuestions,
      students: students.sort((a, b) => a.percent - b.percent)
    });
  } catch (err) {
    console.error('batch_analytics error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

function resolveTutorMaxRoomsServer(planCode, maxStudents, role) {
  if (role === 'admin' || role === 'assistant_admin') return 5;
  const p = String(planCode || '').toLowerCase();
  const seats = Number(maxStudents || 0);
  if (p.includes('large') || seats >= 200) return 5;
  if (p.includes('medium') || seats >= 80) return 4;
  if (p.includes('small') || seats >= 30) return 3;
  return 2; // Starter (10), Free Trial (5), Pay-per-Seat
}

async function handleTutorRoomCreate(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const roomName = String(body.roomName || '').trim().slice(0, 60);

  if (!userId || userId.startsWith('guest_')) return res.status(401).json({ success: false, error: 'กรุณาเข้าสู่ระบบก่อน' });
  if (!roomName) return res.status(400).json({ success: false, error: 'กรุณาระบุชื่อห้องเรียนย่อย' });

  try {
    const [curRes, subRes, callerRole] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(userId)}&select=id,is_default,sort_order`, { headers: readHeaders }),
      fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=plan_code,tutor_max_students,status,expires_at&limit=1`, { headers: readHeaders }),
      resolveUserRoleServer(userId, readHeaders)
    ]);
    const curRooms = curRes.ok ? await curRes.json() : [];
    const subRows = subRes.ok ? await subRes.json() : [];
    const sub = Array.isArray(subRows) && subRows[0] ? subRows[0] : null;
    const maxTotalRooms = resolveTutorMaxRoomsServer(sub?.plan_code, sub?.tutor_max_students, callerRole);
    const maxSubRooms = Math.max(1, maxTotalRooms - 1);

    const subCount = (Array.isArray(curRooms) ? curRooms : []).filter(r => !r.is_default).length;
    if (subCount >= maxSubRooms) {
      return res.status(400).json({
        success: false,
        error: `แพ็กเกจของคุณสร้างห้องเรียนย่อยได้สูงสุด ${maxSubRooms} ห้อง (รวมห้องหลักเป็น ${maxTotalRooms} ห้อง)`
      });
    }

    const insRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({
        tutor_user_id: userId,
        room_name: roomName,
        room_code: generateRoomCode('RM'),
        is_default: false,
        sort_order: subCount + 1
      })
    });
    if (!insRes.ok) return res.status(500).json({ success: false, error: await insRes.text() });
    const created = await insRes.json();
    return res.status(200).json({ success: true, room: Array.isArray(created) ? created[0] : created });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleTutorRoomUpdate(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const roomId = String(body.roomId || '').trim();
  const action = String(body.action || 'rename').trim();
  const roomName = String(body.roomName || '').trim().slice(0, 60);

  if (!userId || !roomId) return res.status(400).json({ success: false, error: 'Missing userId or roomId' });

  try {
    const rRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?id=eq.${encodeURIComponent(roomId)}&select=*&limit=1`, { headers: readHeaders });
    const rList = rRes.ok ? await rRes.json() : [];
    const room = Array.isArray(rList) && rList[0] ? rList[0] : null;
    if (!room) return res.status(404).json({ success: false, error: 'ไม่พบห้องเรียนนี้' });
    if (room.tutor_user_id !== userId) return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์แก้ไขห้องนี้' });

    if (action === 'delete') {
      if (room.is_default) return res.status(400).json({ success: false, error: 'ไม่สามารถลบห้องเรียนหลัก (Default) ได้' });
      await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?id=eq.${encodeURIComponent(roomId)}`, { method: 'DELETE', headers });
      return res.status(200).json({ success: true, deleted: true });
    }

    const patch = { updated_at: new Date().toISOString() };
    if (action === 'regenerate_code') patch.room_code = generateRoomCode('RM');
    if (roomName) patch.room_name = roomName;

    const pRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?id=eq.${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(patch)
    });
    if (!pRes.ok) return res.status(500).json({ success: false, error: await pRes.text() });
    const updated = await pRes.json();
    return res.status(200).json({ success: true, room: Array.isArray(updated) ? updated[0] : updated });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleJoinRoomCode(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const rawCode = String(body.roomCode || body.shareCode || '').trim().toUpperCase();

  if (!userId || userId.startsWith('guest_')) return res.status(401).json({ success: false, error: 'กรุณาเข้าสู่ระบบด้วย Google ก่อนกรอกคีย์ห้องเรียน' });
  if (!rawCode || rawCode.length < 4) return res.status(400).json({ success: false, error: 'กรุณากรอกคีย์ห้องเรียนให้ถูกต้อง' });

  try {
    // 1. Try matching tutor_rooms.room_code first
    const rmRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?room_code=ilike.${encodeURIComponent(rawCode)}&select=*&limit=1`, { headers: readHeaders });
    const rmList = rmRes.ok ? await rmRes.json() : [];
    const targetRoom = Array.isArray(rmList) && rmList[0] ? rmList[0] : null;

    if (!targetRoom) {
      // Fallback to legacy per-batch share_code (QS-...)
      return handleRedeemBatchCode(req, res, { userId, shareCode: rawCode });
    }
    if (targetRoom.tutor_user_id === userId) {
      return res.status(200).json({ success: true, alreadyOwner: true, message: 'คุณเป็นติวเตอร์เจ้าของห้องนี้อยู่แล้ว' });
    }

    // Check existing membership in this room
    const exRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?room_id=eq.${encodeURIComponent(targetRoom.id)}&student_user_id=eq.${encodeURIComponent(userId)}&select=id,granted_pro&limit=1`, { headers: readHeaders });
    const exList = exRes.ok ? await exRes.json() : [];
    if (Array.isArray(exList) && exList.length > 0) {
      return res.status(200).json({
        success: true,
        alreadyJoined: true,
        grantedPro: Boolean(exList[0].granted_pro),
        message: `คุณอยู่ในห้อง "${targetRoom.room_name}" อยู่แล้ว`
      });
    }

    // Check Tutor's distinct student seat limit & PRO grant
    let grantedPro = false;
    const subRes = await fetch(
      `${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(targetRoom.tutor_user_id)}&select=plan_code,status,expires_at,tutor_max_students,tutor_grants_pro&limit=1`,
      { headers: readHeaders }
    );
    const subList = subRes.ok ? await subRes.json() : [];
    const tutorSub = Array.isArray(subList) && subList[0] ? subList[0] : null;
    const tutorActive = tutorSub && tutorSub.status === 'active' && (!tutorSub.expires_at || new Date(tutorSub.expires_at) > new Date());

    if (tutorSub && Number(tutorSub.tutor_max_students || 0) > 0) {
      const maxSeats = Number(tutorSub.tutor_max_students);
      const curMemRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?tutor_user_id=eq.${encodeURIComponent(targetRoom.tutor_user_id)}&select=student_user_id`, { headers: readHeaders });
      const curMem = curMemRes.ok ? await curMemRes.json() : [];
      const distinctIds = new Set((Array.isArray(curMem) ? curMem : []).map(m => m.student_user_id).filter(Boolean));
      if (!distinctIds.has(userId) && distinctIds.size >= maxSeats) {
        return res.status(403).json({ success: false, error: `ห้องเรียนของติวเตอร์เต็มจำนวนแล้ว (${distinctIds.size}/${maxSeats} คน)` });
      }
    }

    // Tutor Premium Only: ALL active Tutor plans grant PRO automatically to joined students
    if (tutorActive && tutorSub.expires_at) {
      const stSubRes = await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=status,expires_at&limit=1`, { headers: readHeaders });
      const stSubList = stSubRes.ok ? await stSubRes.json() : [];
      const stSub = Array.isArray(stSubList) && stSubList[0] ? stSubList[0] : null;
      const tutorExpMs = new Date(tutorSub.expires_at).getTime();
      const stExpMs = stSub?.expires_at ? new Date(stSub.expires_at).getTime() : 0;
      if (!stSub || stSub.status !== 'active' || stExpMs < tutorExpMs) {
        await fetch(`${SUPABASE_URL}/rest/v1/user_subscriptions?on_conflict=user_id`, {
          method: 'POST',
          headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            user_id: userId,
            plan_code: 'tutor_student_pro',
            status: 'active',
            starts_at: new Date().toISOString(),
            expires_at: tutorSub.expires_at,
            max_pdf_files: 40,
            max_pdf_questions: 4000,
            granted_by_tutor_id: targetRoom.tutor_user_id,
            updated_at: new Date().toISOString()
          })
        });
      }
      grantedPro = true;
    }

    const insRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        room_id: targetRoom.id,
        tutor_user_id: targetRoom.tutor_user_id,
        student_user_id: userId,
        granted_pro: grantedPro
      })
    });
    if (!insRes.ok) return res.status(500).json({ success: false, error: await insRes.text() });

    return res.status(200).json({
      success: true,
      grantedPro,
      room: { id: targetRoom.id, roomName: targetRoom.room_name },
      message: grantedPro
        ? `เข้าห้อง "${targetRoom.room_name}" สำเร็จ พร้อมรับสิทธิ์ PRO จากติวเตอร์แล้ว`
        : `เข้าห้อง "${targetRoom.room_name}" เรียบร้อยแล้ว`
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleApproveRoomMembers(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const roomId = String(body.roomId || '').trim();
  const studentIds = Array.isArray(body.studentIds) ? [...new Set(body.studentIds.map(s => String(s).trim()).filter(Boolean))] : [];

  if (!userId || !roomId) return res.status(400).json({ success: false, error: 'Missing userId or roomId' });

  try {
    const rRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?id=eq.${encodeURIComponent(roomId)}&select=id,tutor_user_id&limit=1`, { headers: readHeaders });
    const rList = rRes.ok ? await rRes.json() : [];
    const room = Array.isArray(rList) && rList[0] ? rList[0] : null;
    if (!room || room.tutor_user_id !== userId) return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์จัดการนักเรียนในห้องนี้' });

    // Replace members of this sub-room with the selected studentIds
    await fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?room_id=eq.${encodeURIComponent(roomId)}`, { method: 'DELETE', headers });
    if (studentIds.length > 0) {
      const rows = studentIds.map(stId => ({
        room_id: roomId,
        tutor_user_id: userId,
        student_user_id: stId,
        granted_pro: false
      }));
      await fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members`, {
        method: 'POST',
        headers,
        body: JSON.stringify(rows)
      });
    }
    return res.status(200).json({ success: true, roomId, count: studentIds.length });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleUpdateBatchRooms(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const batchId = String(body.batchId || '').trim();
  const roomIds = Array.isArray(body.roomIds) ? [...new Set(body.roomIds.map(r => String(r).trim()).filter(Boolean))] : [];

  if (!userId || !batchId) return res.status(400).json({ success: false, error: 'Missing userId or batchId' });

  try {
    const [bRes, callerRole] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,user_id&limit=1`, { headers: readHeaders }),
      resolveUserRoleServer(userId, readHeaders)
    ]);
    const bList = bRes.ok ? await bRes.json() : [];
    const batch = Array.isArray(bList) && bList[0] ? bList[0] : null;
    if (!batch) return res.status(404).json({ success: false, error: 'ไม่พบชุดข้อสอบนี้' });
    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    if (batch.user_id !== userId && !isPrivileged) return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์แก้ไขห้องของชุดนี้' });

    const pRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ room_ids: roomIds, updated_at: new Date().toISOString() })
    });
    if (!pRes.ok) return res.status(500).json({ success: false, error: await pRes.text() });
    return res.status(200).json({ success: true, batchId, roomIds });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleStudentFolderStats(req, res) {
  const headers = getHeaders(false);
  res.setHeader('Cache-Control', 'private, no-store');

  let userId = '';
  if (req.query && req.query.userId) userId = String(req.query.userId).trim();
  else if (req.url && req.url.includes('?')) {
    try {
      const u = new URL(req.url, 'http://localhost');
      userId = String(u.searchParams.get('userId') || '').trim();
    } catch {}
  }

  if (!userId || userId.startsWith('guest_')) {
    return res.status(200).json({ success: true, folders: [] });
  }

  try {
    const [memRes, attRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?student_user_id=eq.${encodeURIComponent(userId)}&select=room_id,tutor_user_id`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?user_id=eq.${encodeURIComponent(userId)}&select=batch_id,score,total_questions,percent,answers_json,created_at&order=created_at.desc`, { headers })
    ]);

    const memRows = memRes.ok ? await memRes.json() : [];
    const attempts = attRes.ok ? await attRes.json() : [];
    const roomIds = [...new Set((Array.isArray(memRows) ? memRows : []).map(m => m.room_id).filter(Boolean))];

    if (roomIds.length === 0) {
      return res.status(200).json({ success: true, folders: [] });
    }

    const ovFilter = `{${roomIds.join(',')}}`;
    const bRes = await fetch(
      `${SUPABASE_URL}/rest/v1/batches?room_ids=ov.${encodeURIComponent(ovFilter)}&visibility=neq.public&is_verified=eq.true&select=id,batch_name,personal_folder,total_questions,user_id`,
      { headers }
    );
    const batches = bRes.ok ? await bRes.json() : [];
    if (!Array.isArray(batches) || batches.length === 0) {
      return res.status(200).json({ success: true, folders: [] });
    }

    const batchIds = batches.map(b => b.id).filter(Boolean);
    const bIdFilter = batchIds.map(id => encodeURIComponent(id)).join(',');
    const qRes = await fetch(
      `${SUPABASE_URL}/rest/v1/questions?batch_id=in.(${bIdFilter})&select=id,batch_id,question_no,sub_category`,
      { headers }
    );
    const qRows = qRes.ok ? await qRes.json() : [];
    const qById = new Map();
    const qByBatchNo = new Map();
    (Array.isArray(qRows) ? qRows : []).forEach(q => {
      if (q.id) qById.set(q.id, q);
      if (q.batch_id && q.question_no != null) qByBatchNo.set(`${q.batch_id}#${q.question_no}`, q);
    });

    // Latest attempt per batch for this student
    const latestAttByBatch = new Map();
    (Array.isArray(attempts) ? attempts : []).forEach(a => {
      if (a.batch_id && !latestAttByBatch.has(a.batch_id)) {
        latestAttByBatch.set(a.batch_id, a);
      }
    });

    const folderMap = new Map();
    batches.forEach(b => {
      const fName = String(b.personal_folder || '').trim() || 'ชุดข้อสอบทั่วไป (ไม่มีโฟลเดอร์)';
      const f = folderMap.get(fName) || {
        folderName: fName,
        totalBatches: 0,
        completedBatches: 0,
        pctSum: 0,
        subMap: new Map(),
        wrongQuestionIds: new Set(),
        batches: []
      };
      f.totalBatches += 1;
      const att = latestAttByBatch.get(b.id) || null;
      f.batches.push({
        batchId: b.id,
        batchName: b.batch_name,
        totalQuestions: Number(b.total_questions || 0),
        done: Boolean(att),
        percent: att ? Math.round(Number(att.percent || 0) * 10) / 10 : null
      });

      if (att) {
        f.completedBatches += 1;
        f.pctSum += Number(att.percent || 0);
        let arr = att.answers_json;
        if (typeof arr === 'string') {
          try { arr = JSON.parse(arr); } catch { arr = []; }
        }
        if (Array.isArray(arr)) {
          arr.forEach(it => {
            if (!it) return;
            const qObj = (it.questionId && qById.get(it.questionId)) || (it.row != null && qByBatchNo.get(`${b.id}#${it.row}`)) || null;
            const subCat = String(it.subCategory || qObj?.sub_category || 'ทั่วไป').trim() || 'ทั่วไป';
            const sAgg = f.subMap.get(subCat) || { subCategory: subCat, total: 0, wrong: 0 };
            sAgg.total += 1;
            if (!it.isCorrect) {
              sAgg.wrong += 1;
              const qid = qObj?.id || it.questionId;
              if (qid) f.wrongQuestionIds.add(qid);
            }
            f.subMap.set(subCat, sAgg);
          });
        }
      }
      folderMap.set(fName, f);
    });

    const folders = [...folderMap.values()].map(f => ({
      folderName: f.folderName,
      totalBatches: f.totalBatches,
      completedBatches: f.completedBatches,
      avgPercent: f.completedBatches > 0 ? Math.round((f.pctSum / f.completedBatches) * 10) / 10 : 0,
      subCategoryStats: [...f.subMap.values()]
        .map(s => ({
          ...s,
          accuracyPct: s.total > 0 ? Math.round(((s.total - s.wrong) / s.total) * 100) : 0
        }))
        .sort((a, b) => a.accuracyPct - b.accuracyPct),
      wrongQuestionIds: [...f.wrongQuestionIds],
      batches: f.batches
    }));

    return res.status(200).json({ success: true, folders });
  } catch (err) {
    console.error('student_folder_stats error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleTutorRoomAnalytics(req, res) {
  const headers = getHeaders(false);
  res.setHeader('Cache-Control', 'private, no-store');

  let userId = '';
  let roomId = '';
  if (req.query) {
    userId = String(req.query.userId || '').trim();
    roomId = String(req.query.roomId || '').trim();
  }
  if ((!userId || !roomId) && req.url && req.url.includes('?')) {
    try {
      const u = new URL(req.url, 'http://localhost');
      if (!userId) userId = String(u.searchParams.get('userId') || '').trim();
      if (!roomId) roomId = String(u.searchParams.get('roomId') || '').trim();
    } catch {}
  }

  if (!userId || !roomId) {
    return res.status(400).json({ success: false, error: 'Missing userId or roomId' });
  }

  try {
    const [rRes, callerRole] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?id=eq.${encodeURIComponent(roomId)}&select=id,tutor_user_id,room_name,room_code,is_default&limit=1`, { headers }),
      resolveUserRoleServer(userId, headers)
    ]);
    const rList = rRes.ok ? await rRes.json() : [];
    const room = Array.isArray(rList) && rList[0] ? rList[0] : null;
    if (!room) return res.status(404).json({ success: false, error: 'ไม่พบห้องเรียนนี้' });

    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    if (room.tutor_user_id !== userId && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์เข้าถึงสถิติห้องเรียนนี้' });
    }

    const csFilter = `{${roomId}}`;
    const [memRes, bRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?room_id=eq.${encodeURIComponent(roomId)}&select=student_user_id,joined_at`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/batches?room_ids=cs.${encodeURIComponent(csFilter)}&visibility=neq.public&select=id,batch_name,personal_folder,total_questions,is_verified,created_at&order=created_at.desc`, { headers })
    ]);

    const memRows = memRes.ok ? await memRes.json() : [];
    const batches = bRes.ok ? await bRes.json() : [];
    const memberIds = new Set((Array.isArray(memRows) ? memRows : []).map(m => m.student_user_id).filter(Boolean));
    const batchList = Array.isArray(batches) ? batches : [];

    if (batchList.length === 0) {
      return res.status(200).json({
        success: true,
        summary: {
          roomId: room.id,
          roomName: room.room_name,
          totalMembers: memberIds.size,
          activeMembers: 0,
          totalBatches: 0,
          totalQuestions: 0,
          totalAttempts: 0,
          avgPercent: 0
        },
        folders: [],
        batches: []
      });
    }

    const batchIds = batchList.map(b => b.id).filter(Boolean);
    const bIdFilter = batchIds.map(id => encodeURIComponent(id)).join(',');
    const [qRes, attRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/questions?batch_id=in.(${bIdFilter})&select=id,batch_id,question_no,question_text,sub_category`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?batch_id=in.(${bIdFilter})&select=batch_id,user_id,score,total_questions,percent,answers_json,created_at&order=created_at.desc&limit=1000`, { headers })
    ]);

    const qRows = qRes.ok ? await qRes.json() : [];
    const rawAttempts = attRes.ok ? await attRes.json() : [];
    // Strictly isolate attempts to members of this room (or fallback if tutor tested own room)
    const attempts = (Array.isArray(rawAttempts) ? rawAttempts : []).filter(a => memberIds.has(a.user_id));

    const qById = new Map();
    const qByBatchNo = new Map();
    (Array.isArray(qRows) ? qRows : []).forEach(q => {
      if (q.id) qById.set(q.id, q);
      if (q.batch_id && q.question_no != null) qByBatchNo.set(`${q.batch_id}#${q.question_no}`, q);
    });

    const activeMemberSet = new Set();
    let totalPctSum = 0;
    const folderMap = new Map();
    const batchAggMap = new Map();

    batchList.forEach(b => {
      const fName = String(b.personal_folder || '').trim() || 'ชุดข้อสอบทั่วไป (ไม่มีโฟลเดอร์)';
      if (!folderMap.has(fName)) {
        folderMap.set(fName, {
          folderName: fName,
          batchCount: 0,
          totalQuestions: 0,
          attemptCount: 0,
          pctSum: 0,
          studentSet: new Set(),
          subMap: new Map(),
          qMissMap: new Map()
        });
      }
      const f = folderMap.get(fName);
      f.batchCount += 1;
      f.totalQuestions += Number(b.total_questions || 0);

      batchAggMap.set(b.id, {
        batchId: b.id,
        batchName: b.batch_name,
        personalFolder: fName,
        totalQuestions: Number(b.total_questions || 0),
        isVerified: Boolean(b.is_verified),
        attemptCount: 0,
        pctSum: 0,
        maxPercent: 0,
        minPercent: 100,
        studentSet: new Set()
      });
    });

    attempts.forEach(a => {
      const bAgg = batchAggMap.get(a.batch_id);
      if (!bAgg) return;
      const pct = Number(a.percent || 0);
      activeMemberSet.add(a.user_id);
      totalPctSum += pct;

      bAgg.attemptCount += 1;
      bAgg.pctSum += pct;
      bAgg.studentSet.add(a.user_id);
      if (pct > bAgg.maxPercent) bAgg.maxPercent = pct;
      if (pct < bAgg.minPercent) bAgg.minPercent = pct;

      const f = folderMap.get(bAgg.personalFolder);
      if (f) {
        f.attemptCount += 1;
        f.pctSum += pct;
        f.studentSet.add(a.user_id);

        let arr = a.answers_json;
        if (typeof arr === 'string') {
          try { arr = JSON.parse(arr); } catch { arr = []; }
        }
        if (Array.isArray(arr)) {
          arr.forEach(it => {
            if (!it) return;
            const qObj = (it.questionId && qById.get(it.questionId)) || (it.row != null && qByBatchNo.get(`${a.batch_id}#${it.row}`)) || null;
            const subCat = String(it.subCategory || qObj?.sub_category || 'ทั่วไป').trim() || 'ทั่วไป';
            const sAgg = f.subMap.get(subCat) || { subCategory: subCat, total: 0, wrong: 0 };
            sAgg.total += 1;
            if (!it.isCorrect) {
              sAgg.wrong += 1;
              const qKey = qObj?.id || `${a.batch_id}#${it.row || '?'}`;
              const qm = f.qMissMap.get(qKey) || {
                batchId: a.batch_id,
                batchName: bAgg.batchName,
                questionNo: qObj?.question_no || it.row || 0,
                questionText: String(qObj?.question_text || '').slice(0, 140),
                subCategory: subCat,
                wrongCount: 0,
                totalCount: 0
              };
              qm.wrongCount += 1;
              qm.totalCount += 1;
              f.qMissMap.set(qKey, qm);
            } else {
              const qKey = qObj?.id || `${a.batch_id}#${it.row || '?'}`;
              if (f.qMissMap.has(qKey)) {
                f.qMissMap.get(qKey).totalCount += 1;
              }
            }
            f.subMap.set(subCat, sAgg);
          });
        }
      }
    });

    const folders = [...folderMap.values()].map(f => ({
      folderName: f.folderName,
      batchCount: f.batchCount,
      totalQuestions: f.totalQuestions,
      attemptCount: f.attemptCount,
      uniqueStudents: f.studentSet.size,
      avgPercent: f.attemptCount > 0 ? Math.round((f.pctSum / f.attemptCount) * 10) / 10 : 0,
      subCategoryStats: [...f.subMap.values()]
        .map(s => ({
          ...s,
          accuracyPct: s.total > 0 ? Math.round(((s.total - s.wrong) / s.total) * 100) : 0
        }))
        .sort((a, b) => a.accuracyPct - b.accuracyPct),
      hardestQuestions: [...f.qMissMap.values()]
        .sort((a, b) => b.wrongCount - a.wrongCount)
        .slice(0, 5)
    }));

    const batchStats = [...batchAggMap.values()].map(b => ({
      batchId: b.batchId,
      batchName: b.batchName,
      personalFolder: b.personalFolder,
      totalQuestions: b.totalQuestions,
      isVerified: b.isVerified,
      attemptCount: b.attemptCount,
      uniqueStudents: b.studentSet.size,
      avgPercent: b.attemptCount > 0 ? Math.round((b.pctSum / b.attemptCount) * 10) / 10 : 0,
      maxPercent: b.attemptCount > 0 ? Math.round(b.maxPercent * 10) / 10 : 0,
      minPercent: b.attemptCount > 0 ? Math.round(b.minPercent * 10) / 10 : 0
    }));

    return res.status(200).json({
      success: true,
      summary: {
        roomId: room.id,
        roomName: room.room_name,
        totalMembers: memberIds.size,
        activeMembers: activeMemberSet.size,
        totalBatches: batchList.length,
        totalQuestions: batchList.reduce((acc, b) => acc + Number(b.total_questions || 0), 0),
        totalAttempts: attempts.length,
        avgPercent: attempts.length > 0 ? Math.round((totalPctSum / attempts.length) * 10) / 10 : 0
      },
      folders,
      batches: batchStats
    });
  } catch (err) {
    console.error('tutor_room_analytics error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleTutorPanelMembers(req, res) {
  const headers = getHeaders(false);
  res.setHeader('Cache-Control', 'private, no-store');

  let userId = '';
  if (req.query && req.query.userId) userId = String(req.query.userId).trim();
  else if (req.url && req.url.includes('?')) {
    try {
      const u = new URL(req.url, 'http://localhost');
      userId = String(u.searchParams.get('userId') || '').trim();
    } catch {}
  }
  if (!userId) return res.status(400).json({ success: false, error: 'Missing userId' });

  try {
    const [roomsRes, memRes, ownBRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(userId)}&select=id,room_name,room_code,is_default&order=is_default.desc,created_at.asc`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members?tutor_user_id=eq.${encodeURIComponent(userId)}&select=room_id,student_user_id,joined_at`, { headers }),
      fetch(`${SUPABASE_URL}/rest/v1/batches?user_id=eq.${encodeURIComponent(userId)}&visibility=neq.public&select=id`, { headers })
    ]);

    const rooms = roomsRes.ok ? await roomsRes.json() : [];
    const memRows = memRes.ok ? await memRes.json() : [];
    const ownBatches = ownBRes.ok ? await ownBRes.json() : [];
    const studentIds = [...new Set((Array.isArray(memRows) ? memRows : []).map(m => m.student_user_id).filter(Boolean))];

    if (studentIds.length === 0) {
      return res.status(200).json({ success: true, rooms: Array.isArray(rooms) ? rooms : [], members: [] });
    }

    const stFilter = studentIds.map(id => encodeURIComponent(id)).join(',');
    const batchIds = (Array.isArray(ownBatches) ? ownBatches : []).map(b => b.id).filter(Boolean);
    const attPromise = batchIds.length > 0
      ? fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?user_id=in.(${stFilter})&batch_id=in.(${batchIds.map(id => encodeURIComponent(id)).join(',')})&select=user_id,percent,created_at&order=created_at.desc&limit=1000`, { headers })
      : Promise.resolve({ ok: true, json: async () => [] });

    const [profRes, attRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/profiles?id=in.(${stFilter})&select=id,nickname,display_name,email,avatar,last_active_at`, { headers }),
      attPromise
    ]);

    const profRows = profRes.ok ? await profRes.json() : [];
    const attRows = attRes.ok ? await attRes.json() : [];

    const profMap = new Map();
    (Array.isArray(profRows) ? profRows : []).forEach(p => profMap.set(p.id, p));

    const attStatsMap = new Map();
    (Array.isArray(attRows) ? attRows : []).forEach(a => {
      const cur = attStatsMap.get(a.user_id) || { count: 0, pctSum: 0, lastAttemptAt: null };
      cur.count += 1;
      cur.pctSum += Number(a.percent || 0);
      if (!cur.lastAttemptAt && a.created_at) cur.lastAttemptAt = a.created_at;
      attStatsMap.set(a.user_id, cur);
    });

    const memberMap = new Map();
    (Array.isArray(memRows) ? memRows : []).forEach(m => {
      const cur = memberMap.get(m.student_user_id) || {
        userId: m.student_user_id,
        roomIds: [],
        joinedAt: m.joined_at || null
      };
      if (m.room_id && !cur.roomIds.includes(m.room_id)) cur.roomIds.push(m.room_id);
      if (m.joined_at && (!cur.joinedAt || m.joined_at < cur.joinedAt)) cur.joinedAt = m.joined_at;
      memberMap.set(m.student_user_id, cur);
    });

    const members = [...memberMap.values()].map(m => {
      const p = profMap.get(m.userId) || {};
      const st = attStatsMap.get(m.userId) || { count: 0, pctSum: 0, lastAttemptAt: null };
      const bestName = p.nickname || p.display_name || (p.email ? String(p.email).split('@')[0] : 'นักเรียน');
      return {
        userId: m.userId,
        nickname: p.nickname || '',
        displayName: bestName,
        email: p.email || '',
        avatarUrl: p.avatar || '',
        joinedAt: m.joinedAt,
        lastActiveAt: p.last_active_at || st.lastAttemptAt || m.joinedAt,
        roomIds: m.roomIds,
        attemptCount: st.count,
        avgPercent: st.count > 0 ? Math.round((st.pctSum / st.count) * 10) / 10 : 0
      };
    }).sort((a, b) => String(b.joinedAt || '').localeCompare(String(a.joinedAt || '')));

    return res.status(200).json({
      success: true,
      rooms: Array.isArray(rooms) ? rooms : [],
      members
    });
  } catch (err) {
    console.error('tutor_panel_members error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleSetTutorMemberRooms(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const studentUserId = String(body.studentUserId || '').trim();
  const roomIds = Array.isArray(body.roomIds) ? [...new Set(body.roomIds.map(r => String(r).trim()).filter(Boolean))] : [];

  if (!userId || !studentUserId) {
    return res.status(400).json({ success: false, error: 'Missing userId or studentUserId' });
  }

  try {
    const roomsRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_rooms?tutor_user_id=eq.${encodeURIComponent(userId)}&select=id`, { headers: readHeaders });
    const ownedRooms = roomsRes.ok ? await roomsRes.json() : [];
    const ownedIds = new Set((Array.isArray(ownedRooms) ? ownedRooms : []).map(r => r.id));
    const validRoomIds = roomIds.filter(id => ownedIds.has(id));

    await fetch(
      `${SUPABASE_URL}/rest/v1/tutor_room_members?tutor_user_id=eq.${encodeURIComponent(userId)}&student_user_id=eq.${encodeURIComponent(studentUserId)}`,
      { method: 'DELETE', headers }
    );

    if (validRoomIds.length > 0) {
      const payload = validRoomIds.map(rid => ({
        room_id: rid,
        tutor_user_id: userId,
        student_user_id: studentUserId,
        joined_via: 'tutor_panel'
      }));
      const insRes = await fetch(`${SUPABASE_URL}/rest/v1/tutor_room_members`, {
        method: 'POST',
        headers: { ...headers, 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(payload)
      });
      if (!insRes.ok) return res.status(500).json({ success: false, error: await insRes.text() });
    }

    return res.status(200).json({ success: true, studentUserId, roomIds: validRoomIds });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleRemoveTutorMember(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const userId = String(body.userId || '').trim();
  const studentUserId = String(body.studentUserId || '').trim();
  const scope = body.scope === 'room' ? 'room' : 'all';
  const roomId = String(body.roomId || '').trim();

  if (!userId || !studentUserId) {
    return res.status(400).json({ success: false, error: 'Missing userId or studentUserId' });
  }

  try {
    if (scope === 'room' && roomId) {
      await fetch(
        `${SUPABASE_URL}/rest/v1/tutor_room_members?tutor_user_id=eq.${encodeURIComponent(userId)}&room_id=eq.${encodeURIComponent(roomId)}&student_user_id=eq.${encodeURIComponent(studentUserId)}`,
        { method: 'DELETE', headers }
      );
    } else {
      await Promise.all([
        fetch(
          `${SUPABASE_URL}/rest/v1/tutor_room_members?tutor_user_id=eq.${encodeURIComponent(userId)}&student_user_id=eq.${encodeURIComponent(studentUserId)}`,
          { method: 'DELETE', headers }
        ),
        fetch(
          `${SUPABASE_URL}/rest/v1/tutor_batch_access?tutor_user_id=eq.${encodeURIComponent(userId)}&student_user_id=eq.${encodeURIComponent(studentUserId)}`,
          { method: 'DELETE', headers }
        )
      ]);
    }
    return res.status(200).json({ success: true, studentUserId, scope });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleResetTutorBatchStats(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const batchId = String(body.batchId || '').trim();
  if (!userId || !batchId) return res.status(400).json({ success: false, error: 'Missing userId or batchId' });

  try {
    const [bRes, callerRole] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,user_id&limit=1`, { headers: readHeaders }),
      resolveUserRoleServer(userId, readHeaders)
    ]);
    const bList = bRes.ok ? await bRes.json() : [];
    const batch = Array.isArray(bList) && bList[0] ? bList[0] : null;
    if (!batch) return res.status(404).json({ success: false, error: 'ไม่พบชุดข้อสอบนี้' });
    const isPrivileged = callerRole === 'admin' || callerRole === 'assistant_admin';
    if (batch.user_id !== userId && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'ไม่มีสิทธิ์รีเซ็ตสถิติของชุดข้อสอบนี้' });
    }

    const delRes = await fetch(
      `${SUPABASE_URL}/rest/v1/exam_attempts?batch_id=eq.${encodeURIComponent(batchId)}`,
      { method: 'DELETE', headers }
    );
    if (!delRes.ok) return res.status(500).json({ success: false, error: await delRes.text() });
    return res.status(200).json({ success: true, batchId });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleResetTutorStudentStats(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const readHeaders = getHeaders(false);
  const userId = String(body.userId || '').trim();
  const studentUserId = String(body.studentUserId || '').trim();
  if (!userId || !studentUserId) return res.status(400).json({ success: false, error: 'Missing userId or studentUserId' });

  try {
    const bRes = await fetch(
      `${SUPABASE_URL}/rest/v1/batches?user_id=eq.${encodeURIComponent(userId)}&visibility=neq.public&select=id`,
      { headers: readHeaders }
    );
    const ownBatches = bRes.ok ? await bRes.json() : [];
    const batchIds = (Array.isArray(ownBatches) ? ownBatches : []).map(b => b.id).filter(Boolean);
    if (batchIds.length > 0) {
      const bFilter = batchIds.map(id => encodeURIComponent(id)).join(',');
      const delRes = await fetch(
        `${SUPABASE_URL}/rest/v1/exam_attempts?user_id=eq.${encodeURIComponent(studentUserId)}&batch_id=in.(${bFilter})`,
        { method: 'DELETE', headers }
      );
      if (!delRes.ok) return res.status(500).json({ success: false, error: await delRes.text() });
    }
    return res.status(200).json({ success: true, studentUserId });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

async function handleResetMyClassroomStats(req, res, body) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const headers = getHeaders(true);
  const userId = String(body.userId || '').trim();
  const batchId = String(body.batchId || '').trim();
  const batchIds = Array.isArray(body.batchIds) ? body.batchIds.map(x => String(x).trim()).filter(Boolean) : [];
  if (!userId || userId.startsWith('guest_')) return res.status(401).json({ success: false, error: 'กรุณาเข้าสู่ระบบก่อน' });

  try {
    const targets = batchId ? [batchId] : batchIds;
    if (targets.length === 0) return res.status(400).json({ success: false, error: 'กรุณาระบุชุดข้อสอบที่ต้องการล้างสถิติ' });
    const bFilter = targets.map(id => encodeURIComponent(id)).join(',');
    const delRes = await fetch(
      `${SUPABASE_URL}/rest/v1/exam_attempts?user_id=eq.${encodeURIComponent(userId)}&batch_id=in.(${bFilter})`,
      { method: 'DELETE', headers }
    );
    if (!delRes.ok) return res.status(500).json({ success: false, error: await delRes.text() });
    return res.status(200).json({ success: true, count: targets.length });
  } catch (err) {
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
  if (op === 'private_list') return handlePrivateList(req, res);
  if (op === 'attempts') return handleAttempts(req, res);
  if (op === 'pool_meta') return handlePoolMeta(req, res);
  if (op === 'save') return handleSave(req, res, body);
  if (op === 'review_save') return handleReviewSave(req, res, body);
  if (op === 'delete') return handleDelete(req, res, body);
  if (op === 'redeem_batch_code') return handleRedeemBatchCode(req, res, body);
  if (op === 'update_visibility') return handleUpdateVisibility(req, res, body);
  if (op === 'tutor_home_save') return handleTutorHomeSave(req, res, body);
  if (op === 'set_batch_folder') return handleSetBatchFolder(req, res, body);
  if (op === 'batch_analytics') return handleBatchAnalytics(req, res);
  if (op === 'tutor_room_create') return handleTutorRoomCreate(req, res, body);
  if (op === 'tutor_room_update') return handleTutorRoomUpdate(req, res, body);
  if (op === 'join_room_code') return handleJoinRoomCode(req, res, body);
  if (op === 'approve_room_members') return handleApproveRoomMembers(req, res, body);
  if (op === 'update_batch_rooms') return handleUpdateBatchRooms(req, res, body);
  if (op === 'student_folder_stats') return handleStudentFolderStats(req, res);
  if (op === 'tutor_room_analytics') return handleTutorRoomAnalytics(req, res);
  if (op === 'tutor_panel_members') return handleTutorPanelMembers(req, res);
  if (op === 'set_tutor_member_rooms') return handleSetTutorMemberRooms(req, res, body);
  if (op === 'remove_tutor_member') return handleRemoveTutorMember(req, res, body);
  if (op === 'reset_tutor_batch_stats') return handleResetTutorBatchStats(req, res, body);
  if (op === 'reset_tutor_student_stats') return handleResetTutorStudentStats(req, res, body);
  if (op === 'reset_my_classroom_stats') return handleResetMyClassroomStats(req, res, body);

  return res.status(400).json({ success: false, error: `Invalid or missing op parameter: "${op}"` });
};
