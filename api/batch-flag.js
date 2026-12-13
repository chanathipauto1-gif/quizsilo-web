// Serverless Function for Vercel (Auto-Generated)
// Manages batch flags (is_hidden, is_featured), ratings, and question issue reports
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { batchId, flag, value, rating, userIdentifier, raterName, questionIndex, questionId, questionText, issueType, userNote, reporterProfile, flagLedgerId, resolutionNote, adminProfile } = body;

  const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vtwlqtvyxtekuydlvpnb.supabase.co';
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || Buffer.from('c2Jfc2VjcmV0X2JIVUw1SXVnNlNKOXNZVk9kcGFPZndfMEZHdFd0Rjk=', 'base64').toString('utf8');

  const headers = {
    'apikey': SERVICE_KEY,
    'Authorization': 'Bearer ' + SERVICE_KEY,
    'Content-Type': 'application/json'
  };

  try {
    // -------------------------------------------------------------
    // Branch 1: Get all flagged questions & auto-hidden batches (for Admin)
    // -------------------------------------------------------------
    if (flag === 'get_flags') {
      let [ledgerRes, batchesRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?or=(status.like.FLAG_QUESTION*,status.like.RESOLVE_FLAG*)&select=*&order=created_at.desc&limit=150`, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/batches?select=id,batch_name,batch_category,batch_meta,total_questions&order=created_at.desc&limit=200`, { headers })
      ]);
      if (!batchesRes.ok) {
        batchesRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?select=id,batch_name,batch_category,source_files,total_questions&order=created_at.desc&limit=100`, { headers });
      }

      const ledgerRows = await ledgerRes.json();
      const batchesList = await batchesRes.json();

      const batchMap = {};
      const autoHiddenBatches = [];
      (Array.isArray(batchesList) ? batchesList : []).forEach(b => {
        batchMap[b.id] = b;
        const bm = (b.batch_meta && typeof b.batch_meta === 'object') ? b.batch_meta : null;
        const sourceFiles = Array.isArray(b.source_files) ? b.source_files : [];
        const meta = bm || (sourceFiles.find(f => f && f._meta) || {});
        if (Number(meta.flag_count) >= 10 || meta.auto_hidden) {
          autoHiddenBatches.push({
            batchId: b.id,
            batchName: b.batch_name,
            category: b.batch_category,
            totalQuestions: b.total_questions,
            flagCount: Number(meta.flag_count) || 0,
            isHidden: Boolean(meta.is_hidden)
          });
        }
      });

      // Track resolved flag IDs
      const resolvedMap = {};
      (Array.isArray(ledgerRows) ? ledgerRows : []).forEach(row => {
        if (row.status && row.status.startsWith('RESOLVE_FLAG:')) {
          try {
            const raw = row.status.replace('RESOLVE_FLAG:', '');
            const p = JSON.parse(raw);
            if (p.flag_ledger_id) resolvedMap[p.flag_ledger_id] = p;
          } catch (e) {}
        }
      });

      const flags = [];
      (Array.isArray(ledgerRows) ? ledgerRows : []).forEach(row => {
        if (row.status && row.status.startsWith('FLAG_QUESTION:')) {
          try {
            const raw = row.status.replace('FLAG_QUESTION:', '');
            const p = JSON.parse(raw);
            const b = batchMap[p.batch_id] || { batch_name: p.batch_name || 'ชุดข้อสอบ', batch_category: 'ทั่วไป' };
            const isResolved = Boolean(resolvedMap[row.id]);
            flags.push({
              ledgerId: row.id,
              batchId: p.batch_id,
              batchName: b.batch_name || p.batch_name || 'ชุดข้อสอบ',
              questionIndex: p.question_index,
              questionId: p.question_id,
              questionText: p.question_text || '',
              issueType: p.issue_type || 'ANSWER_WRONG',
              userNote: p.user_note || '',
              reporterName: p.reporter_name || 'ผู้เรียน',
              reporterAvatar: p.reporter_avatar || '',
              createdAt: p.created_at || row.created_at,
              status: isResolved ? 'RESOLVED' : 'PENDING',
              resolution: resolvedMap[row.id] || null
            });
          } catch (e) {}
        }
      });

      return res.status(200).json({
        success: true,
        flags,
        autoHiddenBatches
      });
    }

    // -------------------------------------------------------------
    // Branch 1.4: Delete user exam attempt & reset history for that batch
    // -------------------------------------------------------------
    if (flag === 'delete_user_attempt') {
      const targetUserId = body.userId || body.userProfile?.uuid || userIdentifier;
      if (!targetUserId) return res.status(400).json({ error: 'Missing userId' });

      let queryUrl = `${SUPABASE_URL}/rest/v1/exam_attempts?user_id=eq.${encodeURIComponent(targetUserId)}`;
      if (batchId) {
        queryUrl += `&batch_id=eq.${encodeURIComponent(batchId)}`;
      } else if (body.attemptId) {
        queryUrl += `&id=eq.${encodeURIComponent(body.attemptId)}`;
      }

      const delRes = await fetch(queryUrl, {
        method: 'DELETE',
        headers
      });

      if (!delRes.ok) {
        const errText = await delRes.text();
        throw new Error('Failed to delete attempt: ' + errText);
      }

      // Audit Log for learner/admin deleting attempt
      try {
        const uName = body.userProfile?.nickname || body.userProfile?.name || 'ผู้ใช้';
        const uAvatar = body.userProfile?.avatar || '';
        const uRole = body.userProfile?.role || 'user';

        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: targetUserId,
            batch_id: batchId || null,
            questions_scanned: 0,
            status: 'LOG: ' + JSON.stringify({
              action: 'DELETE_EXAM_ATTEMPT',
              user_name: uName,
              user_avatar: uAvatar,
              user_role: uRole,
              batch_name: body.batchName || 'ชุดข้อสอบ',
              batch_category: 'ประวัติการทำ',
              question_count: 0,
              details: `ลบสถิติและรีเซ็ตประวัติการฝึกซ้อมข้อสอบ (batch_id: ${batchId || '-'})`,
              timestamp: new Date().toISOString()
            })
          })
        });
      } catch (le) {}

      return res.status(200).json({ success: true, message: 'ลบประวัติการฝึกซ้อมเรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // Branch 1.45: Delete 1 or more questions in Review & Edit AND auto-resolve their report flags
    // -------------------------------------------------------------
    if (flag === 'delete_questions') {
      if (!batchId) return res.status(400).json({ error: 'Missing batchId' });
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) return res.status(400).json({ error: 'Missing items to delete' });

      const deletedIds = new Set();
      const deletedRows = new Set();
      const deletedIndices = new Set();

      // 1. Delete matching questions from Supabase
      for (const it of items) {
        const qId = it && it.id ? String(it.id).trim() : '';
        const qRow = it && it.row !== undefined && it.row !== null && it.row !== '' ? parseInt(it.row, 10) : NaN;
        const qIdx = it && it.index !== undefined && it.index !== null && it.index !== '' ? Number(it.index) : NaN;

        if (qId) deletedIds.add(qId);
        if (Number.isFinite(qRow)) deletedRows.add(String(qRow));
        if (Number.isFinite(qIdx)) deletedIndices.add(qIdx);

        const delUrl = qId
          ? `${SUPABASE_URL}/rest/v1/questions?id=eq.${encodeURIComponent(qId)}&batch_id=eq.${encodeURIComponent(batchId)}`
          : (Number.isFinite(qRow)
              ? `${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(batchId)}&question_no=eq.${qRow}`
              : null);

        if (delUrl) {
          await fetch(delUrl, { method: 'DELETE', headers });
        }
      }

      // 2. Fetch remaining questions to recalculate total & verified summary
      const remRes = await fetch(
        `${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(batchId)}&select=id,question_no,source_type`,
        { headers }
      );
      const remaining = await remRes.json();
      const remainingList = Array.isArray(remaining) ? remaining : [];
      const newTotal = remainingList.length;
      const verifiedCount = remainingList.filter(q => q.source_type === 'ยืนยันแล้ว').length;
      const isAllVerified = (newTotal > 0 && verifiedCount === newTotal);

      // 3. Auto-resolve any pending FLAG_QUESTION entries belonging to deleted questions
      let resolvedFlagsCount = 0;
      let remainingPendingCount = 0;
      try {
        const ledgerRes = await fetch(
          `${SUPABASE_URL}/rest/v1/scan_ledger?batch_id=eq.${encodeURIComponent(batchId)}&or=(status.like.FLAG_QUESTION*,status.like.RESOLVE_FLAG*)&select=id,status&order=created_at.desc&limit=200`,
          { headers }
        );
        const ledgerRows = await ledgerRes.json();
        const rowsArr = Array.isArray(ledgerRows) ? ledgerRows : [];

        const alreadyResolved = new Set();
        rowsArr.forEach(r => {
          if (r.status && r.status.startsWith('RESOLVE_FLAG:')) {
            try {
              const p = JSON.parse(r.status.replace('RESOLVE_FLAG:', ''));
              if (p.flag_ledger_id) alreadyResolved.add(p.flag_ledger_id);
            } catch (_) {}
          }
        });

        const uName = body.userProfile?.nickname || body.userProfile?.name || 'ผู้ตรวจทาน';
        const isUuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
        const actorUuid = isUuid(body.userProfile?.uuid) ? body.userProfile.uuid : null;

        for (const r of rowsArr) {
          if (!r.status || !r.status.startsWith('FLAG_QUESTION:')) continue;
          if (alreadyResolved.has(r.id)) continue;
          let p = null;
          try {
            p = JSON.parse(r.status.replace('FLAG_QUESTION:', ''));
          } catch (_) {
            continue;
          }
          const fQid = p.question_id !== undefined && p.question_id !== null ? String(p.question_id).trim() : '';
          const fIdx = p.question_index !== undefined && p.question_index !== null ? Number(p.question_index) : NaN;
          const matchesDeleted =
            (fQid && (deletedIds.has(fQid) || deletedRows.has(fQid))) ||
            (Number.isFinite(fIdx) && deletedIndices.has(fIdx));

          if (matchesDeleted) {
            await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                user_id: actorUuid,
                batch_id: batchId,
                questions_scanned: 0,
                status: 'RESOLVE_FLAG:' + JSON.stringify({
                  flag_ledger_id: r.id,
                  resolution_note: 'ลบข้อสอบที่มีปัญหาออกจากชุดข้อสอบแล้ว',
                  resolved_by: uName,
                  resolved_at: new Date().toISOString()
                })
              })
            });
            resolvedFlagsCount++;
          } else {
            remainingPendingCount++;
          }
        }
      } catch (flagErr) {
        console.warn('delete_questions flag cleanup warning:', flagErr);
      }

      // 4. Update batch metadata (total_questions, is_verified, flag_count, auto_hidden)
      const batchPatch = {
        total_questions: newTotal,
        is_verified: isAllVerified,
        updated_at: new Date().toISOString()
      };
      try {
        const curBatchRes = await fetch(
          `${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,batch_meta&limit=1`,
          { headers }
        );
        if (curBatchRes.ok) {
          const curBatchArr = await curBatchRes.json();
          const curBatch = Array.isArray(curBatchArr) && curBatchArr[0] ? curBatchArr[0] : null;
          if (curBatch) {
            const cMeta = (curBatch.batch_meta && typeof curBatch.batch_meta === 'object') ? { ...curBatch.batch_meta } : {};
            cMeta.flag_count = remainingPendingCount;
            if (remainingPendingCount < 10 && cMeta.auto_hidden) {
              cMeta.auto_hidden = false;
              cMeta.is_hidden = false;
            }
            batchPatch.batch_meta = cMeta;
          }
        } else {
          const legRes = await fetch(
            `${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,source_files&limit=1`,
            { headers }
          );
          const curBatchArr = await legRes.json();
          const curBatch = Array.isArray(curBatchArr) && curBatchArr[0] ? curBatchArr[0] : null;
          if (curBatch) {
            const sFiles = Array.isArray(curBatch.source_files) ? [...curBatch.source_files] : [];
            const mIdx = sFiles.findIndex(f => f && f._meta);
            const cMeta = mIdx >= 0 ? { ...sFiles[mIdx] } : { _meta: true };
            cMeta.flag_count = remainingPendingCount;
            if (remainingPendingCount < 10 && cMeta.auto_hidden) {
              cMeta.auto_hidden = false;
              cMeta.is_hidden = false;
            }
            cMeta._meta = true;
            if (mIdx >= 0) sFiles[mIdx] = cMeta;
            else sFiles.push(cMeta);
            batchPatch.source_files = sFiles;
          }
        }
      } catch (_) {}

      await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(batchPatch)
      });

      try {
        await fetch(`${SUPABASE_URL}/rest/v1/system_cache?cache_key=eq.public_pool_meta`, {
          method: 'DELETE',
          headers
        });
      } catch (_) {}

      return res.status(200).json({
        success: true,
        deletedCount: items.length,
        newTotal,
        newSummary: `${verifiedCount}/${newTotal}`,
        remainingFlagCount: remainingPendingCount,
        resolvedFlagsCount
      });
    }

    // -------------------------------------------------------------
    // Branch 1.46: Admin Quick Edit Bulk Save from Exam Room
    // -------------------------------------------------------------
    if (flag === 'bulk_update_questions') {
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) return res.status(400).json({ error: 'Missing items to update' });

      let updatedCount = 0;
      const errors = [];
      for (const it of items) {
        if (!it) continue;
        const patch = {};
        if (it.category !== undefined) patch.category = String(it.category || '').trim();
        if (it.subCategory !== undefined) patch.sub_category = String(it.subCategory || '').trim();
        if (it.text !== undefined) patch.question_text = String(it.text || '');
        if (it.a !== undefined) patch.choice_a = String(it.a || '');
        if (it.b !== undefined) patch.choice_b = String(it.b || '');
        if (it.c !== undefined) patch.choice_c = String(it.c || '');
        if (it.d !== undefined) patch.choice_d = String(it.d || '');
        if (it.e !== undefined) patch.choice_e = String(it.e || '');
        if (it.f !== undefined) patch.choice_f = String(it.f || '');
        if (it.g !== undefined) patch.choice_g = String(it.g || '');
        if (it.h !== undefined) patch.choice_h = String(it.h || '');
        if (it.answer !== undefined) patch.answer = String(it.answer || 'ก').trim();
        if (it.explanation !== undefined) patch.explanation = String(it.explanation || '');
        if (it.isFreeQuestion !== undefined) patch.is_free_question = Boolean(it.isFreeQuestion);

        const qUrl = it.id
          ? `${SUPABASE_URL}/rest/v1/questions?id=eq.${encodeURIComponent(it.id)}`
          : (it.batchId && it.questionNo != null
              ? `${SUPABASE_URL}/rest/v1/questions?batch_id=eq.${encodeURIComponent(it.batchId)}&question_no=eq.${parseInt(it.questionNo, 10)}`
              : null);
        if (!qUrl) continue;

        const upRes = await fetch(qUrl, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(patch)
        });
        if (upRes.ok) {
          updatedCount++;
        } else {
          errors.push({ id: it.id || it.questionNo, error: await upRes.text().catch(() => 'PATCH failed') });
        }
      }

      if (updatedCount > 0) {
        try {
          await fetch(`${SUPABASE_URL}/rest/v1/system_cache?cache_key=eq.public_pool_meta`, {
            method: 'DELETE',
            headers
          });
        } catch (_) {}
      }

      return res.status(200).json({
        success: true,
        updatedCount,
        totalRequested: items.length,
        errors
      });
    }

    // -------------------------------------------------------------
    // Branch 1.5: Get flagged questions for a specific batch (Review & Edit mode)
    // -------------------------------------------------------------
    if (flag === 'get_batch_flags') {
      if (!batchId) return res.status(400).json({ error: 'Missing batchId' });
      const ledgerRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?batch_id=eq.${encodeURIComponent(batchId)}&or=(status.like.FLAG_QUESTION*,status.like.RESOLVE_FLAG*)&select=*&order=created_at.desc&limit=60`, { headers });
      const ledgerRows = await ledgerRes.json();

      const resolvedMap = {};
      (Array.isArray(ledgerRows) ? ledgerRows : []).forEach(row => {
        if (row.status && row.status.startsWith('RESOLVE_FLAG:')) {
          try {
            const raw = row.status.replace('RESOLVE_FLAG:', '');
            const p = JSON.parse(raw);
            if (p.flag_ledger_id) resolvedMap[p.flag_ledger_id] = p;
          } catch (e) {}
        }
      });

      const flags = [];
      (Array.isArray(ledgerRows) ? ledgerRows : []).forEach(row => {
        if (row.status && row.status.startsWith('FLAG_QUESTION:')) {
          try {
            const raw = row.status.replace('FLAG_QUESTION:', '');
            const p = JSON.parse(raw);
            const isResolved = Boolean(resolvedMap[row.id]);
            flags.push({
              ledgerId: row.id,
              batchId: p.batch_id,
              questionIndex: p.question_index,
              questionId: p.question_id,
              questionText: p.question_text || '',
              issueType: p.issue_type || 'ANSWER_WRONG',
              userNote: p.user_note || '',
              reporterName: p.reporter_name || 'ผู้เรียน',
              createdAt: p.created_at || row.created_at,
              status: isResolved ? 'RESOLVED' : 'PENDING'
            });
          } catch (e) {}
        }
      });

      return res.status(200).json({
        success: true,
        batchId,
        flags,
        pendingFlags: flags.filter(f => f.status === 'PENDING')
      });
    }

    // -------------------------------------------------------------
    // Branch 1.6: Get Global Announcement
    // -------------------------------------------------------------
    if (flag === 'get_announcement') {
      const annRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?status=like.SYSTEM_ANNOUNCEMENT*&select=*&order=created_at.desc&limit=1`, { headers });
      const annRows = await annRes.json();
      let announcement = null;
      if (Array.isArray(annRows) && annRows.length > 0) {
        try {
          const raw = annRows[0].status.replace('SYSTEM_ANNOUNCEMENT:', '');
          announcement = JSON.parse(raw);
          announcement.id = annRows[0].id;
          announcement.createdAt = annRows[0].created_at;
        } catch (e) {}
      }
      return res.status(200).json({ success: true, announcement });
    }

    // -------------------------------------------------------------
    // Branch 1.7: Set / Update Global Announcement (Admin only)
    // -------------------------------------------------------------
    if (flag === 'set_announcement') {
      const { announcementData, adminProfile } = body;
      if (!announcementData) return res.status(400).json({ error: 'Missing announcementData' });

      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: adminProfile?.uuid || null,
          batch_id: null,
          questions_scanned: 0,
          status: 'SYSTEM_ANNOUNCEMENT:' + JSON.stringify({
            enabled: Boolean(announcementData.enabled),
            title: String(announcementData.title || '').trim(),
            description: String(announcementData.description || '').trim(),
            icon: announcementData.icon || 'megaphone',
            imageUrl: String(announcementData.imageUrl || '').trim(),
            buttonText: String(announcementData.buttonText || '').trim(),
            buttonUrl: String(announcementData.buttonUrl || '').trim(),
            updatedBy: adminProfile?.name || adminProfile?.nickname || 'Super Admin',
            updatedAt: new Date().toISOString()
          })
        })
      });

      // Audit Log
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: adminProfile?.uuid || null,
            batch_id: null,
            questions_scanned: 0,
            status: 'LOG: ' + JSON.stringify({
              action: 'SET_ANNOUNCEMENT',
              user_name: adminProfile?.name || 'Admin',
              user_avatar: adminProfile?.avatar || '',
              user_role: 'admin',
              batch_name: 'ระบบส่วนกลาง',
              batch_category: 'ประกาศ',
              question_count: 0,
              details: announcementData.enabled
                ? `เปิดแถบประกาศหน้าแรก: "${(announcementData.title || '').slice(0, 40)}..."`
                : 'ปิดการแสดงผลแถบประกาศหน้าแรก',
              timestamp: new Date().toISOString()
            })
          })
        });
      } catch (e) {}

      return res.status(200).json({ success: true, message: 'บันทึกประกาศหน้าแรกเรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // Branch 1.8: Get Footer / Site Config
    // -------------------------------------------------------------
    if (flag === 'get_footer_config') {
      const footerRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?status=like.SYSTEM_FOOTER_CONFIG*&select=*&order=created_at.desc&limit=1`, { headers });
      const footerRows = await footerRes.json();
      let footerConfig = null;
      if (Array.isArray(footerRows) && footerRows.length > 0) {
        try {
          const raw = footerRows[0].status.replace('SYSTEM_FOOTER_CONFIG:', '');
          footerConfig = JSON.parse(raw);
          footerConfig.id = footerRows[0].id;
          footerConfig.createdAt = footerRows[0].created_at;
        } catch (e) {}
      }
      return res.status(200).json({ success: true, footerConfig });
    }

    // -------------------------------------------------------------
    // Branch 1.9: Set / Update Footer / Site Config (Admin only)
    // -------------------------------------------------------------
    if (flag === 'set_footer_config') {
      const { footerData, adminProfile } = body;
      if (!footerData) return res.status(400).json({ error: 'Missing footerData' });

      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: adminProfile?.uuid || null,
          batch_id: null,
          questions_scanned: 0,
          status: 'SYSTEM_FOOTER_CONFIG:' + JSON.stringify({
            brandTagline: String(footerData.brandTagline || '').trim(),
            brandBio: String(footerData.brandBio || '').trim(),
            copyrightText: String(footerData.copyrightText || '').trim(),
            facebookUrl: String(footerData.facebookUrl || '').trim(),
            facebookEnabled: Boolean(footerData.facebookEnabled),
            lineUrl: String(footerData.lineUrl || '').trim(),
            lineEnabled: Boolean(footerData.lineEnabled),
            tiktokUrl: String(footerData.tiktokUrl || '').trim(),
            tiktokEnabled: Boolean(footerData.tiktokEnabled),
            email: String(footerData.email || '').trim(),
            emailEnabled: Boolean(footerData.emailEnabled),
            youtubeUrl: String(footerData.youtubeUrl || '').trim(),
            youtubeEnabled: Boolean(footerData.youtubeEnabled),
            discordUrl: String(footerData.discordUrl || '').trim(),
            discordEnabled: Boolean(footerData.discordEnabled),
            updatedBy: adminProfile?.name || adminProfile?.nickname || 'Super Admin',
            updatedAt: new Date().toISOString()
          })
        })
      });

      // Audit Log
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: adminProfile?.uuid || null,
            batch_id: null,
            questions_scanned: 0,
            status: 'LOG: ' + JSON.stringify({
              action: 'SET_FOOTER_CONFIG',
              user_name: adminProfile?.name || 'Admin',
              user_avatar: adminProfile?.avatar || '',
              user_role: 'admin',
              batch_name: 'ระบบส่วนกลาง',
              batch_category: 'ตั้งค่าเว็บไซต์',
              question_count: 0,
              details: 'อัปเดตข้อมูล Footer และช่องทางติดต่อโซเชียลมีเดีย',
              timestamp: new Date().toISOString()
            })
          })
        });
      } catch (e) {}

      return res.status(200).json({ success: true, message: 'บันทึกการตั้งค่า Footer และเว็บไซต์เรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // Branch 2: Resolve a Flagged Question (Admin Action)
    // -------------------------------------------------------------
    if (flag === 'resolve_flag') {
      if (!flagLedgerId) return res.status(400).json({ error: 'Missing flagLedgerId' });
      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: adminProfile?.uuid || null,
          batch_id: batchId || null,
          questions_scanned: 0,
          status: 'RESOLVE_FLAG:' + JSON.stringify({
            flag_ledger_id: flagLedgerId,
            resolution_note: resolutionNote || 'ตรวจสอบและแก้ไขเรียบร้อยแล้ว',
            resolved_by: adminProfile?.name || adminProfile?.nickname || 'Admin',
            resolved_at: new Date().toISOString()
          })
        })
      });
      return res.status(200).json({ success: true, message: 'บันทึกการตรวจสอบเรียบร้อยแล้ว' });
    }

    // -------------------------------------------------------------
    // Branch 3: Unhide / Unblock an auto-hidden batch (Admin Action)
    // -------------------------------------------------------------
    if (flag === 'unhide_batch') {
      if (!batchId) return res.status(400).json({ error: 'Missing batchId' });
      let bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,batch_name,batch_category,total_questions,batch_meta&limit=1`, { headers });
      let useBatchMeta = bRes.ok;
      if (!useBatchMeta) {
        bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=*&limit=1`, { headers });
      }
      const bData = await bRes.json();
      if (!bData || bData.length === 0) return res.status(404).json({ error: 'Batch not found' });
      const batch = bData[0];

      let patchBody;
      if (useBatchMeta) {
        const currentMeta = (batch.batch_meta && typeof batch.batch_meta === 'object') ? batch.batch_meta : {};
        patchBody = { batch_meta: { ...currentMeta, is_hidden: false, auto_hidden: false }, updated_at: new Date().toISOString() };
      } else {
        const sourceFiles = Array.isArray(batch.source_files) ? [...batch.source_files] : [];
        const metaIdx = sourceFiles.findIndex(f => f && f._meta);
        const currentMeta = metaIdx >= 0 ? sourceFiles[metaIdx] : { _meta: true };
        const updatedMeta = { ...currentMeta, is_hidden: false, auto_hidden: false, _meta: true };
        if (metaIdx >= 0) sourceFiles[metaIdx] = updatedMeta;
        else sourceFiles.push(updatedMeta);
        patchBody = { source_files: sourceFiles, updated_at: new Date().toISOString() };
      }

      await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patchBody)
      });

      // Audit Log for Unhide
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: adminProfile?.uuid || null,
            batch_id: batchId,
            questions_scanned: batch.total_questions || 0,
            status: 'LOG: ' + JSON.stringify({
              action: 'UNHIDE_BATCH',
              user_name: adminProfile?.name || 'Admin',
              user_avatar: adminProfile?.avatar || '',
              user_role: 'admin',
              batch_name: batch.batch_name,
              batch_category: batch.batch_category,
              question_count: batch.total_questions || 0,
              details: 'ปลดบล็อกและเปิดแสดงชุดข้อสอบในคลังสาธารณะอีกครั้ง หลังตรวจสอบแก้ไขแล้ว',
              timestamp: new Date().toISOString()
            })
          })
        });
      } catch (e) {}

      return res.status(200).json({ success: true, is_hidden: false });
    }

    // -------------------------------------------------------------
    // Branch 3B: Bulk Folder & Bulk Delete Operations
    // -------------------------------------------------------------
    if (flag === 'bulk_set_folder') {
      const { batchIds, scope, folderName, userProfile } = body;
      if (!Array.isArray(batchIds) || batchIds.length === 0) {
        return res.status(400).json({ error: 'Missing batchIds' });
      }
      const isPublicScope = scope === 'public';
      const actorRole = userProfile?.role || '';
      const actorId = userProfile?.uuid || '';
      const actorEmail = (userProfile?.email || '').toLowerCase();
      const isAdmin = actorRole === 'admin' || actorEmail === 'chanathipauto1@gmail.com';

      if (isPublicScope && !isAdmin) {
        return res.status(403).json({ error: 'เฉพาะ Super Admin เท่านั้นที่สามารถจัดโฟลเดอร์คลังกลางได้' });
      }

      let allowedIds = batchIds.filter(Boolean);
      if (!isPublicScope && !isAdmin) {
        if (!actorId) return res.status(403).json({ error: 'กรุณาเข้าสู่ระบบก่อนจัดการโฟลเดอร์ส่วนตัว' });
        const chkRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=in.(${allowedIds.map(id => encodeURIComponent(id)).join(',')})&select=id,user_id`, { headers });
        const chkRows = await chkRes.json();
        allowedIds = (Array.isArray(chkRows) ? chkRows : []).filter(r => r.user_id === actorId).map(r => r.id);
      }
      if (allowedIds.length === 0) {
        return res.status(403).json({ error: 'ไม่มีชุดข้อสอบที่ได้รับสิทธิ์แก้ไข' });
      }

      const colName = isPublicScope ? 'public_folder' : 'personal_folder';
      const cleanFolder = (folderName && String(folderName).trim()) ? String(folderName).trim() : null;
      const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=in.(${allowedIds.map(id => encodeURIComponent(id)).join(',')})`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ [colName]: cleanFolder, updated_at: new Date().toISOString() })
      });
      if (!patchRes.ok) {
        const errTxt = await patchRes.text();
        return res.status(500).json({ success: false, error: errTxt });
      }
      return res.status(200).json({ success: true, updatedCount: allowedIds.length, folderName: cleanFolder, scope });
    }

    if (flag === 'bulk_verify_batches') {
      const { batchIds, userProfile } = body;
      if (!Array.isArray(batchIds) || batchIds.length === 0) {
        return res.status(400).json({ error: 'Missing batchIds' });
      }
      const actorRole = userProfile?.role || '';
      const actorId = userProfile?.uuid || '';
      const actorEmail = (userProfile?.email || '').toLowerCase();
      const isAdmin = actorRole === 'admin' || actorEmail === 'chanathipauto1@gmail.com';
      if (!isAdmin) {
        return res.status(403).json({ error: 'เฉพาะ Super Admin เท่านั้นที่สามารถใช้ปุ่มตรวจด่วนได้' });
      }

      const cleanIds = batchIds.filter(Boolean);
      const inList = cleanIds.map(id => encodeURIComponent(id)).join(',');
      const nowIso = new Date().toISOString();

      const bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=in.(${inList})`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ is_verified: true, updated_at: nowIso })
      });

      if (!bRes.ok) {
        const errTxt = await bRes.text();
        return res.status(500).json({ success: false, error: errTxt });
      }

      try {
        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: actorId || null,
            batch_id: cleanIds[0],
            questions_scanned: 0,
            status: 'LOG: ' + JSON.stringify({
              action: 'BULK_VERIFY_BATCHES',
              user_name: userProfile?.nickname || userProfile?.name || 'Admin',
              user_avatar: userProfile?.avatar || '',
              user_role: 'admin',
              batch_name: `ตรวจด่วน ${cleanIds.length} ชุดข้อสอบ`,
              details: 'ยืนยันข้อสอบครบทุกข้อและเผยแพร่ลงคลังกลางแบบด่วน',
              timestamp: nowIso
            })
          })
        });
      } catch (le) {}

      return res.status(200).json({ success: true, verifiedIds: cleanIds, verifiedCount: cleanIds.length });
    }

    if (flag === 'bulk_delete_batches') {
      const { batchIds, userProfile } = body;
      if (!Array.isArray(batchIds) || batchIds.length === 0) {
        return res.status(400).json({ error: 'Missing batchIds' });
      }
      const actorRole = userProfile?.role || '';
      const actorId = userProfile?.uuid || '';
      const actorEmail = (userProfile?.email || '').toLowerCase();
      const isAdmin = actorRole === 'admin' || actorEmail === 'chanathipauto1@gmail.com';

      const inList = batchIds.filter(Boolean).map(id => encodeURIComponent(id)).join(',');
      const chkRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=in.(${inList})&select=id,user_id,batch_name,total_questions`, { headers });
      const chkRows = await chkRes.json();
      const targetRows = (Array.isArray(chkRows) ? chkRows : []).filter(r => isAdmin || (actorId && r.user_id === actorId));

      if (targetRows.length === 0) {
        return res.status(403).json({ error: 'ไม่มีสิทธิ์ลบชุดข้อสอบที่เลือก' });
      }

      const delIdsParam = targetRows.map(r => encodeURIComponent(r.id)).join(',');
      await fetch(`${SUPABASE_URL}/rest/v1/questions?batch_id=in.(${delIdsParam})`, { method: 'DELETE', headers });
      await fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?batch_id=in.(${delIdsParam})`, { method: 'DELETE', headers });
      await fetch(`${SUPABASE_URL}/rest/v1/batches?id=in.(${delIdsParam})`, { method: 'DELETE', headers });

      try {
        await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: actorId || null,
            batch_id: targetRows[0].id,
            questions_scanned: targetRows.reduce((s, r) => s + (r.total_questions || 0), 0),
            status: 'LOG: ' + JSON.stringify({
              action: 'BULK_DELETE_BATCHES',
              user_name: userProfile?.nickname || userProfile?.name || 'ผู้ใช้',
              user_avatar: userProfile?.avatar || '',
              user_role: isAdmin ? 'admin' : 'member',
              batch_name: `ลบ ${targetRows.length} ชุดข้อสอบ`,
              details: targetRows.map(r => r.batch_name).slice(0, 5).join(', '),
              timestamp: new Date().toISOString()
            })
          })
        });
      } catch (le) {}

      return res.status(200).json({ success: true, deletedIds: targetRows.map(r => r.id), deletedCount: targetRows.length });
    }

    if (flag === 'bulk_delete_attempts') {
      const { attemptIds, userId } = body;
      if (!Array.isArray(attemptIds) || attemptIds.length === 0 || !userId) {
        return res.status(400).json({ error: 'Missing attemptIds or userId' });
      }
      const inList = attemptIds.filter(Boolean).map(id => encodeURIComponent(id)).join(',');
      const delRes = await fetch(`${SUPABASE_URL}/rest/v1/exam_attempts?id=in.(${inList})&user_id=eq.${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers
      });
      if (!delRes.ok) {
        const errTxt = await delRes.text();
        return res.status(500).json({ success: false, error: errTxt });
      }
      return res.status(200).json({ success: true, deletedCount: attemptIds.length });
    }

    // -------------------------------------------------------------
    // Branch 1.9: Cross-Device Paused Exam Drafts Sync (Members + Guests, Normal + Virtual via questionIds)
    // -------------------------------------------------------------
    const isUuidStr = (val) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
    const buildDraftQueryUrl = (uid, limit = 50) => {
      if (isUuidStr(uid)) {
        return `${SUPABASE_URL}/rest/v1/scan_ledger?user_id=eq.${encodeURIComponent(uid)}&status=like.EXAM_DRAFT:*&select=id,batch_id,status,created_at&order=created_at.desc&limit=${limit}`;
      }
      const safeNeedle = encodeURIComponent(`"ownerId":"${String(uid)}"`);
      return `${SUPABASE_URL}/rest/v1/scan_ledger?user_id=is.null&status=like.EXAM_DRAFT:*${safeNeedle}*&select=id,batch_id,status,created_at&order=created_at.desc&limit=${limit}`;
    };

    if (flag === 'get_exam_drafts') {
      const { userId } = body;
      if (!userId) {
        return res.status(200).json({ success: true, drafts: [] });
      }
      const dRes = await fetch(buildDraftQueryUrl(userId, 50), { headers });
      if (!dRes.ok) {
        return res.status(200).json({ success: true, drafts: [] });
      }
      const rows = await dRes.json();
      const seenBatches = new Set();
      const drafts = [];
      (Array.isArray(rows) ? rows : []).forEach(r => {
        try {
          const parsed = JSON.parse(String(r.status || '').replace('EXAM_DRAFT:', ''));
          const bId = parsed.batchId || r.batch_id;
          if (!bId || seenBatches.has(bId)) return;
          if (parsed.ownerId && String(parsed.ownerId) !== String(userId)) return;
          seenBatches.add(bId);
          drafts.push(parsed);
        } catch (e) {}
      });
      return res.status(200).json({ success: true, drafts });
    }

    const deleteMatchingCloudDrafts = async (uid, targetBId) => {
      const listRes = await fetch(buildDraftQueryUrl(uid, 100), { headers });
      if (!listRes.ok) return 0;
      const rows = await listRes.json().catch(() => []);
      const idsToDelete = (Array.isArray(rows) ? rows : []).filter(r => {
        try {
          const parsed = JSON.parse(String(r.status || '').replace('EXAM_DRAFT:', ''));
          if (parsed?.ownerId && String(parsed.ownerId) !== String(uid)) return false;
          if (parsed?.batchId === targetBId) return true;
        } catch (_) {}
        return r.batch_id === targetBId;
      }).map(r => r.id).filter(Boolean);
      if (idsToDelete.length === 0) return 0;
      const delRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger?id=in.(${idsToDelete.map(id => encodeURIComponent(id)).join(',')})`, {
        method: 'DELETE',
        headers
      });
      return delRes.ok ? idsToDelete.length : 0;
    };

    if (flag === 'save_exam_draft') {
      const { userId, draftData } = body;
      const targetBatchId = batchId || draftData?.batchId;
      if (!userId || !targetBatchId || !draftData) {
        return res.status(400).json({ error: 'Missing userId, batchId, or draftData' });
      }
      // Replace any previous draft row for this user + batch so scan_ledger stays 1 row per paused batch
      await deleteMatchingCloudDrafts(userId, targetBatchId);
      const isVirt = Boolean(
        draftData.isVirtual ||
        draftData.isFlagship ||
        String(targetBatchId).startsWith('VIRTUAL-') ||
        String(targetBatchId).startsWith('FLAGSHIP-')
      );
      const qIds = isVirt && Array.isArray(draftData.questionIds) ? draftData.questionIds.filter(Boolean) : undefined;
      const payload = {
        ownerId: String(userId),
        batchId: targetBatchId,
        batchName: draftData.batchName || '',
        batchCategory: isVirt ? (draftData.batchCategory || 'รวมทุกวิชา') : (draftData.batchCategory || ''),
        sourceSummary: isVirt ? (draftData.sourceSummary || '') : '',
        isVirtual: isVirt,
        isFlagship: Boolean(draftData.isFlagship || String(targetBatchId).startsWith('FLAGSHIP-')),
        flagshipId: draftData.flagshipId || null,
        majorKey: draftData.majorKey || null,
        timeLimitSeconds: Number(draftData.timeLimitSeconds || 0),
        marked: Array.isArray(draftData.marked) ? draftData.marked : [],
        questionIds: qIds,
        totalQuestions: Number(draftData.totalQuestions || (qIds ? qIds.length : 0)),
        answers: draftData.answers || {},
        seconds: Number(draftData.seconds || 0),
        currentIndex: Number(draftData.currentIndex || 0),
        revealed: draftData.revealed || {},
        lastUpdated: draftData.lastUpdated || new Date().toISOString()
      };
      const insRes = await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: isUuidStr(userId) ? userId : null,
          batch_id: isVirt ? null : targetBatchId,
          questions_scanned: 0,
          status: 'EXAM_DRAFT:' + JSON.stringify(payload)
        })
      });
      if (!insRes.ok) {
        const errTxt = await insRes.text();
        return res.status(500).json({ success: false, error: errTxt });
      }
      return res.status(200).json({ success: true, batchId: targetBatchId });
    }

    if (flag === 'clear_exam_draft') {
      const { userId } = body;
      if (!userId || !batchId) {
        return res.status(200).json({ success: true, deletedCount: 0 });
      }
      const deletedCount = await deleteMatchingCloudDrafts(userId, batchId);
      return res.status(200).json({ success: true, batchId, deletedCount });
    }

    // -------------------------------------------------------------
    // For other operations, batchId is required
    // -------------------------------------------------------------
    if (!batchId) return res.status(400).json({ error: 'Missing batchId' });

    let bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=id,batch_name,batch_category,total_questions,batch_meta&limit=1`, { headers });
    let useBatchMeta = bRes.ok;
    if (!useBatchMeta) {
      bRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}&select=*&limit=1`, { headers });
    }
    const bData = await bRes.json();
    if (!bData || bData.length === 0) return res.status(404).json({ error: 'Batch not found' });
    const batch = bData[0];

    const sourceFiles = !useBatchMeta && Array.isArray(batch.source_files) ? [...batch.source_files] : [];
    const metaIdx = !useBatchMeta ? sourceFiles.findIndex(f => f && f._meta) : -1;
    const currentMeta = useBatchMeta
      ? ((batch.batch_meta && typeof batch.batch_meta === 'object') ? batch.batch_meta : {})
      : (metaIdx >= 0 ? sourceFiles[metaIdx] : { _meta: true });

    const buildMetaPatch = (nextMeta) => {
      if (useBatchMeta) {
        const { _meta, ...clean } = nextMeta;
        return { batch_meta: clean, updated_at: new Date().toISOString() };
      }
      if (metaIdx >= 0) sourceFiles[metaIdx] = nextMeta;
      else sourceFiles.push(nextMeta);
      return { source_files: sourceFiles, updated_at: new Date().toISOString() };
    };

    // -------------------------------------------------------------
    // Branch 4: Report question issue (Learner Action)
    // -------------------------------------------------------------
    if (flag === 'report_question') {
      const currentFlagCount = (Number(currentMeta.flag_count) || 0) + 1;
      const willAutoHide = currentFlagCount >= 10;

      const updatedMeta = {
        ...currentMeta,
        flag_count: currentFlagCount,
        _meta: true
      };
      if (willAutoHide) {
        updatedMeta.is_hidden = true;
        updatedMeta.auto_hidden = true;
      }

      await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(buildMetaPatch(updatedMeta))
      });

      // Insert record to scan_ledger
      const repName = reporterProfile?.nickname || reporterProfile?.name || 'ผู้เรียน';
      const flagData = {
        batch_id: batchId,
        batch_name: batch.batch_name,
        question_index: questionIndex !== undefined ? Number(questionIndex) : 0,
        question_id: questionId || null,
        question_text: String(questionText || '').slice(0, 300),
        issue_type: issueType || 'ANSWER_WRONG',
        user_note: String(userNote || '').slice(0, 500),
        reporter_name: repName,
        reporter_avatar: reporterProfile?.avatar || '',
        created_at: new Date().toISOString()
      };

      const isUuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      const validUserId = isUuid(reporterProfile?.uuid) ? reporterProfile.uuid : null;

      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: validUserId,
          batch_id: batchId,
          questions_scanned: (Number(questionIndex) || 0) + 1,
          status: 'FLAG_QUESTION:' + JSON.stringify(flagData)
        })
      });

      // If Auto-Hidden (> 10), log into Audit Trail
      if (willAutoHide && !currentMeta.auto_hidden) {
        try {
          await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              user_id: null,
              batch_id: batchId,
              questions_scanned: batch.total_questions || 0,
              status: 'LOG: ' + JSON.stringify({
                action: 'AUTO_HIDE_BATCH',
                user_name: 'ระบบความปลอดภัย QuizSilo',
                user_avatar: '',
                user_role: 'system',
                batch_name: batch.batch_name,
                batch_category: batch.batch_category,
                question_count: batch.total_questions || 0,
                details: `ซ่อนชุดข้อสอบนี้จากคลังสาธารณะอัตโนมัติ เนื่องจากมีผู้ใช้รายงานข้อผิดพลาดสะสมครบ ${currentFlagCount} ครั้ง`,
                timestamp: new Date().toISOString()
              })
            })
          });
        } catch (e) {}
      }

      return res.status(200).json({
        success: true,
        batchId,
        flagCount: currentFlagCount,
        isAutoHidden: willAutoHide
      });
    }

    // -------------------------------------------------------------
    // Branch 5: Submit Star Rating
    // -------------------------------------------------------------
    if (flag === 'rate' || rating !== undefined) {
      const starVal = parseInt(rating, 10);
      if (isNaN(starVal) || starVal < 1 || starVal > 5) {
        return res.status(400).json({ error: 'Invalid rating (1-5 required)' });
      }

      const rKey = String(userIdentifier || 'anonymous').trim();
      const ratings = Object.assign({}, currentMeta.ratings || {});
      ratings[rKey] = starVal;

      const ratingKeys = Object.keys(ratings);
      const ratingCount = ratingKeys.length;
      const ratingSum = ratingKeys.reduce((sum, k) => sum + (Number(ratings[k]) || 0), 0);
      const ratingAvg = ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(1)) : 0;

      const updatedMeta = {
        ...currentMeta,
        _meta: true,
        ratings,
        rating_count: ratingCount,
        rating_avg: ratingAvg
      };

      const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(buildMetaPatch(updatedMeta))
      });

      if (!updateRes.ok) throw new Error(await updateRes.text());

      return res.status(200).json({
        success: true,
        batchId,
        rating_avg: ratingAvg,
        rating_count: ratingCount,
        user_rating: starVal
      });
    }

    // -------------------------------------------------------------
    // Branch 6: Toggle Batch Visibility or Pin
    // -------------------------------------------------------------
    if (!flag) return res.status(400).json({ error: 'Missing flag or rating' });

    const updatedMeta = { ...currentMeta, [flag]: Boolean(value), _meta: true };
    if (flag === 'is_hidden' && !value) {
      updatedMeta.auto_hidden = false;
    }

    const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/batches?id=eq.${encodeURIComponent(batchId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(buildMetaPatch(updatedMeta))
    });

    if (!updateRes.ok) throw new Error(await updateRes.text());

    // Audit Log for Flag change
    try {
      const uName = adminProfile?.nickname || adminProfile?.name || 'ผู้ดูแลระบบ';
      const uAvatar = adminProfile?.avatar || '';
      const uRole = adminProfile?.role || 'admin';

      let actionName = 'UPDATE_BATCH';
      let actionDetails = '';
      if (flag === 'is_hidden') {
        actionName = value ? 'HIDE_BATCH' : 'SHOW_BATCH';
        actionDetails = value ? 'ซ่อนชุดข้อสอบจากคลังสาธารณะ' : 'เปิดแสดงชุดข้อสอบในคลังสาธารณะ';
      } else if (flag === 'is_featured') {
        actionName = value ? 'PIN_BATCH' : 'UNPIN_BATCH';
        actionDetails = value ? 'ปักหมุดเป็นชุดข้อสอบเด่น (แนะนำ)' : 'ยกเลิกการปักหมุดข้อสอบเด่น';
      }

      await fetch(`${SUPABASE_URL}/rest/v1/scan_ledger`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: adminProfile?.uuid || null,
          batch_id: batchId,
          questions_scanned: batch.total_questions || 0,
          status: 'LOG: ' + JSON.stringify({
            action: actionName,
            user_name: uName,
            user_avatar: uAvatar,
            user_role: uRole,
            batch_name: batch.batch_name,
            batch_category: batch.batch_category,
            question_count: batch.total_questions || 0,
            details: actionDetails,
            timestamp: new Date().toISOString()
          })
        })
      });
    } catch (le) {}

    return res.status(200).json({
      success: true,
      batchId,
      flag,
      value: Boolean(value),
      is_hidden: Boolean(updatedMeta.is_hidden),
      is_featured: Boolean(updatedMeta.is_featured)
    });
  } catch (err) {
    console.error('batch-flag error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};
