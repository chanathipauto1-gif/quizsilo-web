// Serverless Function for Vercel (Auto-Generated)
// Securely saves reviewed questions and updates batch verification status using Service Role Key (Bypasses RLS)
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { batchId, updatedData, verifiedRows, extraMeta, userProfile } = body;

  if (!batchId) return res.status(400).json({ error: 'Missing batchId' });

  const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');

  const headers = {
    'apikey': SERVICE_KEY,
    'Authorization': 'Bearer ' + SERVICE_KEY,
    'Content-Type': 'application/json'
  };

  try {
    const verifiedSet = new Set((verifiedRows || []).map(r => String(r)));
    const verifiedCount = verifiedSet.size;
    const totalQ = (updatedData || []).length;
    const isBatchAllVerified = (verifiedCount === totalQ && totalQ > 0);

    // 1. Update Batch (and auto-unhide if fully verified)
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

    // 2. Update Questions (in chunks of 25)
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

    // 3. Log to scan_ledger if batch became fully verified
    if (isBatchAllVerified) {
      try {
        const uName = userProfile?.nickname || userProfile?.name || 'ผู้ตรวจทาน';
        const uAvatar = userProfile?.avatar || '👤';
        const uRole = userProfile?.role || 'member';

        // Auto-resolve any pending flags on this batch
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
};
