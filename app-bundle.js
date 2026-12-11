  let allBatches = [];
  let currentAttemptsData = [];
  let selectedFiles = [];
  let currentExamBatch = null;
  let currentQuestions = [];
  let currentQuestionIndex = 0;
  let userAnswers = {};
  let revealedQuestions = {};
  let markedQuestions = new Set();
  let isExamSubmitted = false;
  let isLargeFont = false;
  let isInstantRevealMode = localStorage.getItem('quizsilo_instant_reveal') === 'true';
  let isAutoNextMode = localStorage.getItem('quizsilo_auto_next') === 'true';
  let isExamDarkMode = localStorage.getItem('quizsilo_exam_dark_mode') === 'true';
  let autoNextTimer = null;
  let queuePollTimer = null;
  let examTimerInterval = null;
  let examSecondsElapsed = 0;
  let isReviewMode = false;
  let previousCompletedBatchIds = new Set();
  let isInitialQueueLoad = true;

  // ==========================================
  // Unified High-Contrast 6-Category Palette (Single Source of Truth)
  // ลำดับ [0..5] ตรงกับ SIX_CATS ใน admin-stats.js และ supabase_adapter.js
  // ==========================================
  const QUIZSILO_CANONICAL_CAT_META = [
    {
      key: 'ความสามารถในการคิดวิเคราะห์',
      short: 'คิดวิเคราะห์',
      color: '#f59e0b',
      bar: 'bg-amber-500',
      iconBg: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white',
      border: 'hover:border-amber-400'
    },
    {
      key: 'ทักษะภาษาอังกฤษ',
      short: 'ภาษาอังกฤษ',
      color: '#06b6d4',
      bar: 'bg-cyan-500',
      iconBg: 'bg-cyan-50 text-cyan-600 group-hover:bg-cyan-500 group-hover:text-white',
      border: 'hover:border-cyan-400'
    },
    {
      key: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
      short: 'ข้าราชการที่ดี',
      color: '#dc2626',
      bar: 'bg-red-600',
      iconBg: 'bg-red-50 text-red-600 group-hover:bg-red-600 group-hover:text-white',
      border: 'hover:border-red-400'
    },
    {
      key: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
      short: 'การสอน',
      color: '#1e40af',
      bar: 'bg-blue-800',
      iconBg: 'bg-blue-50 text-blue-800 group-hover:bg-blue-800 group-hover:text-white',
      border: 'hover:border-blue-400'
    },
    {
      key: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
      short: 'วิชาเอก',
      color: '#16a34a',
      bar: 'bg-green-600',
      iconBg: 'bg-green-50 text-green-600 group-hover:bg-green-600 group-hover:text-white',
      border: 'hover:border-green-400'
    },
    {
      key: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา',
      short: 'กฎหมายฯ',
      color: '#9333ea',
      bar: 'bg-purple-600',
      iconBg: 'bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white',
      border: 'hover:border-purple-400'
    }
  ];

  const QUIZSILO_CAT_THEME_MAP = (() => {
    const map = {};
    QUIZSILO_CANONICAL_CAT_META.forEach(c => {
      map[c.key] = { color: c.color, bar: c.bar, iconBg: c.iconBg, border: c.border };
    });
    map['ข้อสอบรวมหลายหมวด'] = {
      color: '#64748b',
      bar: 'bg-slate-500',
      iconBg: 'bg-slate-100 text-slate-600 group-hover:bg-slate-600 group-hover:text-white',
      border: 'hover:border-slate-400'
    };
    return map;
  })();

  function getQuizSiloCatColorHex(name) {
    return (QUIZSILO_CAT_THEME_MAP[name] && QUIZSILO_CAT_THEME_MAP[name].color) || '#64748b';
  }

  function getQuizSiloCatBarClass(name) {
    return (QUIZSILO_CAT_THEME_MAP[name] && QUIZSILO_CAT_THEME_MAP[name].bar) || 'bg-slate-500';
  }
  function getSubmittedBatchIds() {
    try {
      const raw = sessionStorage.getItem('quizsilo_submitted_batches');
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch (e) {
      return new Set();
    }
  }
  let mySubmittedBatchIds = getSubmittedBatchIds();
  function markBatchSubmitted(batchId) {
    if (!batchId) return;
    mySubmittedBatchIds.add(batchId);
    try {
      sessionStorage.setItem('quizsilo_submitted_batches', JSON.stringify(Array.from(mySubmittedBatchIds)));
    } catch (e) {}
  }
  let previewZoomLevel = 1.0;

  // ==========================================
  // Modern Auth & Profile State (Supabase / Google)
  // ==========================================
  const DEFAULT_GUEST_PROFILE = {
    uuid: 'guest',
    key: 'guest',
    name: 'ผู้เยี่ยมชม',
    avatar: '👤',
    avatarUrl: null,
    role: 'guest',
    isGuest: true
  };
  let currentUserProfile = { ...DEFAULT_GUEST_PROFILE };
  window.currentUserProfile = currentUserProfile;
  let currentDashScope = 'personal';

  function openAuthModal(defaultTab = 'signup') {
    const modal = document.getElementById('modal-auth-dialog');
    if (modal) {
      modal.classList.remove('hidden');
      switchAuthTab(defaultTab);
      if (window.lucide) lucide.createIcons();
    }
  }

  function closeAuthModal() {
    const modal = document.getElementById('modal-auth-dialog');
    if (modal) modal.classList.add('hidden');
  }

  function switchAuthTab(tab) {
    const signupBtn = document.getElementById('auth-tab-signup-btn');
    const signinBtn = document.getElementById('auth-tab-signin-btn');
    const signupForm = document.getElementById('auth-form-signup');
    const signinForm = document.getElementById('auth-form-signin');
    const modalTitle = document.getElementById('auth-modal-title');
    const modalSubtitle = document.getElementById('auth-modal-subtitle');

    if (tab === 'signin') {
      if (signupBtn) {
        signupBtn.className = 'flex-1 py-1.5 sm:py-2 text-xs sm:text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-slate-800 cursor-pointer';
      }
      if (signinBtn) {
        signinBtn.className = 'flex-1 py-1.5 sm:py-2 text-xs sm:text-sm font-bold rounded-lg transition-all text-brand-700 bg-white shadow-xs cursor-pointer';
      }
      if (signupForm) signupForm.classList.add('hidden');
      if (signinForm) signinForm.classList.remove('hidden');
      if (modalTitle) modalTitle.textContent = 'เข้าสู่ระบบ QuizSilo';
      if (modalSubtitle) modalSubtitle.textContent = 'ยินดีต้อนรับกลับมา! เข้าสู่ระบบเพื่อฝึกทำข้อสอบต่อ';
    } else {
      if (signupBtn) {
        signupBtn.className = 'flex-1 py-1.5 sm:py-2 text-xs sm:text-sm font-bold rounded-lg transition-all text-brand-700 bg-white shadow-xs cursor-pointer';
      }
      if (signinBtn) {
        signinBtn.className = 'flex-1 py-1.5 sm:py-2 text-xs sm:text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-slate-800 cursor-pointer';
      }
      if (signupForm) signupForm.classList.remove('hidden');
      if (signinForm) signinForm.classList.add('hidden');
      if (modalTitle) modalTitle.textContent = 'สมัครสมาชิก QuizSilo';
      if (modalSubtitle) modalSubtitle.textContent = 'สร้างบัญชีฟรีใน 10 วินาที เพื่อบันทึกประวัติและคะแนน';
    }
    if (window.lucide) lucide.createIcons();
  }

  function togglePasswordVisibility(inputId, btnEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    if (btnEl) {
      btnEl.innerHTML = isPassword 
        ? '<i data-lucide="eye-off" class="w-4 h-4 text-slate-600"></i>' 
        : '<i data-lucide="eye" class="w-4 h-4 text-slate-400"></i>';
      if (window.lucide) lucide.createIcons();
    }
  }

  async function handleAuthSubmit(e, mode) {
    if (e && e.preventDefault) e.preventDefault();
    if (mode === 'signup') {
      const nameInput = document.getElementById('auth-signup-name');
      const emailInput = document.getElementById('auth-signup-email');
      const passInput = document.getElementById('auth-signup-password');
      const submitBtn = document.getElementById('btn-auth-signup-submit');
      const submitText = document.getElementById('btn-auth-signup-text');

      const name = nameInput ? nameInput.value.trim() : '';
      const email = emailInput ? emailInput.value.trim() : '';
      const pass = passInput ? passInput.value.trim() : '';

      if (!name || !email || !pass) {
        Swal.fire({ icon: 'warning', title: 'ข้อมูลไม่ครบถ้วน', text: 'กรุณากรอกชื่อ อีเมล และรหัสผ่าน', confirmButtonColor: '#4f46e5' });
        return;
      }
      if (pass.length < 6) {
        Swal.fire({ icon: 'warning', title: 'รหัสผ่านสั้นเกินไป', text: 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร', confirmButtonColor: '#4f46e5' });
        return;
      }

      const origText = submitText ? submitText.textContent : 'สมัครและเริ่มใช้งานทันที';
      if (submitBtn) submitBtn.disabled = true;
      if (submitText) submitText.textContent = 'กำลังสร้างบัญชี...';

      try {
        const res = await window.signUpWithEmail(email, pass, name);
        closeAuthModal();
        if (res?.session) {
          showToast('success', `ยินดีต้อนรับ ${name}! สมัครสมาชิกสำเร็จ`, 3500);
        } else {
          Swal.fire({
            icon: 'success',
            title: 'สร้างบัญชีสำเร็จ',
            text: 'ยินดีต้อนรับสู่ QuizSilo! บัญชีของคุณพร้อมใช้งานแล้ว',
            confirmButtonColor: '#4f46e5'
          });
        }
      } catch (err) {
        let msg = err?.message || String(err);
        if (msg.includes('already registered') || msg.includes('User already registered')) {
          msg = 'อีเมลนี้ถูกใช้งานแล้ว กรุณาสลับไปที่แท็บ "เข้าสู่ระบบ"';
        }
        Swal.fire({ icon: 'error', title: 'สมัครสมาชิกไม่สำเร็จ', text: msg, confirmButtonColor: '#4f46e5' });
      } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = origText;
      }
    } else if (mode === 'signin') {
      const emailInput = document.getElementById('auth-signin-email');
      const passInput = document.getElementById('auth-signin-password');
      const submitBtn = document.getElementById('btn-auth-signin-submit');
      const submitText = document.getElementById('btn-auth-signin-text');

      const email = emailInput ? emailInput.value.trim() : '';
      const pass = passInput ? passInput.value.trim() : '';

      if (!email || !pass) {
        Swal.fire({ icon: 'warning', title: 'ข้อมูลไม่ครบถ้วน', text: 'กรุณากรอกอีเมลและรหัสผ่าน', confirmButtonColor: '#4f46e5' });
        return;
      }

      const origText = submitText ? submitText.textContent : 'เข้าสู่ระบบ';
      if (submitBtn) submitBtn.disabled = true;
      if (submitText) submitText.textContent = 'กำลังเข้าสู่ระบบ...';

      try {
        await window.signInWithEmail(email, pass);
        closeAuthModal();
        showToast('success', 'เข้าสู่ระบบเรียบร้อยแล้ว', 3000);
      } catch (err) {
        let msg = err?.message || String(err);
        if (msg.includes('Invalid login credentials')) {
          msg = 'อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
        }
        Swal.fire({ icon: 'error', title: 'เข้าสู่ระบบไม่สำเร็จ', text: msg, confirmButtonColor: '#4f46e5' });
      } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = origText;
      }
    }
  }

  // Profile-Scoped Client Draft State Helpers (Local Cache + Cloud Cross-Device Sync)
  const _draftCloudTimers = {};
  let _lastCloudDraftSyncAt = 0;

  function isCloudSyncEligibleUser() {
    return Boolean(currentUserProfile && currentUserProfile.uuid);
  }

  function getProfileDraft(batchId) {
    if (!currentUserProfile || !currentUserProfile.uuid || !batchId) return null;
    try {
      const raw = localStorage.getItem('qs_session_' + currentUserProfile.uuid + '_' + batchId);
      return raw ? JSON.parse(raw) : null;
    } catch(e) { return null; }
  }

  const _draftGeneration = {};

  function pushDraftToCloud(userId, batchId, draftObj) {
    if (!userId || !batchId || !draftObj) return;
    if (typeof google === 'undefined' || !google.script || !google.script.run) return;
    const genAtStart = _draftGeneration[batchId] || 0;
    try {
      google.script.run
        .withSuccessHandler(res => {
          if ((_draftGeneration[batchId] || 0) !== genAtStart) {
            // Draft was cleared/submitted while this save was in-flight; clean up cloud copy
            try { google.script.run.clearCloudExamDraft(userId, batchId); } catch(e) {}
            return;
          }
          if (res && res.success && currentUserProfile && currentUserProfile.uuid === userId) {
            try {
              const key = 'qs_session_' + userId + '_' + batchId;
              const raw = localStorage.getItem(key);
              if (raw) {
                const cur = JSON.parse(raw);
                cur._cloudSynced = true;
                localStorage.setItem(key, JSON.stringify(cur));
              }
            } catch(e) {}
          }
        })
        .saveCloudExamDraft(userId, batchId, draftObj);
    } catch(e) {}
  }

  function saveProfileDraft(batchId, stateObj, syncImmediate = false) {
    if (!currentUserProfile || !currentUserProfile.uuid || !batchId) return;
    const userId = currentUserProfile.uuid;
    const enriched = Object.assign({}, stateObj, {
      batchId: batchId,
      lastUpdated: new Date().toISOString()
    });
    try {
      localStorage.setItem('qs_session_' + userId + '_' + batchId, JSON.stringify(enriched));
    } catch(e) {}

    if (!isCloudSyncEligibleUser()) return;
    if (_draftCloudTimers[batchId]) {
      clearTimeout(_draftCloudTimers[batchId]);
      delete _draftCloudTimers[batchId];
    }
    if (syncImmediate) {
      pushDraftToCloud(userId, batchId, enriched);
    } else {
      _draftCloudTimers[batchId] = setTimeout(() => {
        delete _draftCloudTimers[batchId];
        pushDraftToCloud(userId, batchId, enriched);
      }, 2500);
    }
  }

  const _recentlyClearedDrafts = {};

  function clearProfileDraft(batchId) {
    if (!currentUserProfile || !currentUserProfile.uuid || !batchId) return;
    const userId = currentUserProfile.uuid;
    _draftGeneration[batchId] = (_draftGeneration[batchId] || 0) + 1;
    _recentlyClearedDrafts[batchId] = Date.now();
    localStorage.removeItem('qs_session_' + userId + '_' + batchId);
    if (_draftCloudTimers[batchId]) {
      clearTimeout(_draftCloudTimers[batchId]);
      delete _draftCloudTimers[batchId];
    }
    if (isCloudSyncEligibleUser() && typeof google !== 'undefined' && google.script && google.script.run) {
      try {
        google.script.run
          .withSuccessHandler(() => {
            if (typeof renderInProgressExams === 'function') renderInProgressExams();
          })
          .clearCloudExamDraft(userId, batchId);
      } catch(e) {}
    }
  }

  function syncCloudDraftsToLocal(force = false) {
    if (!isCloudSyncEligibleUser()) return;
    const now = Date.now();
    if (!force && (now - _lastCloudDraftSyncAt) < 10000) return;
    _lastCloudDraftSyncAt = now;
    const userId = currentUserProfile.uuid;
    if (typeof google === 'undefined' || !google.script || !google.script.run) return;

    google.script.run
      .withSuccessHandler(res => {
        if (!res || !res.success || !Array.isArray(res.drafts)) return;
        if (!currentUserProfile || currentUserProfile.uuid !== userId) return;

        const prefix = 'qs_session_' + userId + '_';
        const cloudMap = new Map();
        let changed = false;

        res.drafts.forEach(cd => {
          if (!cd || !cd.batchId) return;
          if (_recentlyClearedDrafts[cd.batchId] && (Date.now() - _recentlyClearedDrafts[cd.batchId]) < 20000) {
            return;
          }
          // Skip stale cloud drafts that are older than a recorded submission for the same batch
          const cloudDraftTs = cd.lastUpdated ? new Date(cd.lastUpdated).getTime() : 0;
          if (cloudDraftTs && typeof currentAttemptsData !== 'undefined' && Array.isArray(currentAttemptsData)) {
            const newerAttempt = currentAttemptsData.find(a =>
              a && a.batchId === cd.batchId && a.rawCreatedAt && (new Date(a.rawCreatedAt).getTime() >= cloudDraftTs - 2000)
            );
            if (newerAttempt) {
              try { google.script.run.clearCloudExamDraft(userId, cd.batchId); } catch(e) {}
              return;
            }
          }
          cloudMap.set(cd.batchId, cd);
          const key = prefix + cd.batchId;
          let localObj = null;
          try {
            const raw = localStorage.getItem(key);
            if (raw) localObj = JSON.parse(raw);
          } catch(e) {}

          const cloudTs = cd.lastUpdated ? new Date(cd.lastUpdated).getTime() : 0;
          const localTs = localObj && localObj.lastUpdated ? new Date(localObj.lastUpdated).getTime() : 0;

          if (!localObj || cloudTs > localTs) {
            try {
              localStorage.setItem(key, JSON.stringify(Object.assign({}, cd, { _cloudSynced: true })));
              changed = true;
            } catch(e) {}
          }
        });

        // Remove local drafts that were previously cloud-synced but cleared/submitted on another device
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(prefix)) {
            const bId = k.slice(prefix.length);
            if (!cloudMap.has(bId)) {
              try {
                const localObj = JSON.parse(localStorage.getItem(k) || '{}');
                if (localObj && localObj._cloudSynced) {
                  keysToRemove.push(k);
                }
              } catch(e) {}
            }
          }
        }
        keysToRemove.forEach(k => {
          localStorage.removeItem(k);
          changed = true;
        });

        if (changed) {
          if (typeof renderInProgressExams === 'function') renderInProgressExams();
          if (typeof renderBatches === 'function' && Array.isArray(allBatches) && allBatches.length > 0) {
            filterBatches();
            renderMyBatches();
          }
        }
      })
      .getCloudExamDrafts(userId);
  }

  function discardExamDraft(batchId) {
    Swal.fire({
      title: 'ล้างการทำข้อสอบค้างไว้?',
      text: 'คุณต้องการล้างคำตอบที่บันทึกไว้ในชุดนี้ และเริ่มทำใหม่ตั้งแต่ข้อแรกหรือไม่?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ล้างและเริ่มใหม่',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#e11d48'
    }).then(res => {
      if (res.isConfirmed) {
        clearProfileDraft(batchId);
        showToast('info', 'ล้างคำตอบเรียบร้อยแล้ว');
        renderInProgressExams();
      }
    });
  }

  function isOwner(batch) {
    if (!batch || !currentUserProfile) return false;
    if (currentUserProfile.role === 'admin') return true;
    if (currentUserProfile.isGuest) {
      try {
        const guestBatches = JSON.parse(localStorage.getItem('quizsilo_guest_batch_ids') || '[]');
        const bId = batch.batchId || batch.id;
        return guestBatches.includes(bId);
      } catch (e) {
        return false;
      }
    }
    const bUid = batch.userId || batch.user_id;
    if (bUid && currentUserProfile.uuid && String(bUid).trim() === String(currentUserProfile.uuid).trim()) return true;
    return false;
  }

  function checkBatchAllVerified(b) {
    if (!b) return false;
    if (b.isCustomQuiz) return true;
    if (!b.verifiedSummary) return false;
    const parts = String(b.verifiedSummary).split('/');
    if (parts.length === 2) {
      const v = parseInt(parts[0], 10);
      const t = parseInt(parts[1], 10);
      return t > 0 && v >= t;
    }
    return false;
  }

  function toggleProfileDropdown(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('profile-dropdown-menu');
    if (menu) menu.classList.toggle('hidden');
  }

  function closeProfileDropdown() {
    const menu = document.getElementById('profile-dropdown-menu');
    if (menu) menu.classList.add('hidden');
  }

  window.addEventListener('click', (e) => {
    const container = document.getElementById('navbar-auth-container');
    if (container && !container.contains(e.target)) {
      closeProfileDropdown();
    }
  });

  function updateNavbarProfile() {
    if (currentUserProfile && !currentUserProfile._isSimulated && currentUserProfile.role === 'admin') {
      if (typeof captureRealAdminSnapshot === 'function') captureRealAdminSnapshot(currentUserProfile);
      if (typeof getAdminViewAsMode === 'function' && typeof applyAdminViewAsOverlay === 'function') {
        const savedSimMode = getAdminViewAsMode();
        if (savedSimMode && savedSimMode !== 'real') {
          applyAdminViewAsOverlay(savedSimMode);
        }
      }
    }

    const btnLogin = document.getElementById('nav-btn-login');
    const userWrap = document.getElementById('nav-user-pill-wrap');
    const heroSub = document.getElementById('hero-welcome-sub');
    const heroCta = document.getElementById('hero-auth-cta');

    if (!currentUserProfile || currentUserProfile.isGuest) {
      if (btnLogin) btnLogin.classList.remove('hidden');
      if (userWrap) userWrap.classList.add('hidden');
      const navPricingBtnGuest = document.getElementById('btn-nav-pricing');
      if (navPricingBtnGuest) navPricingBtnGuest.classList.remove('hidden');
      if (heroSub) heroSub.textContent = 'ทดลองฝึกทำข้อสอบได้ทันที หรือเข้าสู่ระบบด้วย Google เพื่อบันทึกสถิติ ประวัติการฝึกซ้อม และวิเคราะห์จุดอ่อนเฉพาะบุคคล';
      if (heroCta) heroCta.classList.remove('hidden');
    } else {
      if (btnLogin) btnLogin.classList.add('hidden');
      if (userWrap) userWrap.classList.remove('hidden');

      const name = currentUserProfile.name || 'ผู้เตรียมสอบ';
      const navName = document.getElementById('nav-user-name');
      const navAvatarImg = document.getElementById('nav-user-avatar-img');
      const navAvatarFallback = document.getElementById('nav-user-avatar-fallback');
      const dropName = document.getElementById('dropdown-user-name');
      const dropEmail = document.getElementById('dropdown-user-email');
      const dropRole = document.getElementById('dropdown-user-role');
      const dropAvatarImg = document.getElementById('dropdown-user-avatar-img');
      const dropAvatarFallback = document.getElementById('dropdown-user-avatar-fallback');

      if (navName) navName.textContent = name;
      if (dropName) dropName.textContent = name;
      if (dropEmail) dropEmail.textContent = currentUserProfile.email || '';
      if (dropRole) {
        if (currentUserProfile.role === 'admin') {
          dropRole.textContent = '👑 Super Admin (Unlimited)';
          dropRole.className = 'text-[9px] text-amber-600 font-extrabold uppercase tracking-wider mt-0.5';
        } else if (currentUserProfile.role === 'assistant_admin') {
          dropRole.textContent = '⭐ ผู้ช่วย Admin (Unlimited)';
          dropRole.className = 'text-[9px] text-indigo-600 font-extrabold uppercase tracking-wider mt-0.5';
        } else if (currentUserProfile.isGuest) {
          dropRole.textContent = '👤 ผู้เยี่ยมชม (โควต้า 0 ไฟล์ / ทดลองทำข้อสอบฟรี)';
          dropRole.className = 'text-[9px] text-slate-500 font-extrabold uppercase tracking-wider mt-0.5';
        } else if (currentUserProfile.subscription && currentUserProfile.subscription.isPaidActive) {
          const tierInfo = typeof getUserTierInfo === 'function' ? getUserTierInfo(currentUserProfile) : null;
          dropRole.textContent = tierInfo ? tierInfo.badgeText : '👑 สมาชิก PRO';
          dropRole.className = tierInfo && tierInfo.isTutor
            ? 'text-[9px] text-indigo-600 font-extrabold uppercase tracking-wider mt-0.5'
            : 'text-[9px] text-amber-600 font-extrabold uppercase tracking-wider mt-0.5';
        } else if (currentUserProfile.tutorAccessMode === 'basic') {
          dropRole.textContent = '🎒 นักเรียน Tutor Basic (50 ข้อ/วัน • เห็นชุดติวเตอร์)';
          dropRole.className = 'text-[9px] text-sky-600 font-extrabold uppercase tracking-wider mt-0.5';
        } else {
          dropRole.textContent = '🎓 สมาชิกฟรี (50 ข้อ/วัน • PDF 2 ไฟล์ / 100 ข้อ)';
          dropRole.className = 'text-[9px] text-brand-600 font-extrabold uppercase tracking-wider mt-0.5';
        }
      }

      // ซ่อนปุ่มแพ็กเกจบน Navbar สำหรับสมาชิกที่ซื้อแพ็กแล้ว, Admin และผู้ช่วย Admin (ยังเข้าผ่าน Sidebar ☰ ได้เสมอ)
      const navPricingBtn = document.getElementById('btn-nav-pricing');
      if (navPricingBtn) {
        const shouldHideNavPricing = Boolean(
          currentUserProfile.role === 'admin' ||
          currentUserProfile.role === 'assistant_admin' ||
          (currentUserProfile.subscription && currentUserProfile.subscription.isPaidActive)
        );
        navPricingBtn.classList.toggle('hidden', shouldHideNavPricing);
      }

      const effectiveAvatar = currentUserProfile.avatarUrl || ((currentUserProfile.avatar && currentUserProfile.avatar.startsWith('http')) ? currentUserProfile.avatar : null);
      if (effectiveAvatar) {
        if (navAvatarImg) {
          navAvatarImg.src = effectiveAvatar;
          navAvatarImg.classList.remove('hidden');
        }
        if (navAvatarFallback) navAvatarFallback.classList.add('hidden');
        if (dropAvatarImg) {
          dropAvatarImg.src = effectiveAvatar;
          dropAvatarImg.classList.remove('hidden');
        }
        if (dropAvatarFallback) dropAvatarFallback.classList.add('hidden');
      } else {
        if (navAvatarImg) navAvatarImg.classList.add('hidden');
        if (navAvatarFallback) navAvatarFallback.classList.remove('hidden');
        if (dropAvatarImg) dropAvatarImg.classList.add('hidden');
        if (dropAvatarFallback) dropAvatarFallback.classList.remove('hidden');
      }

      if (heroSub) heroSub.textContent = `ยินดีต้อนรับคุณ ${name}! พร้อมลุยฝึกทำข้อสอบต่อจากเมื่อวานเลยครับ`;
      if (heroCta) heroCta.classList.add('hidden');
    }

    if (typeof flushPendingGuestAttemptSync === 'function' && currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid && !window._isAuthSyncing) {
      flushPendingGuestAttemptSync();
    }

    const tabAdmin = document.getElementById('tab-admin');
    if (tabAdmin) {
      if (currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin')) {
        tabAdmin.classList.remove('hidden');
      } else {
        tabAdmin.classList.add('hidden');
      }
    }

    const isSuperAdmin = Boolean(currentUserProfile && currentUserProfile.role === 'admin');
    const libViewSwitcher = document.getElementById('lib-view-switcher');
    if (libViewSwitcher) libViewSwitcher.classList.toggle('hidden', !isSuperAdmin);
    if (!isSuperAdmin && typeof libraryViewMode !== 'undefined' && libraryViewMode !== 'pool') {
      libraryViewMode = 'pool';
      if (typeof activePublicFolder !== 'undefined') activePublicFolder = null;
      const libPage = document.getElementById('page-library');
      if (libPage && !libPage.classList.contains('hidden') && typeof filterBatches === 'function') {
        filterBatches();
      }
    }

    updateUserTierAndQuotaUI();
    if (typeof syncAdminViewAsUI === 'function') syncAdminViewAsUI();

    if (window.lucide) lucide.createIcons();
  }

  function showAuthSyncLoading(show, message) {
    const overlay = document.getElementById('auth-sync-loading-overlay');
    const textEl = document.getElementById('auth-sync-loading-text');
    const skeleton = document.getElementById('dash-auth-loading-skeleton');
    const welcomeCard = document.getElementById('dash-welcome-card');
    if (typeof flushPendingGuestAttemptSync === 'function' && currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid && !window._isAuthSyncing) {
      flushPendingGuestAttemptSync();
    }

    const tabAdmin = document.getElementById('tab-admin');

    if (show) {
      if (overlay) {
        overlay.classList.remove('hidden');
        if (textEl && message) textEl.textContent = message;
      }
      if (skeleton) skeleton.classList.remove('hidden');
      if (welcomeCard) welcomeCard.classList.add('hidden');
      if (tabAdmin) tabAdmin.classList.add('hidden');
    } else {
      if (overlay) overlay.classList.add('hidden');
      if (skeleton) skeleton.classList.add('hidden');
      if (welcomeCard) welcomeCard.classList.remove('hidden');
    }
  }

  function initProfileSession() {
    // 1. Check if OAuth redirection or account switching is in-flight
    const hasAuthHash = window.location.hash.includes('access_token=') || window.location.hash.includes('refresh_token=');
    const isSwitching = localStorage.getItem('quizsilo_auth_switching') === 'true';

    if (hasAuthHash || isSwitching) {
      window._isAuthSyncing = true;
      try {
        localStorage.removeItem('quizsilo_active_profile');
      } catch (e) {}
      showAuthSyncLoading(true, 'กำลังสลับบัญชีและตรวจสอบสิทธิ์... กรุณารอสักครู่');
      currentUserProfile = {
        uuid: null,
        name: 'กำลังตรวจสอบบัญชี...',
        role: 'student',
        isGuest: false,
        isSyncing: true
      };
      updateNavbarProfile();
      return;
    }

    // 2. Identify current cached token in Supabase storage
    let cachedAuthUser = null;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const tokenObj = JSON.parse(raw);
            if (tokenObj?.user?.id) {
              cachedAuthUser = tokenObj.user;
              break;
            }
          }
        }
      }
    } catch (e) {}

    // 3. Inspect cached profile in localStorage
    const saved = localStorage.getItem('quizsilo_active_profile');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Only trust saved profile if it matches current auth token (avoids stale admin flash!)
        if (parsed && !parsed.isGuest && parsed.uuid) {
          if (!cachedAuthUser || parsed.uuid === cachedAuthUser.id) {
            currentUserProfile = parsed;
            updateNavbarProfile();
            return;
          } else {
            // Stale profile from different account: wipe it!
            localStorage.removeItem('quizsilo_active_profile');
          }
        }
      } catch (e) {}
    }

    // 4. Fast-path with cached auth user (default to student, never default to admin)
    if (cachedAuthUser) {
      const optAvatar = cachedAuthUser.user_metadata?.avatar_url || cachedAuthUser.user_metadata?.picture || '👤';
      currentUserProfile = {
        uuid: cachedAuthUser.id,
        name: cachedAuthUser.user_metadata?.full_name || cachedAuthUser.user_metadata?.name || cachedAuthUser.email?.split('@')[0] || 'ผู้ใช้งาน',
        email: cachedAuthUser.email || '',
        avatar: optAvatar,
        avatarUrl: optAvatar.startsWith('http') ? optAvatar : null,
        role: cachedAuthUser.email === 'chanathipauto1@gmail.com' ? 'admin' : 'student',
        scanCredits: 500,
        bonusFiles: 0,
        bonusQuestions: 0,
        resetAt: null,
        isGuest: false,
        is_onboarded: true
      };
      updateNavbarProfile();

      // Check if there is a pending attempt to sync from Guest session!
      if (typeof flushPendingGuestAttemptSync === 'function') {
        flushPendingGuestAttemptSync();
      }

      // Migrate any guest in-progress draft sessions to the logged-in user profile
      const guestUuid = localStorage.getItem('quizsilo_guest_uuid');
      if (guestUuid && guestUuid !== currentUserProfile.uuid) {
        try {
          const guestPrefix = 'qs_session_' + guestUuid + '_';
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(guestPrefix)) {
              const bId = k.replace(guestPrefix, '');
              const val = localStorage.getItem(k);
              const targetKey = 'qs_session_' + currentUserProfile.uuid + '_' + bId;
              if (!localStorage.getItem(targetKey)) {
                localStorage.setItem(targetKey, val);
              }
              localStorage.removeItem(k);
            }
          }
        } catch (e) {
          console.error('Failed to migrate guest drafts:', e);
        }
      }
      return;
    }

    // 5. Fallback to Guest Profile with saved nickname & persistent guest UUID
    let guestUuid = localStorage.getItem('quizsilo_guest_uuid');
    if (!guestUuid) {
      guestUuid = 'guest_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem('quizsilo_guest_uuid', guestUuid);
    }
    const guestName = localStorage.getItem('quizsilo_guest_name') || 'ผู้เยี่ยมชม';
    currentUserProfile = {
      ...DEFAULT_GUEST_PROFILE,
      uuid: guestUuid,
      name: guestName,
      guestNickname: guestName !== 'ผู้เยี่ยมชม' ? guestName : ''
    };
    updateNavbarProfile();

    // Auto-migrate old batches once
    if (!localStorage.getItem('quizsilo_migrated_old_batches_v1')) {
      google.script.run
        .withSuccessHandler(() => {
          localStorage.setItem('quizsilo_migrated_old_batches_v1', 'true');
        })
        .migrateOldBatchesToVerified();
    }
  }

  // Multi-Tier Flag Engine Helper (Omni-Answer Key & 5-Anomaly Validation Engine)
  function getSourceFlagMeta(sourceType) {
    const s = String(sourceType || '').trim();

    // 1. กลุ่มสีแดง: INVALID (รูปแบบไม่ถูกต้อง / ไม่ตรงช้อยส์ / เลขข้อเกิน)
    if (s.includes('[INVALID]') || s.includes('INVALID_CHOICE') || s.includes('เฉลยไม่ตรงช้อยส์') || s.includes('OUT_OF_RANGE') || s.includes('เลขข้อเกิน')) {
      const cleanLabel = s.startsWith('⚠️') ? s : '⚠️ ' + s;
      return {
        type: 'INVALID',
        label: cleanLabel,
        badgeCls: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
        cardBorder: 'border-rose-400 bg-rose-50/40',
        gridCls: 'bg-rose-500 text-white border-rose-600',
        examBadgeCls: 'text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-rose-50 text-rose-700 border border-rose-200',
        isFlag: true,
        tooltip: cleanLabel
      };
    }

    // 2. กลุ่มสีส้ม: AMBIGUOUS, DUPLICATE_KEY, KEY_MISMATCH (ข้อมูลขัดแย้ง / แรเงาหลายช่อง)
    if (s.includes('[AMBIGUOUS]') || s.includes('DUPLICATE_KEY') || s.includes('KEY_MISMATCH') || s.includes('เฉลยขัดแย้ง') || s.includes('AI แนะนำต่างจากไฟล์') || s.includes('AI ท้วงติง')) {
      const cleanLabel = s.startsWith('⚠️') ? s : '⚠️ ' + s;
      return {
        type: 'AMBIGUOUS',
        label: cleanLabel,
        badgeCls: 'bg-amber-100 text-amber-800 border-amber-300 font-bold',
        cardBorder: 'border-amber-400 bg-amber-50/40',
        gridCls: 'bg-amber-500 text-white border-amber-600',
        examBadgeCls: 'text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-amber-500 text-white shadow-xs',
        isFlag: true,
        tooltip: cleanLabel
      };
    }

    // 3. กลุ่มสีส้ม: NO_KEY / MISSING_KEY (ไม่พบเฉลย / AI ช่วยตอบ)
    if (s.includes('[NO_KEY]') || s.includes('MISSING_KEY') || s.includes('ไม่พบเฉลย') || s.includes('ไม่มีเฉลยในเอกสาร') || s.includes('ไม่มีเฉลยในไฟล์') || s.includes('ตาราง/เฉลยไม่ชัดเจน') || s.includes('AI เฉลย') || s.includes('AI ช่วยตอบ')) {
      const cleanLabel = s.startsWith('⚠️') ? s : '⚠️ ' + s;
      return {
        type: 'NO_KEY',
        label: cleanLabel,
        badgeCls: 'bg-amber-100 text-amber-800 border-amber-300 font-bold',
        cardBorder: 'border-amber-400 bg-amber-50/40',
        gridCls: 'bg-amber-500 text-white border-amber-600',
        examBadgeCls: 'text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-amber-50 text-amber-800 border border-amber-200',
        isFlag: true,
        tooltip: cleanLabel
      };
    }

    // 4. กลุ่มสีส้ม: LOW_CONFIDENCE (ความมั่นใจต่ำ / แรเงาจาง)
    if (s.includes('[LOW_CONFIDENCE]') || s.includes('LOW_CONFIDENCE') || s.includes('ความมั่นใจต่ำ') || s.includes('ช่องแรเงาจาง')) {
      const cleanLabel = s.startsWith('⚠️') ? s : '⚠️ ' + s;
      return {
        type: 'LOW_CONFIDENCE',
        label: cleanLabel,
        badgeCls: 'bg-amber-100 text-amber-800 border-amber-300 font-bold',
        cardBorder: 'border-amber-400 bg-amber-50/40',
        gridCls: 'bg-amber-500 text-white border-amber-600',
        examBadgeCls: 'text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-amber-50 text-amber-800 border border-amber-200',
        isFlag: true,
        tooltip: cleanLabel
      };
    }

    // 5. สถานะปกติ: VERIFIED (เฉลยจากไฟล์)
    return {
      type: 'VERIFIED',
      label: 'เฉลยไฟล์',
      badgeCls: 'bg-slate-100 text-slate-600 border border-slate-200 font-medium',
      cardBorder: 'border-slate-200 bg-slate-50/50',
      gridCls: 'bg-white text-slate-600 border-slate-300',
      examBadgeCls: 'text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200',
      isFlag: false,
      tooltip: 'เฉลยไฟล์'
    };
  }

  window.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initProfileSession();
    setupDropzone();
    setupCategoryDropdownListener();
    setupKeyboardShortcuts();
    loadBatches();
    loadQueueStatus();
    queuePollTimer = setInterval(() => loadQueueStatus(false), 15000);
    if (localStorage.getItem('quizsilo_upload_guide_collapsed') === 'true') {
      toggleUploadGuide(true);
    }
    loadFooterConfig();

    // Check for direct deep link (?quiz=... or ?exam=... or ?batch=...)
    const urlParams = new URLSearchParams(window.location.search);
    const directQuizParam = urlParams.get('quiz') || urlParams.get('exam') || urlParams.get('batch');
    if (directQuizParam) {
      window.pendingDirectQuizParam = directQuizParam;
    }

    // Routing decision: ปิด Landing Page ชั่วคราว — ผู้ใช้ทุกคนเข้าสู่หน้าคลังข้อสอบกลางเป็นหน้าแรกทันที
    const hash = window.location.hash;
    if (hash === '#dashboard') {
      switchPage('dashboard');
    } else {
      switchPage('library');
    }
    if (typeof checkPendingTeamInviteFromUrl === 'function') {
      checkPendingTeamInviteFromUrl();
    }
  });

  function flushPendingGuestAttemptSync() {
    if (!currentUserProfile || currentUserProfile.isGuest || !currentUserProfile.uuid) return;
    let pendingRaw = null;
    try {
      pendingRaw = localStorage.getItem('quizsilo_pending_attempt_sync');
    } catch (_) {}
    if (!pendingRaw) return;
    try {
      const pending = JSON.parse(pendingRaw);
      localStorage.removeItem('quizsilo_pending_attempt_sync');
      if (!pending || !Array.isArray(pending.results)) return;
      if (pending.isFlagship && typeof saveLatestFlagshipSummaryCache === 'function') {
        saveLatestFlagshipSummaryCache(pending);
      }
      if (typeof _masteryAnalyticsCache !== 'undefined') _masteryAnalyticsCache = null;
      google.script.run
        .withSuccessHandler(() => {
          if (typeof _masteryAnalyticsCache !== 'undefined') _masteryAnalyticsCache = null;
          if (typeof renderFlagshipHeroSlot === 'function') renderFlagshipHeroSlot();
          if (typeof loadUserDashboard === 'function') {
            const dashPage = document.getElementById('page-dashboard');
            if (dashPage && !dashPage.classList.contains('hidden')) loadUserDashboard(true);
          }
          showToast('success', `🎉 บันทึกผลสอบ "${pending.batchName}" (${pending.correct || pending.score}/${pending.total}) ลงบัญชีของคุณเรียบร้อยแล้ว!`, 5000);
        })
        .recordExamAttempt(
          pending.batchId,
          pending.results,
          pending.timeStr,
          currentUserProfile,
          pending.batchName
        );
    } catch (e) {
      console.error('Failed to sync pending attempt:', e);
    }
  }


  // ---- ข้อ 8: Toast Notification Helper ----
  function showToast(icon, title) {
    const Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3000,
      timerProgressBar: false
    });
    Toast.fire({ icon, title });
  }

  function splitAttemptRecord(rawAttemptStr) {
    if (!rawAttemptStr || rawAttemptStr === '-') return { dateStr: '-', durationStr: '' };
    const parts = String(rawAttemptStr).split('|');
    return { dateStr: parts[0] ? parts[0].trim() : '-', durationStr: parts[1] ? parts[1].trim() : '' };
  }

  
  function formatUploadDateTime(dateInput) {
    if (!dateInput || dateInput === '-') return '-';
    const cleanStr = String(dateInput).split('|')[0].trim();
    const slashMatch = cleanStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
    if (slashMatch) {
      let y = parseInt(slashMatch[3], 10);
      if (y < 2400) y += 543;
      return `${slashMatch[1].padStart(2, '0')}/${slashMatch[2].padStart(2, '0')}/${y} ${slashMatch[4]}:${slashMatch[5]}`;
    }
    const parsed = new Date(cleanStr);
    if (!isNaN(parsed.getTime())) {
      let y = parsed.getFullYear();
      if (y < 2400) y += 543;
      return `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${y} ${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
    }
    return cleanStr;
  }

  function formatThaiDateTime(dateInput) {
    if (!dateInput || dateInput === '-') return '-';
    const cleanStr = String(dateInput).split('|')[0].trim();
    const slashMatch = cleanStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
    if (slashMatch) {
      let y = parseInt(slashMatch[3], 10);
      if (y < 2400) y += 543;
      return `${slashMatch[1].padStart(2, '0')}/${slashMatch[2].padStart(2, '0')}/${y} เวลา ${slashMatch[4]}:${slashMatch[5]}`;
    }
    const parsed = new Date(cleanStr);
    if (!isNaN(parsed.getTime())) {
      let y = parsed.getFullYear();
      if (y < 2400) y += 543;
      return `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${y} เวลา ${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
    }
    return cleanStr;
  }

  function parseTimestampForSort(dateInput) {
    if (!dateInput || dateInput === '-') return 0;
    const cleanStr = String(dateInput).split('|')[0].trim();
    const slashMatch = cleanStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
    if (slashMatch) {
      let y = parseInt(slashMatch[3], 10);
      if (y > 2400) y -= 543;
      return new Date(y, parseInt(slashMatch[2], 10) - 1, parseInt(slashMatch[1], 10), parseInt(slashMatch[4], 10), parseInt(slashMatch[5], 10)).getTime();
    }
    const parsed = new Date(cleanStr);
    return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
  }

  function parseScorePercentage(rawScore, correctCount, wrongCount) {
    const c = Number(correctCount), w = Number(wrongCount);
    if (!isNaN(c) && !isNaN(w) && (c + w) > 0 && correctCount !== '-' && wrongCount !== '-') {
      return (c / (c + w)) * 100;
    }
    if (!rawScore || rawScore === '-') return null;
    const num = parseFloat(String(rawScore).replace('%', ''));
    return isNaN(num) ? null : num;
  }

  function getScoreBadgeStyle(percent) {
    if (percent >= 80) return 'bg-emerald-600 text-white border-emerald-700';
    if (percent >= 65) return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    if (percent >= 50) return 'bg-amber-100 text-amber-800 border-amber-300';
    return 'bg-rose-600 text-white border-rose-700';
  }

  function handleLogoClick() {
    if (!document.getElementById('page-exam').classList.contains('hidden')) return;
    switchPage('library');
  }

  function handleLandingLogoClick() {
    const isLoggedIn = currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid;
    if (isLoggedIn) {
      switchPage('dashboard');
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function goToPractice() {
    switchPage('library');
    showToast('success', '🚀 ยินดีต้อนรับสู่คลังข้อสอบ QuizSilo เริ่มฝึกทำได้ทันทีครับ!');
  }

  function updateLandingAuthUI() {
    const container = document.getElementById('landing-auth-container');
    if (!container) return;
    const isLoggedIn = currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid;
    if (isLoggedIn) {
      container.innerHTML = `
        <div class="flex items-center gap-2">
          <button onclick="switchPage('dashboard')" type="button" class="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-brand-500/25 transition-all cursor-pointer active:scale-95">
            <i data-lucide="bar-chart-3" class="w-4 h-4"></i>
            <span>ไปที่แดชบอร์ด</span>
          </button>
        </div>
      `;
    } else {
      container.innerHTML = `
        <button onclick="openAuthModal('signin')" type="button" class="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300/90 hover:border-indigo-300 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer active:scale-95">
          <i data-lucide="user" class="w-4 h-4 text-slate-500"></i>
          <span>เข้าสู่ระบบ / สมัคร</span>
        </button>
      `;
    }
    if (window.lucide) lucide.createIcons();
  }

  function switchPage(page) {
    if (page === 'landing') page = 'library';
    const pageLanding = document.getElementById('page-landing');
    const pageLib = document.getElementById('page-library');
    const pageUp = document.getElementById('page-upload');
    const pageExam = document.getElementById('page-exam');
    const pageReview = document.getElementById('page-review');
    const pageDash = document.getElementById('page-dashboard');
    const pageClassroom = document.getElementById('page-classroom');
    const pageAdmin = document.getElementById('page-admin');
    const pageAbout = document.getElementById('page-about');
    const pagePricing = document.getElementById('page-pricing');
    const tabLib = document.getElementById('tab-library');
    const tabUp = document.getElementById('tab-upload');
    const tabDash = document.getElementById('tab-dashboard');
    const tabClassroom = document.getElementById('tab-classroom');
    if (typeof flushPendingGuestAttemptSync === 'function' && currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid && !window._isAuthSyncing) {
      flushPendingGuestAttemptSync();
    }

    const tabAdmin = document.getElementById('tab-admin');
    const mainNav = document.getElementById('main-nav');
    const sidebarToggleBtn = document.getElementById('btn-sidebar-toggle');
    const appHeader = document.getElementById('app-header');
    const appFooter = document.getElementById('app-footer');
    const examIndicator = document.getElementById('exam-mode-indicator');

    if (pageLanding) pageLanding.classList.add('hidden');
    pageLib.classList.add('hidden');
    pageUp.classList.add('hidden');
    pageExam.classList.add('hidden');
    if (pageReview) pageReview.classList.add('hidden');
    if (pageDash) pageDash.classList.add('hidden');
    if (pageClassroom) pageClassroom.classList.add('hidden');
    if (pageAdmin) pageAdmin.classList.add('hidden');
    if (pageAbout) pageAbout.classList.add('hidden');
    if (pagePricing) pagePricing.classList.add('hidden');

    if (page !== 'exam') {
      document.documentElement.classList.remove('dark');
    }

    const activeClasses = ['bg-brand-600', 'text-white', 'shadow-sm', 'shadow-brand-500/30', 'border-transparent'];
    const inactiveClasses = ['bg-white', 'text-slate-700', 'border', 'border-slate-200/80', 'shadow-sm'];

    const isAdminOrAssistant = currentUserProfile && 
      (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');

    const navBaseCls = 'flex-1 sm:flex-initial min-w-0 justify-center flex flex-col sm:flex-row items-center gap-0.5 sm:gap-2 px-1.5 sm:px-4 py-1 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-sm font-bold whitespace-nowrap transition-all duration-200 cursor-pointer';
    tabLib.className = navBaseCls;
    tabUp.className = navBaseCls;
    if (tabDash) {
      tabDash.className = navBaseCls;
    }
    if (tabClassroom) {
      tabClassroom.className = navBaseCls;
    }
    if (tabAdmin) {
      if (isAdminOrAssistant) {
        tabAdmin.className = navBaseCls;
      } else {
        tabAdmin.className = 'hidden';
      }
    }

    // Sync Slide-over Sidebar Drawer active state & Admin visibility
    const sideActiveCls = 'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer bg-brand-50 text-brand-700 border border-brand-200/70';
    const sideInactiveCls = 'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer text-slate-700 hover:bg-slate-100';
    const sideMap = {
      library: document.getElementById('sidebar-nav-library'),
      upload: document.getElementById('sidebar-nav-upload'),
      dashboard: document.getElementById('sidebar-nav-dashboard'),
      classroom: document.getElementById('sidebar-nav-classroom'),
      pricing: document.getElementById('sidebar-nav-pricing'),
      about: document.getElementById('sidebar-nav-about'),
      admin: document.getElementById('sidebar-nav-admin')
    };
    Object.entries(sideMap).forEach(([key, el]) => {
      if (!el) return;
      if (key === 'admin' && !isAdminOrAssistant) {
        el.className = 'hidden';
        return;
      }
      el.className = page === key ? sideActiveCls : sideInactiveCls;
    });
    if (sidebarToggleBtn) {
      sidebarToggleBtn.classList.toggle('hidden', page === 'exam');
    }
    if (typeof closeAppSidebar === 'function') closeAppSidebar();

    if (page === 'landing') {
      stopExamTimer();
      if (appHeader) appHeader.classList.add('hidden');
      if (appFooter) appFooter.classList.add('hidden');
      if (pageLanding) pageLanding.classList.remove('hidden');
      tabLib.classList.add(...inactiveClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
      updateLandingAuthUI();
      if (window.initQuizSiloWalkthroughGlobal) {
        window.initQuizSiloWalkthroughGlobal();
      }
    } else {
      if (appHeader) appHeader.classList.remove('hidden');
      if (appFooter && page !== 'exam') appFooter.classList.remove('hidden');
    }

    if (page !== 'exam') {
      document.documentElement.classList.remove('dark');
    }

    if (page === 'library') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      pageLib.classList.remove('hidden');
      tabLib.classList.add(...activeClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabClassroom) tabClassroom.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
      loadBatches(false);
    } else if (page === 'upload') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      pageUp.classList.remove('hidden');
      tabUp.classList.add(...activeClasses);
      tabLib.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabClassroom) tabClassroom.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
      loadQueueStatus(false);
    } else if (page === 'dashboard') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      if (pageDash) pageDash.classList.remove('hidden');
      if (tabDash) tabDash.classList.add(...activeClasses);
      tabLib.classList.add(...inactiveClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabClassroom) tabClassroom.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
      loadUserDashboard();
    } else if (page === 'classroom') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      if (pageClassroom) pageClassroom.classList.remove('hidden');
      if (tabClassroom) tabClassroom.classList.add(...activeClasses);
      tabLib.classList.add(...inactiveClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
      if (typeof loadClassroomPage === 'function') loadClassroomPage();
    } else if (page === 'admin') {
      if (!isAdminOrAssistant) {
        showToast('warning', 'เฉพาะผู้ดูแลระบบและผู้ช่วย Admin เท่านั้นที่สามารถเข้าถึงหน้านี้ได้ครับ');
        switchPage('dashboard');
        return;
      }
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      if (pageAdmin) pageAdmin.classList.remove('hidden');
      if (tabAdmin) tabAdmin.classList.add(...activeClasses);
      tabLib.classList.add(...inactiveClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabClassroom) tabClassroom.classList.add(...inactiveClasses);
      loadAdminConsoleData();
    } else if (page === 'exam') {
      mainNav.classList.add('hidden');
      examIndicator.classList.remove('hidden');
      examIndicator.classList.add('flex');
      pageExam.classList.remove('hidden');
      applyExamDarkMode(isExamDarkMode);
    } else if (page === 'review') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      if (pageReview) pageReview.classList.remove('hidden');
    } else if (page === 'about') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      if (pageAbout) pageAbout.classList.remove('hidden');
      tabLib.classList.add(...inactiveClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabClassroom) tabClassroom.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
    } else if (page === 'pricing') {
      stopExamTimer();
      mainNav.classList.remove('hidden');
      examIndicator.classList.add('hidden');
      if (pagePricing) pagePricing.classList.remove('hidden');
      tabLib.classList.add(...inactiveClasses);
      tabUp.classList.add(...inactiveClasses);
      if (tabDash) tabDash.classList.add(...inactiveClasses);
      if (tabClassroom) tabClassroom.classList.add(...inactiveClasses);
      if (tabAdmin && isAdminOrAssistant) tabAdmin.classList.add(...inactiveClasses);
      if (typeof loadMyBillingSummary === 'function') loadMyBillingSummary();
    }
    if (window.lucide) lucide.createIcons();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openAppSidebar() {
    const backdrop = document.getElementById('app-sidebar-backdrop');
    const drawer = document.getElementById('app-sidebar-drawer');
    if (backdrop) backdrop.classList.remove('hidden');
    if (drawer) drawer.classList.remove('-translate-x-full');
    if (window.lucide) lucide.createIcons();
  }

  function closeAppSidebar() {
    const backdrop = document.getElementById('app-sidebar-backdrop');
    const drawer = document.getElementById('app-sidebar-drawer');
    if (drawer) drawer.classList.add('-translate-x-full');
    if (backdrop) backdrop.classList.add('hidden');
  }

  function toggleAppSidebar() {
    const drawer = document.getElementById('app-sidebar-drawer');
    if (!drawer) return;
    if (drawer.classList.contains('-translate-x-full')) {
      openAppSidebar();
    } else {
      closeAppSidebar();
    }
  }

  if (typeof document !== 'undefined' && !window._appSidebarEscBound) {
    window._appSidebarEscBound = true;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAppSidebar();
    });
  }

  window.openAppSidebar = openAppSidebar;
  window.closeAppSidebar = closeAppSidebar;
  window.toggleAppSidebar = toggleAppSidebar;


  // ==========================================
  // Tier & Lifetime Upload Quota Engine
  // ==========================================
  function getUserTierInfo(userProfile) {
    if (!userProfile || userProfile.isGuest) {
      return {
        tierId: 'guest',
        name: 'ผู้เยี่ยมชม (Guest)',
        badgeText: '👤 ผู้เยี่ยมชม',
        badgeCls: 'bg-white/20 text-white border-white/30',
        maxFiles: 0,
        maxQuestions: 0,
        dailyQuestionLimit: 50,
        dailyAiLimit: 30,
        isPaidActive: false,
        isUnlimited: false
      };
    }
    if (userProfile.role === 'admin') {
      return {
        tierId: 'admin',
        name: 'Super Admin',
        badgeText: '👑 Super Admin',
        badgeCls: 'bg-amber-100 text-amber-900 border-amber-300',
        maxFiles: Infinity,
        maxQuestions: Infinity,
        dailyQuestionLimit: Infinity,
        dailyAiLimit: Infinity,
        isPaidActive: true,
        isUnlimited: true
      };
    }
    if (userProfile.role === 'assistant_admin') {
      return {
        tierId: 'assistant_admin',
        name: 'ผู้ช่วย Admin',
        badgeText: '⭐ ผู้ช่วย Admin',
        badgeCls: 'bg-indigo-100 text-indigo-900 border-indigo-300',
        maxFiles: Infinity,
        maxQuestions: Infinity,
        dailyQuestionLimit: Infinity,
        dailyAiLimit: Infinity,
        isPaidActive: true,
        isUnlimited: true
      };
    }

    const bonusFiles = Number(userProfile?.bonusFiles || 0);
    const bonusQuestions = Number(userProfile?.bonusQuestions || 0);
    const sub = userProfile?.subscription;
    if (sub && sub.isPaidActive) {
      const planCode = sub.planCode || '6m';
      const PLAN_QUOTA_DEFAULTS = {
        '1m': { label: 'Pro 1 เดือน', files: 5, questions: 500 },
        '3m': { label: 'Pro 3 เดือน', files: 15, questions: 1500 },
        '6m': { label: 'Pro 6 เดือน', files: 40, questions: 4000 },
        'duo_6m': { label: 'Pro คู่หู 6 เดือน', files: 40, questions: 4000 },
        'squad5_6m': { label: 'Pro ยกแก๊ง 6 เดือน', files: 40, questions: 4000 },
        'tutor_basic_s': { label: 'Tutor Basic (≤30 คน)', files: 100, questions: 10000, isTutor: true, maxStudents: 30, grantsPro: false },
        'tutor_basic_m': { label: 'Tutor Basic (≤80 คน)', files: 200, questions: 20000, isTutor: true, maxStudents: 80, grantsPro: false },
        'tutor_basic_l': { label: 'Tutor Basic (≤200 คน)', files: 400, questions: 40000, isTutor: true, maxStudents: 200, grantsPro: false },
        'tutor_pro_s': { label: 'Tutor Premium (≤30 คน)', files: 100, questions: 10000, isTutor: true, maxStudents: 30, grantsPro: true },
        'tutor_pro_m': { label: 'Tutor Premium (≤80 คน)', files: 200, questions: 20000, isTutor: true, maxStudents: 80, grantsPro: true },
        'tutor_pro_l': { label: 'Tutor Premium (≤200 คน)', files: 400, questions: 40000, isTutor: true, maxStudents: 200, grantsPro: true },
        'tutor_student_pro': { label: 'นักเรียน Tutor Premium', files: 40, questions: 4000, isTutorStudentPro: true }
      };
      const pDef = PLAN_QUOTA_DEFAULTS[planCode] || PLAN_QUOTA_DEFAULTS['6m'];
      const daysLeft = Number(sub.daysLeft || 0);
      const maxFiles = Math.max(pDef.files, Number(sub.maxPdfFiles || 0)) + bonusFiles;
      const maxQuestions = Math.max(pDef.questions, Number(sub.maxPdfQuestions || 0)) + bonusQuestions;
      const badgeIcon = pDef.isTutor ? (pDef.grantsPro ? '🏫' : '📚') : (pDef.isTutorStudentPro ? '🌟' : '👑');
      return {
        tierId: 'paid_' + planCode,
        name: pDef.label,
        badgeText: daysLeft > 0 ? `${badgeIcon} ${pDef.label} (${daysLeft} วัน)` : `${badgeIcon} ${pDef.label}`,
        badgeCls: pDef.isTutor
          ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
          : 'bg-amber-100 text-amber-900 border-amber-300',
        maxFiles,
        maxQuestions,
        bonusFiles,
        bonusQuestions,
        dailyQuestionLimit: Infinity,
        dailyAiLimit: Infinity,
        daysLeft,
        expiresAt: sub.expiresAt || null,
        isPaidActive: true,
        isUnlimited: false,
        isTutor: Boolean(pDef.isTutor || sub.tutorMaxStudents),
        tutorMaxStudents: Number(sub.tutorMaxStudents || pDef.maxStudents || 0),
        tutorGrantsPro: Boolean(sub.tutorGrantsPro ?? pDef.grantsPro),
        tutorAccessMode: userProfile?.tutorAccessMode || (pDef.isTutorStudentPro ? 'pro' : null)
      };
    }

    const isStudentTutorBasic = userProfile?.tutorAccessMode === 'basic';
    return {
      tierId: isStudentTutorBasic ? 'student_tutor_basic' : 'member',
      name: isStudentTutorBasic ? 'นักเรียน Tutor Basic' : 'สมาชิกฟรี',
      badgeText: isStudentTutorBasic
        ? '🎒 นักเรียน Tutor Basic (Free)'
        : (bonusFiles > 0 ? `🎓 สมาชิกฟรี (+${bonusFiles} ไฟล์)` : '🎓 สมาชิกฟรี'),
      badgeCls: isStudentTutorBasic
        ? 'bg-sky-50 text-sky-800 border-sky-200'
        : 'bg-brand-50 text-brand-700 border-brand-200',
      maxFiles: 2 + bonusFiles,
      maxQuestions: 100 + bonusQuestions,
      bonusFiles: bonusFiles,
      bonusQuestions: bonusQuestions,
      dailyQuestionLimit: 50,
      dailyAiLimit: 30,
      isPaidActive: false,
      isUnlimited: false,
      isTutor: false,
      tutorMaxStudents: 0,
      tutorGrantsPro: false,
      tutorAccessMode: isStudentTutorBasic ? 'basic' : null
    };
  }

  // ==========================================
  // Admin "View-As" Package Impersonation Engine
  // ==========================================
  const ADMIN_VIEW_AS_STORAGE_KEY = 'quizsilo_admin_view_as';
  const ADMIN_VIEW_AS_PRESETS = [
    { id: 'real', icon: '👑', label: 'Super Admin (สิทธิ์จริง)', shortLabel: '👑 Super Admin', desc: 'สิทธิ์เต็มทุกฟีเจอร์' },
    { id: 'guest', icon: '👤', label: 'ผู้เยี่ยมชม (Guest)', shortLabel: '👤 Guest', desc: 'ยังไม่ล็อกอิน • 50 ข้อ/วัน' },
    { id: 'free', icon: '🎓', label: 'สมาชิกฟรี (Free)', shortLabel: '🎓 Free', desc: '50 ข้อ/วัน • AI 30/วัน • 2 PDF' },
    { id: 'paid_1m', icon: '⚡', label: 'PRO 1 เดือน', shortLabel: '⚡ PRO 1M', desc: 'ไม่จำกัดข้อ/AI • 5 PDF' },
    { id: 'paid_6m', icon: '💎', label: 'PRO 6 เดือน', shortLabel: '💎 PRO 6M', desc: 'ไม่จำกัดข้อ/AI • 40 PDF' },
    { id: 'tutor_basic', icon: '📚', label: 'Tutor Basic (≤30 คน)', shortLabel: '📚 Tutor Basic', desc: 'เจ้าของห้อง • เด็กเป็น Free' },
    { id: 'tutor_pro', icon: '🏫', label: 'Tutor Premium (≤30 คน)', shortLabel: '🏫 Tutor Premium', desc: 'เจ้าของห้อง • เด็กได้ PRO' },
    { id: 'student_tutor_basic', icon: '🎒', label: 'นักเรียนของ Tutor Basic', shortLabel: '🎒 เด็ก Tutor Basic', desc: 'โควตา Free + เห็นชุดติวเตอร์' },
    { id: 'student_tutor_pro', icon: '🌟', label: 'นักเรียนของ Tutor Premium', shortLabel: '🌟 เด็ก Tutor PRO', desc: 'ได้สิทธิ์ PRO จากติวเตอร์' }
  ];

  function isRealAdmin() {
    if (window.__realAdminProfileSnapshot && window.__realAdminProfileSnapshot.role === 'admin') {
      return true;
    }
    return Boolean(
      typeof currentUserProfile !== 'undefined' &&
      currentUserProfile &&
      !currentUserProfile._isSimulated &&
      currentUserProfile.role === 'admin'
    );
  }

  function getAdminViewAsMode() {
    if (!isRealAdmin()) return 'real';
    try {
      const saved = sessionStorage.getItem(ADMIN_VIEW_AS_STORAGE_KEY) || 'real';
      const valid = ADMIN_VIEW_AS_PRESETS.some(p => p.id === saved);
      return valid ? saved : 'real';
    } catch {
      return 'real';
    }
  }

  function captureRealAdminSnapshot(prof) {
    if (!prof || prof._isSimulated || prof.role !== 'admin') return;
    try {
      window.__realAdminProfileSnapshot = JSON.parse(JSON.stringify(prof));
    } catch {
      window.__realAdminProfileSnapshot = { ...prof };
    }
  }

  function buildSimulatedProfile(baseAdmin, mode) {
    const base = JSON.parse(JSON.stringify(baseAdmin));
    if (!mode || mode === 'real') {
      delete base._isSimulated;
      delete base._simulatedMode;
      delete base._realRole;
      delete base.tutorAccessMode;
      return base;
    }

    const commonSim = {
      ...base,
      _isSimulated: true,
      _simulatedMode: mode,
      _realRole: 'admin',
      bonusFiles: 0,
      bonusQuestions: 0,
      tutorAccessMode: null
    };

    if (mode === 'guest') {
      return {
        ...commonSim,
        role: 'guest',
        isGuest: true,
        subscription: null
      };
    }
    if (mode === 'free') {
      return {
        ...commonSim,
        role: 'student',
        isGuest: false,
        subscription: null
      };
    }
    if (mode === 'paid_1m') {
      return {
        ...commonSim,
        role: 'student',
        isGuest: false,
        subscription: {
          planCode: '1m',
          status: 'active',
          isPaidActive: true,
          daysLeft: 30,
          maxPdfFiles: 5,
          maxPdfQuestions: 500,
          expiresAt: new Date(Date.now() + 30 * 86400000).toISOString()
        }
      };
    }
    if (mode === 'paid_6m') {
      return {
        ...commonSim,
        role: 'student',
        isGuest: false,
        subscription: {
          planCode: '6m',
          status: 'active',
          isPaidActive: true,
          daysLeft: 180,
          maxPdfFiles: 40,
          maxPdfQuestions: 4000,
          expiresAt: new Date(Date.now() + 180 * 86400000).toISOString()
        }
      };
    }
    if (mode === 'tutor_basic') {
      return {
        ...commonSim,
        role: 'tutor',
        isGuest: false,
        subscription: {
          planCode: 'tutor_basic_s',
          status: 'active',
          isPaidActive: true,
          daysLeft: 180,
          maxPdfFiles: 100,
          maxPdfQuestions: 10000,
          tutorMaxStudents: 30,
          tutorGrantsPro: false,
          expiresAt: new Date(Date.now() + 180 * 86400000).toISOString()
        }
      };
    }
    if (mode === 'tutor_pro') {
      return {
        ...commonSim,
        role: 'tutor',
        isGuest: false,
        subscription: {
          planCode: 'tutor_pro_s',
          status: 'active',
          isPaidActive: true,
          daysLeft: 180,
          maxPdfFiles: 100,
          maxPdfQuestions: 10000,
          tutorMaxStudents: 30,
          tutorGrantsPro: true,
          expiresAt: new Date(Date.now() + 180 * 86400000).toISOString()
        }
      };
    }
    if (mode === 'student_tutor_basic') {
      return {
        ...commonSim,
        role: 'student',
        isGuest: false,
        subscription: null,
        tutorAccessMode: 'basic'
      };
    }
    if (mode === 'student_tutor_pro') {
      return {
        ...commonSim,
        role: 'student',
        isGuest: false,
        tutorAccessMode: 'pro',
        subscription: {
          planCode: 'tutor_student_pro',
          status: 'active',
          isPaidActive: true,
          daysLeft: 180,
          maxPdfFiles: 40,
          maxPdfQuestions: 4000,
          grantedByTutor: true,
          expiresAt: new Date(Date.now() + 180 * 86400000).toISOString()
        }
      };
    }
    return base;
  }

  function applyAdminViewAsOverlay(mode) {
    if (!isRealAdmin()) return false;
    if (!window.__realAdminProfileSnapshot && typeof currentUserProfile !== 'undefined' && currentUserProfile?.role === 'admin') {
      captureRealAdminSnapshot(currentUserProfile);
    }
    if (!window.__realAdminProfileSnapshot) return false;
    const nextProf = buildSimulatedProfile(window.__realAdminProfileSnapshot, mode);
    currentUserProfile = nextProf;
    window.currentUserProfile = nextProf;
    return true;
  }

  function syncAdminViewAsUI() {
    const realAdmin = isRealAdmin();
    const activeMode = realAdmin ? getAdminViewAsMode() : 'real';
    const sectionEl = document.getElementById('admin-view-as-section');
    const listEl = document.getElementById('admin-view-as-list');
    const resetMiniEl = document.getElementById('btn-admin-view-as-reset-mini');
    const bannerEl = document.getElementById('admin-view-as-banner');
    const selectEl = document.getElementById('admin-view-as-floating-select');

    if (!realAdmin) {
      if (sectionEl) sectionEl.classList.add('hidden');
      if (bannerEl) bannerEl.classList.add('hidden');
      return;
    }

    if (sectionEl) sectionEl.classList.remove('hidden');
    if (resetMiniEl) resetMiniEl.classList.toggle('hidden', activeMode === 'real');

    if (listEl) {
      listEl.innerHTML = ADMIN_VIEW_AS_PRESETS.map(p => {
        const isActive = p.id === activeMode;
        const btnCls = isActive
          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent';
        return `<button type="button" onclick="setAdminViewAs('${p.id}'); closeProfileDropdown();" class="w-full text-left px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${btnCls}">
          <span class="truncate font-bold">${p.icon} ${p.label}</span>
          ${isActive ? '<span class="text-[10px] font-black text-amber-600 dark:text-amber-300 shrink-0">✓</span>' : ''}
        </button>`;
      }).join('');
    }

    if (bannerEl) {
      bannerEl.classList.toggle('hidden', activeMode === 'real');
    }
    if (selectEl) {
      if (selectEl.options.length !== ADMIN_VIEW_AS_PRESETS.length) {
        selectEl.innerHTML = ADMIN_VIEW_AS_PRESETS.map(p =>
          `<option value="${p.id}">${p.shortLabel}</option>`
        ).join('');
      }
      selectEl.value = activeMode;
    }
  }

  function setAdminViewAs(mode) {
    if (!isRealAdmin()) return;
    const valid = ADMIN_VIEW_AS_PRESETS.some(p => p.id === mode);
    const targetMode = valid ? mode : 'real';

    try {
      if (targetMode === 'real') sessionStorage.removeItem(ADMIN_VIEW_AS_STORAGE_KEY);
      else sessionStorage.setItem(ADMIN_VIEW_AS_STORAGE_KEY, targetMode);
    } catch {}

    applyAdminViewAsOverlay(targetMode);

    // Refresh navbar, tier badges, sidebar, library, exam, pricing
    if (typeof updateNavbarProfile === 'function') updateNavbarProfile();
    if (typeof updateUserTierAndQuotaUI === 'function') updateUserTierAndQuotaUI();
    syncAdminViewAsUI();

    // If Admin was on Admin Console and switches to non-admin view, redirect to Library
    const adminPage = document.getElementById('page-admin');
    if (targetMode !== 'real' && adminPage && !adminPage.classList.contains('hidden')) {
      if (typeof switchPage === 'function') switchPage('library');
    }

    // Re-render current visible page cleanly
    const libPage = document.getElementById('page-library');
    if (libPage && !libPage.classList.contains('hidden')) {
      if (typeof filterBatches === 'function') {
        try { filterBatches(); } catch {}
      }
      if (typeof renderPrivateAndTutorSection === 'function') {
        try { renderPrivateAndTutorSection(); } catch {}
      }
    }
    const classroomPage = document.getElementById('page-classroom');
    if (classroomPage && !classroomPage.classList.contains('hidden') && typeof renderClassroomPage === 'function') {
      try { renderClassroomPage(); } catch {}
    }
    const examPage = document.getElementById('page-exam');
    if (examPage && !examPage.classList.contains('hidden') && typeof renderExamQuestion === 'function') {
      try { renderExamQuestion(); } catch {}
    }

    const preset = ADMIN_VIEW_AS_PRESETS.find(p => p.id === targetMode);
    if (typeof showToast === 'function' && preset) {
      showToast(
        'info',
        targetMode === 'real'
          ? 'กลับสู่สิทธิ์ Super Admin จริงแล้ว'
          : `กำลังจำลองมุมมอง: ${preset.icon} ${preset.label}`
      );
    }
  }

  function resetAdminViewAs() {
    try { sessionStorage.removeItem(ADMIN_VIEW_AS_STORAGE_KEY); } catch {}
    window.__realAdminProfileSnapshot = null;
    syncAdminViewAsUI();
  }

  window.isRealAdmin = isRealAdmin;
  window.getAdminViewAsMode = getAdminViewAsMode;
  window.captureRealAdminSnapshot = captureRealAdminSnapshot;
  window.applyAdminViewAsOverlay = applyAdminViewAsOverlay;
  window.setAdminViewAs = setAdminViewAs;
  window.syncAdminViewAsUI = syncAdminViewAsUI;
  window.resetAdminViewAs = resetAdminViewAs;

  function getUserLifetimeUsage(userProfile) {
    if (!userProfile) return { files: 0, questions: 0 };
    if (userProfile._isSimulated) {
      const simKey = 'quizsilo_sim_lifetime_usage_' + (userProfile._simulatedMode || 'sim');
      try {
        const rawSim = sessionStorage.getItem(simKey);
        if (rawSim) {
          const parsedSim = JSON.parse(rawSim);
          return { files: Number(parsedSim.files || 0), questions: Number(parsedSim.questions || 0) };
        }
      } catch {}
      return { files: 0, questions: 0 };
    }
    const storageKey = userProfile.isGuest ? 'QUIZSILO_GUEST_LIFETIME_USAGE' : ('QUIZSILO_LIFETIME_USAGE_' + (userProfile.uuid || 'user'));
    let usage = { files: 0, questions: 0 };
    const resetTime = userProfile.resetAt ? new Date(userProfile.resetAt).getTime() : 0;

    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (resetTime > 0 && (!parsed.savedAt || parsed.savedAt < resetTime)) {
          usage = { files: 0, questions: 0 };
          localStorage.removeItem(storageKey);
        } else {
          usage = { files: Number(parsed.files || 0), questions: Number(parsed.questions || 0) };
        }
      }
    } catch (e) {}

    // Synchronize with user's existing batches if higher (only batches created after resetTime)
    if (Array.isArray(allBatches) && allBatches.length > 0) {
      const myBatches = allBatches.filter(b => {
        if (!isOwner(b)) return false;
        const bDateStr = b.rawCreatedAt || b.created_at || b.createdAt;
        const bTime = bDateStr ? new Date(bDateStr).getTime() : 0;
        return !isNaN(bTime) && bTime >= resetTime;
      });
      const totalQ = myBatches.reduce((sum, b) => sum + (b.totalQuestions || 0), 0);
      if (myBatches.length > usage.files) usage.files = myBatches.length;
      if (totalQ > usage.questions) usage.questions = totalQ;
    }
    return usage;
  }

  function recordUserUploadUsage(fileCount, questionCount, userProfile) {
    if (!userProfile) return;
    if (userProfile._isSimulated) {
      const simKey = 'quizsilo_sim_lifetime_usage_' + (userProfile._simulatedMode || 'sim');
      const simUsage = getUserLifetimeUsage(userProfile);
      simUsage.files += (fileCount || 0);
      simUsage.questions += (questionCount || 0);
      simUsage.savedAt = Date.now();
      try { sessionStorage.setItem(simKey, JSON.stringify(simUsage)); } catch {}
      updateUserTierAndQuotaUI();
      return;
    }
    const storageKey = userProfile.isGuest ? 'QUIZSILO_GUEST_LIFETIME_USAGE' : ('QUIZSILO_LIFETIME_USAGE_' + (userProfile.uuid || 'user'));
    const usage = getUserLifetimeUsage(userProfile);
    usage.files += (fileCount || 0);
    usage.questions += (questionCount || 0);
    usage.savedAt = Date.now();
    try {
      localStorage.setItem(storageKey, JSON.stringify(usage));
    } catch (e) {}
    updateUserTierAndQuotaUI();
  }

  function resetSimulatedUploadQuota() {
    const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
    if (!prof || !prof._isSimulated) return;
    const simKey = 'quizsilo_sim_lifetime_usage_' + (prof._simulatedMode || 'sim');
    try { sessionStorage.removeItem(simKey); } catch {}
    updateUserTierAndQuotaUI();
    if (typeof showToast === 'function') showToast('info', 'รีเซ็ตโควตาอัปโหลดจำลองเป็น 0 แล้ว');
  }
  window.resetSimulatedUploadQuota = resetSimulatedUploadQuota;

  function updateUserTierAndQuotaUI() {
    const prof = currentUserProfile;
    const tier = getUserTierInfo(prof);
    const usage = getUserLifetimeUsage(prof);

    // 1. Dashboard Guest Banner
    const guestBanner = document.getElementById('dash-guest-quota-banner');
    if (guestBanner) {
      if (prof && prof.isGuest) guestBanner.classList.remove('hidden');
      else guestBanner.classList.add('hidden');
    }

    // 1b. Upload Visibility Selector (Admin sees 'public' option; others default to 'private')
    const visSelect = document.getElementById('upload-visibility');
    const visOptPublic = document.getElementById('upload-vis-opt-public');
    const visHint = document.getElementById('upload-visibility-hint');
    if (visSelect && visOptPublic) {
      const canPublishPublic = Boolean(prof && (prof.role === 'admin' || prof.role === 'assistant_admin'));
      visOptPublic.classList.toggle('hidden', !canPublishPublic);
      visOptPublic.disabled = !canPublishPublic;
      if (!canPublishPublic && visSelect.value === 'public') {
        visSelect.value = 'private';
      } else if (canPublishPublic && !visSelect.dataset.userTouched) {
        visSelect.value = 'public';
      }
      if (visHint) {
        visHint.textContent = canPublishPublic
          ? 'Admin สามารถเลือกเผยแพร่เข้าคลังกลาง หรือเก็บเป็นชุดส่วนตัว/แชร์ด้วยรหัสได้'
          : 'ข้อสอบที่อัปโหลดจะถูกแยกออกจากคลังกลาง 100% สามารถเปลี่ยนเป็นแชร์ด้วยรหัสภายหลังได้';
      }
    }

    // 2. Dashboard Tier & Quota Card (Merged in Welcome Banner)
    const tierIconWrap = document.getElementById('dash-tier-icon-wrap');
    const tierNameBadge = document.getElementById('dash-tier-name-badge');
    const quotaSummaryText = document.getElementById('dash-quota-summary-text');
    const progressContainer = document.getElementById('dash-quota-progress-container');
    const quotaNumbersWrap = document.getElementById('dash-quota-numbers-wrap');
    const filesText = document.getElementById('dash-quota-files-text');
    const questionsText = document.getElementById('dash-quota-questions-text');
    const progressBar = document.getElementById('dash-quota-progress-bar');

    if (tierNameBadge) {
      tierNameBadge.textContent = tier.badgeText;
      tierNameBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold border ' + tier.badgeCls;
    }
    if (tierIconWrap) {
      tierIconWrap.textContent = (tier.tierId === 'admin' || tier.isPaidActive) ? '👑' : (tier.tierId === 'assistant_admin' ? '⭐' : (tier.tierId === 'guest' ? '👤' : '🎓'));
    }

    if (tier.isUnlimited) {
      if (quotaSummaryText) quotaSummaryText.textContent = 'โควต้า ไม่จำกัด';
      if (progressContainer) progressContainer.classList.add('hidden');
      if (quotaNumbersWrap) quotaNumbersWrap.classList.add('hidden');
    } else if (prof && prof.isGuest) {
      if (quotaSummaryText) quotaSummaryText.textContent = 'ล็อกอิน Google ฟรีรับ 2 ไฟล์ (100 ข้อ)';
      if (progressContainer) progressContainer.classList.add('hidden');
      if (quotaNumbersWrap) quotaNumbersWrap.classList.add('hidden');
    } else {
      const remFiles = Math.max(0, tier.maxFiles - usage.files);
      const remQuestions = Math.max(0, tier.maxQuestions - usage.questions);
      if (quotaSummaryText) {
        quotaSummaryText.textContent = tier.isPaidActive
          ? `ทำข้อสอบ & AI ไม่จำกัด • อัปโหลดคงเหลือ ${remFiles} ไฟล์`
          : `ทำฟรี 50 ข้อ/วัน • AI ฟรี 30 ข้อ/วัน • PDF คงเหลือ ${remFiles} ไฟล์`;
      }
      if (quotaNumbersWrap) quotaNumbersWrap.classList.remove('hidden');
      if (progressContainer) {
        progressContainer.classList.remove('hidden');
        if (filesText) filesText.textContent = `ไฟล์คงเหลือ: ${remFiles}/${tier.maxFiles} ไฟล์`;
        if (questionsText) questionsText.textContent = `ข้อคงเหลือ: ${remQuestions}/${tier.maxQuestions} ข้อ`;
        if (progressBar) {
          const filePct = (usage.files / tier.maxFiles) * 100;
          const qPct = (usage.questions / tier.maxQuestions) * 100;
          const maxPct = Math.min(100, Math.max(filePct, qPct));
          progressBar.style.width = maxPct + '%';
          progressBar.className = maxPct >= 100 ? 'h-full bg-rose-400 transition-all duration-500 rounded-full' : (maxPct >= 80 ? 'h-full bg-amber-400 transition-all duration-500 rounded-full' : 'h-full bg-emerald-400 transition-all duration-500 rounded-full');
        }
      }
    }

    // 3. Upload Page Quota Status Box & Guest Upgrade Notice
    const uploadGuestLock = document.getElementById('upload-guest-lock-banner');
    if (uploadGuestLock) {
      if (prof && prof.isGuest) uploadGuestLock.classList.remove('hidden');
      else uploadGuestLock.classList.add('hidden');
    }

    const upTierBadge = document.getElementById('upload-quota-tier-badge');
    const upInfoText = document.getElementById('upload-quota-info-text');
    const upCountPill = document.getElementById('upload-quota-count-pill');
    if (upTierBadge) {
      upTierBadge.textContent = tier.badgeText;
      upTierBadge.className = 'px-2.5 py-0.5 rounded-full font-extrabold text-[10px] border ' + tier.badgeCls;
    }
    if (upInfoText) {
      if (prof && prof.isGuest) {
        upInfoText.textContent = 'โควต้าแปลงข้อสอบ: เฉพาะสมาชิก (ล็อกอิน Google ฟรีเพื่อรับ 2 ไฟล์ 100 ข้อ)';
        upInfoText.className = 'text-amber-800 font-bold truncate';
      } else if (tier.isUnlimited) {
        upInfoText.textContent = 'โควต้าอัปโหลด: ไม่จำกัด (Unlimited 🚀)';
        upInfoText.className = 'text-slate-700 font-bold truncate';
      } else {
        const remFiles = Math.max(0, tier.maxFiles - usage.files);
        const remQuestions = Math.max(0, tier.maxQuestions - usage.questions);
        if (remFiles <= 0 || remQuestions <= 0) {
          upInfoText.textContent = '⚠️ โควต้าการอัปโหลดสะสมเต็มแล้ว';
          upInfoText.className = 'text-rose-600 font-extrabold truncate';
        } else {
          upInfoText.textContent = `โควต้าคงเหลือ: อัปโหลดได้อีก ${remFiles} ไฟล์ (${remQuestions} ข้อ)`;
          upInfoText.className = 'text-slate-700 font-bold truncate';
        }
      }
    }
    if (upCountPill) {
      if (prof && prof.isGuest) upCountPill.textContent = 'เฉพาะสมาชิก';
      else if (tier.isUnlimited) upCountPill.textContent = 'ไม่จำกัด';
      else upCountPill.textContent = `${usage.files}/${tier.maxFiles} ไฟล์`;
    }

    // 4. Sidebar Drawer Tier & Quota Card
    const sideBadge = document.getElementById('sidebar-tier-badge');
    const sideSummary = document.getElementById('sidebar-tier-summary');
    if (sideBadge) {
      sideBadge.textContent = tier.badgeText;
      sideBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold border truncate ' + tier.badgeCls;
    }
    if (sideSummary) {
      if (tier.isUnlimited) {
        sideSummary.textContent = 'สิทธิ์ผู้ดูแลระบบ (ไม่จำกัด)';
      } else if (tier.isPaidActive) {
        sideSummary.textContent = `ทำข้อสอบ & Perplexity ไม่จำกัด (เหลือ ${Number(tier.daysLeft || 0)} วัน)`;
      } else {
        const usedQ = typeof getTodayQuestionUsage === 'function' ? getTodayQuestionUsage(prof) : 0;
        const usedAi = typeof getTodayAiUsage === 'function' ? getTodayAiUsage(prof) : 0;
        sideSummary.textContent = `วันนี้: ข้อสอบ ${usedQ}/50 ข้อ • AI ${usedAi}/30 ข้อ`;
      }
    }

    if (typeof renderMembershipBanners === 'function') {
      renderMembershipBanners();
    }
  }

  // ==========================================
  // Daily Question Limit & Expiry Banners
  // ==========================================
  function getBangkokDateString() {
    return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  }

  function getTodayQuestionUsage(userProfile) {
    const prof = userProfile || (typeof currentUserProfile !== 'undefined' ? currentUserProfile : null);
    if (!prof || prof.isGuest) {
      const today = getBangkokDateString();
      try {
        const raw = localStorage.getItem('QUIZSILO_GUEST_DAILY_USAGE_V1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.date === today) {
            return Number(parsed.questionsDone || 0);
          }
        }
      } catch {}
      return Number(prof?.dailyUsage?.questionsDone || 0);
    }
    return Number(prof?.dailyUsage?.questionsDone || 0);
  }

  function getTodayAiUsage(userProfile) {
    const prof = userProfile || (typeof currentUserProfile !== 'undefined' ? currentUserProfile : null);
    return Number(prof?.dailyUsage?.aiExplainsDone || 0);
  }

  function checkExamAccessBeforeStart(opts = {}) {
    const prof = (typeof currentUserProfile !== 'undefined' ? currentUserProfile : null);
    const tier = getUserTierInfo(prof);
    if (tier.isUnlimited || tier.isPaidActive || opts.isResume) {
      return true;
    }

    if (opts.isFlagship && Number(opts.flagshipSize || 0) > 30) {
      Swal.fire({
        title: `ปลดล็อก Flagship ชุด ${Number(opts.flagshipSize)} ข้อ`,
        html: `
          <div class="text-left text-xs sm:text-sm space-y-2.5 text-slate-600">
            <p class="leading-relaxed">บัญชีฟรีสามารถทดลองทำ <b>Flagship ชุด 30 ข้อ</b> ได้ทันที ส่วนชุดจำลองสนามจริงเต็มรูปแบบ <b>60 และ 80 ข้อ</b> พร้อมวิเคราะห์จุดอ่อนรายสาระ สงวนสิทธิ์สำหรับสมาชิก Pro ครับ</p>
            <div class="p-3 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 text-xs font-semibold">
              แพ็กเกจเริ่มต้นเพียง <b>฿99 / เดือน</b> หรือโปร <b>6 เดือน ฿299</b> (คุ้มถึงวันสอบ)
            </div>
          </div>
        `,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'ดูแพ็กเกจ (เริ่ม ฿99)',
        cancelButtonText: 'ทำชุด 30 ข้อแทน',
        confirmButtonColor: '#4f46e5'
      }).then(res => {
        if (res.isConfirmed && typeof switchPage === 'function') {
          switchPage('pricing');
        }
      });
      return false;
    }

    const limit = Number(tier.dailyQuestionLimit || 50);
    const used = getTodayQuestionUsage(prof);
    if (used >= limit) {
      Swal.fire({
        title: `ทำข้อสอบฟรีครบ ${limit} ข้อสำหรับวันนี้แล้ว`,
        html: `
          <div class="text-left text-xs sm:text-sm space-y-2.5 text-slate-600">
            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold text-xs">
              ความคืบหน้าวันนี้: ${used}/${limit} ข้อ (รีเซ็ตใหม่เวลา 00:00 น. เวลาไทย)
            </div>
            <p class="leading-relaxed">สถิติและประวัติการทำข้อสอบทั้งหมดของคุณถูกบันทึกไว้ครบถ้วนแล้วครับ อัปเกรดเป็นสมาชิก Pro เพื่อทำข้อสอบทุกชุดและเฉลย Perplexity ได้ไม่จำกัด</p>
          </div>
        `,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'ปลดล็อกทำข้อสอบไม่จำกัด (เริ่ม ฿99)',
        cancelButtonText: 'ปิด',
        confirmButtonColor: '#4f46e5'
      }).then(res => {
        if (res.isConfirmed && typeof switchPage === 'function') {
          switchPage('pricing');
        }
      });
      return false;
    }

    return true;
  }

  function renderMembershipBanners() {
    const libSlot = document.getElementById('lib-membership-banner-slot');
    const dashSlot = document.getElementById('dash-membership-banner-slot');
    if (!libSlot && !dashSlot) return;

    const prof = (typeof currentUserProfile !== 'undefined' ? currentUserProfile : null);
    const tier = getUserTierInfo(prof);
    const sub = prof?.subscription || null;

    const setSlots = (htmlStr) => {
      [libSlot, dashSlot].forEach(el => {
        if (!el) return;
        if (!htmlStr) {
          el.innerHTML = '';
          el.classList.add('hidden');
        } else {
          el.innerHTML = htmlStr;
          el.classList.remove('hidden');
        }
      });
      if (htmlStr && window.lucide) window.lucide.createIcons();
    };

    if (tier.isUnlimited || (tier.isPaidActive && Number(tier.daysLeft || 0) > 7)) {
      setSlots('');
      return;
    }

    if (tier.isPaidActive && Number(tier.daysLeft || 0) > 0 && Number(tier.daysLeft) <= 7) {
      setSlots(`
        <div class="bg-amber-50/90 border border-amber-200 rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
          <div class="flex items-center gap-2 text-xs text-amber-900 font-semibold">
            <i data-lucide="clock" class="w-4 h-4 text-amber-600 shrink-0"></i>
            <span>แพ็กเกจของคุณจะหมดอายุในอีก <b>${Number(tier.daysLeft)} วัน</b> — ต่ออายุตอนนี้เพื่อบวกวันทบต่อจากวันหมดอายุเดิม</span>
          </div>
          <button type="button" onclick="switchPage('pricing')" class="shrink-0 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-extrabold transition-all cursor-pointer">
            ต่ออายุแพ็กเกจ
          </button>
        </div>
      `);
      return;
    }

    if (sub && sub.status === 'expired' && sub.previousPlanCode && sub.previousPlanCode !== 'free') {
      setSlots(`
        <div class="bg-indigo-50/90 border border-indigo-200 rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
          <div class="flex items-center gap-2 text-xs text-indigo-950 font-semibold">
            <i data-lucide="shield-check" class="w-4 h-4 text-indigo-600 shrink-0"></i>
            <span>แพ็กเกจเดิมของคุณครบกำหนดแล้ว — <b>สถิติ Radar ประวัติสอบ และคลังส่วนตัวทั้งหมดยังอยู่ครบ 100%</b></span>
          </div>
          <button type="button" onclick="switchPage('pricing')" class="shrink-0 px-3.5 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-extrabold transition-all cursor-pointer">
            ต่ออายุแพ็กเกจ
          </button>
        </div>
      `);
      return;
    }

    const usedQ = getTodayQuestionUsage(prof);
    const limitQ = Number(tier.dailyQuestionLimit || 50);
    const usedAi = getTodayAiUsage(prof);
    const limitAi = Number(tier.dailyAiLimit || 30);
    const pctQ = Math.min(100, Math.round((usedQ / limitQ) * 100));
    const barColor = pctQ >= 100 ? 'bg-rose-500' : (pctQ >= 80 ? 'bg-amber-500' : 'bg-brand-600');

    setSlots(`
      <div class="bg-white border border-slate-200/90 rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
        <div class="flex-1 min-w-0 space-y-1.5">
          <div class="flex items-center gap-2 flex-wrap text-xs font-bold text-slate-700">
            <i data-lucide="sparkles" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>
            <span>โควต้าฟรีวันนี้: ทำข้อสอบ <b class="${pctQ >= 100 ? 'text-rose-600' : 'text-slate-900'}">${usedQ}/${limitQ} ข้อ</b> • AI เฉลย <b>${usedAi}/${limitAi} ข้อ</b></span>
          </div>
          <div class="w-full max-w-sm h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full ${barColor} rounded-full transition-all duration-300" style="width: ${pctQ}%"></div>
          </div>
        </div>
        <button type="button" onclick="switchPage('pricing')" class="shrink-0 px-3.5 py-1.5 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white rounded-xl text-xs font-extrabold transition-all cursor-pointer">
          อัปเกรดไม่จำกัด
        </button>
      </div>
    `);
  }

  window.getTodayQuestionUsage = getTodayQuestionUsage;
  window.checkExamAccessBeforeStart = checkExamAccessBeforeStart;
  window.renderMembershipBanners = renderMembershipBanners;

  // ==========================================
  // Pricing Plans & Selection Modal
  // ==========================================
  const PRICING_PLANS = {
    '1m': {
      id: '1m',
      name: 'แพ็กเกจโค้งสั้น 1 เดือน',
      duration: '30 วัน',
      priceText: '฿99',
      promoNote: 'เฉลี่ย ฿99/เดือน • เหมาะสำหรับทดลองใช้งานเต็มรูปแบบ 1 เดือน'
    },
    '3m': {
      id: '3m',
      name: 'แพ็กเกจติวเข้ม 3 เดือน',
      duration: '90 วัน',
      priceText: '฿219',
      promoNote: 'เฉลี่ย ฿73/เดือน • ซ้อมเก็บจุดอ่อนระยะกลาง'
    },
    '6m': {
      id: '6m',
      name: 'แพ็กเกจสอบรอบนี้ 6 เดือน (โปรโมชั่น)',
      duration: '180 วัน (ครอบคลุมถึงวันสอบ)',
      priceText: '฿299',
      promoNote: 'โปรโมชั่นจาก ฿490 (-39%) • ครอบคลุมถึงวันสอบจริงพอดี (วันละ 1.7 บาท)'
    },
    'duo_6m': {
      id: 'duo_6m',
      name: 'แพ็กเกจคู่หู 2 คน (6 เดือน)',
      duration: '180 วัน × 2 ที่นั่ง',
      priceText: '฿498',
      promoNote: 'เฉลี่ยคนละ ฿249 (ประหยัดคนละ ฿50) • รับโค้ดทีม 2 ที่นั่ง',
      isTeam: true,
      seats: 2
    },
    'squad5_6m': {
      id: 'squad5_6m',
      name: 'แพ็กเกจยกแก๊ง 5 คน (6 เดือน)',
      duration: '180 วัน × 5 ที่นั่ง',
      priceText: '฿995',
      promoNote: 'เฉลี่ยคนละ ฿199 (ประหยัดคนละ ฿100 / -33%) • รับโค้ดทีม 5 ที่นั่ง',
      isTeam: true,
      seats: 5
    },
    'tutor_basic_s': {
      id: 'tutor_basic_s',
      name: 'Tutor Basic ห้องเล็ก (≤ 30 คน)',
      duration: '180 วัน • 100 ไฟล์ / 10,000 ข้อ',
      priceText: '฿790',
      promoNote: 'สร้างข้อสอบส่วนตัว & แชร์รหัสให้นักเรียนได้สูงสุด 30 คน (นักเรียนใช้โควตา Free)',
      isTutor: true,
      maxStudents: 30,
      grantsPro: false
    },
    'tutor_basic_m': {
      id: 'tutor_basic_m',
      name: 'Tutor Basic ห้องกลาง (≤ 80 คน)',
      duration: '180 วัน • 200 ไฟล์ / 20,000 ข้อ',
      priceText: '฿1,490',
      promoNote: 'สร้างข้อสอบส่วนตัว & แชร์รหัสให้นักเรียนได้สูงสุด 80 คน (นักเรียนใช้โควตา Free)',
      isTutor: true,
      maxStudents: 80,
      grantsPro: false
    },
    'tutor_basic_l': {
      id: 'tutor_basic_l',
      name: 'Tutor Basic ห้องใหญ่ (≤ 200 คน)',
      duration: '180 วัน • 400 ไฟล์ / 40,000 ข้อ',
      priceText: '฿2,490',
      promoNote: 'สร้างข้อสอบส่วนตัว & แชร์รหัสให้นักเรียนได้สูงสุด 200 คน (นักเรียนใช้โควตา Free)',
      isTutor: true,
      maxStudents: 200,
      grantsPro: false
    },
    'tutor_pro_s': {
      id: 'tutor_pro_s',
      name: 'Tutor Premium ห้องเล็ก (≤ 30 คน)',
      duration: '180 วัน • 100 ไฟล์ / 10,000 ข้อ',
      priceText: '฿3,990',
      promoNote: 'นักเรียนทุกคนที่กรอกรหัสได้รับสิทธิ์ PRO 6 เดือนเต็ม (เฉลี่ย ~฿133/คน)',
      isTutor: true,
      maxStudents: 30,
      grantsPro: true
    },
    'tutor_pro_m': {
      id: 'tutor_pro_m',
      name: 'Tutor Premium ห้องกลาง (≤ 80 คน)',
      duration: '180 วัน • 200 ไฟล์ / 20,000 ข้อ',
      priceText: '฿8,990',
      promoNote: 'นักเรียนทุกคนที่กรอกรหัสได้รับสิทธิ์ PRO 6 เดือนเต็ม (เฉลี่ย ~฿112/คน)',
      isTutor: true,
      maxStudents: 80,
      grantsPro: true
    },
    'tutor_pro_l': {
      id: 'tutor_pro_l',
      name: 'Tutor Premium ห้องใหญ่ (≤ 200 คน)',
      duration: '180 วัน • 400 ไฟล์ / 40,000 ข้อ',
      priceText: '฿17,900',
      promoNote: 'นักเรียนทุกคนที่กรอกรหัสได้รับสิทธิ์ PRO 6 เดือนเต็ม (เฉลี่ย ~฿89/คน)',
      isTutor: true,
      maxStudents: 200,
      grantsPro: true
    }
  };

  function updateTutorPricingCard(kind) {
    const sel = document.getElementById(kind === 'pro' ? 'pricing-tutor-pro-select' : 'pricing-tutor-basic-select');
    if (!sel) return;
    const opt = sel.options[sel.selectedIndex];
    if (!opt) return;
    const prefix = kind === 'pro' ? 'pricing-tutor-pro' : 'pricing-tutor-basic';
    const priceEl = document.getElementById(prefix + '-price');
    const filesEl = document.getElementById(prefix + '-files');
    const seatsEl = document.getElementById(prefix + '-seats');
    const avgEl = document.getElementById(prefix + '-avg');
    if (priceEl) priceEl.textContent = opt.dataset.price || '';
    if (filesEl) filesEl.textContent = opt.dataset.files || '';
    if (seatsEl) seatsEl.textContent = opt.dataset.seats || '';
    if (avgEl && opt.dataset.avg) avgEl.textContent = 'เฉลี่ย ' + opt.dataset.avg;
  }
  window.updateTutorPricingCard = updateTutorPricingCard;

  function _escapePricingHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  let _checkoutState = {
    planId: '',
    order: null,
    slipBase64: ''
  };

  async function _callBillingApi(op, method = 'GET', body = null) {
    let token = '';
    if (typeof getSupabaseAccessToken === 'function') {
      token = await getSupabaseAccessToken();
    } else if (typeof sbClient !== 'undefined' && sbClient?.auth?.getSession) {
      const { data } = await sbClient.auth.getSession();
      token = data?.session?.access_token || '';
    }
    if (!token) {
      throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนดำเนินการครับ');
    }

    const opts = {
      method,
      headers: {
        Authorization: 'Bearer ' + token
      }
    };
    if (method !== 'GET' && body !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }

    const resp = await fetch(`/api/billing?op=${encodeURIComponent(op)}`, opts);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok && data?.status !== 'rejected') {
      throw new Error(data?.error || `Billing API Error HTTP ${resp.status}`);
    }
    return { statusCode: resp.status, data };
  }

  async function _refreshSubscriptionStateAfterBilling() {
    try {
      const prof = (typeof currentUserProfile !== 'undefined') ? currentUserProfile : null;
      if (!prof || prof.isGuest || !prof.uuid || prof._isSimulated) return;
      if (typeof AuthService !== 'undefined' && typeof AuthService.resolveSubscriptionAndUsage === 'function') {
        const res = await AuthService.resolveSubscriptionAndUsage(prof.uuid);
        if (res?.subscription) prof.subscription = res.subscription;
        if (res?.dailyUsage) prof.dailyUsage = res.dailyUsage;
        try {
          localStorage.setItem('quizsilo_active_profile', JSON.stringify(prof));
        } catch {}
      }
      if (typeof updateNavbarProfile === 'function') updateNavbarProfile();
      if (typeof updateUserTierAndQuotaUI === 'function') updateUserTierAndQuotaUI();
    } catch {}
  }

  function openCheckoutModal(planId) {
    const plan = PRICING_PLANS[planId];
    const modal = document.getElementById('modal-checkout-dialog');
    if (!plan || !modal) return;

    _checkoutState = { planId, order: null, slipBase64: '' };

    const titleEl = document.getElementById('checkout-plan-title');
    const subEl = document.getElementById('checkout-plan-subtitle');
    const priceEl = document.getElementById('checkout-step1-price');
    const badgeEl = document.getElementById('checkout-step1-badge');
    const teamNoteEl = document.getElementById('checkout-step1-team-note');
    const payerInput = document.getElementById('checkout-payer-name');

    if (titleEl) titleEl.textContent = plan.name;
    if (subEl) subEl.textContent = plan.promoNote;
    if (priceEl) priceEl.textContent = plan.priceText;
    if (badgeEl) badgeEl.textContent = plan.duration;
    if (teamNoteEl) {
      if (plan.isTeam) teamNoteEl.classList.remove('hidden');
      else teamNoteEl.classList.add('hidden');
    }
    if (payerInput) {
      let lastPayer = '';
      try { lastPayer = localStorage.getItem('QUIZSILO_LAST_PAYER_NAME') || ''; } catch {}
      payerInput.value = lastPayer;
    }

    const slipInput = document.getElementById('checkout-slip-input');
    const slipFileName = document.getElementById('checkout-slip-filename');
    const slipWrap = document.getElementById('checkout-slip-preview-wrap');
    const slipBtn = document.getElementById('btn-checkout-verify-slip');
    if (slipInput) slipInput.value = '';
    if (slipFileName) slipFileName.textContent = 'คลิกหรือลากรูปสลิปมาวางที่นี่ (JPG / PNG)';
    if (slipWrap) slipWrap.classList.add('hidden');
    if (slipBtn) slipBtn.disabled = true;

    document.getElementById('checkout-step-1')?.classList.remove('hidden');
    document.getElementById('checkout-step-2')?.classList.add('hidden');
    document.getElementById('checkout-step-3')?.classList.add('hidden');

    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
    if (payerInput) setTimeout(() => payerInput.focus(), 100);
  }

  function closeCheckoutModal() {
    const modal = document.getElementById('modal-checkout-dialog');
    if (modal) modal.classList.add('hidden');
  }

  async function handleSelectPricingPlan(planId) {
    const plan = PRICING_PLANS[planId];
    if (!plan) return;

    const prof = (typeof currentUserProfile !== 'undefined') ? currentUserProfile : null;
    const isGuest = !prof || prof.isGuest || !prof.email;

    if (isGuest) {
      const res = await Swal.fire({
        title: `สมัคร ${plan.name}`,
        html: `
          <div class="text-left text-xs sm:text-sm space-y-3 text-slate-600">
            <div class="p-3 rounded-xl bg-brand-50 border border-brand-200 text-brand-900">
              <div class="font-extrabold text-sm">${_escapePricingHtml(plan.priceText)} <span class="text-xs font-semibold">/ ${_escapePricingHtml(plan.duration)}</span></div>
              <div class="text-xs mt-0.5 text-brand-700">${_escapePricingHtml(plan.promoNote)}</div>
            </div>
            <p class="leading-relaxed">กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อน เพื่อสร้าง QR ชำระเงินและเปิดสิทธิ์เข้าบัญชีของคุณอัตโนมัติครับ</p>
          </div>
        `,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'เข้าสู่ระบบด้วย Google',
        cancelButtonText: 'ปิด',
        confirmButtonColor: '#4f46e5'
      });
      if (res.isConfirmed && typeof openAuthModal === 'function') {
        openAuthModal('signin');
      }
      return;
    }

    openCheckoutModal(planId);
  }

  async function submitCheckoutCreateOrder() {
    const payerInput = document.getElementById('checkout-payer-name');
    const payerName = payerInput ? payerInput.value.trim() : '';
    if (payerName.length < 2) {
      if (typeof showToast === 'function') showToast('warning', 'กรุณาระบุชื่อ-นามสกุลบัญชีผู้โอนเงินก่อนสร้าง QR ครับ');
      if (payerInput) payerInput.focus();
      return;
    }

    try { localStorage.setItem('QUIZSILO_LAST_PAYER_NAME', payerName); } catch {}

    const btn = document.getElementById('btn-checkout-create-order');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>กำลังสร้าง QR PromptPay...</span>';
      if (window.lucide) lucide.createIcons();
    }

    try {
      const { data } = await _callBillingApi('create_order', 'POST', {
        planCode: _checkoutState.planId,
        payerName
      });
      if (!data?.ok || !data?.order) {
        throw new Error(data?.error || 'ไม่สามารถสร้างคำสั่งซื้อได้');
      }

      const order = data.order;
      _checkoutState.order = order;

      const amtEl = document.getElementById('checkout-exact-amount');
      const ordNoEl = document.getElementById('checkout-order-no-label');
      if (amtEl) amtEl.textContent = `฿${Number(order.amountThb).toFixed(2)}`;
      if (ordNoEl) ordNoEl.textContent = `Order: ${order.orderNo} • ผู้โอน: ${order.payerName}`;

      const canvasEl = document.getElementById('checkout-qr-canvas');
      const fallbackImg = document.getElementById('checkout-qr-fallback');
      if (canvasEl && typeof window.QRCode !== 'undefined' && typeof window.QRCode.toCanvas === 'function') {
        canvasEl.classList.remove('hidden');
        if (fallbackImg) fallbackImg.classList.add('hidden');
        await new Promise((resolve, reject) => {
          window.QRCode.toCanvas(canvasEl, order.promptPayPayload, { width: 220, margin: 1 }, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
      } else if (fallbackImg) {
        if (canvasEl) canvasEl.classList.add('hidden');
        fallbackImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(order.promptPayPayload)}`;
        fallbackImg.classList.remove('hidden');
      }

      document.getElementById('checkout-step-1')?.classList.add('hidden');
      document.getElementById('checkout-step-2')?.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    } catch (err) {
      Swal.fire('ไม่สามารถสร้าง QR ได้', err?.message || 'กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHtml;
        if (window.lucide) lucide.createIcons();
      }
    }
  }

  function _compressSlipImageToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        img.onload = () => {
          const maxW = 1000;
          let w = img.width;
          let h = img.height;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function _processCheckoutSlipFile(file) {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      Swal.fire('ไฟล์ไม่ถูกต้อง', 'กรุณาใช้ไฟล์รูปภาพ JPG หรือ PNG เท่านั้นครับ', 'warning');
      return;
    }
    const filenameEl = document.getElementById('checkout-slip-filename');
    const previewWrap = document.getElementById('checkout-slip-preview-wrap');
    const previewImg = document.getElementById('checkout-slip-preview');
    const submitBtn = document.getElementById('btn-checkout-verify-slip');

    try {
      const compressed = await _compressSlipImageToBase64(file);
      _checkoutState.slipBase64 = compressed;
      if (filenameEl) filenameEl.textContent = `เลือกไฟล์แล้ว: ${file.name}`;
      if (previewImg) previewImg.src = compressed;
      if (previewWrap) previewWrap.classList.remove('hidden');
      if (submitBtn) submitBtn.disabled = false;
    } catch (err) {
      _checkoutState.slipBase64 = '';
      if (submitBtn) submitBtn.disabled = true;
      Swal.fire('ไฟล์ไม่ถูกต้อง', err?.message || 'กรุณาเลือกไฟล์รูป JPG หรือ PNG', 'warning');
    }
  }

  async function handleCheckoutSlipFileChange(evt) {
    const file = evt?.target?.files?.[0];
    await _processCheckoutSlipFile(file);
  }

  function _setCheckoutSlipDropHighlight(active) {
    const dz = document.getElementById('checkout-slip-dropzone');
    if (!dz) return;
    if (active) {
      dz.classList.add('border-brand-600', 'bg-brand-100/70', 'scale-[1.01]');
      dz.classList.remove('border-brand-300', 'bg-brand-50/40');
    } else {
      dz.classList.remove('border-brand-600', 'bg-brand-100/70', 'scale-[1.01]');
      dz.classList.add('border-brand-300', 'bg-brand-50/40');
    }
  }

  function handleCheckoutSlipDragOver(evt) {
    if (evt) {
      evt.preventDefault();
      evt.stopPropagation();
    }
    _setCheckoutSlipDropHighlight(true);
  }

  function handleCheckoutSlipDragLeave(evt) {
    if (evt) {
      evt.preventDefault();
      evt.stopPropagation();
    }
    _setCheckoutSlipDropHighlight(false);
  }

  async function handleCheckoutSlipDrop(evt) {
    if (evt) {
      evt.preventDefault();
      evt.stopPropagation();
    }
    _setCheckoutSlipDropHighlight(false);
    const file = evt?.dataTransfer?.files?.[0];
    if (file) {
      await _processCheckoutSlipFile(file);
    }
  }

  async function submitCheckoutVerifySlip() {
    if (!_checkoutState.order?.id || !_checkoutState.slipBase64) {
      if (typeof showToast === 'function') showToast('warning', 'กรุณาแนบรูปสลิปก่อนกดตรวจสอบครับ');
      return;
    }

    const btn = document.getElementById('btn-checkout-verify-slip');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>AI กำลังตรวจสอบสลิป...</span>';
      if (window.lucide) lucide.createIcons();
    }

    try {
      const { data } = await _callBillingApi('verify_slip', 'POST', {
        orderId: _checkoutState.order.id,
        slipBase64: _checkoutState.slipBase64
      });

      if (data?.status === 'rejected' || !data?.ok) {
        Swal.fire('ตรวจสลิปไม่ผ่าน', data?.error || 'กรุณาตรวจสอบรูปสลิปแล้วอัปโหลดใหม่อีกครั้ง', 'error');
        if (btn) btn.disabled = false;
        return;
      }

      const resultBox = document.getElementById('checkout-result-content');
      if (data.status === 'paid') {
        await _refreshSubscriptionStateAfterBilling();
        loadMyBillingSummary();

        const expDateStr = data.expiresAt
          ? new Date(data.expiresAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' })
          : '-';

        const teamHtml = data.teamCode ? `
          <div class="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-2.5 text-center">
            <div class="text-xs font-extrabold text-indigo-800">โค้ดทีมสำหรับเพื่อน (${data.teamCode.usedSeats}/${data.teamCode.maxSeats} ที่นั่ง)</div>
            <div class="text-2xl font-black tracking-widest text-indigo-950 select-all">${_escapePricingHtml(data.teamCode.code)}</div>
            <div class="flex flex-wrap gap-2 justify-center">
              <button type="button" onclick="copyTeamInviteLink('${_escapePricingHtml(data.teamCode.code)}')" class="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold cursor-pointer">
                คัดลอกลิงก์ชวนเพื่อน
              </button>
            </div>
            <p class="text-[11px] text-indigo-700">ส่งโค้ดหรือลิงก์นี้ให้เพื่อนล็อกอิน Google กรอกรับสิทธิ์ 6 เดือนเข้าบัญชีส่วนตัวได้เลย (หมดอายุพร้อมกันวันที่ ${_escapePricingHtml(expDateStr)})</p>
          </div>
        ` : '';

        if (resultBox) {
          resultBox.innerHTML = `
            <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-1.5">
              <div class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-emerald-600 text-white mx-auto">
                <i data-lucide="check" class="w-5 h-5"></i>
              </div>
              <div class="text-base font-black text-emerald-900">เปิดสิทธิ์สมาชิกเรียบร้อยแล้ว!</div>
              <div class="text-xs font-bold text-emerald-700">${_escapePricingHtml(data.planName || '')} • ใช้งานได้ถึง ${_escapePricingHtml(expDateStr)}</div>
            </div>
            ${teamHtml}
          `;
        }
      } else {
        loadMyBillingSummary();
        if (resultBox) {
          resultBox.innerHTML = `
            <div class="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-1.5">
              <div class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-amber-500 text-white mx-auto">
                <i data-lucide="clock" class="w-5 h-5"></i>
              </div>
              <div class="text-base font-black text-amber-900">ได้รับสลิปเรียบร้อยแล้ว</div>
              <p class="text-xs text-amber-800 leading-relaxed">${_escapePricingHtml(data.message || 'ส่งเข้าคิวให้แอดมินตรวจสอบและเปิดสิทธิ์ให้เร็วที่สุดครับ')} (Order: ${_escapePricingHtml(data.orderNo || '')})</p>
            </div>
          `;
        }
      }

      document.getElementById('checkout-step-2')?.classList.add('hidden');
      document.getElementById('checkout-step-3')?.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    } catch (err) {
      Swal.fire('เกิดข้อผิดพลาด', err?.message || 'ไม่สามารถตรวจสอบสลิปได้', 'error');
      if (btn) btn.disabled = false;
    } finally {
      if (btn) {
        btn.innerHTML = origHtml;
        if (window.lucide) lucide.createIcons();
      }
    }
  }

  async function copyCheckoutPromptPay() {
    try {
      await navigator.clipboard.writeText('0963926516');
      if (typeof showToast === 'function') showToast('success', 'คัดลอกเบอร์พร้อมเพย์ 0963926516 แล้วครับ');
    } catch {
      if (typeof showToast === 'function') showToast('info', 'เบอร์พร้อมเพย์: 0963926516');
    }
  }

  function downloadCheckoutQrPng() {
    const canvasEl = document.getElementById('checkout-qr-canvas');
    if (canvasEl && !canvasEl.classList.contains('hidden')) {
      const link = document.createElement('a');
      link.download = `QuizSilo-PromptPay-${_checkoutState.order?.orderNo || 'QR'}.png`;
      link.href = canvasEl.toDataURL('image/png');
      link.click();
      return;
    }
    const fallbackImg = document.getElementById('checkout-qr-fallback');
    if (fallbackImg && fallbackImg.src) {
      window.open(fallbackImg.src, '_blank', 'noopener');
    }
  }

  async function copyTeamInviteLink(code) {
    const url = `${window.location.origin}/?team=${encodeURIComponent(code)}`;
    const text = `เข้าร่วมแก๊งเตรียมสอบ QuizSilo แพ็กเกจ 6 เดือนกับเรา! คลิกลิงก์: ${url} หรือกรอกโค้ดทีม: ${code}`;
    try {
      await navigator.clipboard.writeText(text);
      if (typeof showToast === 'function') showToast('success', `คัดลอกลิงก์และโค้ด ${code} แล้ว ส่งเข้าแชทกลุ่มได้เลยครับ`);
    } catch {
      Swal.fire({ title: 'คัดลอกลิงก์ชวนเพื่อน', input: 'text', inputValue: text });
    }
  }

  async function _executeRedeemTeamCode(rawCode, onSuccessClearInput = null) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) {
      if (typeof showToast === 'function') showToast('warning', 'กรุณากรอกโค้ดทีมก่อนกดยืนยันครับ');
      return;
    }

    try { sessionStorage.setItem('QUIZSILO_PENDING_TEAM_CODE', code); } catch {}

    const prof = (typeof currentUserProfile !== 'undefined') ? currentUserProfile : null;
    const isGuest = !prof || prof.isGuest || !prof.email;

    if (isGuest) {
      const res = await Swal.fire({
        title: 'กรุณาเข้าสู่ระบบก่อนใช้โค้ดทีม',
        html: `
          <div class="text-left text-xs sm:text-sm space-y-2.5 text-slate-600">
            <div class="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold">
              โค้ดที่กรอก: ${_escapePricingHtml(code)}
            </div>
            <p class="leading-relaxed">กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อน เพื่อผูกสิทธิ์แพ็กเกจ 6 เดือนและเก็บสถิติข้อสอบเข้ากับบัญชีของคุณครับ</p>
          </div>
        `,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'เข้าสู่ระบบด้วย Google',
        cancelButtonText: 'ปิด',
        confirmButtonColor: '#4f46e5'
      });
      if (res.isConfirmed && typeof openAuthModal === 'function') {
        openAuthModal('signin');
      }
      return;
    }

    Swal.fire({ title: 'กำลังตรวจสอบโค้ด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    try {
      const { data } = await _callBillingApi('redeem_team_code', 'POST', { code });
      Swal.close();
      if (!data?.ok) {
        Swal.fire('ไม่สามารถใช้โค้ดได้', data?.error || 'โค้ดไม่ถูกต้องหรือเต็มแล้ว', 'error');
        return;
      }

      try { sessionStorage.removeItem('QUIZSILO_PENDING_TEAM_CODE'); } catch {}
      if (typeof onSuccessClearInput === 'function') onSuccessClearInput();
      await _refreshSubscriptionStateAfterBilling();
      loadMyBillingSummary();

      const expStr = data.expires_at
        ? new Date(data.expires_at).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' })
        : '-';
      Swal.fire({
        title: 'เปิดสิทธิ์สำเร็จ!',
        html: `
          <div class="text-left text-xs sm:text-sm space-y-2 text-slate-700">
            <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold">
              เปิดสิทธิ์แพ็กเกจเข้าบัญชี ${_escapePricingHtml(prof.email)} เรียบร้อยแล้ว
            </div>
            <div class="text-xs text-slate-600">ที่นั่ง: <b>${data.used_seats}/${data.max_seats} คน</b> • ใช้งานได้ถึงวันที่ <b>${_escapePricingHtml(expStr)}</b></div>
          </div>
        `,
        icon: 'success',
        confirmButtonColor: '#4f46e5'
      });
    } catch (err) {
      Swal.close();
      Swal.fire('ไม่สามารถใช้โค้ดได้', err?.message || 'กรุณาตรวจสอบโค้ดอีกครั้ง', 'error');
    }
  }

  async function handleRedeemTeamCode() {
    const inputEl = document.getElementById('pricing-team-code-input');
    const code = inputEl ? String(inputEl.value || '').trim().toUpperCase() : '';
    if (!code) {
      if (typeof showToast === 'function') showToast('warning', 'กรุณากรอกโค้ดทีมก่อนกดยืนยันครับ');
      if (inputEl) inputEl.focus();
      return;
    }
    await _executeRedeemTeamCode(code, () => {
      if (inputEl) inputEl.value = '';
    });
  }

  async function openRedeemCodeModal() {
    let defaultCode = '';
    try {
      const inp = document.getElementById('pricing-team-code-input');
      defaultCode = (inp?.value || sessionStorage.getItem('QUIZSILO_PENDING_TEAM_CODE') || '').trim().toUpperCase();
    } catch {}

    const res = await Swal.fire({
      title: 'ใช้โค้ดทีม / โค้ดรับสิทธิ์',
      html: '<p class="text-xs text-slate-500">กรอกโค้ดทีมจากเพื่อน (TEAM-...) หรือโค้ดแจกฟรี (GIFT-...) เพื่อเปิดสิทธิ์เข้าบัญชีของคุณทันที</p>',
      input: 'text',
      inputValue: defaultCode,
      inputPlaceholder: 'เช่น TEAM-8K4M9 หรือ GIFT-XXXXXX',
      inputAttributes: {
        autocapitalize: 'characters',
        style: 'text-transform: uppercase; font-weight: 800; letter-spacing: 0.05em;'
      },
      showCancelButton: true,
      confirmButtonText: 'ยืนยันใช้โค้ด',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      customClass: { popup: 'rounded-3xl' },
      preConfirm: (val) => {
        const clean = String(val || '').trim().toUpperCase();
        if (!clean) {
          Swal.showValidationMessage('กรุณากรอกโค้ดก่อนกดยืนยันครับ');
          return false;
        }
        return clean;
      }
    });

    if (res.isConfirmed && res.value) {
      await _executeRedeemTeamCode(res.value);
    }
  }

  async function loadMyBillingSummary() {
    const slot = document.getElementById('my-billing-summary-slot');
    if (!slot) return;
    const prof = (typeof currentUserProfile !== 'undefined') ? currentUserProfile : null;
    if (!prof || prof.isGuest || !prof.email) {
      slot.classList.add('hidden');
      slot.innerHTML = '';
      return;
    }

    try {
      const { data } = await _callBillingApi('my_billing', 'GET');
      if (!data?.ok) return;

      const sub = data.subscription;
      const tier = getUserTierInfo(prof);
      const ownedTeams = Array.isArray(data.ownedTeamCodes) ? data.ownedTeamCodes : [];
      const orders = Array.isArray(data.orders) ? data.orders : [];

      if (!sub && ownedTeams.length === 0 && orders.length === 0 && !tier.isPaidActive) {
        slot.classList.add('hidden');
        slot.innerHTML = '';
        return;
      }

      const expText = sub?.expires_at
        ? new Date(sub.expires_at).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' })
        : '-';

      const teamsHtml = ownedTeams.map(tc => `
        <div class="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <div class="font-black text-indigo-950">โค้ดทีม: <span class="tracking-wider select-all">${_escapePricingHtml(tc.code)}</span></div>
            <div class="text-[11px] text-indigo-700 font-semibold">ใช้ไปแล้ว ${tc.used_seats}/${tc.max_seats} ที่นั่ง • หมดอายุพร้อมทีม ${tc.team_expires_at ? new Date(tc.team_expires_at).toLocaleDateString('th-TH') : '-'}</div>
          </div>
          <button type="button" onclick="copyTeamInviteLink('${_escapePricingHtml(tc.code)}')" class="shrink-0 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold cursor-pointer">
            คัดลอกลิงก์ชวนเพื่อน
          </button>
        </div>
      `).join('');

      const ordersHtml = orders.slice(0, 3).map(o => {
        const stBadge = o.status === 'paid'
          ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">ชำระแล้ว</span>'
          : o.status === 'pending_review'
            ? '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">รอแอดมินตรวจ</span>'
            : o.status === 'rejected'
              ? '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">ไม่ผ่าน</span>'
              : '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">รอโอน</span>';
        return `
          <div class="flex items-center justify-between gap-2 text-[11px] py-1.5 border-t border-slate-100">
            <span class="font-mono text-slate-600">${_escapePricingHtml(o.order_no)} (${_escapePricingHtml(o.plan_code)})</span>
            <div class="flex items-center gap-2">
              <span class="font-bold text-slate-800">฿${Number(o.amount_thb).toFixed(2)}</span>
              ${stBadge}
            </div>
          </div>
        `;
      }).join('');

      slot.innerHTML = `
        <div class="bg-white rounded-3xl border border-brand-200/90 shadow-xs p-4 sm:p-5 space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${tier.badgeCls}">${_escapePricingHtml(tier.badgeText)}</span>
              <span class="text-xs font-bold text-slate-700">${tier.isPaidActive ? `ใช้งานได้ถึง ${_escapePricingHtml(expText)}` : 'แพ็กเกจฟรี'}</span>
            </div>
            <span class="text-[11px] text-slate-500 font-semibold">${_escapePricingHtml(prof.email)}</span>
          </div>
          ${teamsHtml}
          ${ordersHtml ? `<div class="pt-1">${ordersHtml}</div>` : ''}
        </div>
      `;
      slot.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    } catch {
      slot.classList.add('hidden');
    }
  }

  function checkPendingTeamInviteFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      const urlTeam = (params.get('team') || '').trim().toUpperCase();
      let pendingCode = urlTeam;
      if (urlTeam) {
        sessionStorage.setItem('QUIZSILO_PENDING_TEAM_CODE', urlTeam);
      } else {
        pendingCode = (sessionStorage.getItem('QUIZSILO_PENDING_TEAM_CODE') || '').trim().toUpperCase();
      }
      if (!pendingCode) return;

      const inputEl = document.getElementById('pricing-team-code-input');
      if (inputEl && !inputEl.value) {
        inputEl.value = pendingCode;
      }
      if (urlTeam && typeof switchPage === 'function') {
        switchPage('pricing');
        setTimeout(() => {
          const inp = document.getElementById('pricing-team-code-input');
          if (inp) {
            inp.value = pendingCode;
            inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 250);
      }
    } catch {}
  }

  window.openCheckoutModal = openCheckoutModal;
  window.closeCheckoutModal = closeCheckoutModal;
  window.handleSelectPricingPlan = handleSelectPricingPlan;
  window.submitCheckoutCreateOrder = submitCheckoutCreateOrder;
  window.handleCheckoutSlipFileChange = handleCheckoutSlipFileChange;
  window.handleCheckoutSlipDragOver = handleCheckoutSlipDragOver;
  window.handleCheckoutSlipDragLeave = handleCheckoutSlipDragLeave;
  window.handleCheckoutSlipDrop = handleCheckoutSlipDrop;
  window.submitCheckoutVerifySlip = submitCheckoutVerifySlip;
  window.copyCheckoutPromptPay = copyCheckoutPromptPay;
  window.downloadCheckoutQrPng = downloadCheckoutQrPng;
  window.copyTeamInviteLink = copyTeamInviteLink;
  window.handleRedeemTeamCode = handleRedeemTeamCode;
  window.openRedeemCodeModal = openRedeemCodeModal;
  window.loadMyBillingSummary = loadMyBillingSummary;
  window.checkPendingTeamInviteFromUrl = checkPendingTeamInviteFromUrl;

  // ==========================================
  // In-Progress Exams Logic (ทำค้างไว้)
  // ==========================================
  function renderInProgressExams() {
    const container = document.getElementById('dash-in-progress-container');
    if (!container) return;
    if (!currentUserProfile || !currentUserProfile.uuid) {
      container.innerHTML = '';
      container.classList.add('hidden');
      return;
    }

    const prefix = 'qs_session_' + currentUserProfile.uuid + '_';
    const activeDrafts = [];

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        try {
          const raw = localStorage.getItem(key);
          const data = JSON.parse(raw);
          const batchId = key.replace(prefix, '');
          const ansKeys = Object.keys(data.answers || {});
          const isFlagshipDraft = Boolean(data.isFlagship || String(batchId).startsWith('FLAGSHIP-'));
          const isVirtDraft = Boolean(data.isVirtual || isFlagshipDraft || String(batchId).startsWith('VIRTUAL-'));
          const hasVirtQuestions = (Array.isArray(data.questionIds) && data.questionIds.length > 0) || (Array.isArray(data.questions) && data.questions.length > 0);
          if (ansKeys.length > 0 || (isVirtDraft && hasVirtQuestions)) {
            const batch = (allBatches || []).find(b => b.batchId === batchId);
            const totalQ = (batch && batch.totalQuestions) || data.totalQuestions || (Array.isArray(data.questionIds) ? data.questionIds.length : (Array.isArray(data.questions) ? data.questions.length : 0));
            const bName = (batch && batch.batchName) || data.batchName || `ชุดข้อสอบ #${batchId.slice(-4)}`;
            const remaining = Math.max(0, totalQ - ansKeys.length);

            // คำนวณเวลาที่ใช้ไปแล้ว / เวลาคงเหลือสำหรับ Flagship
            let timeStr = '-';
            if (isFlagshipDraft && Number(data.timeLimitSeconds) > 0) {
              const remSec = Number(data.timeLimitSeconds) - Number(data.seconds || 0);
              timeStr = remSec >= 0
                ? `เหลืออีก ${Math.ceil(remSec / 60)} นาที`
                : `เกินเวลา ${Math.ceil((-remSec) / 60)} นาที`;
            } else if (data.seconds) {
              const m = Math.floor(data.seconds / 60);
              const s = data.seconds % 60;
              timeStr = `${m}:${String(s).padStart(2, '0')} นาที`;
            }

            activeDrafts.push({
              batchId: batchId,
              batchName: bName,
              isVirtual: isVirtDraft,
              isFlagship: isFlagshipDraft,
              answered: ansKeys.length,
              total: totalQ,
              remaining: remaining,
              timeStr: timeStr,
              percent: totalQ > 0 ? Math.round((ansKeys.length / totalQ) * 100) : 0,
              lastUpdated: data.lastUpdated ? new Date(data.lastUpdated).toLocaleDateString('th-TH') + ' ' + new Date(data.lastUpdated).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '-'
            });
          }
        } catch(e) {}
      }
    }

    if (activeDrafts.length === 0) {
      container.innerHTML = '';
      container.classList.add('hidden');
      return;
    }

    const cardsHtml = activeDrafts.map(d => {
      return '<div class="bg-white/95 backdrop-blur-xs p-4 sm:p-5 rounded-2xl border border-amber-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4 hover:shadow-xs transition-all">' +
        '<div class="space-y-1.5 flex-1">' +
          '<div class="flex items-center gap-2 flex-wrap">' +
            '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-white tracking-wide">ทำค้างไว้</span>' +
            (d.isFlagship
              ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">🏆 Flagship • ซิงค์คลาวด์</span>'
              : (d.isVirtual ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">ชุดจัดฝึกทำ • ซิงค์คลาวด์</span>' : '')) +
            '<h4 class="text-sm sm:text-base font-bold text-slate-900">' + escapeHtml(d.batchName) + '</h4>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-3 text-xs text-slate-500">' +
            '<span>ทำไปแล้ว <b class="text-slate-800">' + d.answered + '</b> / ' + d.total + ' ข้อ</span>' +
            '<span class="text-amber-600 font-bold">• เหลืออีก ' + d.remaining + ' ข้อ</span>' +
            '<span>• เวลาที่ใช้: ' + d.timeStr + '</span>' +
          '</div>' +
          '<div class="w-full sm:w-80 bg-slate-100 h-2 rounded-full overflow-hidden mt-2">' +
            '<div class="bg-gradient-to-r from-amber-500 to-orange-500 h-full rounded-full transition-all duration-300" style="width: ' + d.percent + '%"></div>' +
          '</div>' +
        '</div>' +
        '<div class="flex items-center gap-2 shrink-0 self-end md:self-center">' +
          '<button onclick="discardExamDraft(\'' + d.batchId + '\')" class="px-3.5 py-2 text-xs font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer">' +
            'ล้าง / เริ่มใหม่' +
          '</button>' +
          '<button onclick="startExam(\'' + d.batchId + '\')" class="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer">' +
            '<i data-lucide="play" class="w-3.5 h-3.5 fill-white"></i>' +
            '<span>ทำต่อจากที่ค้างไว้</span>' +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    const isGuest = !currentUserProfile || currentUserProfile.isGuest;
    const guestTipHtml = isGuest ? (
      '<div class="mt-3.5 pt-3 border-t border-amber-200/60 flex items-center justify-between flex-wrap gap-2 text-xs text-amber-800">' +
        '<span class="flex items-center gap-1.5 font-medium"><i data-lucide="info" class="w-3.5 h-3.5 text-amber-600"></i> บันทึกไว้ในเครื่องนี้ชั่วคราว (ยังไม่ได้ผูกบัญชี)</span>' +
        '<button onclick="handleGoogleLogin()" class="font-bold text-brand-700 hover:text-brand-800 hover:underline inline-flex items-center gap-1 cursor-pointer">เข้าสู่ระบบด้วย Google เพื่อซิงค์ไปทำต่อบนอุปกรณ์อื่น →</button>' +
      '</div>'
    ) : '';

    container.classList.remove('hidden');
    container.innerHTML = 
      '<div class="bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 border-2 border-amber-300/80 rounded-3xl p-5 sm:p-6 shadow-xs">' +
        '<div class="flex items-center justify-between mb-4">' +
          '<div class="flex items-center gap-2">' +
            '<span class="p-1.5 bg-amber-500 text-white rounded-xl flex items-center justify-center text-sm shadow-xs font-bold">⚡</span>' +
            '<h3 class="text-sm sm:text-base font-extrabold text-slate-800">ชุดข้อสอบที่กำลังทำค้างไว้ (In-Progress)</h3>' +
          '</div>' +
          '<span class="text-xs font-bold text-amber-700 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full">' + activeDrafts.length + ' ชุด</span>' +
        '</div>' +
        '<div class="space-y-3">' +
          cardsHtml +
        '</div>' +
        guestTipHtml +
      '</div>';
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  // ==========================================
  // My Dashboard Logic
  // ==========================================
  function loadUserDashboard(forceRefresh = false) {
    if (window._isAuthSyncing) {
      showAuthSyncLoading(true);
      return;
    }

    const icon = document.getElementById('dash-refresh-icon');
    if (forceRefresh && icon) icon.classList.add('animate-spin');

    // หากกำลังเปิดแท็บจุดอ่อน/คลังอยู่ ให้รีเฟรชข้อมูลทันทีเมื่อกลับมาหน้าแดชบอร์ดหรือกดรีเฟรช
    const masteryViewEl = document.getElementById('dash-subview-mastery');
    if (masteryViewEl && !masteryViewEl.classList.contains('hidden')) {
      loadUserMasteryAnalytics(Boolean(forceRefresh || !_masteryAnalyticsCache));
    }

    // อัปเดต Hero Card
    if (currentUserProfile) {
      const heroAvatarImg = document.getElementById('dash-hero-avatar-img');
      const heroAvatarFallback = document.getElementById('dash-hero-avatar-fallback');
      const heroName = document.getElementById('dash-hero-name');
      const heroBadge = document.getElementById('dash-hero-badge');

      if (currentUserProfile.avatarUrl && heroAvatarImg) {
        heroAvatarImg.src = currentUserProfile.avatarUrl;
        heroAvatarImg.classList.remove('hidden');
        if (heroAvatarFallback) heroAvatarFallback.classList.add('hidden');
      } else {
        if (heroAvatarImg) heroAvatarImg.classList.add('hidden');
        if (heroAvatarFallback) {
          heroAvatarFallback.classList.remove('hidden');
          heroAvatarFallback.textContent = currentUserProfile.avatar || '👤';
        }
      }
      if (heroName) heroName.textContent = currentUserProfile.name || 'ผู้ฝึกซ้อม';
      if (heroBadge) {
        if (currentUserProfile.role === 'admin') {
          heroBadge.textContent = 'SUPER ADMIN 👑';
          heroBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-900 shadow-sm tracking-wide uppercase';
        } else if (currentUserProfile.role === 'assistant_admin') {
          heroBadge.textContent = 'ผู้ช่วย ADMIN ⭐';
          heroBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-200 text-indigo-950 shadow-sm tracking-wide uppercase';
        } else if (currentUserProfile.isGuest) {
          heroBadge.textContent = 'ผู้เยี่ยมชม (Guest)';
          heroBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white/20 border border-white/30 tracking-wide uppercase';
        } else {
          heroBadge.textContent = 'สมาชิกทั่วไป 🎓';
          heroBadge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-white/20 border border-white/30 tracking-wide uppercase';
        }
      }

      updateUserTierAndQuotaUI();

      currentDashScope = 'personal';

      // Check progressive profiling prompt
      const profilingCard = document.getElementById('dash-profiling-card');
      if (profilingCard) {
        if (!currentUserProfile.isGuest && (!currentUserProfile.target_exams || !currentUserProfile.is_onboarded)) {
          profilingCard.classList.remove('hidden');
        } else {
          profilingCard.classList.add('hidden');
        }
      }
    }

    // เรนเดอร์ตารางชุดข้อสอบของฉัน และชุดที่ทำค้างไว้
    renderMyBatches();
    renderInProgressExams();
    syncCloudDraftsToLocal(Boolean(forceRefresh));
    if (allBatches.length === 0 || forceRefresh) {
      loadBatches(false);
    }

    google.script.run
      .withSuccessHandler(res => {
        const dIcon = document.getElementById('dash-refresh-icon');
        if (dIcon) dIcon.classList.remove('animate-spin');
        renderDashboardData(res);
      })
      .withFailureHandler(err => {
        const dIcon = document.getElementById('dash-refresh-icon');
        if (dIcon) dIcon.classList.remove('animate-spin');
        console.error('loadUserDashboard Error:', err);
        showToast('error', 'โหลดสถิติไม่สำเร็จ: ' + err.message);
      })
      .getUserDashboardStats(currentUserProfile, currentDashScope);
  }

  function setDashboardScope(scope) {
    currentDashScope = 'personal';
    loadUserDashboard(true);
  }

  let _masteryAnalyticsCache = null;
  let _masteryAnalyticsInFlight = false;
  let _masteryAnalyticsReqSeq = 0;

  function switchDashboardSubTab(subTab) {
    const viewBatches = document.getElementById('dash-subview-my-batches');
    const viewAttempts = document.getElementById('dash-subview-recent-attempts');
    const viewMastery = document.getElementById('dash-subview-mastery');
    const btnBatches = document.getElementById('btn-tab-my-batches');
    const btnAttempts = document.getElementById('btn-tab-recent-attempts');
    const btnMastery = document.getElementById('btn-tab-mastery');

    const activeCls = 'min-h-[44px] flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all shadow-xs bg-white text-indigo-600 cursor-pointer';
    const inactiveCls = 'min-h-[44px] flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all text-slate-600 hover:text-slate-900 bg-transparent shadow-none cursor-pointer';

    if (viewBatches) viewBatches.classList.toggle('hidden', subTab !== 'my-batches');
    if (viewAttempts) viewAttempts.classList.toggle('hidden', subTab !== 'recent-attempts');
    if (viewMastery) viewMastery.classList.toggle('hidden', subTab !== 'mastery');

    if (btnBatches) btnBatches.className = subTab === 'my-batches' ? activeCls : inactiveCls;
    if (btnAttempts) btnAttempts.className = subTab === 'recent-attempts' ? activeCls : inactiveCls;
    if (btnMastery) btnMastery.className = subTab === 'mastery' ? activeCls : inactiveCls;

    if (subTab === 'mastery') {
      loadUserMasteryAnalytics(false);
    } else if (subTab === 'recent-attempts') {
      if (_masteryAnalyticsCache && _masteryAnalyticsCache.data && _masteryAnalyticsCache.data.practiceTrend) {
        renderUserPracticeTrendChart(_masteryAnalyticsCache.data.practiceTrend);
      } else {
        loadUserMasteryAnalytics(false);
      }
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function loadUserMasteryAnalytics(forceRefresh = false) {
    const listEl = document.getElementById('mastery-categories-list');
    if (!listEl) return;

    if (!forceRefresh && _masteryAnalyticsCache && _masteryAnalyticsCache.userId === (currentUserProfile?.uuid || 'guest')) {
      renderUserMasteryAnalytics(_masteryAnalyticsCache.data);
      return;
    }
    if (!forceRefresh && _masteryAnalyticsInFlight) {
      return;
    }

    const reqSeq = ++_masteryAnalyticsReqSeq;
    _masteryAnalyticsInFlight = true;

    listEl.innerHTML = `
      <div class="bg-white rounded-3xl border border-slate-200/90 p-10 text-center text-slate-500 text-xs">
        <i data-lucide="loader-2" class="w-5 h-5 animate-spin text-brand-500 mx-auto mb-2"></i>
        <span>กำลังวิเคราะห์ความคืบหน้าคลังข้อสอบของคุณ...</span>
      </div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();

    google.script.run
      .withSuccessHandler(res => {
        if (reqSeq === _masteryAnalyticsReqSeq) _masteryAnalyticsInFlight = false;
        if (reqSeq !== _masteryAnalyticsReqSeq) return;
        if (!res || !res.success) {
          listEl.innerHTML = `<div class="bg-white rounded-3xl border border-rose-200 p-8 text-center text-rose-600 text-xs font-bold">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(res?.message || 'ลองใหม่อีกครั้ง')}</div>`;
          return;
        }
        _masteryAnalyticsCache = { userId: currentUserProfile?.uuid || 'guest', data: res };
        renderUserMasteryAnalytics(res);
      })
      .withFailureHandler(err => {
        if (reqSeq === _masteryAnalyticsReqSeq) _masteryAnalyticsInFlight = false;
        if (reqSeq !== _masteryAnalyticsReqSeq) return;
        listEl.innerHTML = `<div class="bg-white rounded-3xl border border-rose-200 p-8 text-center text-rose-600 text-xs font-bold">เกิดข้อผิดพลาด: ${escapeHtml(err?.message || err)}</div>`;
      })
      .getUserMasteryAnalytics(currentUserProfile, 'public');
  }

  function toggleMasterySubList(idx) {
    const box = document.getElementById('mastery-sub-' + idx);
    const icon = document.getElementById('mastery-chev-' + idx);
    if (!box) return;
    const isHidden = box.classList.toggle('hidden');
    if (icon) icon.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
  }

  function startSmartRandomDrill(poolMode, categories, count = 20) {
    if (poolMode === 'blueprint' && typeof openFlagshipExamModal === 'function') {
      openFlagshipExamModal();
      return;
    }
    if (typeof openCustomQuizModal === 'function') {
      const targets = Array.isArray(categories) && categories.length > 0 ? categories : null;
      openCustomQuizModal(poolMode || 'all', targets, count || 20);
      return;
    }

    const modeTitle = poolMode === 'unseen'
      ? 'กำลังคัดข้อสอบใหม่ที่ยังไม่เคยทำ...'
      : poolMode === 'wrong'
        ? 'กำลังรวบรวมข้อที่เคยตอบผิดมาซ่อม...'
        : poolMode === 'blueprint'
          ? 'กำลังจัดชุดจำลองสอบจริง (Exam Blueprint)...'
          : 'กำลังสุ่มข้อสอบ...';

    Swal.fire({
      title: modeTitle,
      text: 'ระบบกำลังคัดเลือกโจทย์จากคลังที่ผ่านการตรวจสอบแล้ว',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    google.script.run
      .withSuccessHandler(res => {
        Swal.close();
        if (!res || !res.success) {
          Swal.fire('ไม่พบข้อสอบตามเงื่อนไข', res ? res.message : 'เกิดข้อผิดพลาด', 'info');
          return;
        }
        if (typeof showPreExamBriefingModal === 'function') {
          showPreExamBriefingModal(res);
        }
      })
      .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err?.message || String(err), 'error'))
      .generateAdvancedRandomExam(categories || [], count || 20, false, 'public', currentUserProfile, poolMode || 'all');
  }

  function shortenSubCategoryLabel(name) {
    const map = {
      'การคิดวิเคราะห์เชิงภาษา': 'เชิงภาษา',
      'การคิดวิเคราะห์เชิงนามธรรม': 'เชิงนามธรรม',
      'การคิดวิเคราะห์เชิงปริมาณ': 'เชิงปริมาณ',
      'Grammar and Structure': 'Grammar',
      'พ.ร.บ.ระเบียบบริหารราชการแผ่นดิน': 'บริหารแผ่นดิน',
      'พ.ร.ฎ.ว่าด้วยหลักเกณฑ์และวิธีการการบริหารกิจการบ้านเมืองที่ดี': 'บ้านเมืองที่ดี',
      'พ.ร.บ.วิธีปฏิบัติราชการทางปกครอง': 'ปกครอง',
      'พ.ร.บ.มาตรฐานทางจริยธรรม': 'จริยธรรม',
      'พ.ร.บ.ความรับผิดละเมิดของเจ้าหน้าที่': 'ละเมิด',
      'ป.อาญา พ.ศ. 2499 ในส่วนของความผิดต่อตำแหน่งหน้าที่ราชการ': 'ป.อาญา',
      'การเปลี่ยนแปลงบริบทของโลก สังคม และเศรษฐกิจพอเพียง': 'บริบทโลก',
      'จิตวิทยาพัฒนาการ จิตวิทยาการศึกษา และจิตวิทยาให้คำปรึกษา': 'จิตวิทยา',
      'หลักสูตร ศาสตร์การสอน และเทคโนโลยีดิจิทัล': 'หลักสูตร/สอน',
      'การวัดและประเมินผล และการวิจัยในชั้นเรียน': 'วัดผล/วิจัย',
      'งานประกันคุณภาพการศึกษา': 'ประกันคุณภาพ',
      'กฎหมายที่เกี่ยวข้องกับการการศึกษาและบุคลากร': 'กฎหมายศึกษา',
      'แนวทางการปฏิรูปการศึกษา': 'ปฏิรูปศึกษา',
      'ยุทธศาสตร์ชาติ แผนการศึกษาแห่งชาติ นโยบายและจุดเน้นกระทรวงศึกษาธิการ': 'ยุทธศาสตร์/ศธ.',
      'สังคมศึกษา : ศาสนา ศีลธรรม จริยธรรม': 'ศาสนาฯ',
      'สังคมศึกษา : หน้าที่พลเมือง วัฒนธรรม และการดำเนินชีวิตในสังคม': 'หน้าที่พลเมือง',
      'สังคมศึกษา : เศรษฐศาสตร์': 'เศรษฐศาสตร์',
      'สังคมศึกษา : ภูมิศาสตร์': 'ภูมิศาสตร์',
      'สังคมศึกษา : ประวัติศาสตร์': 'ประวัติศาสตร์',
      'สังคมศึกษา : หลักสูตรและการจัดการเรียนรู้สังคมศึกษา': 'หลักสูตร/สอนสังคม'
    };
    if (map[name]) return map[name];
    let s = String(name || '');
    if (s.includes(' : ')) s = s.split(' : ').slice(1).join(' : ').trim();
    return s.length > 14 ? s.slice(0, 13) + '…' : s;
  }

  let _masteryRadarMode = 'layers3';
  let _lastMasteryRadarCats = [];

  // ==========================================
  // User-Configurable Readiness Goals (Fixed Denominator vs Full Library)
  // ==========================================
  const DEFAULT_MASTERY_GOALS_STANDARD = {
    'ความสามารถในการคิดวิเคราะห์': 200,
    'ทักษะภาษาอังกฤษ': 150,
    'ความรู้และลักษณะการเป็นข้าราชการที่ดี': 150,
    'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน': 200,
    'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)': 200,
    'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา': 100
  };
  const DEFAULT_MASTERY_GOALS_FAST = {
    'ความสามารถในการคิดวิเคราะห์': 100,
    'ทักษะภาษาอังกฤษ': 75,
    'ความรู้และลักษณะการเป็นข้าราชการที่ดี': 75,
    'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน': 100,
    'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)': 100,
    'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา': 50
  };

  function _getMasteryGoalStorageKey() {
    const uid = (typeof currentUserProfile !== 'undefined' && currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid)
      ? currentUserProfile.uuid
      : 'guest';
    return `quizsilo_mastery_goals_v1_${uid}`;
  }

  function getUserMasteryGoalConfig() {
    const fallback = { mode: 'custom', targets: { ...DEFAULT_MASTERY_GOALS_STANDARD } };
    try {
      const raw = localStorage.getItem(_getMasteryGoalStorageKey());
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;
      const mode = parsed.mode === 'all' ? 'all' : 'custom';
      const targets = { ...DEFAULT_MASTERY_GOALS_STANDARD };
      if (parsed.targets && typeof parsed.targets === 'object') {
        Object.keys(targets).forEach(k => {
          const val = parsed.targets[k];
          if (val === 0 || val === 'all') {
            targets[k] = 0; // 0 = ทั้งหมดของคลัง (per-category)
          } else if (Number.isFinite(Number(val)) && Number(val) >= 10) {
            targets[k] = Math.round(Number(val));
          }
        });
      }
      return { mode, targets };
    } catch (_) {
      return fallback;
    }
  }

  function saveUserMasteryGoalConfig(cfg) {
    try {
      localStorage.setItem(_getMasteryGoalStorageKey(), JSON.stringify(cfg));
    } catch (_) {}
  }

  function resolveCategoryGoalInfo(catName, poolTotal, cfgArg) {
    const cfg = cfgArg || getUserMasteryGoalConfig();
    const total = Math.max(0, Number(poolTotal) || 0);
    if (cfg.mode === 'all') {
      return { target: total, isFullPool: true };
    }
    const rawVal = cfg.targets && Object.prototype.hasOwnProperty.call(cfg.targets, catName)
      ? cfg.targets[catName]
      : (DEFAULT_MASTERY_GOALS_STANDARD[catName] || 150);
    if (rawVal === 0 || rawVal === 'all') {
      return { target: total, isFullPool: true };
    }
    const target = Math.max(10, Math.round(Number(rawVal) || 150));
    return { target, isFullPool: false };
  }

  function isMasteryGoalUsingAllPool(cfgArg) {
    const cfg = cfgArg || getUserMasteryGoalConfig();
    if (cfg.mode === 'all') return true;
    return Object.keys(DEFAULT_MASTERY_GOALS_STANDARD).every(k => cfg.targets[k] === 0);
  }

  function openMasteryGoalModal() {
    const cfg = getUserMasteryGoalConfig();
    const selectedMajor = typeof getUserSelectedMajor === 'function' ? getUserSelectedMajor() : 'สังคมศึกษา';
    const shortMajor = typeof getShortMajorLabel === 'function' ? getShortMajorLabel(selectedMajor) : selectedMajor;

    // Lookup current library pool size per category from last rendered analytics
    const poolByCat = Object.create(null);
    (_lastMasteryRadarCats || []).forEach(c => { poolByCat[c.name] = Number(c.total) || 0; });

    const CAT_ROWS = [
      { key: 'ความสามารถในการคิดวิเคราะห์', label: 'ความสามารถในการคิดวิเคราะห์' },
      { key: 'ทักษะภาษาอังกฤษ', label: 'ทักษะภาษาอังกฤษ' },
      { key: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', label: 'ข้าราชการที่ดี' },
      { key: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', label: 'มาตรฐานการสอน' },
      { key: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', label: `วิชาเอก (${shortMajor})` },
      { key: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', label: 'กฎหมายการศึกษา' }
    ];

    const rowsHtml = CAT_ROWS.map((row, i) => {
      const poolCnt = poolByCat[row.key] || 0;
      const gInfo = resolveCategoryGoalInfo(row.key, poolCnt, cfg);
      const isFull = gInfo.isFullPool;
      const inputVal = isFull ? (poolCnt || DEFAULT_MASTERY_GOALS_STANDARD[row.key]) : gInfo.target;
      const colorHex = typeof getQuizSiloCatColorHex === 'function' ? getQuizSiloCatColorHex(row.key) : '#4f46e5';
      return `
        <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80" data-goal-row="${i}" data-cat-key="${escapeHtml(row.key)}" data-pool="${poolCnt}">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${colorHex}"></span>
              <span class="text-xs font-extrabold text-slate-800 truncate">${escapeHtml(row.label)}</span>
            </div>
            <div class="text-[10.5px] text-slate-400 pl-4 tabular-nums">ในคลังมี ${poolCnt.toLocaleString()} ข้อ</div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <input type="number" min="10" max="9999" step="10"
              id="goal-input-${i}"
              value="${inputVal}"
              ${isFull ? 'disabled' : ''}
              class="w-20 px-2 py-1.5 rounded-lg border text-xs font-extrabold text-center tabular-nums transition-colors ${isFull ? 'bg-slate-100 text-slate-400 border-slate-200' : 'bg-white text-slate-900 border-slate-300 focus:border-brand-500 focus:outline-none'}" />
            <button type="button" id="goal-all-btn-${i}" data-is-full="${isFull ? '1' : '0'}"
              class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer shrink-0 ${isFull ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}">
              ทั้งคลัง
            </button>
          </div>
        </div>`;
    }).join('');

    Swal.fire({
      width: '540px',
      showCloseButton: true,
      showCancelButton: true,
      confirmButtonText: 'บันทึกเป้าหมาย',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      customClass: { popup: 'rounded-3xl p-4 sm:p-6' },
      html: `
        <div class="text-left space-y-3.5">
          <div class="pr-6">
            <h3 class="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <span>🎯 กำหนดเป้าหมายความพร้อม</span>
            </h3>
            <p class="text-xs text-slate-500 mt-0.5 leading-relaxed">
              แยก <b>ระดับความพร้อม</b> ออกจากขนาดคลัง — ตัวหารจะนิ่งแม้มีการอัปโหลดข้อสอบใหม่เพิ่ม หรือเลือก <b>ทั้งคลัง</b> ก็ได้
            </p>
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" id="goal-preset-standard" class="px-2 py-2 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-[11px] font-extrabold transition cursor-pointer">
              มาตรฐาน<div class="text-[10px] font-semibold opacity-80">1,000 ข้อ (แนะนำ)</div>
            </button>
            <button type="button" id="goal-preset-fast" class="px-2 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-extrabold transition cursor-pointer">
              เร่งด่วน<div class="text-[10px] font-semibold text-slate-400">500 ข้อ</div>
            </button>
            <button type="button" id="goal-preset-all" class="px-2 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-extrabold transition cursor-pointer">
              ทั้งคลัง<div class="text-[10px] font-semibold text-slate-400">ตามจำนวนจริง</div>
            </button>
          </div>

          <div class="space-y-2 max-h-[46vh] overflow-y-auto pr-0.5">${rowsHtml}</div>

          <div class="flex items-center justify-between px-3 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 text-xs">
            <span class="font-bold text-indigo-900">เป้าหมายรวมทั้ง 6 หมวด</span>
            <span id="goal-modal-total-label" class="font-black text-indigo-700 tabular-nums">-</span>
          </div>
        </div>
      `,
      didOpen: () => {
        const popup = Swal.getPopup();
        if (!popup) return;
        const rows = Array.from(popup.querySelectorAll('[data-goal-row]'));
        const totalLbl = popup.querySelector('#goal-modal-total-label');

        const syncRowVisual = (rowEl, isFull) => {
          const idx = rowEl.getAttribute('data-goal-row');
          const inp = popup.querySelector(`#goal-input-${idx}`);
          const btn = popup.querySelector(`#goal-all-btn-${idx}`);
          if (!inp || !btn) return;
          btn.setAttribute('data-is-full', isFull ? '1' : '0');
          btn.className = isFull
            ? 'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer shrink-0 bg-brand-600 text-white border-brand-600'
            : 'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer shrink-0 bg-white text-slate-600 border-slate-200 hover:bg-slate-100';
          inp.disabled = isFull;
          inp.className = isFull
            ? 'w-20 px-2 py-1.5 rounded-lg border text-xs font-extrabold text-center tabular-nums transition-colors bg-slate-100 text-slate-400 border-slate-200'
            : 'w-20 px-2 py-1.5 rounded-lg border text-xs font-extrabold text-center tabular-nums transition-colors bg-white text-slate-900 border-slate-300 focus:border-brand-500 focus:outline-none';
          if (isFull) {
            const p = Number(rowEl.getAttribute('data-pool')) || 0;
            if (p > 0) inp.value = p;
          }
        };

        const updateTotal = () => {
          let sum = 0;
          let allFull = true;
          rows.forEach((rowEl) => {
            const idx = rowEl.getAttribute('data-goal-row');
            const inp = popup.querySelector(`#goal-input-${idx}`);
            const btn = popup.querySelector(`#goal-all-btn-${idx}`);
            const isFull = btn?.getAttribute('data-is-full') === '1';
            if (!isFull) allFull = false;
            const poolCnt = Number(rowEl.getAttribute('data-pool')) || 0;
            const val = isFull ? poolCnt : Math.max(10, parseInt(inp?.value, 10) || 0);
            sum += val;
          });
          if (totalLbl) {
            totalLbl.textContent = allFull
              ? `ทั้งหมดของคลัง (${sum.toLocaleString()} ข้อ)`
              : `${sum.toLocaleString()} ข้อ`;
          }
        };

        rows.forEach((rowEl) => {
          const idx = rowEl.getAttribute('data-goal-row');
          const inp = popup.querySelector(`#goal-input-${idx}`);
          const btn = popup.querySelector(`#goal-all-btn-${idx}`);
          btn?.addEventListener('click', () => {
            const nextFull = btn.getAttribute('data-is-full') !== '1';
            syncRowVisual(rowEl, nextFull);
            if (!nextFull && inp) {
              const key = rowEl.getAttribute('data-cat-key');
              inp.value = DEFAULT_MASTERY_GOALS_STANDARD[key] || 150;
              inp.focus();
            }
            updateTotal();
          });
          inp?.addEventListener('input', updateTotal);
        });

        const applyPreset = (presetMap, isAll) => {
          rows.forEach((rowEl) => {
            const idx = rowEl.getAttribute('data-goal-row');
            const key = rowEl.getAttribute('data-cat-key');
            const inp = popup.querySelector(`#goal-input-${idx}`);
            syncRowVisual(rowEl, isAll);
            if (!isAll && inp && presetMap[key]) {
              inp.value = presetMap[key];
            }
          });
          updateTotal();
        };

        popup.querySelector('#goal-preset-standard')?.addEventListener('click', () => applyPreset(DEFAULT_MASTERY_GOALS_STANDARD, false));
        popup.querySelector('#goal-preset-fast')?.addEventListener('click', () => applyPreset(DEFAULT_MASTERY_GOALS_FAST, false));
        popup.querySelector('#goal-preset-all')?.addEventListener('click', () => applyPreset({}, true));

        updateTotal();
      },
      preConfirm: () => {
        const popup = Swal.getPopup();
        if (!popup) return null;
        const rows = Array.from(popup.querySelectorAll('[data-goal-row]'));
        const targets = {};
        let allFull = true;
        rows.forEach((rowEl) => {
          const idx = rowEl.getAttribute('data-goal-row');
          const key = rowEl.getAttribute('data-cat-key');
          const inp = popup.querySelector(`#goal-input-${idx}`);
          const btn = popup.querySelector(`#goal-all-btn-${idx}`);
          const isFull = btn?.getAttribute('data-is-full') === '1';
          if (isFull) {
            targets[key] = 0;
          } else {
            allFull = false;
            const n = Math.max(10, Math.min(9999, parseInt(inp?.value, 10) || DEFAULT_MASTERY_GOALS_STANDARD[key] || 150));
            targets[key] = n;
          }
        });
        return { mode: allFull ? 'all' : 'custom', targets };
      }
    }).then((result) => {
      if (result.isConfirmed && result.value) {
        saveUserMasteryGoalConfig(result.value);
        if (typeof rerenderMasteryForCurrentMajor === 'function') {
          rerenderMasteryForCurrentMajor();
        }
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: result.value.mode === 'all' ? 'ตั้งเป้าหมายเป็น "ทั้งหมดของคลัง" แล้ว' : 'บันทึกเป้าหมายความพร้อมแล้ว',
          showConfirmButton: false,
          timer: 2000
        });
      }
    });
  }
  window.openMasteryGoalModal = openMasteryGoalModal;
  let _prevMasteryAxesMap = null;
  let _prevMasterySummary = null;
  let _prevMasteryUserId = null;
  let _radarAnimRafId = null;
  let _radarDeltaClearTimer = null;
  let _activeMasteryRadarDeltas = null;  // { userId, deltas, expiresAt }
  let _activeMasterySummaryDelta = null; // { userId, dSeenTotal, expiresAt }
  let _summaryDeltaClearTimer = null;
  const MASTERY_DELTA_HOLD_MS = 25000;   // ค้างแสดง (+N) 25 วินาที

  function buildGenericRadarSvg(axesList, { mode = 'accuracy', minSample = 10, maxR = 88, cx = 180, cy = 136, viewW = 360, viewH = 272, expanded = false, deltas = null, ariaLabel = 'Radar Chart' } = {}) {
    const n = axesList.length;
    if (n < 3) return '';
    const isCov = mode === 'coverage';
    const isLayers3 = mode === 'layers3';

    const effViewW = expanded ? 540 : (isLayers3 ? 395 : viewW);
    const effViewH = expanded ? 390 : (isLayers3 ? 286 : viewH);
    const effCx = expanded ? 270 : (isLayers3 ? 197 : cx);
    const effCy = expanded ? 195 : (isLayers3 ? 143 : cy);
    const effMaxR = expanded ? 132 : (isLayers3 ? 88 : maxR);

    const getPoint = (idx, ratio) => {
      const angle = (-Math.PI / 2) + (idx * 2 * Math.PI / n);
      return [effCx + Math.cos(angle) * effMaxR * ratio, effCy + Math.sin(angle) * effMaxR * ratio];
    };
    const polyPoints = (ratios) => ratios.map((r, i) => getPoint(i, r).map(v => v.toFixed(1)).join(',')).join(' ');

    if (isLayers3) {
      // Option B: 3-Layer Normalized 0-100% per category (100% = full pool of each category)
      const ringsHtml = [0.25, 0.5, 0.75, 1.0].map((r, idx) => {
        const [tx, ty] = getPoint(0, r);
        const pctLbl = `${Math.round(r * 100)}%`;
        return `
          <polygon points="${polyPoints(Array(n).fill(r))}" fill="${idx === 3 ? 'rgba(148,163,184,0.08)' : 'none'}" stroke="${idx === 3 ? '#64748b' : '#e2e8f0'}" stroke-width="${idx === 3 ? (expanded ? 1.8 : 1.5) : 1}" ${idx === 3 ? 'stroke-dasharray="4,2"' : ''} />
          <text x="${(tx + 4).toFixed(1)}" y="${(ty + 9).toFixed(1)}" font-size="${expanded ? '10' : '8.5'}" font-weight="700" fill="#94a3b8">${pctLbl}</text>
        `;
      }).join('');

      const spokes = axesList.map((_, i) => {
        const [x, y] = getPoint(i, 1);
        return `<line x1="${effCx}" y1="${effCy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />`;
      }).join('');

      const values = axesList.map(ax => {
        const total = Math.max(0, Number(ax.total) || 0);
        const denom = Math.max(0, Number(ax.goalTarget ?? ax.total) || 0);
        const seen = Math.max(0, Number(ax.seen) || 0);
        const correct = Math.min(seen, Math.max(0, Number(ax.correct) || 0));
        const seenRatio = denom > 0 ? Math.min(1, seen / denom) : 0;
        const correctRatio = denom > 0 ? Math.min(1, correct / denom) : 0;
        return {
          label: ax.label,
          total,
          denom,
          isFullPool: Boolean(ax.isFullPool),
          seen,
          correct,
          seenPct: Math.round(seenRatio * 100),
          correctPct: Math.round(correctRatio * 100),
          rSeen: seen > 0 ? Math.max(0.04, Math.min(1, seenRatio)) : 0.02,
          rCorrect: correct > 0 ? Math.max(0.03, Math.min(1, correctRatio)) : 0.015
        };
      });

      const polySeen = values.some(v => v.seen > 0)
        ? `<polygon points="${polyPoints(values.map(v => v.rSeen))}" fill="rgba(14,165,233,0.22)" stroke="#0284c7" stroke-width="${expanded ? 2.4 : 2}" stroke-linejoin="round" />`
        : '';
      const polyCorrect = values.some(v => v.correct > 0)
        ? `<polygon points="${polyPoints(values.map(v => v.rCorrect))}" fill="rgba(16,185,129,0.32)" stroke="#059669" stroke-width="${expanded ? 2.6 : 2.2}" stroke-linejoin="round" />`
        : '';

      const dots = values.map((v, i) => {
        const [xs, ys] = getPoint(i, v.rSeen);
        const [xc, yc] = getPoint(i, v.rCorrect);
        const rS = expanded ? 4 : 3;
        const rC = expanded ? 4.4 : 3.3;
        return `
          ${v.seen > 0 ? `<circle cx="${xs.toFixed(1)}" cy="${ys.toFixed(1)}" r="${rS}" fill="#0284c7" stroke="#ffffff" stroke-width="1.3" />` : ''}
          ${v.correct > 0 ? `<circle cx="${xc.toFixed(1)}" cy="${yc.toFixed(1)}" r="${rC}" fill="#059669" stroke="#ffffff" stroke-width="1.4" />` : ''}
        `;
      }).join('');

      const labels = values.map((v, i) => {
        const [lx, ly] = getPoint(i, expanded ? 1.24 : 1.27);
        const anchor = Math.abs(lx - effCx) < 14 ? 'middle' : (lx > effCx ? 'start' : 'end');
        const dy = ly < effCy - (effMaxR * 0.55) ? (expanded ? -6 : -3) : (ly > effCy + (effMaxR * 0.55) ? (expanded ? 10 : 7) : 2);
        const titleFs = expanded ? '13' : '11';
        const subFs = expanded ? '11' : '9.2';
        const denomLbl = v.isFullPool ? 'คลัง' : 'เป้า';
        const subLine = expanded
          ? `<tspan fill="#059669">ถูก ${v.correct}</tspan><tspan fill="#94a3b8"> / </tspan><tspan fill="#0284c7">ทำ ${v.seen}</tspan><tspan fill="#94a3b8"> / </tspan><tspan fill="#64748b">${denomLbl} ${v.denom}</tspan>`
          : `<tspan fill="#059669">${v.correct}</tspan><tspan fill="#94a3b8">/</tspan><tspan fill="#0284c7">${v.seen}</tspan><tspan fill="#94a3b8">/</tspan><tspan fill="#64748b">${v.denom}</tspan>`;
        const dInfo = deltas && deltas[v.label];
        const deltaTag = dInfo && dInfo.dSeen > 0
          ? ` <tspan fill="#059669" font-weight="900" font-size="${expanded ? '12.5' : '10.8'}">(+${dInfo.dSeen})</tspan>`
          : '';
        return `
          <text x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}" font-size="${titleFs}" font-weight="800" fill="#1e293b">${escapeHtml(v.label)}${deltaTag}</text>
          <text x="${lx.toFixed(1)}" y="${(ly + dy + (expanded ? 16 : 13)).toFixed(1)}" text-anchor="${anchor}" font-size="${subFs}" font-weight="700">${subLine}</text>`;
      }).join('');

      return `
        <svg viewBox="0 0 ${effViewW} ${effViewH}" class="w-full h-auto overflow-visible" role="img" aria-label="${escapeHtml(ariaLabel)}">
          ${ringsHtml}
          ${spokes}
          ${polySeen}
          ${polyCorrect}
          ${dots}
          ${labels}
        </svg>`;
    }

    const rings = [0.25, 0.5, 0.75, 1.0].map(r =>
      `<polygon points="${polyPoints(Array(n).fill(r))}" fill="none" stroke="#e2e8f0" stroke-width="1" />`
    ).join('');
    const passRing = isCov
      ? ''
      : `<polygon points="${polyPoints(Array(n).fill(0.7))}" fill="none" stroke="#10b981" stroke-width="1.35" stroke-dasharray="4,3" opacity="0.85" />`;
    const spokes = axesList.map((_, i) => {
      const [x, y] = getPoint(i, 1);
      return `<line x1="${effCx}" y1="${effCy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />`;
    }).join('');

    const values = axesList.map(ax => {
      const total = Number(ax.goalTarget ?? ax.total) || 0;
      const seen = Number(ax.seen) || 0;
      const covPct = total > 0 ? Math.max(0, Math.min(100, Number(ax.coveragePct ?? ((seen / total) * 100)))) : 0;
      const hasCov = seen > 0 && total > 0;
      const covRatio = hasCov ? Math.max(0.06, Math.min(1, covPct / 100)) : 0.04;

      const hasAcc = seen >= minSample && ax.accuracyPct !== null;
      const accPct = hasAcc ? Math.max(0, Math.min(100, Number(ax.accuracyPct))) : 0;
      const accRatio = hasAcc ? Math.max(0.06, Math.min(1, accPct / 100)) : 0.05;

      return {
        label: ax.label,
        seen,
        total,
        hasEnough: isCov ? hasCov : hasAcc,
        pct: isCov ? covPct : accPct,
        ratio: isCov ? covRatio : accRatio
      };
    });

    const polyFill = isCov ? 'rgba(14,165,233,0.20)' : 'rgba(79,70,229,0.20)';
    const polyStroke = isCov ? '#0284c7' : '#4f46e5';
    const dataPolys = values.some(v => v.hasEnough)
      ? `<polygon points="${polyPoints(values.map(v => v.ratio))}" fill="${polyFill}" stroke="${polyStroke}" stroke-width="${expanded ? 2.6 : 2.2}" stroke-linejoin="round" />`
      : '';

    const dots = values.map((v, i) => {
      const [x, y] = getPoint(i, v.ratio);
      const fill = isCov
        ? (!v.hasEnough ? '#cbd5e1' : (v.pct >= 80 ? '#10b981' : (v.pct < 25 ? '#f59e0b' : '#0284c7')))
        : (!v.hasEnough ? '#cbd5e1' : (v.pct < 70 ? '#e11d48' : (v.pct >= 80 ? '#10b981' : '#4f46e5')));
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${v.hasEnough ? (expanded ? 5 : 4) : 3}" fill="${fill}" stroke="#ffffff" stroke-width="1.5" />`;
    }).join('');

    const labels = values.map((v, i) => {
      const [lx, ly] = getPoint(i, 1.24);
      const anchor = Math.abs(lx - effCx) < 12 ? 'middle' : (lx > effCx ? 'start' : 'end');
      const dy = ly < effCy - (effMaxR * 0.55) ? (expanded ? -5 : -2) : (ly > effCy + (effMaxR * 0.55) ? (expanded ? 9 : 6) : 2);
      const subTxt = isCov
        ? (v.total > 0 ? `${Math.round(v.pct)}% (${v.seen}/${v.total})` : 'ไม่มีข้อสอบ')
        : (v.hasEnough ? `${Math.round(v.pct)}%` : (v.seen > 0 ? `รอ (${v.seen}/${minSample})` : 'ยังไม่เริ่ม'));
      const subColor = isCov
        ? (!v.hasEnough ? '#94a3b8' : (v.pct >= 80 ? '#059669' : (v.pct < 25 ? '#d97706' : '#0284c7')))
        : (!v.hasEnough ? '#94a3b8' : (v.pct < 70 ? '#e11d48' : (v.pct >= 80 ? '#059669' : '#4f46e5')));
      return `
        <text x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}" font-size="${expanded ? '13' : '11'}" font-weight="700" fill="#334155">${escapeHtml(v.label)}</text>
        <text x="${lx.toFixed(1)}" y="${(ly + dy + (expanded ? 16 : 13)).toFixed(1)}" text-anchor="${anchor}" font-size="${expanded ? '11.5' : (isCov ? '9.5' : '10')}" font-weight="700" fill="${subColor}">${subTxt}</text>`;
    }).join('');

    return `
      <svg viewBox="0 0 ${effViewW} ${effViewH}" class="w-full h-auto overflow-visible" role="img" aria-label="${escapeHtml(ariaLabel)}">
        ${rings}
        ${spokes}
        ${passRing}
        ${dataPolys}
        ${dots}
        ${labels}
      </svg>`;
  }

  function buildInlineMajorSwitchHtml(selectedMajor) {
    const majorMap = (typeof window !== 'undefined' && window.QUIZSILO_MAJOR_SUB_CATEGORIES_MAP) || {};
    const majors = Object.keys(majorMap);
    if (majors.length === 0) return '';
    return `
      <select onchange="handleInlineMajorSwitch(this.value)" onclick="event.stopPropagation()" title="เปลี่ยนวิชาเอกที่แสดง"
        class="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-brand-500/30 cursor-pointer shrink-0">
        ${majors.map(m => `<option value="${escapeHtml(m)}"${m === selectedMajor ? ' selected' : ''}>เอก${escapeHtml(m)}</option>`).join('')}
      </select>
    `;
  }

  function buildMasteryRadarAxes(cats) {
    const selectedMajor = typeof getUserSelectedMajor === 'function' ? getUserSelectedMajor() : 'สังคมศึกษา';
    const shortMajor = typeof getShortMajorLabel === 'function' ? getShortMajorLabel(selectedMajor) : selectedMajor;
    const AXES = [
      { key: 'ความสามารถในการคิดวิเคราะห์', label: 'คิดวิเคราะห์' },
      { key: 'ทักษะภาษาอังกฤษ', label: 'ภาษาอังกฤษ' },
      { key: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', label: 'ข้าราชการที่ดี' },
      { key: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', label: 'การสอน' },
      { key: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', label: `วิชาเอก (${shortMajor})` },
      { key: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', label: 'กฎหมายฯ' }
    ];
    const catByName = Object.create(null);
    (cats || []).forEach(c => { catByName[c.name] = c; });

    const goalCfg = getUserMasteryGoalConfig();
    return AXES.map(ax => {
      const c = catByName[ax.key];
      const seen = c ? (c.seen || 0) : 0;
      const total = c ? (c.total || 0) : 0;
      const wrong = c ? (c.wrong || 0) : 0;
      const correct = c && typeof c.correct === 'number' ? c.correct : Math.max(0, seen - wrong);
      const gInfo = resolveCategoryGoalInfo(ax.key, total, goalCfg);
      const goalTarget = gInfo.target;
      return {
        fullName: ax.key,
        label: ax.label,
        seen,
        total,
        goalTarget,
        isFullPool: gInfo.isFullPool,
        correct,
        wrong,
        accuracyPct: c ? c.accuracyPct : null,
        coveragePct: goalTarget > 0 ? Math.min(100, Math.round((seen / goalTarget) * 1000) / 10) : 0
      };
    });
  }

  function getMasteryRadarLegendHtml(mode) {
    const isAllPool = isMasteryGoalUsingAllPool();
    if (mode === 'layers3') {
      const outerText = isAllPool ? 'คลังทั้งหมด (100% ทุกหมวด)' : 'เป้าหมายที่ตั้งไว้ (100% ทุกหมวด)';
      const denomText = isAllPool ? 'คลัง' : 'เป้า';
      return `
        <div class="bg-white/90 rounded-xl border border-slate-200/80 px-2.5 py-2 space-y-1">
          <div class="flex items-center justify-center gap-x-3 gap-y-1 flex-wrap text-[10px] font-bold text-slate-600">
            <span class="inline-flex items-center gap-1"><span class="w-3 h-0.5 border-t-2 border-dashed border-slate-500 inline-block"></span>${outerText}</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block"></span>% ทำไปแล้ว</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block"></span>% ตอบถูก</span>
          </div>
          <div class="text-[9.5px] text-slate-400 text-center">ตัวเลขปลายแกน = <span class="text-emerald-600 font-bold">ถูก</span> / <span class="text-sky-600 font-bold">ทำแล้ว</span> / <span class="text-slate-500 font-bold">${denomText}</span> • ช่องว่างฟ้า→เขียวคือข้อที่ยังผิด</div>
        </div>
      `;
    }
    if (mode === 'coverage') {
      return isAllPool
        ? `<p class="text-center text-[10px] text-slate-500">สัดส่วนข้อสอบที่ทำไปแล้วเทียบกับข้อสอบทั้งหมดในแต่ละหมวด (Unique)</p>`
        : `<p class="text-center text-[10px] text-slate-500">ระดับความพร้อมเทียบกับเป้าหมายจำนวนข้อที่ตั้งไว้ในแต่ละหมวด (Unique)</p>`;
    }
    return `<p class="text-center text-[10px] text-slate-500">เส้นประสีเขียว = เกณฑ์ 70% • หมวดที่ทำ &lt; 10 ข้อแสดง "รอข้อมูล"</p>`;
  }

  function setMasteryRadarMode(mode) {
    _masteryRadarMode = (mode === 'accuracy' || mode === 'coverage' || mode === 'layers3') ? mode : 'layers3';
    const btnL3 = document.getElementById('btn-radar-mode-layers3');
    const btnAcc = document.getElementById('btn-radar-mode-accuracy');
    const btnCov = document.getElementById('btn-radar-mode-coverage');
    const captionEl = document.getElementById('mastery-radar-caption');

    const idleCls = 'px-2.5 py-0.5 rounded-full text-slate-500 hover:text-slate-700 transition-all cursor-pointer';
    const actIndigo = 'px-2.5 py-0.5 rounded-full bg-white text-brand-700 shadow-2xs transition-all cursor-pointer';
    const actSky = 'px-2.5 py-0.5 rounded-full bg-white text-sky-700 shadow-2xs transition-all cursor-pointer';

    if (btnL3) btnL3.className = _masteryRadarMode === 'layers3' ? actIndigo : idleCls;
    if (btnAcc) btnAcc.className = _masteryRadarMode === 'accuracy' ? actIndigo : idleCls;
    if (btnCov) btnCov.className = _masteryRadarMode === 'coverage' ? actSky : idleCls;
    if (captionEl) captionEl.innerHTML = getMasteryRadarLegendHtml(_masteryRadarMode);

    renderMasteryRadarChart(_lastMasteryRadarCats);
  }

  function renderMasteryRadarChart(cats, animateFromPrev = false) {
    _lastMasteryRadarCats = cats || [];
    const container = document.getElementById('mastery-radar-container');
    const captionEl = document.getElementById('mastery-radar-caption');
    if (!container) return false;

    if (_radarAnimRafId) {
      cancelAnimationFrame(_radarAnimRafId);
      _radarAnimRafId = null;
    }
    if (_radarDeltaClearTimer) {
      clearTimeout(_radarDeltaClearTimer);
      _radarDeltaClearTimer = null;
    }

    const currentUid = (currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid) ? currentUserProfile.uuid : 'guest';
    const targetAxes = buildMasteryRadarAxes(cats);
    const ariaLabel = _masteryRadarMode === 'layers3'
      ? 'กราฟใยแมงมุม 3 ชั้น ภาพรวมคลัง ทำแล้ว และตอบถูก'
      : (_masteryRadarMode === 'coverage'
          ? 'กราฟใยแมงมุมความครอบคลุมคลังข้อสอบ 6 ด้าน'
          : 'กราฟใยแมงมุมความแม่นยำ 6 ด้าน');

    const getActiveRadarDeltas = () => (
      _activeMasteryRadarDeltas &&
      _activeMasteryRadarDeltas.userId === currentUid &&
      Date.now() < _activeMasteryRadarDeltas.expiresAt
    ) ? _activeMasteryRadarDeltas.deltas : null;

    const armRadarDeltaClearTimer = () => {
      if (_radarDeltaClearTimer) {
        clearTimeout(_radarDeltaClearTimer);
        _radarDeltaClearTimer = null;
      }
      if (!_activeMasteryRadarDeltas || _activeMasteryRadarDeltas.userId !== currentUid) return;
      const waitMs = Math.max(1000, _activeMasteryRadarDeltas.expiresAt - Date.now());
      _radarDeltaClearTimer = setTimeout(() => {
        _radarDeltaClearTimer = null;
        _activeMasteryRadarDeltas = null;
        const cEl = document.getElementById('mastery-radar-container');
        if (cEl && _lastMasteryRadarCats) {
          cEl.innerHTML = buildGenericRadarSvg(buildMasteryRadarAxes(_lastMasteryRadarCats), {
            mode: _masteryRadarMode,
            minSample: 10,
            ariaLabel
          });
        }
      }, waitMs);
    };

    const examDeltaInfo = window._pendingMasteryExamDelta;
    const isRecentExam = Boolean(examDeltaInfo && (Date.now() - examDeltaInfo.ts) < 5 * 60 * 1000);
    const maxPlausibleDelta = isRecentExam ? Math.max((examDeltaInfo.count || 20) + 10, 30) : 0;

    let hasChange = false;
    let totalPosDelta = 0;
    const deltas = {};
    if (animateFromPrev && isRecentExam && _prevMasteryAxesMap && _prevMasteryUserId === currentUid && currentUid !== 'guest') {
      targetAxes.forEach(ax => {
        const prev = _prevMasteryAxesMap[ax.label];
        if (prev && (prev.seen !== ax.seen || prev.correct !== ax.correct)) {
          const dSeen = ax.seen - prev.seen;
          const dCorrect = ax.correct - prev.correct;
          if (dSeen > 0) totalPosDelta += dSeen;
          hasChange = true;
          deltas[ax.label] = { dSeen, dCorrect };
        }
      });
      // Sanity guard: never show bogus huge deltas (e.g. from stale/pre-auth snapshot)
      if (totalPosDelta > maxPlausibleDelta) {
        hasChange = false;
      }
    }

    const saveSnapshot = () => {
      if (currentUid === 'guest') return;
      const snap = Object.create(null);
      targetAxes.forEach(ax => {
        snap[ax.label] = {
          seen: ax.seen,
          correct: ax.correct,
          total: ax.total,
          accuracyPct: ax.accuracyPct,
          coveragePct: ax.coveragePct
        };
      });
      _prevMasteryAxesMap = snap;
      _prevMasteryUserId = currentUid;
    };

    if (hasChange && typeof requestAnimationFrame === 'function') {
      _activeMasteryRadarDeltas = { userId: currentUid, deltas, expiresAt: Date.now() + MASTERY_DELTA_HOLD_MS };
      const startMap = _prevMasteryAxesMap;
      const durationMs = 1000;
      const startTime = performance.now();

      const tick = (now) => {
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const ease = 1 - Math.pow(1 - rawT, 3); // easeOutCubic

        const interpAxes = targetAxes.map(ax => {
          const prev = startMap[ax.label] || ax;
          const seen = Math.round(prev.seen + (ax.seen - prev.seen) * ease);
          const correct = Math.round(prev.correct + (ax.correct - prev.correct) * ease);
          const denom = ax.goalTarget || ax.total || 0;
          const cov = denom > 0 ? Math.min(100, Math.round((seen / denom) * 1000) / 10) : 0;
          const acc = (prev.accuracyPct !== null && ax.accuracyPct !== null)
            ? Number((prev.accuracyPct + (ax.accuracyPct - prev.accuracyPct) * ease).toFixed(1))
            : ax.accuracyPct;
          return {
            ...ax,
            seen,
            correct,
            coveragePct: cov,
            accuracyPct: acc
          };
        });

        container.innerHTML = buildGenericRadarSvg(interpAxes, {
          mode: _masteryRadarMode,
          minSample: 10,
          deltas,
          ariaLabel
        });

        if (rawT < 1) {
          _radarAnimRafId = requestAnimationFrame(tick);
        } else {
          _radarAnimRafId = null;
          saveSnapshot();
          armRadarDeltaClearTimer();
        }
      };

      _radarAnimRafId = requestAnimationFrame(tick);
    } else {
      const activeDeltas = getActiveRadarDeltas();
      container.innerHTML = buildGenericRadarSvg(targetAxes, {
        mode: _masteryRadarMode,
        minSample: 10,
        deltas: activeDeltas,
        ariaLabel
      });
      if (activeDeltas) armRadarDeltaClearTimer();
      saveSnapshot();
    }

    if (captionEl) captionEl.innerHTML = getMasteryRadarLegendHtml(_masteryRadarMode);
    return hasChange;
  }

  function openMasteryRadarFullscreen() {
    const currentUid = (currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid) ? currentUserProfile.uuid : 'guest';
    const activeDeltas = (
      _activeMasteryRadarDeltas &&
      _activeMasteryRadarDeltas.userId === currentUid &&
      Date.now() < _activeMasteryRadarDeltas.expiresAt
    ) ? _activeMasteryRadarDeltas.deltas : null;
    const axesData = buildMasteryRadarAxes(_lastMasteryRadarCats);
    const svgHtml = buildGenericRadarSvg(axesData, {
      mode: _masteryRadarMode,
      minSample: 10,
      expanded: true,
      deltas: activeDeltas,
      ariaLabel: 'กราฟใยแมงมุมแบบขยายเต็มจอ'
    });

    const modeLabel = _masteryRadarMode === 'layers3'
      ? 'ภาพรวม 3 ชั้น (สเกล 0–100% ทุกหมวด)'
      : (_masteryRadarMode === 'coverage' ? 'ความครอบคลุมคลัง (%)' : 'ความแม่นยำรายหมวด (%)');

    const tableRows = axesData.map(a => {
      const accTxt = a.seen >= 10 && a.accuracyPct !== null
        ? `<span class="font-extrabold ${a.accuracyPct < 70 ? 'text-rose-600' : (a.accuracyPct >= 80 ? 'text-emerald-600' : 'text-indigo-600')}">${a.accuracyPct}%</span>`
        : `<span class="text-slate-400">รอ (${a.seen}/10)</span>`;
      const goalTxt = a.isFullPool
        ? `<span class="text-slate-500">${a.total.toLocaleString()}</span>`
        : `<span class="text-brand-700 font-extrabold">${a.goalTarget.toLocaleString()}</span><span class="text-[10px] text-slate-400 block">คลัง ${a.total.toLocaleString()}</span>`;
      return `
        <tr class="border-t border-slate-100 text-xs">
          <td class="py-2 px-2.5 font-bold text-slate-800 text-left">${escapeHtml(a.label)}</td>
          <td class="py-2 px-2 text-center font-semibold">${goalTxt}</td>
          <td class="py-2 px-2 text-center font-bold text-sky-600">${a.seen.toLocaleString()}</td>
          <td class="py-2 px-2 text-center font-bold text-emerald-600">${a.correct.toLocaleString()}</td>
          <td class="py-2 px-2 text-center font-bold ${a.wrong > 0 ? 'text-rose-600' : 'text-slate-300'}">${a.wrong.toLocaleString()}</td>
          <td class="py-2 px-2 text-center">${accTxt}</td>
        </tr>`;
    }).join('');

    Swal.fire({
      width: '780px',
      showCloseButton: true,
      showConfirmButton: false,
      customClass: { popup: 'rounded-3xl p-4 sm:p-6' },
      html: `
        <div class="text-left space-y-4">
          <div class="flex items-center justify-between gap-2 pr-6">
            <div>
              <h3 class="text-base sm:text-lg font-extrabold text-slate-900">📊 สมดุล 6 ด้าน — ${modeLabel}</h3>
              <p class="text-xs text-slate-500">มุมมองขยายเต็มจอพร้อมตารางสรุปตัวเลขรายหมวด</p>
            </div>
          </div>

          <div class="bg-slate-50/80 rounded-2xl border border-slate-200/80 p-3 sm:p-5 flex flex-col items-center">
            <div class="w-full max-w-[540px]">${svgHtml}</div>
            <div class="w-full max-w-[520px] mt-2">${getMasteryRadarLegendHtml(_masteryRadarMode)}</div>
          </div>

          <div class="overflow-x-auto rounded-2xl border border-slate-200/80">
            <table class="w-full border-collapse bg-white">
              <thead>
                <tr class="bg-slate-50 text-[11px] font-extrabold text-slate-500">
                  <th class="py-2 px-2.5 text-left">หมวดหมู่</th>
                  <th class="py-2 px-2 text-center">เป้าหมาย / คลัง</th>
                  <th class="py-2 px-2 text-center text-sky-700">ทำไปแล้ว</th>
                  <th class="py-2 px-2 text-center text-emerald-700">ตอบถูก</th>
                  <th class="py-2 px-2 text-center text-rose-600">ผิดค้าง</th>
                  <th class="py-2 px-2 text-center">แม่นยำ</th>
                </tr>
              </thead>
              <tbody>${tableRows}</tbody>
            </table>
          </div>
        </div>
      `
    });
  }

  // ==========================================
  // Personal 6-Category Practice Trend Chart (Point A: Top of History Tab)
  // ==========================================
  const USER_PRACTICE_CAT_META = QUIZSILO_CANONICAL_CAT_META.map(c => ({ short: c.short, color: c.color }));
  let _userPracticeTrendData = null;
  let _userPracticeDays = 14;
  let _userPracticeMode = 'daily';
  let _userPracticeStacked = false;
  const _userPracticeHiddenCats = new Set();

  function _syncUserPracticeChartPills() {
    const activeCls = 'px-2.5 py-0.5 rounded-full bg-white text-brand-700 shadow-2xs transition-all cursor-pointer';
    const idleCls = 'px-2.5 py-0.5 rounded-full text-slate-500 hover:text-slate-800 transition-all cursor-pointer';
    [7, 14, 30].forEach(d => {
      const el = document.getElementById(`btn-user-pr-days-${d}`);
      if (el) el.className = (_userPracticeDays === d) ? activeCls : idleCls;
    });
    const elDaily = document.getElementById('btn-user-pr-mode-daily');
    const elCum = document.getElementById('btn-user-pr-mode-cum');
    if (elDaily) elDaily.className = (_userPracticeMode === 'daily') ? activeCls : idleCls;
    if (elCum) elCum.className = (_userPracticeMode === 'cumulative') ? activeCls : idleCls;

    const elLines = document.getElementById('btn-user-pr-style-lines');
    const elStacked = document.getElementById('btn-user-pr-style-stacked');
    if (elLines) elLines.className = !_userPracticeStacked ? activeCls : idleCls;
    if (elStacked) elStacked.className = _userPracticeStacked ? activeCls : idleCls;
  }

  function setUserPracticeChartDays(days) {
    _userPracticeDays = [7, 14, 30].includes(days) ? days : 14;
    _syncUserPracticeChartPills();
    renderUserPracticeTrendChart(_userPracticeTrendData);
  }

  function setUserPracticeChartMode(mode) {
    _userPracticeMode = (mode === 'cumulative') ? 'cumulative' : 'daily';
    _syncUserPracticeChartPills();
    renderUserPracticeTrendChart(_userPracticeTrendData);
  }

  function setUserPracticeChartStack(isStacked) {
    _userPracticeStacked = Boolean(isStacked);
    _syncUserPracticeChartPills();
    renderUserPracticeTrendChart(_userPracticeTrendData);
  }

  function toggleUserPracticeCat(catIdx) {
    if (_userPracticeHiddenCats.has(catIdx)) {
      _userPracticeHiddenCats.delete(catIdx);
    } else {
      if (_userPracticeHiddenCats.size >= USER_PRACTICE_CAT_META.length - 1) return;
      _userPracticeHiddenCats.add(catIdx);
    }
    renderUserPracticeTrendChart(_userPracticeTrendData);
  }

  function _formatUserThaiShortDate(dateKey, isLast) {
    if (isLast) return 'วันนี้';
    const parts = String(dateKey || '').split('-');
    if (parts.length !== 3) return dateKey;
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    return `${parseInt(parts[2], 10)} ${months[mIdx]}`;
  }

  function showUserPracticeTooltip(dayIdx) {
    const tip = document.getElementById('dash-practice-chart-tooltip');
    const guide = document.getElementById('dash-practice-chart-guide');
    const state = window._userPracticeChartState;
    if (!tip || !state || dayIdx < 0 || dayIdx >= state.days.length) return;

    if (guide) {
      guide.setAttribute('x1', state.xCoords[dayIdx].toFixed(1));
      guide.setAttribute('x2', state.xCoords[dayIdx].toFixed(1));
      guide.setAttribute('opacity', '1');
    }

    const dLabel = _formatUserThaiShortDate(state.days[dayIdx], dayIdx === state.days.length - 1);
    const fullDate = state.days[dayIdx];
    let sum = 0;
    const rowsHtml = USER_PRACTICE_CAT_META.map((m, cIdx) => {
      if (_userPracticeHiddenCats.has(cIdx)) return '';
      const val = state.displaySeries[cIdx][dayIdx] || 0;
      sum += val;
      return `<div class="flex items-center justify-between gap-3 text-[11px]">
        <span class="flex items-center gap-1.5 text-slate-600 font-medium">
          <span class="w-2 h-2 rounded-full shrink-0" style="background:${m.color}"></span>
          <span>${m.short}</span>
        </span>
        <span class="font-extrabold ${val > 0 ? 'text-slate-900' : 'text-slate-400'}">${val > 0 && _userPracticeMode === 'daily' ? '+' : ''}${val.toLocaleString()}</span>
      </div>`;
    }).join('');

    tip.innerHTML = `
      <div class="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100">
        <span class="text-[11px] font-extrabold text-slate-800">${dLabel} <span class="text-[10px] font-normal text-slate-400">(${fullDate})</span></span>
        <span class="text-[11px] font-black text-brand-700">รวม ${sum.toLocaleString()} ข้อ</span>
      </div>
      <div class="space-y-1">${rowsHtml}</div>
    `;
    tip.classList.remove('hidden');

    const pctX = (state.xCoords[dayIdx] / state.viewW) * 100;
    if (pctX > 62) {
      tip.style.left = 'auto';
      tip.style.right = `${Math.max(2, 100 - pctX + 2)}%`;
    } else {
      tip.style.right = 'auto';
      tip.style.left = `${Math.max(2, pctX + 2)}%`;
    }
  }

  function hideUserPracticeTooltip() {
    const tip = document.getElementById('dash-practice-chart-tooltip');
    const guide = document.getElementById('dash-practice-chart-guide');
    if (tip) tip.classList.add('hidden');
    if (guide) guide.setAttribute('opacity', '0');
  }

  function renderUserPracticeTrendChart(trend) {
    _userPracticeTrendData = trend;
    _syncUserPracticeChartPills();

    const wrap = document.getElementById('dash-practice-chart-wrap');
    const legendEl = document.getElementById('dash-practice-chart-legend');
    const todayPill = document.getElementById('dash-practice-today-pill');
    if (!wrap || !legendEl) return;

    if (!trend || !Array.isArray(trend.days) || trend.days.length === 0) {
      wrap.innerHTML = '<div class="py-10 text-center text-xs text-slate-400">ยังไม่มีสถิติการฝึกทำในช่วง 30 วันที่ผ่านมา</div>';
      legendEl.innerHTML = '';
      return;
    }

    const todayTotal = Number(trend.todayTotal || 0);
    if (todayPill) {
      todayPill.textContent = `วันนี้ +${todayTotal.toLocaleString()} ข้อ`;
      todayPill.className = todayTotal > 0
        ? 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/80'
        : 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200';
    }

    const totalLen = trend.days.length;
    const sliceStart = Math.max(0, totalLen - _userPracticeDays);
    const days = trend.days.slice(sliceStart);
    const rawSeries = (trend.series || []).map(arr => (arr || []).slice(sliceStart));
    const nDays = days.length;

    const displaySeries = rawSeries.map(arr => {
      if (_userPracticeMode === 'daily') return arr;
      let run = 0;
      return arr.map(v => { run += (Number(v) || 0); return run; });
    });

    const visibleIndices = USER_PRACTICE_CAT_META.map((_, i) => i).filter(i => !_userPracticeHiddenCats.has(i));
    const stackedTop = {};
    const stackedBase = {};
    let maxVal = 0;

    if (_userPracticeStacked) {
      const running = Array(nDays).fill(0);
      visibleIndices.forEach(cIdx => {
        stackedBase[cIdx] = [...running];
        stackedTop[cIdx] = running.map((base, dIdx) => {
          const next = base + (displaySeries[cIdx][dIdx] || 0);
          running[dIdx] = next;
          if (next > maxVal) maxVal = next;
          return next;
        });
      });
    } else {
      visibleIndices.forEach(cIdx => {
        (displaySeries[cIdx] || []).forEach(v => {
          if (v > maxVal) maxVal = v;
        });
      });
    }

    const niceMax = (() => {
      if (maxVal <= 4) return 4;
      const mag = Math.pow(10, Math.floor(Math.log10(maxVal)));
      const norm = maxVal / mag;
      const step = norm <= 1.5 ? 1.5 : (norm <= 2 ? 2 : (norm <= 3 ? 3 : (norm <= 5 ? 5 : (norm <= 8 ? 8 : 10))));
      return Math.ceil(step * mag);
    })();

    const viewW = 760;
    const viewH = 236;
    const padL = 44;
    const padR = 18;
    const padT = 16;
    const padB = 34;
    const plotW = viewW - padL - padR;
    const plotH = viewH - padT - padB;

    const xCoords = days.map((_, i) => nDays > 1 ? padL + (i * plotW / (nDays - 1)) : padL + plotW / 2);
    const yCoord = (v) => padT + plotH - ((Math.max(0, v) / niceMax) * plotH);

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map(ratio => {
      const val = Math.round(niceMax * ratio);
      const y = yCoord(val).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${viewW - padR}" y2="${y}" stroke="${ratio === 0 ? '#cbd5e1' : '#e2e8f0'}" stroke-width="1" ${ratio === 0 ? '' : 'stroke-dasharray="3,3"'} />
        <text x="${padL - 8}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="600" fill="#94a3b8">${val.toLocaleString()}</text>
      `;
    }).join('');

    const labelStep = nDays <= 10 ? 1 : (nDays <= 16 ? 2 : 5);
    const xLabels = days.map((d, i) => {
      const isLast = (i === nDays - 1);
      if (!isLast && (i % labelStep !== 0)) return '';
      if (!isLast && (nDays - 1 - i) < Math.ceil(labelStep / 2)) return '';
      const lbl = _formatUserThaiShortDate(d, isLast);
      return `<text x="${xCoords[i].toFixed(1)}" y="${viewH - 10}" text-anchor="middle" font-size="10" font-weight="${isLast ? '800' : '600'}" fill="${isLast ? '#4f46e5' : '#64748b'}">${lbl}</text>`;
    }).join('');

    let pathsHtml = '';
    if (_userPracticeStacked) {
      visibleIndices.forEach(cIdx => {
        const color = USER_PRACTICE_CAT_META[cIdx].color;
        const topPts = stackedTop[cIdx].map((v, i) => `${xCoords[i].toFixed(1)},${yCoord(v).toFixed(1)}`);
        const basePts = stackedBase[cIdx].map((v, i) => `${xCoords[i].toFixed(1)},${yCoord(v).toFixed(1)}`).reverse();
        const areaD = `M ${topPts.join(' L ')} L ${basePts.join(' L ')} Z`;
        const lineD = `M ${topPts.join(' L ')}`;
        pathsHtml += `<path d="${areaD}" fill="${color}" fill-opacity="0.18" />`;
        pathsHtml += `<path d="${lineD}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`;
      });
    } else {
      visibleIndices.forEach(cIdx => {
        const color = USER_PRACTICE_CAT_META[cIdx].color;
        const arr = displaySeries[cIdx] || [];
        const pts = arr.map((v, i) => `${xCoords[i].toFixed(1)},${yCoord(v).toFixed(1)}`);
        pathsHtml += `<path d="M ${pts.join(' L ')}" fill="none" stroke="${color}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" />`;
        arr.forEach((v, i) => {
          if (v > 0 || i === nDays - 1) {
            pathsHtml += `<circle cx="${xCoords[i].toFixed(1)}" cy="${yCoord(v).toFixed(1)}" r="${i === nDays - 1 ? 3.5 : 2.8}" fill="${color}" stroke="#ffffff" stroke-width="1.3" />`;
          }
        });
      });
    }

    const colW = nDays > 1 ? (plotW / (nDays - 1)) : plotW;
    const hitZones = days.map((_, i) => {
      const x = Math.max(padL, xCoords[i] - colW / 2);
      const w = Math.min(viewW - padR - x, colW);
      return `<rect x="${x.toFixed(1)}" y="${padT}" width="${Math.max(4, w).toFixed(1)}" height="${plotH}" fill="transparent" class="cursor-crosshair" onmouseenter="showUserPracticeTooltip(${i})" onclick="showUserPracticeTooltip(${i})" />`;
    }).join('');

    window._userPracticeChartState = { days, displaySeries, xCoords, viewW };

    wrap.innerHTML = `
      <svg viewBox="0 0 ${viewW} ${viewH}" class="w-full h-auto overflow-visible" role="img" aria-label="กราฟสถิติการฝึกทำข้อสอบ 6 หมวด" onmouseleave="hideUserPracticeTooltip()">
        ${yTicks}
        ${xLabels}
        <line id="dash-practice-chart-guide" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="#6366f1" stroke-width="1.2" stroke-dasharray="3,3" opacity="0" />
        ${pathsHtml}
        ${hitZones}
      </svg>
      <div id="dash-practice-chart-tooltip" class="hidden absolute top-2 z-20 min-w-[185px] bg-white/95 backdrop-blur-xs border border-slate-200 rounded-2xl shadow-lg p-2.5 pointer-events-none"></div>
    `;

    const todayCounts = trend.todayCounts || [];
    legendEl.innerHTML = USER_PRACTICE_CAT_META.map((m, idx) => {
      const isHidden = _userPracticeHiddenCats.has(idx);
      const tCount = Number(todayCounts[idx] || 0);
      const rangeSum = (rawSeries[idx] || []).reduce((a, b) => a + (Number(b) || 0), 0);
      return `
        <button type="button" onclick="toggleUserPracticeCat(${idx})"
          class="flex flex-col items-start gap-1 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${isHidden ? 'bg-slate-50 border-slate-200/70 opacity-45' : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'}"
          title="คลิกเพื่อ${isHidden ? 'แสดง' : 'ซ่อน'}เส้น ${m.short} (รวม ${_userPracticeDays} วัน: ${rangeSum} ข้อ)">
          <div class="w-full flex items-center justify-between gap-1">
            <span class="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 truncate">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${m.color}"></span>
              <span class="truncate">${m.short}</span>
            </span>
          </div>
          <div class="w-full flex items-center justify-between text-[10px]">
            <span class="font-extrabold ${tCount > 0 ? 'text-emerald-600' : 'text-slate-400'}">วันนี้ +${tCount}</span>
            <span class="text-slate-400 font-medium">${_userPracticeDays}ว. +${rangeSum}</span>
          </div>
        </button>
      `;
    }).join('');
  }

  let _lastRawMasteryRes = null;

  function rerenderMasteryForCurrentMajor() {
    if (_lastRawMasteryRes) renderUserMasteryAnalytics(_lastRawMasteryRes);
  }

  function renderUserMasteryAnalytics(rawRes) {
    _lastRawMasteryRes = rawRes;
    const res = typeof filterAnalyticsResByUserMajor === 'function' ? filterAnalyticsResByUserMajor(rawRes) : rawRes;
    const s = res.summary || { totalPool: 0, uniqueSeen: 0, unseenCount: 0, wrongCount: 0, coveragePct: 0, latestAccuracyPct: 0 };
    const MIN_CAT_SAMPLE = 10;
    const MIN_SUB_SAMPLE = 5;

    const getPriorityRank = (c) => {
      if (c.seen >= MIN_CAT_SAMPLE) {
        if (c.accuracyPct !== null && c.accuracyPct < 70) return 0; // ควรทบทวน (ขึ้นบนสุด)
        if (c.accuracyPct !== null && c.accuracyPct < 80) return 1; // กำลังพัฒนา
        return 2; // จุดแข็ง
      }
      if (c.seen > 0) return 3; // ข้อมูลยังไม่พอ (< 10 ข้อ)
      return 4; // ยังไม่เริ่ม
    };

    const goalCfg = getUserMasteryGoalConfig();
    const isAllLibraryMode = isMasteryGoalUsingAllPool(goalCfg);
    let totalGoalTarget = 0;
    let totalCappedSeen = 0;

    const cats = [...(res.categories || [])]
      .map((c) => {
        const gInfo = resolveCategoryGoalInfo(c.name, c.total, goalCfg);
        const goalTarget = gInfo.target;
        const goalPct = goalTarget > 0 ? Math.min(100, Math.round((c.seen / goalTarget) * 100)) : 0;
        const isGoalReached = goalTarget > 0 && c.seen >= goalTarget;
        totalGoalTarget += goalTarget;
        totalCappedSeen += goalTarget > 0 ? Math.min(c.seen, goalTarget) : 0;
        return { ...c, goalTarget, isFullPool: gInfo.isFullPool, goalPct, isGoalReached };
      })
      .sort((a, b) => {
        const ra = getPriorityRank(a);
        const rb = getPriorityRank(b);
        if (ra !== rb) return ra - rb;
        if (ra <= 2) return (a.accuracyPct ?? 999) - (b.accuracyPct ?? 999);
        if (ra === 3) return b.seen - a.seen;
        return b.total - a.total;
      });

    const displayDenom = isAllLibraryMode ? s.totalPool : (totalGoalTarget || s.totalPool);
    const displayReadinessPct = displayDenom > 0
      ? Number(((isAllLibraryMode ? (s.uniqueSeen / displayDenom) : (totalCappedSeen / displayDenom)) * 100).toFixed(1))
      : 0;
    const denomSuffixText = isAllLibraryMode
      ? `/ ${displayDenom.toLocaleString()} ข้อ`
      : `/ เป้า ${displayDenom.toLocaleString()} ข้อ`;

    const elGoalPill = document.getElementById('mastery-goal-pill');
    const elCovLabel = document.getElementById('mastery-stat-coverage-label');
    const elPoolSub = document.getElementById('mastery-stat-pool-sub');
    if (elGoalPill) elGoalPill.textContent = isAllLibraryMode ? 'ทั้งคลัง' : `${displayDenom.toLocaleString()} ข้อ`;
    if (elCovLabel) elCovLabel.textContent = isAllLibraryMode ? 'ความครอบคลุมคลัง' : 'ความพร้อมตามเป้า';
    if (elPoolSub) elPoolSub.textContent = `คลังทั้งหมด ${s.totalPool.toLocaleString()} ข้อ`;

    const radarHadChange = renderMasteryRadarChart(cats, true);
    if (res.practiceTrend) {
      renderUserPracticeTrendChart(res.practiceTrend);
    }

    const elSeen = document.getElementById('mastery-stat-seen');
    const elCov = document.getElementById('mastery-stat-coverage');
    const elAcc = document.getElementById('mastery-stat-accuracy');
    const elWrong = document.getElementById('mastery-stat-wrong');
    const elBar = document.getElementById('mastery-overall-bar');
    const elWrongLbl = document.getElementById('mastery-all-wrong-label');
    const elWrongBtn = document.getElementById('btn-mastery-drill-all-wrong');
    const listEl = document.getElementById('mastery-categories-list');

    const currentUid = (currentUserProfile && !currentUserProfile.isGuest && currentUserProfile.uuid) ? currentUserProfile.uuid : 'guest';
    const examDeltaInfo = window._pendingMasteryExamDelta;
    const isRecentExam = Boolean(examDeltaInfo && (Date.now() - examDeltaInfo.ts) < 5 * 60 * 1000);
    const maxPlausibleDelta = isRecentExam ? Math.max((examDeltaInfo.count || 20) + 10, 30) : 0;

    const prevSum = (_prevMasterySummary && _prevMasterySummary.userId === currentUid && currentUid !== 'guest') ? _prevMasterySummary : null;
    const dSeenTotal = prevSum ? (s.uniqueSeen - prevSum.uniqueSeen) : 0;
    const isPlausibleSumDelta = dSeenTotal >= 0 && dSeenTotal <= maxPlausibleDelta;
    const sumChanged = Boolean(isRecentExam && prevSum && isPlausibleSumDelta && (prevSum.uniqueSeen !== s.uniqueSeen || prevSum.wrongCount !== s.wrongCount || prevSum.latestAccuracyPct !== s.latestAccuracyPct));

    const formatSummaryDeltaPill = (d) => d > 0
      ? ` <span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-xs font-extrabold align-middle ml-1">+${d}</span>`
      : '';

    const armSummaryDeltaClearTimer = () => {
      if (_summaryDeltaClearTimer) {
        clearTimeout(_summaryDeltaClearTimer);
        _summaryDeltaClearTimer = null;
      }
      if (!_activeMasterySummaryDelta || _activeMasterySummaryDelta.userId !== currentUid) return;
      const waitMs = Math.max(1000, _activeMasterySummaryDelta.expiresAt - Date.now());
      const finalSeenText = `${s.uniqueSeen.toLocaleString()} <span class="text-xs font-semibold text-slate-400">${denomSuffixText}</span>`;
      _summaryDeltaClearTimer = setTimeout(() => {
        _summaryDeltaClearTimer = null;
        _activeMasterySummaryDelta = null;
        const sEl = document.getElementById('mastery-stat-seen');
        if (sEl) sEl.innerHTML = finalSeenText;
      }, waitMs);
    };

    if (sumChanged && typeof requestAnimationFrame === 'function') {
      if (_summaryDeltaClearTimer) {
        clearTimeout(_summaryDeltaClearTimer);
        _summaryDeltaClearTimer = null;
      }
      if (dSeenTotal > 0) {
        _activeMasterySummaryDelta = { userId: currentUid, dSeenTotal, expiresAt: Date.now() + MASTERY_DELTA_HOLD_MS };
      }
      const t0 = performance.now();
      const dur = 950;
      const stepSum = (now) => {
        const rawT = Math.min(1, (now - t0) / dur);
        const ease = 1 - Math.pow(1 - rawT, 3);
        const curSeen = Math.round(prevSum.uniqueSeen + (s.uniqueSeen - prevSum.uniqueSeen) * ease);
        const curCov = Number((prevSum.coveragePct + (displayReadinessPct - prevSum.coveragePct) * ease).toFixed(1));
        const curAcc = Number((prevSum.latestAccuracyPct + (s.latestAccuracyPct - prevSum.latestAccuracyPct) * ease).toFixed(1));
        const curWrong = Math.round(prevSum.wrongCount + (s.wrongCount - prevSum.wrongCount) * ease);

        const deltaPill = formatSummaryDeltaPill(dSeenTotal);
        if (elSeen) elSeen.innerHTML = `${curSeen.toLocaleString()}${deltaPill} <span class="text-xs font-semibold text-slate-400">${denomSuffixText}</span>`;
        if (elCov) elCov.textContent = `${curCov}%`;
        if (elAcc) elAcc.textContent = s.uniqueSeen > 0 ? `${curAcc}%` : '-';
        if (elWrong) elWrong.innerHTML = `${curWrong.toLocaleString()} <span class="text-xs font-semibold">ข้อ</span>`;
        if (elBar) elBar.style.width = Math.min(100, curCov) + '%';

        if (rawT < 1) {
          requestAnimationFrame(stepSum);
        } else if (dSeenTotal > 0) {
          armSummaryDeltaClearTimer();
        }
      };
      requestAnimationFrame(stepSum);
    } else {
      const activeSumDelta = (
        _activeMasterySummaryDelta &&
        _activeMasterySummaryDelta.userId === currentUid &&
        Date.now() < _activeMasterySummaryDelta.expiresAt
      ) ? _activeMasterySummaryDelta.dSeenTotal : 0;
      const deltaPill = formatSummaryDeltaPill(activeSumDelta);
      if (elSeen) elSeen.innerHTML = `${s.uniqueSeen.toLocaleString()}${deltaPill} <span class="text-xs font-semibold text-slate-400">${denomSuffixText}</span>`;
      if (elCov) elCov.textContent = `${displayReadinessPct}%`;
      if (elAcc) elAcc.textContent = s.uniqueSeen > 0 ? `${s.latestAccuracyPct}%` : '-';
      if (elWrong) elWrong.innerHTML = `${s.wrongCount.toLocaleString()} <span class="text-xs font-semibold">ข้อ</span>`;
      if (elBar) elBar.style.width = Math.min(100, displayReadinessPct) + '%';
      if (activeSumDelta > 0) armSummaryDeltaClearTimer();
    }
    if (currentUid !== 'guest') {
      _prevMasterySummary = {
        userId: currentUid,
        uniqueSeen: s.uniqueSeen,
        coveragePct: displayReadinessPct,
        latestAccuracyPct: s.latestAccuracyPct,
        wrongCount: s.wrongCount
      };
    }
    if (isRecentExam && (radarHadChange || sumChanged)) {
      window._pendingMasteryExamDelta = null;
    }

    if (elWrongLbl) elWrongLbl.textContent = `ซ่อมข้อผิดทั้งหมด (${s.wrongCount})`;
    if (elWrongBtn) elWrongBtn.disabled = s.wrongCount === 0;

    if (!listEl) return;
    if (cats.length === 0) {
      listEl.innerHTML = `<div class="bg-white rounded-3xl border border-slate-200 p-10 text-center text-slate-500 text-xs">ยังไม่มีข้อสอบที่ผ่านการตรวจสอบในคลัง</div>`;
      return;
    }

    listEl.innerHTML = cats.map((cat, idx) => {
      const hasEnough = cat.seen >= MIN_CAT_SAMPLE && cat.accuracyPct !== null;
      const isWeak = hasEnough && cat.accuracyPct < 70;
      const isDeveloping = hasEnough && cat.accuracyPct >= 70 && cat.accuracyPct < 80;
      const isStrong = hasEnough && cat.accuracyPct >= 80;
      const isLowSample = cat.seen > 0 && cat.seen < MIN_CAT_SAMPLE;

      const borderCls = isWeak ? 'border-2 border-rose-200' : 'border border-slate-200/90';
      const badgeHtml = isWeak
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-700 border border-rose-200">ควรทบทวน</span>`
        : isDeveloping
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">กำลังพัฒนา</span>`
          : isStrong
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 border border-emerald-200">จุดแข็ง</span>`
            : isLowSample
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">ข้อมูลยังไม่พอ (${cat.seen}/${MIN_CAT_SAMPLE} ข้อ)</span>`
              : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">ยังไม่เริ่ม</span>`;

      const barColor = isStrong ? 'bg-emerald-500' : 'bg-brand-600';
      const accText = cat.accuracyPct !== null
        ? `<b class="${isWeak ? 'text-rose-600' : (isStrong ? 'text-emerald-600' : 'text-slate-800')}">${cat.accuracyPct}%</b>`
        : `<span class="text-slate-400">-</span>`;
      const isMajorCard = cat.name === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' || Boolean(cat.isMajorFiltered);
      const selectedMajor = cat.selectedMajor || (typeof getUserSelectedMajor === 'function' ? getUserSelectedMajor() : 'สังคมศึกษา');
      const drillTargets = (isMajorCard && (cat.subCategories || []).length > 0)
        ? cat.subCategories.map(sc => sc.name)
        : [cat.name];
      const safeCatTargetsArg = encodeURIComponent(JSON.stringify(drillTargets));

      const subsHtml = (cat.subCategories || []).map(sub => {
        const subHasEnough = sub.seen >= MIN_SUB_SAMPLE && sub.accuracyPct !== null;
        const subWeak = subHasEnough && sub.accuracyPct < 70;
        const subAccColor = subWeak ? 'text-rose-600' : (subHasEnough && sub.accuracyPct >= 80 ? 'text-emerald-600' : 'text-slate-700');
        const safeSubArg = encodeURIComponent(sub.name);
        const displaySubName = (isMajorCard && String(sub.name || '').includes(' : '))
          ? String(sub.name).split(' : ').slice(1).join(' : ').trim()
          : sub.name;
        const actionBtn = sub.wrong > 0
          ? `<button type="button" onclick="startSmartRandomDrill('wrong', [decodeURIComponent('${safeSubArg}')], ${Math.min(20, sub.wrong)})" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold shrink-0 cursor-pointer">ซ่อม ${sub.wrong} ข้อ</button>`
          : (sub.unseen > 0
            ? `<button type="button" onclick="startSmartRandomDrill('unseen', [decodeURIComponent('${safeSubArg}')], ${Math.min(20, sub.unseen)})" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-brand-50 text-brand-700 border border-brand-200 text-[11px] font-bold shrink-0 cursor-pointer">เก็บใหม่ ${sub.unseen}</button>`
            : `<span class="text-[10px] font-bold text-emerald-600 shrink-0">ครบแล้ว ✓</span>`);
        return `
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-800 truncate" title="${escapeHtml(sub.name)}">${escapeHtml(displaySubName)}</p>
              <p class="text-[11px] text-slate-500 tabular-nums">ทำแล้ว ${sub.seen}/${sub.total} ข้อ • แม่นยำ <b class="${subAccColor}">${sub.accuracyPct !== null ? sub.accuracyPct + '%' : '-'}</b>${sub.wrong > 0 ? ` • <span class="text-rose-600 font-semibold">ผิด ${sub.wrong}</span>` : ''}</p>
            </div>
            ${actionBtn}
          </div>`;
      }).join('');

      const hasBothPrimary = cat.unseen > 0 && cat.wrong > 0;
      const majorSwitcherPill = isMajorCard ? buildInlineMajorSwitchHtml(selectedMajor) : '';
      return `
        <div class="bg-white rounded-2xl ${borderCls} p-3.5 sm:p-5 shadow-2xs space-y-2.5 sm:space-y-3">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
            <div class="space-y-2 sm:space-y-1.5 flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${getQuizSiloCatColorHex(cat.name)}"></span>
                ${badgeHtml}
                <h3 class="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">${escapeHtml(cat.name)}</h3>
                ${majorSwitcherPill}
              </div>
              <!-- Mobile: 3-column mini-stat strip -->
              <div class="sm:hidden grid grid-cols-3 gap-1.5 bg-slate-50/90 rounded-xl p-2 border border-slate-100 text-center tabular-nums">
                <div>
                  <div class="text-[10px] text-slate-400 font-semibold">${cat.isFullPool ? 'ทำแล้ว' : 'ตามเป้า'} (${cat.goalPct}%)</div>
                  <div class="text-xs font-extrabold ${cat.isGoalReached ? 'text-emerald-600' : 'text-slate-800'}">${cat.seen}/${cat.goalTarget}</div>
                </div>
                <div class="border-x border-slate-200/70">
                  <div class="text-[10px] text-slate-400 font-semibold">แม่นยำล่าสุด</div>
                  <div class="text-xs font-extrabold">${accText}</div>
                </div>
                <div>
                  <div class="text-[10px] text-slate-400 font-semibold">ผิดค้าง</div>
                  <div class="text-xs font-extrabold ${cat.wrong > 0 ? 'text-rose-600' : 'text-emerald-600'}">${cat.wrong > 0 ? `${cat.wrong} ข้อ` : '0 ข้อ'}</div>
                </div>
              </div>
              <!-- Desktop: แยกเป้าความพร้อม vs ขนาดคลังชัดเจน -->
              <div class="hidden sm:flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span>${cat.isFullPool ? 'ทำแล้ว' : 'ความพร้อม'} <b class="text-slate-900">${cat.seen} / ${cat.isFullPool ? '' : 'เป้า '}${cat.goalTarget} ข้อ</b> (${cat.goalPct}%)${cat.isGoalReached ? ' <span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold ml-1">ถึงเป้าแล้ว ✓</span>' : ''}${!cat.isFullPool ? ` <span class="text-[11px] text-slate-400">(คลัง ${cat.total} ข้อ)</span>` : ''}</span>
                <span>แม่นยำล่าสุด ${accText}</span>
                ${cat.wrong > 0 ? `<span class="text-rose-600 font-bold">ผิดค้าง ${cat.wrong} ข้อ</span>` : `<span class="text-slate-400">ไม่มีข้อผิดค้าง</span>`}
              </div>
              <div class="w-full sm:max-w-md bg-slate-100 h-2 rounded-full overflow-hidden">
                <div class="${cat.isGoalReached ? 'bg-emerald-500' : barColor} h-full rounded-full transition-all duration-500" style="width: ${cat.goalPct}%"></div>
              </div>
            </div>
            <div class="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 shrink-0">
              ${cat.unseen > 0 ? `
                <button type="button" onclick="startSmartRandomDrill('unseen', JSON.parse(decodeURIComponent('${safeCatTargetsArg}')), ${Math.min(20, cat.unseen)})" class="${hasBothPrimary ? '' : 'col-span-2 '}min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-brand-50 hover:bg-brand-600 hover:text-white text-brand-700 border border-brand-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5 shrink-0"></i>
                  <span class="truncate">เก็บข้อใหม่ (${cat.unseen})</span>
                </button>` : ''}
              ${cat.wrong > 0 ? `
                <button type="button" onclick="startSmartRandomDrill('wrong', JSON.parse(decodeURIComponent('${safeCatTargetsArg}')), ${Math.min(20, cat.wrong)})" class="${hasBothPrimary ? '' : 'col-span-2 '}min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl ${isWeak ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 border border-rose-200'} text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 shrink-0"></i>
                  <span class="truncate">ซ่อมข้อผิด (${cat.wrong})</span>
                </button>` : ''}
              ${isMajorCard && cat.total === 0 ? `<span class="col-span-2 text-xs font-semibold text-slate-400 px-2">กำลังจัดเตรียมข้อสอบวิชาเอก${escapeHtml(selectedMajor)}</span>` : ''}
              ${cat.subCategories.length > 0 ? `
                <button type="button" onclick="toggleMasterySubList(${idx})" class="col-span-2 sm:col-span-1 min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
                  <span>ดูหมวดย่อย (${cat.subCategories.length})</span>
                  <i id="mastery-chev-${idx}" data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform"></i>
                </button>` : ''}
            </div>
          </div>
          ${cat.subCategories.length > 0 ? (() => {
            const canShowMiniRadar = cat.subCategories.length >= 3;
            const miniRadarHtml = canShowMiniRadar
              ? `<div class="lg:col-span-4 flex flex-col items-center justify-center bg-slate-50/80 rounded-2xl border border-slate-200/70 p-3">
                   <div class="w-full max-w-[260px]">
                     ${buildGenericRadarSvg(
                       cat.subCategories.slice(0, 7).map(sc => ({
                         label: shortenSubCategoryLabel(sc.name),
                         seen: sc.seen,
                         accuracyPct: sc.accuracyPct
                       })),
                       { minSample: MIN_SUB_SAMPLE, maxR: 72, cx: 155, cy: 118, viewW: 310, viewH: 236, ariaLabel: 'กราฟใยแมงมุมหมวดย่อย ' + cat.name }
                     )}
                   </div>
                   <span class="text-[10px] text-slate-400 mt-0.5">เกณฑ์ย่อย ≥ ${MIN_SUB_SAMPLE} ข้อ • เส้นประ 70%</span>
                 </div>`
              : '';
            const gridColsCls = canShowMiniRadar ? 'lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-2.5 content-start' : 'lg:col-span-12 grid grid-cols-1 md:grid-cols-2 gap-2.5';
            return `<div id="mastery-sub-${idx}" class="${idx === 0 && isWeak ? '' : 'hidden'} pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">${miniRadarHtml}<div class="${gridColsCls}">${subsHtml}</div></div>`;
          })() : ''}
        </div>`;
    }).join('');

    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function applyDashStatsCollapseState(isCollapsed) {
    const body = document.getElementById('dash-stats-collapsible-body');
    const summary = document.getElementById('dash-stats-collapsed-summary');
    const txt = document.getElementById('dash-stats-toggle-text');
    const icon = document.getElementById('dash-stats-toggle-icon');
    if (body) body.classList.toggle('hidden', isCollapsed);
    if (summary) summary.classList.toggle('hidden', !isCollapsed);
    if (txt) txt.textContent = isCollapsed ? 'ดูสถิติ' : 'ซ่อนสถิติ';
    if (icon) icon.style.transform = isCollapsed ? 'rotate(180deg)' : 'rotate(0deg)';
  }

  function toggleDashStatsPanel() {
    const body = document.getElementById('dash-stats-collapsible-body');
    if (!body) return;
    const willCollapse = !body.classList.contains('hidden');
    applyDashStatsCollapseState(willCollapse);
    try { localStorage.setItem('quizsilo_dash_stats_collapsed', willCollapse ? 'true' : 'false'); } catch(e) {}
  }

  function getGroupedAttempts(attempts) {
    if (!Array.isArray(attempts) || attempts.length === 0) return [];
    const map = new Map();
    attempts.forEach(a => {
      if (!a) return;
      const key = a.batchId ? `id:${a.batchId}` : `name:${a.batchName || a.id || ''}`;
      const pctNum = Number(a.percentNum != null ? a.percentNum : parseFloat(a.percent) || 0);
      if (!map.has(key)) {
        map.set(key, {
          ...a,
          attemptCount: 1,
          bestPercentNum: pctNum,
          allIds: a.id ? [String(a.id)] : []
        });
      } else {
        const existing = map.get(key);
        existing.attemptCount += 1;
        if (pctNum > existing.bestPercentNum) existing.bestPercentNum = pctNum;
        if (a.id) existing.allIds.push(String(a.id));
      }
    });
    return Array.from(map.values());
  }

  function renderDashboardCategoryInsights(attempts) {
    const card = document.getElementById('dash-category-insights');
    const summaryEl = document.getElementById('dash-category-summary');
    if (!card || !summaryEl) return;

    const latestPerSet = getGroupedAttempts(attempts);
    if (latestPerSet.length === 0) {
      summaryEl.innerHTML = '<p class="text-xs font-medium text-slate-400">ยังไม่มีข้อมูลแยกหมวดวิชา</p>';
      card.removeAttribute('title');
      return;
    }

    const batchCatMap = new Map();
    (allBatches || []).forEach(b => {
      if (b && b.batchId) {
        const clean = (b.batchCategory || 'ทั่วไป').split('|')[0].trim() || 'ทั่วไป';
        batchCatMap.set(b.batchId, clean);
      }
    });

    const catStats = {};
    latestPerSet.forEach(a => {
      const cat = batchCatMap.get(a.batchId) || 'ทั่วไป';
      if (!catStats[cat]) catStats[cat] = { correct: 0, total: 0 };
      const c = Number(a.correct || 0);
      const t = Number(a.totalQuestions || (c + Number(a.wrong || 0)) || 0);
      catStats[cat].correct += c;
      catStats[cat].total += t;
    });

    const rows = Object.entries(catStats)
      .filter(([, v]) => v.total > 0)
      .map(([cat, v]) => ({
        cat,
        correct: v.correct,
        total: v.total,
        pct: Math.round((v.correct / v.total) * 100)
      }))
      .sort((a, b) => a.pct - b.pct);

    if (rows.length === 0) {
      summaryEl.innerHTML = '<p class="text-xs font-medium text-slate-400">ยังไม่มีข้อมูลแยกหมวดวิชา</p>';
      card.removeAttribute('title');
      return;
    }

    const weakest = rows[0];
    const strongest = rows[rows.length - 1];
    const lines = [];

    if (strongest) {
      lines.push(`<p class="text-xs sm:text-sm font-semibold text-emerald-700 truncate" title="ถนัด: ${escapeHtml(strongest.cat)} (${strongest.pct}%)">ถนัด: ${escapeHtml(strongest.cat)} (${strongest.pct}%)</p>`);
    }
    if (rows.length >= 2 && weakest && weakest.cat !== strongest.cat) {
      const weakColor = weakest.pct < 70 ? 'text-orange-600' : 'text-slate-600';
      lines.push(`<p class="text-xs font-medium ${weakColor} truncate" title="ทบทวน: ${escapeHtml(weakest.cat)} (${weakest.pct}%)">ทบทวน: ${escapeHtml(weakest.cat)} (${weakest.pct}%)</p>`);
    } else if (weakest && weakest.pct < 70) {
      lines.push(`<p class="text-xs font-medium text-orange-600 truncate">ควรทบทวนเพิ่มเติม</p>`);
    } else {
      lines.push(`<p class="text-xs font-medium text-slate-500 truncate">ทำได้ดีต่อเนื่อง</p>`);
    }

    summaryEl.innerHTML = lines.join('');
    card.title = rows.slice().reverse().map(r => `${r.cat}: ${r.pct}% (${r.correct}/${r.total})`).join('\n');
  }

  function renderDashboardData(res) {
    if (!res || !res.success) return;
    const stats = res.stats || { totalAttempts: 0, totalQuestionsDone: 0, avgAccuracy: '0.0%', avgTimeStr: '-', streakDays: 0, bestPercent: 0, recentDelta: 0 };
    const attempts = res.recentAttempts || [];
    currentAttemptsData = attempts;

    try {
      const savedCollapsed = localStorage.getItem('quizsilo_dash_stats_collapsed') === 'true';
      applyDashStatsCollapseState(savedCollapsed);
    } catch(e) {}

    // 4 Bento Cards
    const elAttempts = document.getElementById('stat-total-attempts');
    const elQuestions = document.getElementById('stat-total-questions');
    const elAvgScore = document.getElementById('stat-avg-score');
    const elAvgScoreBar = document.getElementById('stat-avg-score-bar');
    const elAvgTime = document.getElementById('stat-avg-time');
    const elStreak = document.getElementById('stat-streak-badge');
    const elTrend = document.getElementById('stat-score-trend');
    const elSummary = document.getElementById('dash-stats-collapsed-summary');
    const elCountBadge = document.getElementById('dash-attempts-count');
    const elTabBadge = document.getElementById('tab-badge-recent-attempts');

    if (elAttempts) elAttempts.textContent = stats.totalAttempts || 0;
    if (elQuestions) elQuestions.textContent = stats.totalQuestionsDone || 0;
    if (elAvgScore) elAvgScore.textContent = stats.avgAccuracy || '0.0%';
    if (elAvgScoreBar) {
      const pctVal = parseFloat(stats.avgAccuracy) || 0;
      elAvgScoreBar.style.width = Math.min(100, pctVal) + '%';
    }
    if (elAvgTime) elAvgTime.textContent = stats.avgTimeStr || '-';

    if (elStreak) {
      const sDays = Number(stats.streakDays || 0);
      elStreak.textContent = `${sDays} วัน`;
      elStreak.className = sDays > 0
        ? 'text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums'
        : 'text-lg sm:text-xl font-extrabold text-slate-400 mt-0.5 tabular-nums';
    }

    if (elTrend) {
      const best = Number(stats.bestPercent || 0);
      const delta = Number(stats.recentDelta || 0);
      const trendPart = delta > 0 ? ` • <span class="text-emerald-600 font-bold">↑ +${delta}%</span>`
        : (delta < 0 ? ` • <span class="text-rose-600 font-bold">↓ ${delta}%</span>` : '');
      elTrend.innerHTML = `สูงสุด ${best.toFixed(0)}%${trendPart}`;
    }

    if (elSummary) {
      const sDays = Number(stats.streakDays || 0);
      elSummary.textContent = `🔥 ${sDays} วัน • แม่นยำ ${stats.avgAccuracy || '0.0%'} • ${stats.avgTimeStr || '-'}/ข้อ`;
    }

    const groupedCount = getGroupedAttempts(attempts).length;
    if (elCountBadge) elCountBadge.textContent = groupedCount + ' ชุด';
    if (elTabBadge) elTabBadge.textContent = groupedCount;

    renderDashboardCategoryInsights(attempts);
    filterDashboardAttempts();
  }

  let selectedAttemptIds = new Set();
  let lastVisibleAttempts = [];

  function updateAttemptsBulkBar() {
    const bar = document.getElementById('dash-attempts-bulk-bar');
    const cnt = document.getElementById('dash-attempts-bulk-count');
    if (bar) {
      if (selectedAttemptIds.size > 0) {
        bar.classList.remove('hidden');
        if (cnt) cnt.textContent = selectedAttemptIds.size;
      } else {
        bar.classList.add('hidden');
      }
    }
    const sa = document.getElementById('attempts-select-all');
    if (sa && lastVisibleAttempts.length > 0) {
      sa.checked = lastVisibleAttempts.every(a => a.id && selectedAttemptIds.has(String(a.id)));
    } else if (sa) {
      sa.checked = false;
    }
  }

  function toggleAttemptSelect(attemptId, checked) {
    if (!attemptId) return;
    const key = String(attemptId);
    if (checked) selectedAttemptIds.add(key);
    else selectedAttemptIds.delete(key);
    updateAttemptsBulkBar();
  }

  function toggleAttemptsSelectAll(checked) {
    if (checked) {
      lastVisibleAttempts.forEach(a => { if (a.id) selectedAttemptIds.add(String(a.id)); });
    } else {
      selectedAttemptIds.clear();
    }
    filterDashboardAttempts();
  }

  function clearAttemptSelection() {
    selectedAttemptIds.clear();
    updateAttemptsBulkBar();
    document.querySelectorAll('.attempt-row-checkbox').forEach(cb => { cb.checked = false; });
    const sa = document.getElementById('attempts-select-all');
    if (sa) sa.checked = false;
  }

  function bulkDeleteDashboardAttempts() {
    const selectedPrimaryIds = [...selectedAttemptIds];
    if (selectedPrimaryIds.length === 0) return;
    // Expand grouped rows to delete all rounds belonging to each selected set
    const idSet = new Set();
    selectedPrimaryIds.forEach(pid => {
      const grp = (lastVisibleAttempts || []).find(item => String(item.id) === pid);
      if (grp && Array.isArray(grp.allIds) && grp.allIds.length > 0) {
        grp.allIds.forEach(id => idSet.add(String(id)));
      } else {
        idSet.add(pid);
      }
    });
    const ids = [...idSet];
    Swal.fire({
      title: `ลบประวัติการทำ ${selectedPrimaryIds.length} ชุดที่เลือก?`,
      text: ids.length > selectedPrimaryIds.length
        ? `จะลบประวัติทุกรอบของชุดที่เลือก (รวม ${ids.length} รายการ) ถาวร ไม่สามารถกู้คืนได้`
        : 'สถิติและคะแนนของรายการที่เลือกจะถูกลบถาวร ไม่สามารถกู้คืนได้',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: `ลบ ${selectedPrimaryIds.length} ชุด`,
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (!res.isConfirmed) return;
      Swal.fire({ title: `กำลังลบประวัติ ${selectedPrimaryIds.length} ชุด...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          currentAttemptsData = (currentAttemptsData || []).filter(a => !ids.includes(String(a.id)));
          clearAttemptSelection();
          Swal.close();
          showToast('success', `ลบประวัติการทำ ${selectedPrimaryIds.length} ชุดเรียบร้อยแล้ว`);
          renderDashboardCategoryInsights(currentAttemptsData);
          filterDashboardAttempts();
        })
        .withFailureHandler(err => Swal.fire('ลบไม่สำเร็จ', err.message || err, 'error'))
        .bulkDeleteUserAttempts(ids, currentUserProfile);
    });
  }

  function filterDashboardAttempts() {
    const searchInput = document.getElementById('dash-attempt-search');
    const sortSelect = document.getElementById('dash-attempt-sort');
    const tbody = document.getElementById('dash-attempts-table-body');
    const emptyState = document.getElementById('dash-empty-state');
    const countBadge = document.getElementById('dash-attempts-count');
    if (!tbody) return;

    const kw = searchInput ? searchInput.value.toLowerCase().trim() : '';
    const sortBy = sortSelect ? sortSelect.value : 'RECENT_DESC';

    let filtered = getGroupedAttempts(currentAttemptsData || []).filter(item => {
      const nameMatch = String(item.batchName || '').toLowerCase().includes(kw);
      const userMatch = String(item.userName || '').toLowerCase().includes(kw);
      return !kw || nameMatch || userMatch;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'SCORE_DESC') {
        return (parseFloat(b.percent) || 0) - (parseFloat(a.percent) || 0);
      }
      if (sortBy === 'SCORE_ASC') {
        return (parseFloat(a.percent) || 0) - (parseFloat(b.percent) || 0);
      }
      return 0;
    });

    if (countBadge) countBadge.textContent = filtered.length + ' ชุด';
    lastVisibleAttempts = filtered;

    if (filtered.length === 0) {
      tbody.innerHTML = '';
      if (emptyState) emptyState.classList.remove('hidden');
      updateAttemptsBulkBar();
    } else {
      if (emptyState) emptyState.classList.add('hidden');
      let rowsHtml = '';
      filtered.forEach((item, idx) => {
        const attId = item.id ? String(item.id) : '';
        const isChecked = attId && selectedAttemptIds.has(attId);
        const isFlagshipRow = typeof isFlagshipAttemptItem === 'function' ? isFlagshipAttemptItem(item) : /flagship/i.test(String(item.batchName || ''));
        const isPass = parseFloat(item.percent) >= (isFlagshipRow ? 60 : 50);
        const scoreBadgeCls = isPass
          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
          : 'bg-rose-50 text-rose-700 border border-rose-200';

        const userDisplay = (currentDashScope === 'all' && currentUserProfile && currentUserProfile.role === 'admin')
          ? `<span class="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full mr-2">${item.avatar || ''} ${escapeHtml(item.userName || '')}</span>`
          : '';

        const flagshipBadge = isFlagshipRow
          ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-600 text-white shadow-2xs">🏆 Flagship</span>`
          : '';

        const repeatBadge = item.attemptCount > 1
          ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70" title="ทำซ้ำ ${item.attemptCount} รอบ • สูงสุด ${item.bestPercentNum.toFixed(1)}%">ทำ ${item.attemptCount} รอบ${item.bestPercentNum > Number(item.percentNum || 0) ? ` • สูงสุด ${item.bestPercentNum.toFixed(0)}%` : ''}</span>`
          : '';

        const encodedAllIds = encodeURIComponent(JSON.stringify(item.allIds || (attId ? [attId] : [])));
        const encodedBatchName = encodeURIComponent(item.batchName || '');
        const retakeAction = isFlagshipRow
          ? `retakeFlagshipFromHistory(decodeURIComponent('${encodedBatchName}'))`
          : `startExam('${item.batchId}', true)`;

        rowsHtml += `
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="py-3 px-3 text-center">
              ${attId ? `<input type="checkbox" class="attempt-row-checkbox w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer" ${isChecked ? 'checked' : ''} onchange="toggleAttemptSelect('${attId}', this.checked)">` : ''}
            </td>
            <td class="py-3 px-4 text-center font-medium text-slate-400 text-xs">${idx + 1}</td>
            <td class="py-3 px-4 font-bold text-slate-800">
              <div class="flex items-center gap-1.5 flex-wrap">
                ${userDisplay}
                ${flagshipBadge}
                <span>${escapeHtml(item.batchName)}</span>
                ${repeatBadge}
              </div>
            </td>
            <td class="py-3 px-4 text-center text-slate-500 text-xs">${item.createdAt || '-'}</td>
            <td class="py-3 px-4 text-center">
              <span class="inline-block px-2.5 py-1 rounded-full text-xs font-extrabold ${scoreBadgeCls}">
                ${item.correct}/${item.correct + item.wrong} (${item.percent})
              </span>
            </td>
            <td class="py-3 px-4 text-center font-semibold text-slate-600 text-xs">
              ${item.timeSpent && item.timeSpent !== '-' ? (item.timeSpent.includes('นาที') ? item.timeSpent : item.timeSpent + ' นาที') : '-'}
            </td>
            <td class="py-3 px-4 text-center">
              <div class="flex justify-center items-center gap-1.5 flex-wrap">
                ${isFlagshipRow && attId ? `
                  <button onclick="openFlagshipDiagnosticFromHistory('${attId}', decodeURIComponent('${encodedAllIds}'))" class="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 border border-indigo-200/80 text-xs font-extrabold rounded-xl transition-all shadow-xs cursor-pointer" title="ดูรายงานวิเคราะห์จุดอ่อน-จุดแข็งเฉพาะชุดนี้">
                    <i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>
                    <span>วิเคราะห์ผล</span>
                  </button>` : ''}
                <button onclick="${retakeAction}" class="inline-flex items-center gap-1 px-3 py-1.5 bg-brand-50 hover:bg-brand-600 hover:text-white text-brand-700 text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer" title="ฝึกซ้อมซ้ำ">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                  <span>ฝึกซ้อมซ้ำ</span>
                </button>
                <button onclick="confirmDeleteExamAttempt('${item.id || ''}', '${item.batchId || ''}', decodeURIComponent('${encodedBatchName}'))" class="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer" title="ลบสถิติและรีเซ็ตประวัติ">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  <span class="hidden sm:inline">ลบสถิติ</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      });
      tbody.innerHTML = rowsHtml;
      if (typeof lucide !== 'undefined') lucide.createIcons();
      updateAttemptsBulkBar();
    }
  }

  async function confirmDeleteExamAttempt(attemptId, batchId, batchName) {
    if (!batchId && !attemptId) return;
    const safeName = batchName || 'ชุดข้อสอบ';

    const result = await Swal.fire({
      title: 'ลบสถิติการสอบนี้?',
      html: `<div class="text-left text-sm text-slate-600 space-y-2">
        <p>คุณกำลังจะลบสถิติและประวัติการฝึกซ้อมของชุดข้อสอบ:</p>
        <p class="font-bold text-slate-800 bg-slate-100 p-2.5 rounded-xl border border-slate-200">📚 ${escapeHtml(safeName)}</p>
        <p class="text-xs text-rose-500 font-semibold pt-1">⚠️ ประวัติการทำ คะแนนสอบ และสถิติที่บันทึกไว้ของโปรไฟล์คุณสำหรับชุดนี้จะถูกรีเซ็ตใหม่ทั้งหมด เสมือนคุณยังไม่เคยทำข้อสอบชุดนี้มาก่อน</p>
      </div>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'ลบสถิติและรีเซ็ต',
      cancelButtonText: 'ยกเลิก',
      reverseButtons: true
    });

    if (!result.isConfirmed) return;

    Swal.fire({
      title: 'กำลังลบสถิติและรีเซ็ตประวัติ...',
      text: 'กรุณารอสักครู่',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    google.script.run
      .withSuccessHandler(() => {
        // 1. Clear local in-progress test draft from localStorage
        if (batchId) {
          clearProfileDraft(batchId);
        }

        // 2. Reset the batch attempt stats in-memory
        if (batchId && Array.isArray(allBatches)) {
          const b = allBatches.find(x => (x.batchId === batchId || x.id === batchId));
          if (b) {
            b.lastAttemptDate = '-';
            b.correctCount = '-';
            b.wrongCount = '-';
            b.scorePercent = '-';
            b.savedState = '';
          }
        }

        // 3. Remove the attempt from currentAttemptsData in-memory
        if (Array.isArray(currentAttemptsData)) {
          currentAttemptsData = currentAttemptsData.filter(a => {
            if (attemptId && a.id) return a.id !== attemptId && a.batchId !== batchId;
            return a.batchId !== batchId;
          });
        }

        // 4. Reload dashboard stats and update UI immediately
        loadUserDashboard(true);
        if (typeof renderLibraryAnalyticsChart === 'function') renderLibraryAnalyticsChart();
        if (typeof filterBatches === 'function') filterBatches();

        Swal.fire({
          title: 'ลบสถิติสำเร็จ!',
          text: `รีเซ็ตประวัติของชุดข้อสอบ "${safeName}" เรียบร้อยแล้ว`,
          icon: 'success',
          timer: 2000,
          showConfirmButton: false
        });
      })
      .withFailureHandler((err) => {
        console.error('deleteUserExamAttempt error:', err);
        Swal.fire('เกิดข้อผิดพลาด', err?.message || 'ไม่สามารถลบสถิติได้ กรุณาลองใหม่อีกครั้ง', 'error');
      })
      .deleteUserExamAttempt(attemptId, batchId, currentUserProfile);
  }

  let myLibraryViewMode = localStorage.getItem('quizsilo_my_view_mode') || 'folder';
  let activePersonalFolder = null;
  let selectedMyBatchIds = new Set();
  let lastVisibleMyBatches = [];
  const CUSTOM_PERSONAL_FOLDERS_KEY = 'quizsilo_custom_personal_folders';
  const UNGROUPED_MY_FOLDER = '📂 ยังไม่ได้จัดโฟลเดอร์';

  function getCustomPersonalFolders() {
    try { return JSON.parse(localStorage.getItem(CUSTOM_PERSONAL_FOLDERS_KEY) || '[]'); } catch(e) { return []; }
  }
  function saveCustomPersonalFolders(list) {
    try { localStorage.setItem(CUSTOM_PERSONAL_FOLDERS_KEY, JSON.stringify([...new Set(list.filter(Boolean))])); } catch(e) {}
  }

  function getEffectivePersonalFolder(b) {
    return (b && b.personalFolder && String(b.personalFolder).trim()) ? String(b.personalFolder).trim() : UNGROUPED_MY_FOLDER;
  }

  function setMyLibraryViewMode(mode) {
    myLibraryViewMode = mode === 'table' ? 'table' : 'folder';
    localStorage.setItem('quizsilo_my_view_mode', myLibraryViewMode);
    if (myLibraryViewMode === 'table') activePersonalFolder = null;
    clearMySelection();
    renderMyBatches();
  }

  function openMyFolder(name) {
    activePersonalFolder = name;
    clearMySelection();
    renderMyBatches();
  }

  function closeMyFolder() {
    activePersonalFolder = null;
    clearMySelection();
    renderMyBatches();
  }

  function updateMyBulkBar() {
    const bar = document.getElementById('dash-my-bulk-bar');
    const cnt = document.getElementById('dash-my-bulk-count');
    if (bar) {
      if (selectedMyBatchIds.size > 0) {
        bar.classList.remove('hidden');
        if (cnt) cnt.textContent = selectedMyBatchIds.size;
      } else {
        bar.classList.add('hidden');
      }
    }
    const sa = document.getElementById('my-select-all');
    if (sa && lastVisibleMyBatches.length > 0) {
      sa.checked = lastVisibleMyBatches.every(b => selectedMyBatchIds.has(b.batchId));
    } else if (sa) {
      sa.checked = false;
    }
  }

  function toggleMyBatchSelect(batchId, checked) {
    if (checked) selectedMyBatchIds.add(batchId);
    else selectedMyBatchIds.delete(batchId);
    updateMyBulkBar();
  }

  function toggleMySelectAll(checked) {
    if (checked) {
      lastVisibleMyBatches.forEach(b => selectedMyBatchIds.add(b.batchId));
    } else {
      lastVisibleMyBatches.forEach(b => selectedMyBatchIds.delete(b.batchId));
    }
    renderMyBatches();
  }

  function clearMySelection() {
    selectedMyBatchIds.clear();
    updateMyBulkBar();
    document.querySelectorAll('.my-row-checkbox').forEach(cb => { cb.checked = false; });
    const sa = document.getElementById('my-select-all');
    if (sa) sa.checked = false;
  }

  function createMyFolderModal() {
    Swal.fire({
      title: '📁 สร้างโฟลเดอร์ส่วนตัวใหม่',
      input: 'text',
      inputPlaceholder: 'เช่น ติวภาค ก, ชุดที่ต้องทบทวน, วิชาเอก',
      showCancelButton: true,
      confirmButtonText: 'สร้างโฟลเดอร์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      inputValidator: v => (!v || !v.trim()) ? 'กรุณาตั้งชื่อโฟลเดอร์' : null
    }).then(res => {
      if (!res.isConfirmed) return;
      const name = res.value.trim();
      const list = getCustomPersonalFolders();
      list.push(name);
      saveCustomPersonalFolders(list);
      showToast('success', `สร้างโฟลเดอร์ "${name}" เรียบร้อยแล้ว`);
      myLibraryViewMode = 'folder';
      activePersonalFolder = null;
      renderMyBatches();
    });
  }

  function renameMyFolderModal(oldName) {
    if (oldName === UNGROUPED_MY_FOLDER) return;
    Swal.fire({
      title: `✏️ เปลี่ยนชื่อโฟลเดอร์ "${oldName}"`,
      input: 'text',
      inputValue: oldName,
      showCancelButton: true,
      confirmButtonText: 'บันทึกชื่อใหม่',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      inputValidator: v => (!v || !v.trim()) ? 'กรุณาระบุชื่อโฟลเดอร์' : null
    }).then(res => {
      if (!res.isConfirmed) return;
      const newName = res.value.trim();
      if (newName === oldName) return;
      const targets = (allBatches || []).filter(b => isOwner(b) && b.personalFolder === oldName).map(b => b.batchId);
      const list = getCustomPersonalFolders().filter(n => n !== oldName);
      list.push(newName);
      saveCustomPersonalFolders(list);

      if (targets.length === 0) {
        if (activePersonalFolder === oldName) activePersonalFolder = newName;
        renderMyBatches();
        showToast('success', `เปลี่ยนชื่อเป็น "${newName}" แล้ว`);
        return;
      }
      Swal.fire({ title: 'กำลังเปลี่ยนชื่อโฟลเดอร์...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches.forEach(b => { if (targets.includes(b.batchId)) b.personalFolder = newName; });
          if (activePersonalFolder === oldName) activePersonalFolder = newName;
          Swal.close();
          showToast('success', `เปลี่ยนชื่อเป็น "${newName}" เรียบร้อยแล้ว`);
          renderMyBatches();
        })
        .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
        .bulkSetBatchFolder(targets, 'personal', newName, currentUserProfile);
    });
  }

  function deleteMyFolderModal(folderName) {
    if (folderName === UNGROUPED_MY_FOLDER) return;
    const targets = (allBatches || []).filter(b => isOwner(b) && b.personalFolder === folderName).map(b => b.batchId);
    Swal.fire({
      title: `ลบโฟลเดอร์ "${folderName}"?`,
      html: targets.length > 0
        ? `ชุดข้อสอบ ${targets.length} ชุดข้างในจะไม่ถูกลบ แต่จะถูกย้ายกลับไปที่ "${UNGROUPED_MY_FOLDER}"`
        : 'คุณต้องการลบโฟลเดอร์นี้ใช่หรือไม่?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ลบโฟลเดอร์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (!res.isConfirmed) return;
      saveCustomPersonalFolders(getCustomPersonalFolders().filter(n => n !== folderName));
      if (targets.length === 0) {
        if (activePersonalFolder === folderName) activePersonalFolder = null;
        renderMyBatches();
        showToast('info', 'ลบโฟลเดอร์เรียบร้อยแล้ว');
        return;
      }
      Swal.fire({ title: 'กำลังย้ายชุดข้อสอบออก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches.forEach(b => { if (targets.includes(b.batchId)) b.personalFolder = null; });
          if (activePersonalFolder === folderName) activePersonalFolder = null;
          Swal.close();
          showToast('info', 'ลบโฟลเดอร์เรียบร้อยแล้ว');
          renderMyBatches();
        })
        .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
        .bulkSetBatchFolder(targets, 'personal', null, currentUserProfile);
    });
  }

  function bulkMoveMyBatches() {
    openMoveFolderModal([...selectedMyBatchIds], 'personal');
  }

  function bulkDeleteMyBatches() {
    const ids = [...selectedMyBatchIds];
    if (ids.length === 0) return;
    Swal.fire({
      title: `ลบชุดข้อสอบของฉัน ${ids.length} ชุดที่เลือก?`,
      text: 'ข้อมูลคำถามและประวัติการทำของชุดที่เลือกจะถูกลบถาวร ไม่สามารถกู้คืนได้!',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: `ลบ ${ids.length} ชุดถาวร`,
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (!res.isConfirmed) return;
      Swal.fire({ title: `กำลังลบ ${ids.length} ชุดข้อสอบ...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches = (allBatches || []).filter(b => !ids.includes(b.batchId));
          clearMySelection();
          Swal.close();
          showToast('success', `ลบชุดข้อสอบ ${ids.length} ชุดเรียบร้อยแล้ว`);
          renderMyBatches();
          filterBatches();
        })
        .withFailureHandler(err => Swal.fire('ลบไม่สำเร็จ', err.message || err, 'error'))
        .bulkDeleteBatches(ids, currentUserProfile);
    });
  }

  function renderMyBatches() {
    const tbody = document.getElementById('dash-my-batches-table-body');
    const emptyState = document.getElementById('dash-my-batches-empty-state');
    const countBadge = document.getElementById('dash-my-batches-count');
    if (!tbody) return;

    const isAdmin = currentUserProfile && currentUserProfile.role === 'admin';
    const kw = (document.getElementById('dash-my-search')?.value || '').toLowerCase().trim();
    const myBatchesAll = (allBatches || []).filter(b => isOwner(b));
    const myBatches = kw ? myBatchesAll.filter(b => (b.batchName || '').toLowerCase().includes(kw)) : myBatchesAll;

    if (countBadge) countBadge.textContent = `${myBatchesAll.length} รายการ`;
    const tabBadge = document.getElementById('tab-badge-my-batches');
    if (tabBadge) tabBadge.textContent = myBatchesAll.length;

    // Sync view mode buttons
    const btnFolder = document.getElementById('my-view-toggle-folder');
    const btnTable = document.getElementById('my-view-toggle-table');
    if (btnFolder && btnTable) {
      const act = 'px-2.5 py-1 rounded-lg bg-white text-indigo-700 shadow-2xs transition-all flex items-center gap-1 cursor-pointer';
      const inact = 'px-2.5 py-1 rounded-lg text-slate-600 hover:text-slate-900 transition-all flex items-center gap-1 cursor-pointer';
      btnFolder.className = myLibraryViewMode === 'folder' ? act : inact;
      btnTable.className = myLibraryViewMode === 'table' ? act : inact;
    }

    const folderGrid = document.getElementById('dash-my-folder-grid');
    const breadcrumb = document.getElementById('dash-my-folder-breadcrumb');
    const tableContainer = document.getElementById('dash-my-table-container');

    if (myBatchesAll.length === 0 && getCustomPersonalFolders().length === 0) {
      tbody.innerHTML = '';
      if (folderGrid) folderGrid.classList.add('hidden');
      if (breadcrumb) breadcrumb.classList.add('hidden');
      if (tableContainer) tableContainer.classList.add('hidden');
      if (emptyState) emptyState.classList.remove('hidden');
      updateMyBulkBar();
      return;
    }
    if (emptyState) emptyState.classList.add('hidden');

    // Folder Grid Mode
    if (myLibraryViewMode === 'folder' && !kw && activePersonalFolder === null) {
      if (folderGrid) folderGrid.classList.remove('hidden');
      if (breadcrumb) breadcrumb.classList.add('hidden');
      if (tableContainer) tableContainer.classList.add('hidden');

      const groups = {};
      getCustomPersonalFolders().forEach(fn => {
        groups[fn] = { name: fn, count: 0, questions: 0, isCustom: true };
      });
      myBatches.forEach(b => {
        const fName = getEffectivePersonalFolder(b);
        if (!groups[fName]) groups[fName] = { name: fName, count: 0, questions: 0, isCustom: fName !== UNGROUPED_MY_FOLDER };
        groups[fName].count += 1;
        groups[fName].questions += (Number(b.totalQuestions) || 0);
      });

      const folderList = Object.values(groups).sort((a, b) => {
        if (a.name === UNGROUPED_MY_FOLDER) return 1;
        if (b.name === UNGROUPED_MY_FOLDER) return -1;
        return b.count - a.count;
      });

      if (folderGrid) {
        folderGrid.innerHTML = folderList.map(g => {
          const safeName = escapeHtml(g.name).replace(/'/g, "\\'");
          const isUngrouped = g.name === UNGROUPED_MY_FOLDER;
          return `
            <div onclick="openMyFolder('${safeName}')" class="group bg-slate-50/70 hover:bg-indigo-50/40 p-4 rounded-2xl border border-slate-200/90 hover:border-indigo-400 shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3">
              <div class="flex items-start justify-between gap-2">
                <div class="w-10 h-10 rounded-xl ${isUngrouped ? 'bg-slate-200 text-slate-600' : 'bg-indigo-100 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white'} flex items-center justify-center transition-colors shrink-0">
                  <i data-lucide="${isUngrouped ? 'folder-open' : 'folder'}" class="w-5 h-5"></i>
                </div>
                ${!isUngrouped ? `
                  <div class="flex items-center gap-1" onclick="event.stopPropagation()">
                    <button type="button" onclick="renameMyFolderModal('${safeName}')" class="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer" title="เปลี่ยนชื่อโฟลเดอร์">
                      <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                    </button>
                    <button type="button" onclick="deleteMyFolderModal('${safeName}')" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer" title="ลบโฟลเดอร์">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  </div>
                ` : ''}
              </div>
              <div>
                <h3 class="text-xs sm:text-sm font-extrabold text-slate-800 group-hover:text-indigo-700 line-clamp-2 leading-snug">${escapeHtml(g.name)}</h3>
                <p class="text-[11px] font-semibold text-slate-500 mt-1">${g.count} ชุดวิชา • ${g.questions.toLocaleString()} ข้อ</p>
              </div>
            </div>
          `;
        }).join('');
      }
      if (typeof lucide !== 'undefined') lucide.createIcons();
      updateMyBulkBar();
      return;
    }

    // Table / Inside Folder Mode
    if (folderGrid) folderGrid.classList.add('hidden');
    if (tableContainer) tableContainer.classList.remove('hidden');

    let displayMyBatches = myBatches;
    if (myLibraryViewMode === 'folder' && !kw && activePersonalFolder !== null) {
      displayMyBatches = myBatches.filter(b => getEffectivePersonalFolder(b) === activePersonalFolder);
      if (breadcrumb) {
        breadcrumb.classList.remove('hidden');
        const bNameEl = document.getElementById('dash-my-folder-breadcrumb-name');
        const bCntEl = document.getElementById('dash-my-folder-breadcrumb-count');
        if (bNameEl) bNameEl.textContent = activePersonalFolder;
        if (bCntEl) bCntEl.textContent = `${displayMyBatches.length} ชุด`;
      }
    } else if (breadcrumb) {
      breadcrumb.classList.add('hidden');
    }

    lastVisibleMyBatches = displayMyBatches;
    if (displayMyBatches.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-10 text-center text-slate-400 text-xs">ไม่มีชุดข้อสอบในโฟลเดอร์นี้</td></tr>`;
      updateMyBulkBar();
      return;
    }

    tbody.innerHTML = displayMyBatches.map((b, idx) => {
      const isVerified = checkBatchAllVerified(b);
      let fileTypeBadge = '';
      if (b.isCustomQuiz || b.fileType === 'ชุดสุ่ม') {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-300 rounded text-[10px] font-bold shrink-0">🎲 สุ่ม</span>`;
      } else if (b.fileType === 'PDF') {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-red-50 text-red-600 border border-red-200 rounded text-[10px] font-bold shrink-0">PDF</span>`;
      } else if (b.fileType === 'ข้อความ' || b.fileType === 'TXT' || b.fileType === 'MD') {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-300 rounded text-[10px] font-bold shrink-0">TXT</span>`;
      } else {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-blue-50 text-blue-600 border border-blue-200 rounded text-[10px] font-bold shrink-0">ภาพ</span>`;
      }

      const hiddenBadge = b.isHidden 
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
             <i data-lucide="eye-off" class="w-3 h-3 text-rose-600"></i> ซ่อนจากคลัง
           </span>` 
        : '';
      const featuredBadge = b.isFeatured 
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
             <i data-lucide="star" class="w-3 h-3 fill-amber-400 text-amber-500"></i> แนะนำ
           </span>` 
        : '';

      const isAutoHidden = Boolean(b.autoHidden || Number(b.flagCount) >= 10);
      const flagCount = Number(b.flagCount || 0);

      let statusBadge = '';
      if (isAutoHidden) {
        statusBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
             <i data-lucide="shield-alert" class="w-3.5 h-3.5 text-rose-600"></i> ถูกระงับ (รายงานครบ ${flagCount || 10}/10 ครั้ง)
           </span>`;
      } else if (flagCount > 0) {
        statusBadge = `<div class="flex flex-col items-center gap-1">
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${isVerified ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-700 border border-slate-200'}">
            <i data-lucide="${isVerified ? 'check-circle' : 'clock'}" class="w-3 h-3 text-${isVerified ? 'emerald-600' : 'slate-500'}"></i> ${isVerified ? 'เผยแพร่แล้ว' : 'รอตรวจ'}
          </span>
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs" title="มีผู้เรียนรายงานข้อบกพร่องในชุดนี้สะสม ${flagCount} ครั้ง (หากครบ 10 ครั้งจะถูกถอดจากคลังกลาง)">
            <i data-lucide="flag" class="w-3 h-3 text-amber-600"></i> โดนรายงาน ${flagCount}/10 ครั้ง
          </span>
        </div>`;
      } else if (isVerified) {
        statusBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-300">
             <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-600"></i> เผยแพร่ในคลังแล้ว (✓ ครบ)
           </span>`;
      } else {
        statusBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300">
             <i data-lucide="clock" class="w-3.5 h-3.5 text-amber-600"></i> รอตรวจ (${b.verifiedSummary || '0/' + b.totalQuestions})
           </span>`;
      }

      const moveBtn = `<button onclick="openMoveFolderModal(['${b.batchId}'], 'personal')" class="p-1.5 text-slate-400 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 rounded-xl transition-all cursor-pointer" title="ย้ายโฟลเดอร์"><i data-lucide="folder-input" class="w-4 h-4"></i></button>`;
      const deleteBtn = `${moveBtn}<button onclick="confirmDeleteMyBatch('${b.batchId}', '${escapeHtml(b.batchName)}')" class="p-1.5 text-slate-400 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 rounded-xl transition-all cursor-pointer" title="ลบชุดข้อสอบนี้"><i data-lucide="trash-2" class="w-4 h-4"></i></button>`;

      let actionBtn = '';
      if (isAutoHidden) {
        actionBtn = `<div class="inline-flex items-center gap-1.5">
          <button onclick="openReviewMode('${b.batchId}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer animate-pulse" title="ชุดข้อสอบถูกระงับชั่วคราวเนื่องจากถูกรายงาน ต้องตรวจทานและแก้ไขให้ครบ 100% จึงจะปลดระงับได้">
            <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i> <span>แก้ไขข้อสอบ (ถูกระงับ)</span>
          </button>
          ${deleteBtn}
        </div>`;
      } else if (flagCount > 0) {
        actionBtn = `<div class="inline-flex items-center gap-1.5">
          <button onclick="openReviewMode('${b.batchId}')" class="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer" title="มีรายงานข้อบกพร่องในชุดนี้ ${flagCount} ครั้ง คลิกเพื่อตรวจสอบและแก้ไข">
            <i data-lucide="pen-line" class="w-3.5 h-3.5"></i> <span>แก้ไข (${flagCount})</span>
          </button>
          ${isVerified ? `
          <button onclick="startExam('${b.batchId}')" class="p-1.5 text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-all cursor-pointer" title="ทดลองทำข้อสอบ">
            <i data-lucide="play" class="w-4 h-4"></i>
          </button>` : ''}
          ${deleteBtn}
        </div>`;
      } else if (isVerified) {
        actionBtn = `<div class="inline-flex items-center gap-1.5">
          <button onclick="startExam('${b.batchId}')" class="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer">
            <i data-lucide="play" class="w-3.5 h-3.5"></i> <span>ทำข้อสอบ</span>
          </button>
          <button onclick="copyBatchDeepLink('${b.batchId}', '${escapeHtml(b.batchName)}', event)" class="p-1.5 text-slate-500 hover:text-brand-600 bg-slate-100 hover:bg-brand-50 rounded-xl transition-all cursor-pointer" title="คัดลอกลิงก์ตรงสำหรับแชร์ (Direct Link)">
            <i data-lucide="share-2" class="w-4 h-4"></i>
          </button>
          <button onclick="openReviewMode('${b.batchId}')" class="p-1.5 text-slate-500 hover:text-brand-600 bg-slate-100 hover:bg-brand-50 rounded-xl transition-all cursor-pointer" title="ตรวจสอบและแก้ไข (Review)">
            <i data-lucide="pen-line" class="w-4 h-4"></i>
          </button>
          ${deleteBtn}
        </div>`;
      } else {
        actionBtn = `<div class="inline-flex items-center gap-1.5">
          <button onclick="openReviewMode('${b.batchId}')" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-500 hover:bg-sky-600 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer">
            <i data-lucide="pen-line" class="w-3.5 h-3.5"></i> <span>ตรวจเฉลย (Review)</span>
          </button>
          ${deleteBtn}
        </div>`;
      }

      const cleanCat = b.batchCategory ? b.batchCategory.split('|')[0].trim() : 'ทั่วไป';
      const isChecked = selectedMyBatchIds.has(b.batchId);

      return `
        <tr class="hover:bg-slate-50/80 transition-colors">
          <td class="py-3 px-3 text-center">
            <input type="checkbox" class="my-row-checkbox w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer" ${isChecked ? 'checked' : ''} onchange="toggleMyBatchSelect('${b.batchId}', this.checked)">
          </td>
          <td class="py-3 px-4 text-center font-medium text-slate-400 text-xs">${idx + 1}</td>
          <td class="py-3 px-4 font-bold text-slate-800">
            <div class="flex items-center gap-2 flex-wrap">
              ${fileTypeBadge}
              ${hiddenBadge}
              ${featuredBadge}
              <span class="hover:text-brand-600 cursor-pointer transition-colors" onclick="${isAutoHidden ? `openReviewMode('${b.batchId}')` : (isVerified ? `startExam('${b.batchId}')` : `openReviewMode('${b.batchId}')`)}">
                ${escapeHtml(b.batchName)}
              </span>
            </div>
          </td>
          <td class="py-3 px-4 text-center text-slate-600 text-xs">
            <div class="flex justify-center">
              <span class="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">${escapeHtml(cleanCat)}</span>
            </div>
          </td>
          <td class="py-3 px-4 text-center font-bold text-slate-700 text-xs">${b.totalQuestions} ข้อ</td>
          <td class="py-3 px-4 text-center">${statusBadge}</td>
          <td class="py-3 px-4 text-center">
            <div class="flex justify-center items-center gap-1.5">${actionBtn}</div>
          </td>
        </tr>
      `;
    }).join('');

    lucide.createIcons();
  }


  let _hasLoadedBatchesOnce = false;
  let _publicPoolLoadInFlight = false;

  function getPublicPoolSkeletonHtml() {
    const cardSkel = `
      <div class="bg-white rounded-2xl border border-slate-200/85 p-4 space-y-3 animate-pulse">
        <div class="flex justify-between gap-3"><div class="h-4 w-44 bg-slate-200 rounded-lg"></div><div class="h-5 w-12 bg-slate-200 rounded-lg"></div></div>
        <div class="h-2 w-full bg-slate-100 rounded-full"></div>
        <div class="grid grid-cols-2 gap-2"><div class="h-10 bg-slate-100 rounded-xl col-span-2"></div></div>
      </div>
    `;
    return `<div class="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-start">${cardSkel.repeat(6)}</div>`;
  }

  function renderLibraryAnalyticsChart() {
    const isAdmin = currentUserProfile && currentUserProfile.role === 'admin';
    const verifiedBatches = (allBatches || []).filter(b => checkBatchAllVerified(b) && (isAdmin || !b.isHidden));
    if (!_hasLoadedBatchesOnce && verifiedBatches.length === 0) {
      return;
    }
    let totalQuestions = 0;
    const catMap = {};

    verifiedBatches.forEach(b => {
      const qCount = parseInt(b.totalQuestions, 10) || 0;
      totalQuestions += qCount;
      const cat = b.batchCategory ? b.batchCategory.split('|')[0].trim() : 'ไม่ระบุหมวดหมู่';
      catMap[cat] = (catMap[cat] || 0) + qCount;
    });

    const elTotalQ = document.getElementById('lib-total-questions-count');
    const elTotalB = document.getElementById('lib-total-batches-count');
    const elSummary = document.getElementById('lib-top-categories-summary');
    const elStackedBar = document.getElementById('lib-category-stacked-bar');
    const elLegendGrid = document.getElementById('lib-category-legend-grid');

    if (elTotalQ) elTotalQ.textContent = totalQuestions.toLocaleString('th-TH');
    if (elTotalB) elTotalB.textContent = verifiedBatches.length.toLocaleString('th-TH');

    if (!elStackedBar || !elLegendGrid) return;

    if (totalQuestions === 0) {
      elStackedBar.innerHTML = '<div class="w-full h-full bg-slate-200"></div>';
      elLegendGrid.innerHTML = '<span class="text-slate-400 text-xs">ยังไม่มีข้อสอบที่พร้อมเริ่มในคลัง</span>';
      return;
    }

    const sortedCats = Object.entries(catMap)
      .map(([name, count]) => ({
        name,
        count,
        percent: ((count / totalQuestions) * 100).toFixed(1)
      }))
      .sort((a, b) => b.count - a.count);

    if (elSummary) {
      elSummary.textContent = `ครอบคลุม ${sortedCats.length} หมวดหมู่วิชา`;
    }

    const palette = [
      'bg-amber-500', 'bg-cyan-500', 'bg-red-600', 'bg-blue-800',
      'bg-green-600', 'bg-purple-600', 'bg-slate-500', 'bg-pink-500'
    ];

    const getCatColor = (name, idx) => (QUIZSILO_CAT_THEME_MAP[name] && QUIZSILO_CAT_THEME_MAP[name].bar) || palette[idx % palette.length];

    let barHtml = '';
    const topCats = sortedCats.slice(0, 5);
    const moreCats = sortedCats.slice(5);

    sortedCats.forEach((item, idx) => {
      const colorCls = getCatColor(item.name, idx);
      barHtml += `<div class="${colorCls} h-full transition-all duration-500 hover:opacity-90" style="width: ${item.percent}%" title="${escapeHtml(item.name)}: ${item.count} ข้อ (${item.percent}%)"></div>`;
    });

    const renderCatPill = (item, idx) => {
      const colorCls = getCatColor(item.name, idx);
      return `
        <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-50 border border-slate-200/70 text-[11px] font-medium shadow-2xs">
          <span class="w-2 h-2 rounded-full ${colorCls} shrink-0"></span>
          <span class="text-slate-700 truncate max-w-[140px]" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
          <span class="font-bold text-slate-800">${item.count}</span>
          <span class="text-slate-400 text-[10px]">(${item.percent}%)</span>
        </div>
      `;
    };

    let legendHtml = topCats.map((item, idx) => renderCatPill(item, idx)).join('');

    if (moreCats.length > 0) {
      legendHtml += `
        <div id="lib-category-legend-more" class="hidden flex flex-wrap items-center gap-x-2.5 gap-y-1">
          ${moreCats.map((item, idx) => renderCatPill(item, idx + 5)).join('')}
        </div>
        <button type="button" onclick="toggleAllCategoryLegend()" id="lib-btn-toggle-legend" class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-[11px] font-bold cursor-pointer transition-all shadow-2xs">
          <span>ดูอีก ${moreCats.length} หมวด</span>
          <i data-lucide="chevron-down" id="lib-legend-chevron" class="w-3 h-3"></i>
        </button>
      `;
    }

    elStackedBar.innerHTML = barHtml;
    elLegendGrid.innerHTML = legendHtml;
    if (window.lucide) lucide.createIcons();
  }

  function toggleAllCategoryLegend() {
    const moreEl = document.getElementById('lib-category-legend-more');
    const btn = document.getElementById('lib-btn-toggle-legend');
    if (!moreEl || !btn) return;
    const isHidden = moreEl.classList.contains('hidden');
    if (isHidden) {
      moreEl.classList.remove('hidden');
      btn.innerHTML = `<span>ย่อเหลือ 5 หมวด</span><i data-lucide="chevron-up" class="w-3 h-3"></i>`;
    } else {
      moreEl.classList.add('hidden');
      const count = moreEl.querySelectorAll('div.inline-flex').length;
      btn.innerHTML = `<span>ดูอีก ${count} หมวด</span><i data-lucide="chevron-down" class="w-3 h-3"></i>`;
    }
    if (window.lucide) lucide.createIcons();
  }
  window.toggleAllCategoryLegend = toggleAllCategoryLegend;

  function loadBatches(showSpinner = false) {
    const icon = document.getElementById('refresh-lib-icon');
    if (showSpinner && icon) icon.classList.add('animate-spin');

    // Load global announcement for Library hero banner
    loadGlobalAnnouncement();
    syncCloudDraftsToLocal(Boolean(showSpinner));
    loadPrivateAndTutorBatches();
    if (!isPublicLibraryAdmin() || libraryViewMode === 'pool') {
      loadPublicPoolView(Boolean(showSpinner));
    }

    google.script.run
      .withSuccessHandler(batches => {
        _hasLoadedBatchesOnce = true;
        const rIcon = document.getElementById('refresh-lib-icon');
        if (rIcon) rIcon.classList.remove('animate-spin');
        const dIcon = document.getElementById('dash-refresh-icon');
        if (dIcon) dIcon.classList.remove('animate-spin');
        allBatches = batches || [];
        populateCategoryFilter();
        renderLibraryAnalyticsChart();
        if (typeof renderFlagshipHeroSlot === 'function') renderFlagshipHeroSlot();
        filterBatches();
        renderMyBatches();
        if (typeof renderDashboardCategoryInsights === 'function' && Array.isArray(currentAttemptsData) && currentAttemptsData.length > 0) {
          renderDashboardCategoryInsights(currentAttemptsData);
        }

        // Handle Direct Deep Link auto-launch (?quiz=...)
        if (window.pendingDirectQuizParam) {
          const p = String(window.pendingDirectQuizParam).trim();
          window.pendingDirectQuizParam = null;

          let target = allBatches.find(b => String(b.batchId).trim() === p || String(b.id).trim() === p);
          // Match by 1-based index (e.g. ?quiz=1 means the first batch in list)
          if (!target && !isNaN(parseInt(p, 10))) {
            const idx = parseInt(p, 10) - 1;
            if (idx >= 0 && idx < allBatches.length) {
              target = allBatches[idx];
            }
          }
          // Match by partial name
          if (!target) {
            target = allBatches.find(b => (b.batchName || '').toLowerCase().includes(p.toLowerCase()));
          }

          if (target) {
            // Auto-setup guest profile if guest so they don't get stopped by guest modal
            if (!currentUserProfile || currentUserProfile.isGuest) {
              if (!localStorage.getItem('quizsilo_guest_name')) {
                localStorage.setItem('quizsilo_guest_name', 'ผู้เข้าสอบ');
              }
              if (!localStorage.getItem('quizsilo_guest_uuid')) {
                localStorage.setItem('quizsilo_guest_uuid', 'guest_' + Math.random().toString(36).substring(2, 10));
              }
              currentUserProfile.name = localStorage.getItem('quizsilo_guest_name') || 'ผู้เข้าสอบ';
              currentUserProfile.guestNickname = currentUserProfile.name;
            }
            showToast('info', `🎯 กำลังเปิดห้องสอบ: ${target.batchName}`, 2500);
            startExam(target.batchId || target.id);
          }
        }
      })
      .withFailureHandler(err => {
        const rIcon = document.getElementById('refresh-lib-icon');
        if (rIcon) rIcon.classList.remove('animate-spin');
        const dIcon = document.getElementById('dash-refresh-icon');
        if (dIcon) dIcon.classList.remove('animate-spin');
        Swal.fire('เกิดข้อผิดพลาด', err.message, 'error');
      })
      .getExamBatches();
  }

  function populateCategoryFilter() {
    const select = document.getElementById('filter-category');
    const currentVal = select.value;
    const cats = new Set();
    
    allBatches.forEach(b => { 
      if (b.batchCategory) {
        const cleanName = b.batchCategory.split('|')[0].trim();
        cats.add(cleanName);
      }
    });

    select.innerHTML = '<option value="ALL">ทุกหมวดหมู่ (' + allBatches.length + ')</option>';
    Array.from(cats).sort().forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      select.appendChild(opt);
    });
    if ([...cats].includes(currentVal)) select.value = currentVal;
  }

  function filterBatches() {
    const keyword = (document.getElementById('search-input').value || '').toLowerCase().trim();
    const catFilter = document.getElementById('filter-category').value;
    const sortBy = document.getElementById('sort-by').value;

    const filtered = allBatches.filter(b => {
      const matchName = b.batchName.toLowerCase().includes(keyword) || b.batchId.toLowerCase().includes(keyword);
      const batchMainCat = b.batchCategory ? b.batchCategory.split('|')[0].trim() : '';
      const matchCat = (catFilter === 'ALL') || (batchMainCat === catFilter);
      return matchName && matchCat;
    });

    filtered.sort((a, b) => {
      // 1. ปักหมุดข้อสอบเด่น (Featured) จะอยู่บนสุดเสมอ
      if (a.isFeatured && !b.isFeatured) return -1;
      if (!a.isFeatured && b.isFeatured) return 1;

      const getBatchTime = (x) => {
        if (x.rawCreatedAt) {
          const t = new Date(x.rawCreatedAt).getTime();
          if (!isNaN(t)) return t;
        }
        if (x.createdAt) {
          const t = new Date(x.createdAt).getTime();
          if (!isNaN(t)) return t;
        }
        return 0;
      };
      const timeA = getBatchTime(a);
      const timeB = getBatchTime(b);
      if (sortBy === 'UPLOAD_DESC') {
        if (timeA && timeB && timeA !== timeB) return timeB - timeA;
        return (a.rowIndex || 0) - (b.rowIndex || 0); // ข้อสอบใหม่ rowIndex น้อยกว่า
      }
      if (sortBy === 'RATING_DESC') {
        const ratingA = a.ratingAvg || 0;
        const ratingB = b.ratingAvg || 0;
        if (ratingB !== ratingA) return ratingB - ratingA;
        const countA = a.ratingCount || 0;
        const countB = b.ratingCount || 0;
        if (countB !== countA) return countB - countA;
        if (timeA && timeB && timeA !== timeB) return timeB - timeA;
        return (a.rowIndex || 0) - (b.rowIndex || 0);
      }
      if (sortBy === 'UPLOAD_ASC') {
        if (timeA && timeB && timeA !== timeB) return timeA - timeB;
        return (b.rowIndex || 0) - (a.rowIndex || 0); // ข้อสอบเก่า rowIndex มากกว่า
      }
      if (sortBy === 'NAME_ASC') return String(a.batchName || '').localeCompare(String(b.batchName || ''), 'th');
      if (sortBy === 'NAME_DESC') return String(b.batchName || '').localeCompare(String(a.batchName || ''), 'th');
      if (sortBy === 'OWNER_ASC') {
        const nameA = (a.uploader && a.uploader.name) || '';
        const nameB = (b.uploader && b.uploader.name) || '';
        return nameA.localeCompare(nameB, 'th');
      }
      return timeB - timeA;
    });

    renderLibraryTable(filtered);
  }

  let libraryViewMode = localStorage.getItem('quizsilo_lib_view_mode_v2') || 'pool';
  let activePublicFolder = null;
  let selectedLibBatchIds = new Set();
  let lastFilteredLibBatches = [];
  let lastVisibleLibBatches = [];
  const CUSTOM_PUBLIC_FOLDERS_KEY = 'quizsilo_custom_public_folders';

  function getCustomPublicFolders() {
    try { return JSON.parse(localStorage.getItem(CUSTOM_PUBLIC_FOLDERS_KEY) || '[]'); } catch(e) { return []; }
  }
  function saveCustomPublicFolders(list) {
    try { localStorage.setItem(CUSTOM_PUBLIC_FOLDERS_KEY, JSON.stringify([...new Set(list.filter(Boolean))])); } catch(e) {}
  }

  const FALLBACK_FOLDER_THEMES = [
    { bar: 'bg-amber-500', iconBg: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white', border: 'hover:border-amber-400' },
    { bar: 'bg-cyan-500', iconBg: 'bg-cyan-50 text-cyan-600 group-hover:bg-cyan-500 group-hover:text-white', border: 'hover:border-cyan-400' },
    { bar: 'bg-red-600', iconBg: 'bg-red-50 text-red-600 group-hover:bg-red-600 group-hover:text-white', border: 'hover:border-red-400' },
    { bar: 'bg-blue-800', iconBg: 'bg-blue-50 text-blue-800 group-hover:bg-blue-800 group-hover:text-white', border: 'hover:border-blue-400' },
    { bar: 'bg-green-600', iconBg: 'bg-green-50 text-green-600 group-hover:bg-green-600 group-hover:text-white', border: 'hover:border-green-400' },
    { bar: 'bg-purple-600', iconBg: 'bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white', border: 'hover:border-purple-400' },
    { bar: 'bg-slate-500', iconBg: 'bg-slate-100 text-slate-600 group-hover:bg-slate-600 group-hover:text-white', border: 'hover:border-slate-400' }
  ];
  function getFolderColorTheme(name, idx = 0) {
    return QUIZSILO_CAT_THEME_MAP[name] || FALLBACK_FOLDER_THEMES[idx % FALLBACK_FOLDER_THEMES.length];
  }

  function getEffectivePublicFolder(b) {
    if (b && b.publicFolder && String(b.publicFolder).trim()) return String(b.publicFolder).trim();
    if (b && b.batchCategory) return String(b.batchCategory).split('|')[0].trim() || 'ทั่วไป';
    return 'ทั่วไป';
  }

  function isPublicLibraryAdmin() {
    return Boolean(currentUserProfile && currentUserProfile.role === 'admin');
  }

  function setLibraryViewMode(mode) {
    if (!isPublicLibraryAdmin()) {
      libraryViewMode = 'pool';
      activePublicFolder = null;
      clearLibSelection();
      filterBatches();
      return;
    }
    libraryViewMode = (mode === 'table' || mode === 'folder' || mode === 'pool') ? mode : 'pool';
    localStorage.setItem('quizsilo_lib_view_mode_v2', libraryViewMode);
    if (libraryViewMode !== 'folder') activePublicFolder = null;
    clearLibSelection();
    filterBatches();
  }

  function refreshCurrentLibraryView() {
    if (typeof _masteryAnalyticsCache !== 'undefined') _masteryAnalyticsCache = null;
    loadBatches(true);
    if (!isPublicLibraryAdmin() || libraryViewMode === 'pool') {
      loadPublicPoolView(true);
    }
  }

  function togglePublicPoolSubList(idx) {
    const box = document.getElementById('lib-pool-sub-' + idx);
    const icon = document.getElementById('lib-pool-chev-' + idx);
    if (!box) return;
    const isHidden = box.classList.toggle('hidden');
    if (icon) icon.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
  }

  function loadPublicPoolView(forceRefresh = false) {
    const container = document.getElementById('lib-pool-container');
    if (!container) return;

    const uid = currentUserProfile?.uuid || 'guest';
    if (!forceRefresh && typeof _masteryAnalyticsCache !== 'undefined' && _masteryAnalyticsCache && _masteryAnalyticsCache.userId === uid) {
      renderPublicPoolView(_masteryAnalyticsCache.data);
      return;
    }

    if (_publicPoolLoadInFlight && !forceRefresh) return;
    _publicPoolLoadInFlight = true;

    container.innerHTML = getPublicPoolSkeletonHtml();
    if (typeof lucide !== 'undefined') lucide.createIcons();

    google.script.run
      .withSuccessHandler(res => {
        _publicPoolLoadInFlight = false;
        if (!res || !res.success) {
          container.innerHTML = `<div class="bg-white rounded-2xl border border-rose-200 p-8 text-center text-rose-600 text-xs font-bold">โหลดคลังไม่สำเร็จ: ${escapeHtml(res?.message || 'ลองใหม่อีกครั้ง')}</div>`;
          return;
        }
        if (typeof _masteryAnalyticsCache !== 'undefined') {
          _masteryAnalyticsCache = { userId: uid, data: res };
        }
        renderPublicPoolView(res);
      })
      .withFailureHandler(err => {
        _publicPoolLoadInFlight = false;
        container.innerHTML = `<div class="bg-white rounded-2xl border border-rose-200 p-8 text-center text-rose-600 text-xs font-bold">เกิดข้อผิดพลาด: ${escapeHtml(err?.message || err)}</div>`;
      })
      .getUserMasteryAnalytics(currentUserProfile, 'public');
  }

  let _lastRawPublicPoolRes = null;

  function rerenderPublicPoolForCurrentMajor() {
    if (_lastRawPublicPoolRes) renderPublicPoolView(_lastRawPublicPoolRes);
  }

  function renderPublicPoolView(rawRes) {
    _lastRawPublicPoolRes = rawRes;
    const container = document.getElementById('lib-pool-container');
    if (!container) return;

    const res = typeof filterAnalyticsResByUserMajor === 'function' ? filterAnalyticsResByUserMajor(rawRes) : rawRes;
    const s = res.summary || { totalPool: 0, uniqueSeen: 0, unseenCount: 0, wrongCount: 0, coveragePct: 0 };
    const isGuest = !currentUserProfile || currentUserProfile.isGuest;
    const CANONICAL_ORDER = [
      'ความสามารถในการคิดวิเคราะห์',
      'ทักษะภาษาอังกฤษ',
      'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
      'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
      'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
      'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา'
    ];
    const cats = [...(res.categories || [])].sort((a, b) => {
      const ia = CANONICAL_ORDER.indexOf(a.name);
      const ib = CANONICAL_ORDER.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return b.total - a.total;
    });

    if (cats.length === 0) {
      container.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-xs">ยังไม่มีข้อสอบที่ผ่านการตรวจสอบในคลังกลาง</div>`;
      return;
    }

    const cardsHtml = cats.map((c, idx) => {
      const fTheme = getFolderColorTheme(c.name, idx);
      const isMajorCard = c.name === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' || Boolean(c.isMajorFiltered);
      const selectedMajor = c.selectedMajor || (typeof getUserSelectedMajor === 'function' ? getUserSelectedMajor() : 'สังคมศึกษา');
      const drillTargets = (isMajorCard && (c.subCategories || []).length > 0)
        ? c.subCategories.map(sc => sc.name)
        : [c.name];
      const safeCatTargetsArg = encodeURIComponent(JSON.stringify(drillTargets));
      const covPct = c.total > 0 ? Math.round((c.seen / c.total) * 100) : 0;
      const hasAcc = !isGuest && c.seen >= 10 && c.accuracyPct !== null;
      const accTextCls = hasAcc
        ? (c.accuracyPct < 70 ? 'text-rose-600' : (c.accuracyPct >= 80 ? 'text-emerald-600' : 'text-brand-600'))
        : 'text-slate-700';

      const subsHtml = (c.subCategories || []).map(sc => {
        const safeSub = escapeHtml(sc.name).replace(/'/g, "\\'");
        const displaySubName = (isMajorCard && String(sc.name || '').includes(' : '))
          ? String(sc.name).split(' : ').slice(1).join(' : ').trim()
          : sc.name;
        const subCov = sc.total > 0 ? Math.round((sc.seen / sc.total) * 100) : 0;
        const subHasAcc = !isGuest && sc.seen >= 5 && sc.accuracyPct !== null;
        const subHasWrong = !isGuest && sc.wrong > 0;
        return `
          <div class="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-200/75 hover:border-brand-300 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="text-xs font-bold text-slate-800 leading-snug line-clamp-2 sm:truncate" title="${escapeHtml(sc.name)}">${escapeHtml(displaySubName)}</div>
              <div class="flex items-center gap-2 flex-wrap text-[11px] text-slate-500 tabular-nums">
                ${isGuest
                  ? `<span>ทั้งหมด <b class="text-slate-700">${sc.total.toLocaleString()}</b> ข้อ</span>`
                  : `<span>ทำแล้ว <b class="text-slate-700">${sc.seen}/${sc.total}</b> (${subCov}%)</span>`}
                ${subHasAcc ? `<span class="font-bold ${sc.accuracyPct < 70 ? 'text-rose-600' : (sc.accuracyPct >= 80 ? 'text-emerald-600' : 'text-brand-600')}">• แม่นยำ ${Math.round(sc.accuracyPct)}%</span>` : ''}
              </div>
              ${!isGuest ? `<div class="h-1 w-full rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-full ${subCov >= 100 ? 'bg-emerald-500' : 'bg-brand-500/80'}" style="width:${subCov}%"></div></div>` : ''}
            </div>
            <div class="${subHasWrong ? 'grid grid-cols-2' : 'flex'} sm:flex items-center gap-1.5 shrink-0">
              ${subHasWrong ? `
                <button type="button" onclick="openCustomQuizModal('wrong', ['${safeSub}'], ${Math.min(20, sc.wrong)})"
                  class="min-h-[34px] sm:min-h-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 border border-rose-200/80 cursor-pointer transition-colors inline-flex items-center justify-center">
                  ซ่อม ${sc.wrong}
                </button>` : ''}
              ${sc.unseen > 0 ? `
                <button type="button" onclick="openCustomQuizModal('${isGuest ? 'all' : 'unseen'}', ['${safeSub}'], ${Math.min(20, sc.unseen)})"
                  class="min-h-[34px] sm:min-h-0 ${subHasWrong ? '' : 'w-full sm:w-auto '}px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-brand-50/70 hover:bg-brand-600 hover:text-white text-brand-700 border border-brand-200/80 cursor-pointer transition-colors inline-flex items-center justify-center">
                  ${isGuest ? `ฝึกทำ (${sc.total})` : `เก็บใหม่ ${sc.unseen}`}
                </button>` : `
                <button type="button" onclick="openCustomQuizModal('all', ['${safeSub}'], ${Math.min(20, sc.total)})"
                  class="min-h-[34px] sm:min-h-0 ${subHasWrong ? '' : 'w-full sm:w-auto '}px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50/80 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-200/80 cursor-pointer transition-colors inline-flex items-center justify-center">
                  ทบทวน
                </button>`}
            </div>
          </div>
        `;
      }).join('');

      const hasWrongBtn = !isGuest && c.wrong > 0;
      const subCount = (c.subCategories || []).length;
      const majorSwitcherPill = isMajorCard && typeof buildInlineMajorSwitchHtml === 'function'
        ? buildInlineMajorSwitchHtml(selectedMajor)
        : '';
      return `
        <div class="bg-white rounded-2xl border border-slate-200/85 hover:border-slate-300 shadow-2xs transition-colors overflow-hidden flex flex-col">
          <div class="p-3.5 sm:p-4 space-y-3">
            <!-- Row 1: Category Dot + Title + Clean Right Metric -->
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-start gap-2.5 min-w-0 flex-1">
                <span class="w-2.5 h-2.5 rounded-full ${fTheme.bar} shrink-0 mt-1.5"></span>
                <div class="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <h3 class="text-sm sm:text-[15px] font-extrabold text-slate-900 leading-snug">${escapeHtml(c.name)}</h3>
                  ${majorSwitcherPill}
                </div>
              </div>
              <div class="shrink-0 text-right tabular-nums">
                ${hasAcc
                  ? `<div class="text-base sm:text-lg font-extrabold leading-none ${accTextCls}">${c.accuracyPct}%</div><div class="text-[10px] font-semibold text-slate-400 mt-1">แม่นยำ</div>`
                  : `<div class="text-sm sm:text-base font-extrabold leading-none text-slate-700">${c.total.toLocaleString()}</div><div class="text-[10px] font-semibold text-slate-400 mt-1">${isGuest ? 'ข้อทั้งหมด' : 'รอประเมิน'}</div>`}
              </div>
            </div>

            <!-- Row 2: Single Clean Progress Block (No Duplicate Stats) -->
            ${isGuest ? `
              <div class="text-xs text-slate-500">${c.total === 0 ? `กำลังจัดเตรียมข้อสอบวิชาเอก${escapeHtml(selectedMajor)}` : `${subCount} หมวดย่อย • กดเลือกฝึกทำได้ทันที`}</div>
            ` : `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-[11px] sm:text-xs tabular-nums">
                  <span class="text-slate-500">ทำแล้ว <b class="text-slate-800">${c.seen.toLocaleString()}</b> / ${c.total.toLocaleString()} ข้อ</span>
                  <span class="font-bold text-slate-600">${covPct}%</span>
                </div>
                <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div class="h-full rounded-full ${covPct >= 100 ? 'bg-emerald-500' : 'bg-brand-500'} transition-all duration-500" style="width:${covPct}%"></div>
                </div>
              </div>
            `}

            <!-- Row 3: Clean 50/50 Primary Action Buttons -->
            <div class="grid grid-cols-2 gap-2">
              ${c.total === 0 ? `
                <div class="col-span-2 min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-400 border border-slate-200/70 inline-flex items-center justify-center">
                  กำลังจัดเตรียมข้อสอบวิชาเอก${escapeHtml(selectedMajor)}
                </div>
              ` : (c.unseen > 0 ? `
                <button type="button" onclick="openCustomQuizModal('${isGuest ? 'all' : 'unseen'}', JSON.parse(decodeURIComponent('${safeCatTargetsArg}')), ${Math.min(20, c.unseen)})"
                  class="${hasWrongBtn ? '' : 'col-span-2 '}min-h-[40px] px-3 py-2 rounded-xl text-xs font-extrabold bg-brand-50/90 hover:bg-brand-600 hover:text-white text-brand-700 border border-brand-200/80 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5 shrink-0"></i>
                  <span class="truncate">${isGuest ? 'เริ่มฝึกทำ' : `เก็บข้อใหม่ (${c.unseen})`}</span>
                </button>` : `
                <button type="button" onclick="openCustomQuizModal('all', JSON.parse(decodeURIComponent('${safeCatTargetsArg}')), ${Math.min(20, c.total)})"
                  class="${hasWrongBtn ? '' : 'col-span-2 '}min-h-[40px] px-3 py-2 rounded-xl text-xs font-extrabold bg-emerald-50/90 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-200/80 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 shrink-0"></i>
                  <span class="truncate">ทบทวนหมวดนี้</span>
                </button>`)}
              ${hasWrongBtn ? `
                <button type="button" onclick="openCustomQuizModal('wrong', JSON.parse(decodeURIComponent('${safeCatTargetsArg}')), ${Math.min(20, c.wrong)})"
                  class="min-h-[40px] px-3 py-2 rounded-xl text-xs font-extrabold bg-rose-50/90 hover:bg-rose-600 hover:text-white text-rose-600 border border-rose-200/80 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5">
                  <i data-lucide="wrench" class="w-3.5 h-3.5 shrink-0"></i>
                  <span class="truncate">ซ่อมข้อผิด (${c.wrong})</span>
                </button>` : ''}
            </div>
          </div>

          ${subCount > 0 ? `
            <button type="button" onclick="togglePublicPoolSubList(${idx})"
              class="w-full min-h-[38px] px-4 py-2 bg-slate-50/70 hover:bg-slate-100/90 border-t border-slate-100 text-[11.5px] sm:text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5">
              <span>ดูหมวดย่อย (${subCount})</span>
              <i id="lib-pool-chev-${idx}" data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform duration-200"></i>
            </button>
            <div id="lib-pool-sub-${idx}" class="hidden border-t border-slate-100 bg-slate-50/50 p-3 space-y-2">
              ${subsHtml}
            </div>` : ''}
        </div>
      `;
    }).join('');

    if (typeof renderFlagshipHeroSlot === 'function') renderFlagshipHeroSlot();
    container.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-start">${cardsHtml}</div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function openPublicFolder(folderName) {
    activePublicFolder = folderName;
    clearLibSelection();
    filterBatches();
  }

  function closePublicFolder() {
    activePublicFolder = null;
    clearLibSelection();
    filterBatches();
  }

  function updateLibBulkBar() {
    const bar = document.getElementById('lib-bulk-bar');
    const cnt = document.getElementById('lib-bulk-count');
    const isAdmin = currentUserProfile && currentUserProfile.role === 'admin';
    if (!bar) return;
    if (isAdmin && selectedLibBatchIds.size > 0) {
      bar.classList.remove('hidden');
      if (cnt) cnt.textContent = selectedLibBatchIds.size;
    } else {
      bar.classList.add('hidden');
    }
    const selectAll = document.getElementById('lib-select-all');
    if (selectAll && lastVisibleLibBatches.length > 0) {
      selectAll.checked = lastVisibleLibBatches.every(b => selectedLibBatchIds.has(b.batchId));
    } else if (selectAll) {
      selectAll.checked = false;
    }
  }

  function toggleLibBatchSelect(batchId, checked) {
    if (checked) selectedLibBatchIds.add(batchId);
    else selectedLibBatchIds.delete(batchId);
    updateLibBulkBar();
  }

  function toggleLibSelectAll(checked) {
    if (checked) {
      lastVisibleLibBatches.forEach(b => selectedLibBatchIds.add(b.batchId));
    } else {
      lastVisibleLibBatches.forEach(b => selectedLibBatchIds.delete(b.batchId));
    }
    renderLibraryTable(lastFilteredLibBatches);
  }

  function clearLibSelection() {
    selectedLibBatchIds.clear();
    updateLibBulkBar();
    document.querySelectorAll('.lib-row-checkbox').forEach(cb => { cb.checked = false; });
    const sa = document.getElementById('lib-select-all');
    if (sa) sa.checked = false;
  }

  function createPublicFolderModal() {
    Swal.fire({
      title: '📁 สร้างโฟลเดอร์กลางใหม่',
      input: 'text',
      inputPlaceholder: 'เช่น สอบครูผู้ช่วย, ก.พ. ภาค ก, TOEIC',
      showCancelButton: true,
      confirmButtonText: 'สร้างโฟลเดอร์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      inputValidator: v => (!v || !v.trim()) ? 'กรุณาตั้งชื่อโฟลเดอร์' : null
    }).then(res => {
      if (!res.isConfirmed) return;
      const name = res.value.trim();
      const list = getCustomPublicFolders();
      list.push(name);
      saveCustomPublicFolders(list);
      showToast('success', `สร้างโฟลเดอร์ "${name}" เรียบร้อยแล้ว`);
      if (libraryViewMode !== 'folder') libraryViewMode = 'folder';
      activePublicFolder = null;
      filterBatches();
    });
  }

  function renamePublicFolderModal(oldName) {
    Swal.fire({
      title: `✏️ เปลี่ยนชื่อโฟลเดอร์ "${oldName}"`,
      input: 'text',
      inputValue: oldName,
      showCancelButton: true,
      confirmButtonText: 'บันทึกชื่อใหม่',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      inputValidator: v => (!v || !v.trim()) ? 'กรุณาระบุชื่อโฟลเดอร์' : null
    }).then(res => {
      if (!res.isConfirmed) return;
      const newName = res.value.trim();
      if (newName === oldName) return;
      const targets = (allBatches || []).filter(b => getEffectivePublicFolder(b) === oldName).map(b => b.batchId);
      const customList = getCustomPublicFolders().filter(n => n !== oldName);
      customList.push(newName);
      saveCustomPublicFolders(customList);

      if (targets.length === 0) {
        filterBatches();
        showToast('success', `เปลี่ยนชื่อโฟลเดอร์เป็น "${newName}" แล้ว`);
        return;
      }
      Swal.fire({ title: 'กำลังอัปเดตโฟลเดอร์...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches.forEach(b => { if (targets.includes(b.batchId)) b.publicFolder = newName; });
          if (activePublicFolder === oldName) activePublicFolder = newName;
          Swal.close();
          showToast('success', `เปลี่ยนชื่อเป็น "${newName}" เรียบร้อยแล้ว`);
          filterBatches();
        })
        .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
        .bulkSetBatchFolder(targets, 'public', newName, currentUserProfile);
    });
  }

  function deletePublicFolderModal(folderName) {
    const targets = (allBatches || []).filter(b => b.publicFolder === folderName).map(b => b.batchId);
    Swal.fire({
      title: `ลบโฟลเดอร์ "${folderName}"?`,
      html: targets.length > 0
        ? `ชุดข้อสอบ ${targets.length} ชุดในโฟลเดอร์นี้จะไม่ถูกลบ แต่จะถูกย้ายกลับไปจัดกลุ่มตามหมวดหมู่วิชาอัตโนมัติ`
        : 'คุณต้องการลบโฟลเดอร์นี้ใช่หรือไม่?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ลบโฟลเดอร์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (!res.isConfirmed) return;
      saveCustomPublicFolders(getCustomPublicFolders().filter(n => n !== folderName));
      if (targets.length === 0) {
        if (activePublicFolder === folderName) activePublicFolder = null;
        filterBatches();
        showToast('info', 'ลบโฟลเดอร์เรียบร้อยแล้ว');
        return;
      }
      Swal.fire({ title: 'กำลังย้ายชุดข้อสอบกลับหมวดหมู่...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches.forEach(b => { if (targets.includes(b.batchId)) b.publicFolder = null; });
          if (activePublicFolder === folderName) activePublicFolder = null;
          Swal.close();
          showToast('info', 'ลบโฟลเดอร์และย้ายชุดข้อสอบกลับหมวดหมู่แล้ว');
          filterBatches();
        })
        .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
        .bulkSetBatchFolder(targets, 'public', null, currentUserProfile);
    });
  }

  function openMoveFolderModal(batchIds, scope) {
    if (!batchIds || batchIds.length === 0) return;
    const isPublic = scope === 'public';
    let existingFolders = [];
    if (isPublic) {
      const set = new Set(getCustomPublicFolders());
      (allBatches || []).forEach(b => set.add(getEffectivePublicFolder(b)));
      existingFolders = [...set].filter(Boolean);
    } else {
      const set = new Set(typeof getCustomPersonalFolders === 'function' ? getCustomPersonalFolders() : []);
      const myEmail = (currentUserProfile?.email || '').toLowerCase();
      const myUuid = currentUserProfile?.uuid || '';
      (allBatches || []).forEach(b => {
        if ((b.userId && b.userId === myUuid) || (b.uploader?.email && b.uploader.email.toLowerCase() === myEmail)) {
          if (b.personalFolder) set.add(b.personalFolder);
        }
      });
      existingFolders = [...set].filter(Boolean);
    }

    const chipsHtml = existingFolders.map(f =>
      `<button type="button" onclick="document.getElementById('swal-move-folder-input').value='${escapeHtml(f).replace(/'/g, "\\'")}'" class="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer">${escapeHtml(f)}</button>`
    ).join('');

    Swal.fire({
      title: `📁 ย้าย ${batchIds.length} ชุดข้อสอบเข้าโฟลเดอร์`,
      html: `
        <div class="text-left space-y-3">
          ${existingFolders.length > 0 ? `<div><p class="text-xs font-bold text-slate-600 mb-1.5">เลือกโฟลเดอร์ที่มีอยู่:</p><div class="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">${chipsHtml}</div></div>` : ''}
          <div>
            <p class="text-xs font-bold text-slate-600 mb-1">หรือพิมพ์ชื่อโฟลเดอร์ใหม่ (ปล่อยว่างเพื่อนำออกจากโฟลเดอร์):</p>
            <input id="swal-move-folder-input" type="text" class="swal2-input !m-0 !w-full !text-sm" placeholder="พิมพ์ชื่อโฟลเดอร์...">
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'ย้ายเข้าโฟลเดอร์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      preConfirm: () => (document.getElementById('swal-move-folder-input')?.value || '').trim()
    }).then(res => {
      if (!res.isConfirmed) return;
      const folderName = res.value || null;
      if (folderName) {
        if (isPublic) {
          const list = getCustomPublicFolders();
          list.push(folderName);
          saveCustomPublicFolders(list);
        } else if (typeof saveCustomPersonalFolders === 'function' && typeof getCustomPersonalFolders === 'function') {
          const list = getCustomPersonalFolders();
          list.push(folderName);
          saveCustomPersonalFolders(list);
        }
      }
      Swal.fire({ title: 'กำลังย้ายโฟลเดอร์...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches.forEach(b => {
            if (batchIds.includes(b.batchId)) {
              if (isPublic) b.publicFolder = folderName;
              else b.personalFolder = folderName;
            }
          });
          Swal.close();
          showToast('success', folderName ? `ย้าย ${batchIds.length} ชุดเข้า "${folderName}" แล้ว` : `นำ ${batchIds.length} ชุดออกจากโฟลเดอร์แล้ว`);
          if (isPublic) {
            clearLibSelection();
            filterBatches();
          } else {
            if (typeof clearMySelection === 'function') clearMySelection();
            if (typeof renderMyBatches === 'function') renderMyBatches();
          }
        })
        .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
        .bulkSetBatchFolder(batchIds, scope, folderName, currentUserProfile);
    });
  }

  function bulkVerifyLibBatches() {
    const ids = [...selectedLibBatchIds];
    if (ids.length === 0) return;
    Swal.fire({
      title: `⚡ ตรวจด่วน ${ids.length} ชุดข้อสอบ?`,
      html: `ยืนยันว่าข้อสอบทั้ง <b>${ids.length} ชุด</b> ที่เลือกถูกต้องครบทุกข้อ และเผยแพร่ลงคลังกลางทันที`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: `⚡ ยืนยันตรวจด่วน (${ids.length} ชุด)`,
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#10b981'
    }).then(res => {
      if (!res.isConfirmed) return;
      Swal.fire({ title: `กำลังตรวจด่วน ${ids.length} ชุดข้อสอบ...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches.forEach(b => {
            if (ids.includes(b.batchId)) {
              b.isVerified = true;
              const tot = b.totalQuestions || 0;
              b.verifiedSummary = `${tot}/${tot}`;
            }
          });
          clearLibSelection();
          Swal.close();
          showToast('success', `⚡ ตรวจด่วนและเผยแพร่ ${ids.length} ชุดเรียบร้อยแล้ว!`);
          filterBatches();
          if (typeof renderMyBatches === 'function') renderMyBatches();
        })
        .withFailureHandler(err => Swal.fire('ตรวจด่วนไม่สำเร็จ', err.message || err, 'error'))
        .bulkVerifyBatches(ids, currentUserProfile);
    });
  }

  function bulkMoveLibBatches() {
    openMoveFolderModal([...selectedLibBatchIds], 'public');
  }

  function bulkDeleteLibBatches() {
    const ids = [...selectedLibBatchIds];
    if (ids.length === 0) return;
    Swal.fire({
      title: `ลบชุดข้อสอบ ${ids.length} ชุดที่เลือก?`,
      text: 'ข้อมูลคำถามและประวัติการทำของชุดที่เลือกจะถูกลบถาวร ไม่สามารถกู้คืนได้!',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: `ลบ ${ids.length} ชุดถาวร`,
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (!res.isConfirmed) return;
      Swal.fire({ title: `กำลังลบ ${ids.length} ชุดข้อสอบ...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      google.script.run
        .withSuccessHandler(() => {
          allBatches = (allBatches || []).filter(b => !ids.includes(b.batchId));
          clearLibSelection();
          Swal.close();
          showToast('success', `ลบชุดข้อสอบ ${ids.length} ชุดเรียบร้อยแล้ว`);
          filterBatches();
          if (typeof renderMyBatches === 'function') renderMyBatches();
        })
        .withFailureHandler(err => Swal.fire('ลบไม่สำเร็จ', err.message || err, 'error'))
        .bulkDeleteBatches(ids, currentUserProfile);
    });
  }

  function renderLibraryTable(batches) {
    renderLibraryAnalyticsChart();
    const isAdmin = isPublicLibraryAdmin();
    if (!isAdmin && libraryViewMode !== 'pool') {
      libraryViewMode = 'pool';
      activePublicFolder = null;
    }
    lastFilteredLibBatches = batches || [];
    let displayBatches = batches || [];
    if (!isAdmin) {
      displayBatches = displayBatches.filter(b => checkBatchAllVerified(b) && !b.isHidden);
    }

    // Sync view mode buttons & admin folder button
    const viewSwitcher = document.getElementById('lib-view-switcher');
    if (viewSwitcher) viewSwitcher.classList.toggle('hidden', !isAdmin);
    const btnPool = document.getElementById('lib-view-toggle-pool');
    const btnFolder = document.getElementById('lib-view-toggle-folder');
    const btnTable = document.getElementById('lib-view-toggle-table');
    const btnCreateFolder = document.getElementById('btn-lib-create-public-folder');
    const batchFilterBar = document.getElementById('lib-batch-filter-bar');
    const poolContainer = document.getElementById('lib-pool-container');
    if (btnFolder && btnTable) {
      const act = 'px-2.5 py-1.5 rounded-lg bg-white text-brand-700 shadow-2xs transition-all flex items-center justify-center gap-1 cursor-pointer';
      const inact = 'px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 transition-all flex items-center justify-center gap-1 cursor-pointer';
      if (btnPool) btnPool.className = libraryViewMode === 'pool' ? act : inact;
      btnFolder.className = libraryViewMode === 'folder' ? act : inact;
      btnTable.className = libraryViewMode === 'table' ? act : inact;
    }
    if (btnCreateFolder) btnCreateFolder.classList.toggle('hidden', !isAdmin || libraryViewMode === 'pool');

    const thSelect = document.getElementById('lib-th-select');
    if (thSelect) thSelect.classList.toggle('hidden', !isAdmin);

    const keyword = (document.getElementById('search-input')?.value || '').trim();
    const folderGrid = document.getElementById('lib-folder-grid');
    const breadcrumb = document.getElementById('lib-folder-breadcrumb');
    const tableContainer = document.getElementById('lib-table-container');

    // Pool-Based Mode (Default Public Library View: 6 Categories -> Sub-categories)
    if (libraryViewMode === 'pool') {
      if (batchFilterBar) batchFilterBar.classList.add('hidden');
      if (folderGrid) folderGrid.classList.add('hidden');
      if (breadcrumb) breadcrumb.classList.add('hidden');
      if (tableContainer) tableContainer.classList.add('hidden');
      if (poolContainer) poolContainer.classList.remove('hidden');
      updateLibBulkBar();
      loadPublicPoolView(false);
      return;
    }

    if (batchFilterBar) batchFilterBar.classList.remove('hidden');
    if (poolContainer) poolContainer.classList.add('hidden');

    // Folder Grid Mode (when view is 'folder', no active search keyword, and no folder opened)
    if (libraryViewMode === 'folder' && !keyword && activePublicFolder === null) {
      if (folderGrid) folderGrid.classList.remove('hidden');
      if (breadcrumb) breadcrumb.classList.add('hidden');
      if (tableContainer) tableContainer.classList.add('hidden');

      const groups = {};
      if (isAdmin) {
        getCustomPublicFolders().forEach(fn => {
          if (!groups[fn]) groups[fn] = { name: fn, count: 0, questions: 0, isCustom: true };
        });
      }
      displayBatches.forEach(b => {
        const fName = getEffectivePublicFolder(b);
        if (!groups[fName]) groups[fName] = { name: fName, count: 0, questions: 0, isCustom: Boolean(b.publicFolder) };
        groups[fName].count += 1;
        groups[fName].questions += (Number(b.totalQuestions) || 0);
        if (b.publicFolder === fName) groups[fName].isCustom = true;
      });

      const folderList = Object.values(groups).sort((a, b) => b.count - a.count);
      if (folderGrid) {
        if (folderList.length === 0) {
          folderGrid.innerHTML = `<div class="col-span-full py-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">ไม่พบชุดข้อสอบในคลัง</div>`;
        } else {
          folderGrid.innerHTML = folderList.map((g, idx) => {
            const safeName = escapeHtml(g.name).replace(/'/g, "\\'");
            const fTheme = getFolderColorTheme(g.name, idx);
            return `
              <div onclick="openPublicFolder('${safeName}')" class="group bg-white hover:bg-slate-50/60 p-4 rounded-2xl border border-slate-200/90 ${fTheme.border} shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3 relative overflow-hidden">
                <div class="absolute top-0 left-0 right-0 h-1 ${fTheme.bar}"></div>
                <div class="flex items-start justify-between gap-2 pt-0.5">
                  <div class="w-11 h-11 rounded-2xl ${fTheme.iconBg} flex items-center justify-center transition-colors shrink-0">
                    <i data-lucide="folder" class="w-5 h-5"></i>
                  </div>
                  ${isAdmin ? `
                    <div class="flex items-center gap-1" onclick="event.stopPropagation()">
                      <button type="button" onclick="renamePublicFolderModal('${safeName}')" class="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer" title="เปลี่ยนชื่อโฟลเดอร์">
                        <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                      </button>
                      ${g.isCustom ? `
                        <button type="button" onclick="deletePublicFolderModal('${safeName}')" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer" title="ลบโฟลเดอร์">
                          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                      ` : ''}
                    </div>
                  ` : ''}
                </div>
                <div>
                  <h3 class="text-xs sm:text-sm font-extrabold text-slate-800 group-hover:text-brand-700 line-clamp-2 leading-snug">${escapeHtml(g.name)}</h3>
                  <p class="text-[11px] font-semibold text-slate-500 mt-1">${g.count} ชุดวิชา • ${g.questions.toLocaleString()} ข้อ</p>
                </div>
              </div>
            `;
          }).join('');
        }
      }
      if (typeof lucide !== 'undefined') lucide.createIcons();
      updateLibBulkBar();
      return;
    }

    // Inside Folder or Table Mode
    if (folderGrid) folderGrid.classList.add('hidden');
    if (tableContainer) tableContainer.classList.remove('hidden');

    if (libraryViewMode === 'folder' && !keyword && activePublicFolder !== null) {
      displayBatches = displayBatches.filter(b => getEffectivePublicFolder(b) === activePublicFolder);
      if (breadcrumb) {
        breadcrumb.classList.remove('hidden');
        const bNameEl = document.getElementById('lib-folder-breadcrumb-name');
        const bCntEl = document.getElementById('lib-folder-breadcrumb-count');
        if (bNameEl) bNameEl.textContent = activePublicFolder;
        if (bCntEl) bCntEl.textContent = `${displayBatches.length} ชุด`;
      }
    } else if (breadcrumb) {
      breadcrumb.classList.add('hidden');
    }

    lastVisibleLibBatches = displayBatches;
    const tbody = document.getElementById('library-table-body');
    const tableCountInfo = document.getElementById('table-count-info');
    if (tableCountInfo) {
      tableCountInfo.textContent = `แสดง ${displayBatches.length} จากทั้งหมด ${displayBatches.length} ชุดข้อสอบ (พร้อมเริ่ม 100%)`;
    }

    const mobileContainer = document.getElementById('library-mobile-cards');
    if (displayBatches.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${isAdmin ? 8 : 7}" class="py-14 text-center text-slate-400">ไม่พบชุดข้อสอบในมุมมองนี้</td></tr>`;
      if (mobileContainer) mobileContainer.innerHTML = `<div class="py-12 text-center text-slate-400 text-xs">ไม่พบชุดข้อสอบในมุมมองนี้</div>`;
      updateLibBulkBar();
      return;
    }

    const cardsHtml = [];
    tbody.innerHTML = displayBatches.map((b, idx) => {
      const pct = parseScorePercentage(b.scorePercent, b.correctCount, b.wrongCount);
      const attemptInfo = splitAttemptRecord(b.lastAttemptDate);
      
      // ในคลังกลาง: แอดมินเท่านั้นที่จะเห็นปุ่ม Review/Edit และปุ่มลบ (เจ้าของไปตรวจที่ My Dashboard)
      const canReviewOrEdit = isAdmin;

      let categoryDisplay = '';
      if (b.batchCategory.includes('|MIXED_ALL')) {
        const mainCat = b.batchCategory.split('|')[0].trim();
        categoryDisplay = `<div class="flex flex-col items-start gap-1"><span class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">${escapeHtml(mainCat)}</span></div>`;
      } else if (b.batchCategory.includes('|MIXED')) {
        const mainCat = b.batchCategory.split('|')[0].trim();
        categoryDisplay = `
          <div class="flex flex-col items-start gap-0.5">
            <span class="px-2 py-1 rounded-lg text-[11px] font-bold bg-brand-50 text-brand-700 border border-brand-100">${escapeHtml(mainCat)}</span>
            <span class="text-[10px] text-slate-400 font-medium ml-1">✨ ผสมหลายหมวด</span>
          </div>`;
      } else {
        categoryDisplay = `<div class="px-2 py-1 rounded-lg text-[11px] font-bold bg-brand-50 text-brand-700 border border-brand-100 break-words whitespace-normal leading-snug max-w-[140px]">${escapeHtml(b.batchCategory)}</div>`;
      }

      // ป้ายตรวจสอบ (กรอบสีฟ้าตามที่สั่ง)
      let verifiedBadge = '';
      let isAllVerified = false;
      let vCount = 0, vTotal = 0;
      if (b.verifiedSummary) {
        const parts = String(b.verifiedSummary).split('/');
        vCount = parseInt(parts[0], 10) || 0;
        vTotal = parseInt(parts[1], 10) || 0;
        if (vTotal > 0 && vCount === vTotal) {
          isAllVerified = true;
          verifiedBadge = `<span class="px-1.5 py-0.5 bg-sky-50 text-sky-700 border border-sky-300 rounded text-[10px] font-bold shrink-0 shadow-xs" title="ผู้ใช้ตรวจสอบครบแล้ว">✓ ครบ</span>`;
        } else if (vCount > 0) {
          verifiedBadge = `<span class="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-300 rounded text-[10px] font-medium shrink-0" title="ตรวจสอบแล้ว ${vCount}/${vTotal} ข้อ">รอตรวจ ${vCount}/${vTotal}</span>`;
        } else {
          verifiedBadge = `<span class="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded text-[10px] font-medium shrink-0" title="ยังไม่ได้รับการตรวจสอบ">รอตรวจ (0/${vTotal})</span>`;
        }
      }

      const draft = getProfileDraft(b.batchId);
      const hasDraft = draft && draft.answers && Object.keys(draft.answers).length > 0; 

      // คอลัมน์ "ผู้ที่เคยทำ" (Overlapping Avatars)
      let profilesHtml = '';
      if (b.attemptedProfiles && b.attemptedProfiles.length > 0) {
        const maxShow = 4;
        const shown = b.attemptedProfiles.slice(0, maxShow);
        const extra = b.attemptedProfiles.length - maxShow;
        profilesHtml = `
          <div class="flex items-center -space-x-2 overflow-hidden py-1">
            ${shown.map(p => {
              const avContent = (p.avatar && p.avatar.startsWith('http'))
                ? `<img src="${p.avatar}" class="w-full h-full rounded-full object-cover" alt="avatar">`
                : (p.avatar || '👤');
              return `
              <div class="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white border-2 border-slate-200 shadow-2xs text-xs cursor-help transition-transform hover:scale-120 hover:z-20 shrink-0 overflow-hidden" 
                   title="${escapeHtml(p.name)} (${p.scoreText || p.percent})">
                ${avContent}
              </div>`;
            }).join('')}
            ${extra > 0 ? `
              <div class="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 border-2 border-white text-[10px] font-bold text-slate-600 shrink-0" title="และอีก ${extra} คน">
                +${extra}
              </div>
            ` : ''}
          </div>
        `;
      } else {
        profilesHtml = `<span class="text-xs text-slate-400 font-medium">—</span>`;
      }

      // ตรวจสอบเงื่อนไข Review Gate: ถ้ายังตรวจไม่ครบ 100%
      let rowClass = 'hover:bg-slate-50/80 transition-colors group';
      let mobileCardClass = 'bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/90 space-y-3';
      let btnText = 'ทำข้อสอบ';
      let btnClass = 'bg-brand-600 hover:bg-brand-700 text-white';
      let btnAction = `startExam('${b.batchId}')`;

      const uploaderName = (b.uploader && b.uploader.name) ? b.uploader.name : 'ผู้ดูแลระบบ';
      let uploaderAvatarHtml = '👤';
      if (b.uploader && b.uploader.avatar) {
        if (b.uploader.avatar.startsWith('http')) {
          uploaderAvatarHtml = `<img src="${b.uploader.avatar}" class="w-full h-full rounded-full object-cover" alt="avatar">`;
        } else {
          uploaderAvatarHtml = b.uploader.avatar;
        }
      }
      const uploaderFull = uploaderName;

      if (!isAllVerified) {
        if (canReviewOrEdit) {
          // เจ้าของชุดข้อสอบ หรือ แอดมิน: เห็นปุ่มตรวจข้อสอบเพื่อเข้าไป Review
          btnText = 'ตรวจข้อสอบ';
          btnClass = 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm shadow-sky-500/20';
          btnAction = `openReviewMode('${b.batchId}')`;
        } else {
          // คนอื่นทั่วไป: แถวสีอ่อนลง และแสดงปุ่มรอตรวจ (กดแล้วขึ้น Popup เตือน)
          rowClass += ' opacity-60 bg-slate-50/40';
          mobileCardClass += ' opacity-60 bg-slate-100/60';
          btnText = 'รอตรวจ';
          btnClass = 'bg-slate-200 hover:bg-slate-300 text-slate-600 cursor-pointer font-bold';
          btnAction = `alertUnreviewedBatch('${escapeHtml(b.batchName)}', '${escapeHtml(uploaderFull)}')`;
        }
      } else {
        // ตรวจครบ 100% แล้ว
        if (hasDraft) {
          btnText = 'ทำต่อ';
          btnClass = 'bg-amber-600 hover:bg-amber-700 text-white font-bold';
        } else {
          btnText = 'ทำข้อสอบ';
          btnClass = 'bg-brand-600 hover:bg-brand-700 text-white';
        }
      }

      // ป้ายประเภทไฟล์
      let fileTypeBadge = '';
      if (b.isCustomQuiz || b.fileType === 'ชุดสุ่ม') {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-300 rounded text-[10px] font-bold shrink-0">🎲 สุ่ม</span>`;
      } else if (b.fileType === 'PDF') {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-red-50 text-red-600 border border-red-200 rounded text-[10px] font-bold shrink-0">PDF</span>`;
      } else if (b.fileType === 'ข้อความ' || b.fileType === 'TXT' || b.fileType === 'MD') {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-300 rounded text-[10px] font-bold shrink-0">TXT</span>`;
      } else {
        fileTypeBadge = `<span class="px-1.5 py-0.5 bg-blue-50 text-blue-600 border border-blue-200 rounded text-[10px] font-bold shrink-0">ภาพ</span>`;
      }

      const displayName = b.batchName === '[รอ AI ตั้งชื่อ]' ? `ชุดรหัส #${b.batchId.slice(-4)}` : b.batchName;

      // ป้ายปักหมุดเด่น (Admin Pin)
      const featuredBadge = b.isFeatured 
        ? `<span class="px-1.5 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded text-[10px] font-bold shrink-0 shadow-xs inline-flex items-center gap-1" title="ชุดข้อสอบปักหมุดเด่นโดยผู้ดูแลระบบ"><i data-lucide="pin" class="w-3 h-3 text-indigo-600 rotate-45"></i> ปักหมุด</span>` 
        : '';
      const hiddenBadge = b.isHidden 
        ? `<span class="px-1.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-300 rounded text-[10px] font-bold shrink-0 inline-flex items-center gap-1" title="ซ่อนอยู่ (สมาชิกทั่วไปมองไม่เห็น)"><i data-lucide="eye-off" class="w-3 h-3"></i> ซ่อนอยู่</span>` 
        : '';

      // ป้ายดาวรีวิวจากผู้เรียน (Rating Badge)
      let ratingBadge = '';
      if (b.ratingCount > 0) {
        ratingBadge = `
          <span class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200/80 rounded text-[10px] font-bold shrink-0 shadow-2xs" title="คะแนนรีวิวเฉลี่ย ${b.ratingAvg.toFixed(1)} จากผู้เรียน ${b.ratingCount} คน">
            <i data-lucide="star" class="w-3 h-3 fill-amber-400 text-amber-500"></i> ${b.ratingAvg.toFixed(1)} <span class="text-[9px] text-slate-400 font-normal">(${b.ratingCount})</span>
          </span>`;
      } else {
        ratingBadge = `
          <span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-slate-50 text-slate-400 border border-slate-200 rounded text-[10px] font-medium shrink-0" title="ยังไม่มีการรีวิว">
            <i data-lucide="star" class="w-3 h-3 text-slate-300"></i> ใหม่
          </span>`;
      }

      // ไอคอน ℹ️ สำหรับชุดสุ่มในคลัง
      const infoBtn = b.isCustomQuiz ? `
        <button onclick="showCustomQuizLibraryInfo('${b.batchId}', event)" class="p-0.5 text-amber-600 hover:text-amber-700 hover:bg-amber-100/60 rounded-md transition-colors shrink-0" title="ดูแหล่งที่มาของชุดสุ่มนี้ (ℹ️)">
          <i data-lucide="info" class="w-3.5 h-3.5"></i>
        </button>
      ` : '';

      let sourceDisplay = b.sourceSummary;
      if (b.isCustomQuiz) {
        sourceDisplay = `ชุดสุ่มฝึกซ้อม (Verified Batches)`;
      } else if (isAllVerified) {
        sourceDisplay = `เฉลยจากไฟล์ผู้ใช้ตรวจสอบแล้ว (${b.fileType})`;
      }

      const uploadDateDisplay = formatUploadDateTime(b.createdAt);

      const isSelected = selectedLibBatchIds.has(b.batchId);

      // Mobile card template
      cardsHtml.push(`
        <div class="${mobileCardClass}">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-start gap-2.5 min-w-0">
              ${isAdmin ? `<input type="checkbox" class="lib-row-checkbox mt-1 w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0" ${isSelected ? 'checked' : ''} onchange="toggleLibBatchSelect('${b.batchId}', this.checked)">` : ''}
              <div class="space-y-1 min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  ${fileTypeBadge}
                  ${verifiedBadge}
                  ${featuredBadge}
                  ${hiddenBadge}
                  ${ratingBadge}
                  <span class="text-xs font-bold text-slate-800 cursor-pointer" onclick="${btnAction}">${escapeHtml(displayName)}</span>
                  ${infoBtn}
                </div>
                <div class="text-[10px] text-slate-400">อัปโหลด: ${uploadDateDisplay}</div>
              </div>
            </div>
            <span class="shrink-0 text-xs font-bold px-2 py-0.5 bg-slate-200/80 text-slate-700 rounded-md">${b.totalQuestions} ข้อ</span>
          </div>

          <div class="flex items-center justify-between text-xs pt-1 border-t border-slate-200/60">
            <div>${categoryDisplay}</div>
            <div>${profilesHtml}</div>
          </div>

          <div class="flex items-center gap-1.5 pt-1">
            <button onclick="${btnAction}" class="flex-1 py-2 ${btnClass} text-xs font-bold rounded-xl shadow-xs transition-all text-center">${btnText}</button>
            <button onclick="copyBatchDeepLink('${b.batchId}', '${escapeHtml(b.batchName)}', event)" class="p-2 text-slate-500 hover:text-brand-600 bg-white border border-slate-200 rounded-xl transition-all cursor-pointer" title="คัดลอกลิงก์ตรงสำหรับแชร์ (Direct Link)"><i data-lucide="share-2" class="w-4 h-4"></i></button>
            ${canReviewOrEdit ? `
              <button onclick="openReviewMode('${b.batchId}')" class="p-2 text-slate-500 hover:text-brand-600 bg-white border border-slate-200 rounded-xl transition-all" title="ตรวจสอบและแก้ไข (Review)"><i data-lucide="pen-line" class="w-4 h-4"></i></button>
            ` : ''}
            ${isAdmin ? `
              <button onclick="openMoveFolderModal(['${b.batchId}'], 'public')" class="p-2 text-slate-500 hover:text-indigo-600 bg-white border border-slate-200 rounded-xl transition-all" title="ย้ายโฟลเดอร์กลาง"><i data-lucide="folder-input" class="w-4 h-4"></i></button>
              <button onclick="toggleBatchFeatured('${b.batchId}', ${!b.isFeatured})" class="p-2 ${b.isFeatured ? 'text-indigo-600 bg-indigo-50 border-indigo-200' : 'text-slate-400 hover:text-indigo-600 bg-white border-slate-200'} border rounded-xl transition-all" title="${b.isFeatured ? 'ยกเลิกปักหมุด' : 'ปักหมุดข้อสอบเด่น'}"><i data-lucide="pin" class="w-4 h-4 ${b.isFeatured ? 'text-indigo-600 rotate-45' : ''}"></i></button>
              <button onclick="toggleBatchVisibility('${b.batchId}', ${!b.isHidden})" class="p-2 ${b.isHidden ? 'text-rose-600 bg-rose-50' : 'text-slate-400 hover:text-rose-600 bg-white'} border border-slate-200 rounded-xl transition-all" title="${b.isHidden ? 'แสดงชุดข้อสอบ' : 'ซ่อนชุดข้อสอบ'}"><i data-lucide="${b.isHidden ? 'eye-off' : 'eye'}" class="w-4 h-4"></i></button>
              <button onclick="confirmResetStats('${b.batchId}', '${escapeHtml(b.batchName)}')" class="p-2 text-slate-400 hover:text-rose-600 bg-white border border-slate-200 rounded-xl transition-all" title="ล้างสถิติ"><i data-lucide="brush" class="w-4 h-4"></i></button>
              <button onclick="confirmDeleteBatch('${b.batchId}', '${escapeHtml(b.batchName)}')" class="p-2 text-slate-400 hover:text-rose-600 bg-white border border-slate-200 rounded-xl transition-all" title="ลบชุดข้อสอบ"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            ` : ''}
          </div>
        </div>
      `);

      // Desktop Row template:
      return `
        <tr class="${rowClass}">
          ${isAdmin ? `<td class="py-3 px-2.5 text-center"><input type="checkbox" class="lib-row-checkbox w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer" ${isSelected ? 'checked' : ''} onchange="toggleLibBatchSelect('${b.batchId}', this.checked)"></td>` : ''}
          <td class="py-3 px-2.5 text-center font-medium text-slate-400 text-xs">${idx + 1}</td>
          <td class="py-3 px-3">
            <div class="flex items-center gap-2">
              <button id="batch-toggle-btn-${idx}" onclick="toggleBatchDetail(${idx})" class="p-1 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-slate-100 transition-all shrink-0" title="แสดง/ซ่อนรายละเอียด">
                <i data-lucide="chevron-right" id="batch-arrow-icon-${idx}" class="w-4 h-4 transition-transform duration-200"></i>
              </button>
              <div class="flex items-center gap-1.5 flex-wrap">
                ${fileTypeBadge}
                ${verifiedBadge}
                ${featuredBadge}
                ${hiddenBadge}
                ${ratingBadge}
                <span class="font-bold text-slate-800 group-hover:text-brand-600 cursor-pointer text-sm transition-colors" onclick="${btnAction}">
                  ${escapeHtml(displayName)}
                </span>
                ${infoBtn}
              </div>
            </div>
          </td>
          <td class="py-3 px-2.5 text-center">
            <div class="flex justify-center items-center">
              <div class="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 border border-slate-200 shadow-2xs text-sm sm:text-base cursor-help transition-transform hover:scale-115 overflow-hidden" title="นำเข้าโดย: ${escapeHtml(uploaderName)}">
                ${uploaderAvatarHtml}
              </div>
            </div>
          </td>
          <td class="py-3 px-2.5 w-36 sm:w-44 text-center">
            <div class="flex justify-center">${categoryDisplay}</div>
          </td>
          <td class="py-3 px-2 text-center font-bold text-slate-800">${b.totalQuestions} ข้อ</td>
          <td class="py-3 px-3 text-center">
            <div class="flex justify-center">${profilesHtml}</div>
          </td>
          <td class="py-3 px-3 text-center">
            <div class="flex justify-center items-center gap-1.5">
              <button onclick="${btnAction}" class="px-3 py-2 ${btnClass} text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer">${btnText}</button>
              <button onclick="copyBatchDeepLink('${b.batchId}', '${escapeHtml(b.batchName)}', event)" class="p-2 text-slate-500 hover:text-brand-600 bg-slate-100 hover:bg-brand-50 rounded-xl transition-all cursor-pointer" title="คัดลอกลิงก์ตรงสำหรับแชร์ชุดนี้ (Direct Link)"><i data-lucide="share-2" class="w-4 h-4"></i></button>
              ${canReviewOrEdit ? `
                <button onclick="openReviewMode('${b.batchId}')" class="p-2 text-slate-500 hover:text-brand-600 bg-slate-100 hover:bg-brand-50 rounded-xl transition-all" title="ตรวจสอบและแก้ไข (Review)"><i data-lucide="pen-line" class="w-4 h-4"></i></button>
              ` : ''}
              ${isAdmin ? `
                <button onclick="openMoveFolderModal(['${b.batchId}'], 'public')" class="p-2 text-slate-400 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 rounded-xl transition-all cursor-pointer" title="ย้ายโฟลเดอร์กลาง"><i data-lucide="folder-input" class="w-4 h-4"></i></button>
                <button onclick="toggleBatchFeatured('${b.batchId}', ${!b.isFeatured})" class="p-2 ${b.isFeatured ? 'text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200' : 'text-slate-400 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50'} rounded-xl transition-all" title="${b.isFeatured ? 'ยกเลิกปักหมุดข้อสอบเด่น' : 'ปักหมุดเป็นข้อสอบเด่น (Pin)'}"><i data-lucide="pin" class="w-4 h-4 ${b.isFeatured ? 'text-indigo-600 rotate-45' : ''}"></i></button>
                <button onclick="toggleBatchVisibility('${b.batchId}', ${!b.isHidden})" class="p-2 ${b.isHidden ? 'text-rose-600 bg-rose-50 hover:bg-emerald-50' : 'text-slate-400 hover:text-rose-600 bg-slate-100 hover:bg-rose-50'} rounded-xl transition-all" title="${b.isHidden ? 'แสดงชุดข้อสอบ (ปัจจุบันซ่อนอยู่)' : 'ซ่อนชุดข้อสอบจากคลัง'}"><i data-lucide="${b.isHidden ? 'eye-off' : 'eye'}" class="w-4 h-4"></i></button>
                <button onclick="confirmResetStats('${b.batchId}', '${escapeHtml(b.batchName)}')" class="p-2 text-slate-400 hover:text-amber-600 bg-slate-100 hover:bg-amber-50 rounded-xl transition-all" title="ล้างสถิติ"><i data-lucide="brush" class="w-4 h-4"></i></button>
                <button onclick="confirmDeleteBatch('${b.batchId}', '${escapeHtml(b.batchName)}')" class="p-2 text-slate-400 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 rounded-xl transition-all" title="ลบชุดข้อสอบ"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
              ` : ''}
            </div>
          </td>
        </tr>
        
        <!-- Accordion Detail Row: คลี่ลงมาเมื่อกดแสดงรายละเอียด -->
        <tr id="batch-detail-row-${idx}" class="hidden bg-slate-50/90 border-b border-slate-200/80 transition-all">
          <td colspan="7" class="p-0">
            <div class="px-5 py-3.5 ml-6 border-l-2 border-brand-500 my-2 space-y-2 text-xs text-slate-600">
              <div class="flex items-center gap-2 font-bold text-slate-800 text-xs">
                <i data-lucide="info" class="w-3.5 h-3.5 text-brand-600"></i>
                <span>ข้อมูลเชิงลึกของชุดข้อสอบ:</span>
                <span class="font-mono text-slate-400 text-[11px]">(รหัสชุด: #${b.batchId})</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 pt-1">
                <div>• ผู้นำเข้าชุดข้อสอบ: <span class="inline-flex items-center gap-1.5"><span class="w-5 h-5 rounded-full inline-block overflow-hidden align-middle bg-slate-100">${uploaderAvatarHtml}</span> <b class="text-slate-800">${escapeHtml(uploaderName)}</b></span></div>
                <div>• แหล่งเฉลย: <b class="${isAllVerified ? 'text-sky-700' : 'text-slate-700'}">${escapeHtml(sourceDisplay)}</b></div>
                <div>• วันที่นำเข้าสู่ระบบ: <b>${uploadDateDisplay}</b></div>
                <div>• สถานะการตรวจสอบ: <b class="${isAllVerified ? 'text-sky-700' : 'text-amber-700'}">${b.verifiedSummary ? (isAllVerified ? 'ตรวจครบแล้ว (' + b.verifiedSummary + ' ข้อ)' : 'รอตรวจ (' + b.verifiedSummary + ' ข้อ)') : 'ยังไม่เคยตรวจสอบ'}</b></div>
                <div>• ประเภทไฟล์ต้นฉบับ: <b>${b.fileType}</b> (สำรองในระบบคลาวด์)</div>
              </div>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    if (mobileContainer) mobileContainer.innerHTML = cardsHtml.join('');
    lucide.createIcons();
    updateLibBulkBar();
  }

  function alertUnreviewedBatch(batchName, uploaderDisplay) {
    Swal.fire({
      icon: 'info',
      title: 'อยู่ระหว่างรอตรวจสอบเฉลย',
      html: `ชุดข้อสอบ <b>"${batchName}"</b><br>นำเข้าโดย <b>${uploaderDisplay}</b><br><br>ระบบจะเปิดให้ฝึกซ้อมเมื่อชุดข้อสอบได้รับการตรวจสอบเฉลยครบทุกข้อแล้ว เพื่อความถูกต้องแม่นยำของผู้เรียนครับ`,
      confirmButtonText: 'เข้าใจแล้ว',
      confirmButtonColor: '#4f46e5',
      customClass: { popup: 'rounded-3xl' }
    });
  }
  // ฟังก์ชันสลับแสดง/ซ่อนรายละเอียดชุดข้อสอบ (Accordion Detail)
  function toggleBatchDetail(idx) {
    const detailRow = document.getElementById('batch-detail-row-' + idx);
    const arrowIcon = document.getElementById('batch-arrow-icon-' + idx);
    const toggleBtn = document.getElementById('batch-toggle-btn-' + idx);
    if (!detailRow) return;

    if (detailRow.classList.contains('hidden')) {
      detailRow.classList.remove('hidden');
      if (arrowIcon) arrowIcon.classList.add('rotate-90');
      if (toggleBtn) toggleBtn.classList.add('text-brand-600', 'bg-brand-50');
    } else {
      detailRow.classList.add('hidden');
      if (arrowIcon) arrowIcon.classList.remove('rotate-90');
      if (toggleBtn) toggleBtn.classList.remove('text-brand-600', 'bg-brand-50');
    }
  }

  // ฟังก์ชันยืนยันลบชุดข้อสอบ
  function confirmDeleteBatch(batchId, batchName) {
    if (currentUserProfile && currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบ (Admin 👑) เท่านั้นที่สามารถลบชุดข้อสอบได้', 'warning');
      return;
    }
    Swal.fire({
      title: 'ยืนยันลบชุดข้อสอบ?',
      html: 'คุณต้องการลบชุด <b>"' + escapeHtml(batchName) + '"</b> ออกจากระบบถาวรใช่หรือไม่?<br><span class="text-xs text-rose-500 mt-2 block">⚠️ ข้อสอบ สถิติ และไฟล์ต้นฉบับจะถูกลบทั้งหมด ไม่สามารถกู้คืนได้</span>',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ใช่, ลบชุดข้อสอบ',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังลบชุดข้อสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r.success) {
              showToast('success', '🗑️ ลบชุดข้อสอบเรียบร้อยแล้ว');
              loadBatches(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', r.message, 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .deleteExamBatch(batchId, currentUserProfile);
      }
    });
  }

  function confirmDeleteMyBatch(batchId, batchName) {
    Swal.fire({
      title: 'ลบชุดข้อสอบของคุณ?',
      html: `คุณกำลังจะลบชุดข้อสอบ <b>"${escapeHtml(batchName)}"</b> พร้อมคำถามและประวัติทั้งหมดออกจากระบบอย่างถาวร<br><br><span class="text-xs text-rose-500 font-bold">⚠️ การกระทำนี้ไม่สามารถย้อนคืนได้</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ใช่, ลบชุดข้อสอบนี้ถาวร',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังลบชุดข้อสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            showToast('success', '🗑️ ลบชุดข้อสอบเรียบร้อยแล้ว');
            loadBatches(true);
            loadUserDashboard(true);
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .deleteMyBatch(batchId, currentUserProfile);
      }
    });
  }

  function copyBatchDeepLink(batchId, batchName, evt) {
    if (evt && evt.stopPropagation) evt.stopPropagation();
    const cleanOrigin = window.location.origin;
    const cleanPath = window.location.pathname;
    const directUrl = `${cleanOrigin}${cleanPath}?quiz=${encodeURIComponent(batchId)}`;

    const fallbackCopy = (text, name) => {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        showToast('success', `📋 คัดลอกลิงก์ตรงสำหรับ "${name}" เรียบร้อยแล้ว!`);
      } catch (err) {
        Swal.fire({
          title: 'ลิงก์ตรงสำหรับแชร์',
          html: `<p class="text-xs text-slate-500 mb-2">ก๊อปปี้ลิงก์นี้ไปโพสต์แชร์ได้ทันที:</p><input type="text" readonly value="${text}" class="w-full text-xs p-2.5 bg-slate-100 rounded-xl border border-slate-300 select-all font-mono" onclick="this.select()">`,
          confirmButtonText: 'ปิดหน้าต่าง'
        });
      }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(directUrl).then(() => {
        showToast('success', `📋 คัดลอกลิงก์ตรงสำหรับ "${batchName}" เรียบร้อยแล้ว! นำไปแชร์ได้ทันที`);
      }).catch(() => fallbackCopy(directUrl, batchName));
    } else {
      fallbackCopy(directUrl, batchName);
    }
  }

  function confirmResetStats(batchId, batchName) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin (Admin 👑) เท่านั้นที่สามารถล้างสถิติชุดข้อสอบได้', 'warning');
      return;
    }
    Swal.fire({
      title: 'ล้างสถิติชุดข้อสอบ?',
      html: `ต้องการล้างประวัติการทำ, ผู้เคยทำ, คะแนน และสถานะทำค้างของชุด <b>"${escapeHtml(batchName)}"</b> ใช่หรือไม่?<br><br><span class="text-xs text-rose-500 font-bold">⚠️ ข้อมูลสถิติของชุดนี้จะหายไปจากประวัติของผู้ใช้ทุกคนเหมือนชุดที่เพิ่งอัปโหลดใหม่</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'ใช่, ล้างสถิติทั้งหมด',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังล้างสถิติ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        try {
          removeProfileDraft(batchId);
          localStorage.removeItem('QUIZSILO_RESUME_' + batchId);
        } catch (e) {}

        google.script.run
          .withSuccessHandler(() => {
            Swal.fire('ล้างสถิติเรียบร้อย!', 'ชุดข้อสอบกลับสู่สถานะยังไม่มีใครทำ และอัปเดตสถิติทั่วทั้งระบบแล้ว', 'success');
            loadBatches(true);
            loadUserDashboard(true);
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .resetBatchStats(batchId, currentUserProfile);
      }
    });
  }

  // ฟังก์ชัน ปักหมุด / ปลดหมุด ข้อสอบเด่น 📌 (Pinned)
  function toggleBatchFeatured(batchId, targetState) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบ (Admin 👑) เท่านั้นที่สามารถปักหมุดข้อสอบเด่นได้', 'warning');
      return;
    }
    const actionText = targetState ? 'ปักหมุดเป็นข้อสอบเด่น 📌' : 'ยกเลิกการปักหมุด';
    const descText = targetState 
      ? 'ชุดข้อสอบนี้จะถูกปักหมุดไว้ด้านบนสุดของคลังข้อสอบเพื่อให้ผู้เรียนมองเห็นได้ง่าย' 
      : 'ชุดข้อสอบนี้จะกลับไปแสดงตามลำดับการจัดเรียงปกติ';

    Swal.fire({
      title: `${actionText}?`,
      text: descText,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: targetState ? '#6366f1' : '#64748b',
      confirmButtonText: targetState ? '📌 ปักหมุดเลย' : 'ยกเลิกหมุด',
      cancelButtonText: 'กลับ'
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              showToast('success', targetState ? '📌 ปักหมุดข้อสอบเด่นเรียบร้อยแล้ว' : 'ปลดหมุดข้อสอบเด่นเรียบร้อยแล้ว');
              loadBatches(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.message) || 'ไม่สามารถเปลี่ยนสถานะได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .toggleBatchFlag(batchId, 'is_featured', targetState, currentUserProfile);
      }
    });
  }

  // ฟังก์ชัน ซ่อน / แสดง ชุดข้อสอบในคลังสาธารณะ 👁️ (Visibility Toggle)
  function toggleBatchVisibility(batchId, targetHidden) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบ (Admin 👑) เท่านั้นที่สามารถซ่อน/แสดงชุดข้อสอบได้', 'warning');
      return;
    }
    const actionText = targetHidden ? 'ซ่อนชุดข้อสอบจากคลัง 🚫' : 'แสดงชุดข้อสอบในคลัง 👁️';
    const descText = targetHidden 
      ? 'เมื่อซ่อนแล้ว สมาชิกทั่วไปจะไม่เห็นชุดข้อสอบนี้ในคลัง (Admin ยังคงเห็นและแก้ไขได้ตามปกติ)' 
      : 'ชุดข้อสอบจะกลับมาแสดงให้สมาชิกทั่วไปมองเห็นและทำข้อสอบได้ในคลังกลาง';

    Swal.fire({
      title: `${actionText}?`,
      text: descText,
      icon: targetHidden ? 'warning' : 'question',
      showCancelButton: true,
      confirmButtonColor: targetHidden ? '#ef4444' : '#10b981',
      confirmButtonText: targetHidden ? '🚫 ยืนยันซ่อน' : '👁️ ยืนยันแสดง',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              showToast('success', targetHidden ? '🚫 ซ่อนชุดข้อสอบจากคลังแล้ว' : '👁️ แสดงชุดข้อสอบในคลังแล้ว');
              loadBatches(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.message) || 'ไม่สามารถเปลี่ยนสถานะได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .toggleBatchFlag(batchId, 'is_hidden', targetHidden, currentUserProfile);
      }
    });
  }

  // ============================================================================
  // Step 4: Private Batches & Tutor Code Sharing UI Controller
  // ============================================================================
  let _privateTutorState = {
    loaded: false,
    migrationPending: false,
    ownedBatches: [],
    unlockedBatches: [],
    totalDistinctStudents: 0,
    tutorHomeMap: {}
  };

  function loadPrivateAndTutorBatches() {
    const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
    if (!prof || prof.isGuest || !prof.uuid) {
      _privateTutorState = { loaded: true, migrationPending: false, ownedBatches: [], unlockedBatches: [], totalDistinctStudents: 0 };
      renderPrivateAndTutorSection();
      return;
    }

    google.script.run
      .withSuccessHandler((res) => {
        _privateTutorState = {
          loaded: true,
          migrationPending: Boolean(res?.migrationPending),
          ownedBatches: Array.isArray(res?.ownedBatches) ? res.ownedBatches : [],
          unlockedBatches: Array.isArray(res?.unlockedBatches) ? res.unlockedBatches : [],
          totalDistinctStudents: Number(res?.totalDistinctStudents || 0),
          tutorHomeMap: res?.tutorHomeMap || {}
        };
        renderPrivateAndTutorSection();
        if (typeof renderClassroomPage === 'function') renderClassroomPage();
      })
      .withFailureHandler((err) => {
        console.warn('loadPrivateAndTutorBatches warning:', err);
        _privateTutorState.loaded = true;
        renderPrivateAndTutorSection();
      })
      .getPrivateAndTutorBatches(prof);
  }

  function renderPrivateAndTutorSection() {
    const grid = document.getElementById('lib-private-tutor-grid');
    const badgeEl = document.getElementById('lib-private-tutor-badge');
    const simBanner = document.getElementById('lib-private-sim-banner');
    if (!grid) return;

    const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
    const tier = typeof getUserTierInfo === 'function' ? getUserTierInfo(prof) : null;
    const isAdmin = Boolean(prof && (prof.role === 'admin' || prof.role === 'assistant_admin'));

    // Show helpful context banner when Admin is simulating Tutor or Student of Tutor
    if (simBanner) {
      const simMode = prof?._isSimulated ? prof._simulatedMode : null;
      if (simMode === 'tutor_basic' || simMode === 'tutor_pro') {
        const isProTutor = simMode === 'tutor_pro';
        simBanner.innerHTML = `<span>${isProTutor ? '🏫' : '📚'} <b>โหมดจำลอง ${isProTutor ? 'Tutor Premium' : 'Tutor Basic'}</b>: จำกัดห้อง ≤ ${tier?.tutorMaxStudents || 30} คน • นักเรียนที่กรอกโค้ด${isProTutor ? 'จะได้รับสิทธิ์ <b>PRO อัตโนมัติ</b>' : 'ใช้โควตา <b>Free (50 ข้อ/วัน)</b>'}</span>`;
        simBanner.classList.remove('hidden');
      } else if (simMode === 'student_tutor_basic' || simMode === 'student_tutor_pro') {
        const isProSt = simMode === 'student_tutor_pro';
        simBanner.innerHTML = `<span>${isProSt ? '🌟' : '🎒'} <b>โหมดจำลองนักเรียนของ ${isProSt ? 'Tutor Premium' : 'Tutor Basic'}</b>: ${isProSt ? 'ได้รับสิทธิ์ PRO (ไม่จำกัดข้อ/AI Layer 2)' : 'ใช้โควตา Free (50 ข้อ/วัน / AI 30 ข้อ/วัน)'} และเห็นชุดข้อสอบจากโค้ดติวเตอร์ด้านล่าง</span>`;
        simBanner.classList.remove('hidden');
      } else {
        simBanner.classList.add('hidden');
      }
    }

    if (!prof || prof.isGuest) {
      if (badgeEl) badgeEl.classList.add('hidden');
      grid.innerHTML = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
          <span>เข้าสู่ระบบด้วย Google เพื่ออัปโหลดข้อสอบส่วนตัว หรือกรอกรหัสติวเตอร์ (Share Code) เพื่อเข้าทำข้อสอบพิเศษ</span>
          <button type="button" onclick="openAuthModal('signin')" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs cursor-pointer shrink-0">เข้าสู่ระบบ</button>
        </div>`;
      return;
    }

    const owned = _privateTutorState.ownedBatches || [];
    const unlocked = _privateTutorState.unlockedBatches || [];
    const totalCount = owned.length + unlocked.length;

    if (badgeEl) {
      if (totalCount > 0) {
        badgeEl.textContent = `${totalCount} ชุด` + (_privateTutorState.totalDistinctStudents > 0 ? ` • นักเรียน ${_privateTutorState.totalDistinctStudents} คน` : '');
        badgeEl.classList.remove('hidden');
      } else {
        badgeEl.classList.add('hidden');
      }
    }

    if (_privateTutorState.migrationPending) {
      grid.innerHTML = `
        <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          ⏳ กรุณารันไฟล์ SQL <code>docs/sql/step4_private_tutor_batches.sql</code> ใน Supabase SQL Editor เพื่อเปิดใช้งานคลังส่วนตัวและโค้ดติวเตอร์เต็มรูปแบบ
        </div>`;
      return;
    }

    if (totalCount === 0) {
      grid.innerHTML = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
          <span>ยังไม่มีชุดข้อสอบส่วนตัวหรือชุดจากโค้ดติวเตอร์ — อัปโหลด PDF ได้ที่เมนู <b>นำเข้าไฟล์</b> หรือกรอกรหัสจากติวเตอร์ด้านบน</span>
          <button type="button" onclick="switchPage('upload')" class="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 hover:border-indigo-300 text-indigo-700 dark:text-indigo-200 rounded-lg font-bold text-xs cursor-pointer shrink-0">+ อัปโหลดชุดส่วนตัว</button>
        </div>`;
      return;
    }

    let html = '';

    if (owned.length > 0) {
      html += `
        <div class="space-y-2">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">📁 ชุดข้อสอบที่คุณสร้าง (${owned.length})</div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            ${owned.map(b => {
              const isShared = b.visibility === 'tutor_code';
              const safeName = escapeHtml(b.batchName || 'ชุดข้อสอบ');
              const safeCat = escapeHtml(b.batchCategory || 'ทั่วไป');
              const safeCode = escapeHtml(b.shareCode || '');
              const visBadge = isShared
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">🔗 แชร์ด้วยรหัส</span>`
                : `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">🔒 ส่วนตัว</span>`;
              const codeBar = isShared && safeCode
                ? `<div class="mt-2 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">รหัส:</span>
                      <code class="text-xs font-mono font-black text-indigo-900 dark:text-indigo-100 tracking-wider">${safeCode}</code>
                      <span class="text-[10px] text-slate-500 dark:text-slate-400">(${b.studentCount || 0} คน)</span>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <button type="button" onclick="copyTutorShareCode('${safeCode}')" class="px-2 py-0.5 bg-white dark:bg-slate-800 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 rounded-md text-[10px] font-bold cursor-pointer">คัดลอก</button>
                      <button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'tutor_code', true)" class="px-1.5 py-0.5 text-slate-500 hover:text-indigo-700 text-[10px] font-bold cursor-pointer" title="สุ่มรหัสใหม่">↻</button>
                    </div>
                  </div>`
                : '';

              return `
                <div class="p-3 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 flex flex-col justify-between gap-2">
                  <div>
                    <div class="flex items-start justify-between gap-2">
                      <div class="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">${safeName}</div>
                      ${visBadge}
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 font-semibold">${safeCat}</span>
                      <span>• ${b.totalQuestions} ข้อ</span>
                      <span>• ${b.createdAt}</span>
                    </div>
                    ${codeBar}
                  </div>
                  <div class="pt-2 border-t border-slate-200/70 dark:border-slate-700 flex flex-wrap items-center gap-1.5">
                    <button type="button" onclick="startExam('${b.batchId}')" class="px-2.5 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-[11px] font-bold cursor-pointer">เริ่มทำข้อสอบ</button>
                    <button type="button" onclick="openReviewMode('${b.batchId}')" class="px-2.5 py-1.5 bg-white dark:bg-slate-700 hover:bg-slate-100 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-bold cursor-pointer">ตรวจ/แก้เฉลย</button>
                    ${isShared
                      ? `<button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'private', false)" class="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer">ปิดแชร์</button>`
                      : `<button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'tutor_code', false)" class="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer">สร้างรหัสแชร์</button>`
                    }
                    ${isAdmin
                      ? `<button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'public', false)" class="px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold cursor-pointer" title="ย้ายเข้าคลังกลาง">🌐 เผยแพร่คลังกลาง</button>`
                      : ''
                    }
                    <button type="button" onclick="confirmDeleteMyBatch('${b.batchId}', '${safeName}')" class="ml-auto px-2 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-[11px] font-bold cursor-pointer">ลบ</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }

    if (unlocked.length > 0) {
      html += `
        <div class="space-y-2">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">🎓 ชุดข้อสอบจากโค้ดติวเตอร์ (${unlocked.length})</div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            ${unlocked.map(b => {
              const safeName = escapeHtml(b.batchName || 'ชุดข้อสอบ');
              const safeCat = escapeHtml(b.batchCategory || 'ทั่วไป');
              const tutorName = escapeHtml(b.uploader?.name || 'ติวเตอร์');
              return `
                <div class="p-3 rounded-xl border border-indigo-200/80 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/30 flex flex-col justify-between gap-2">
                  <div>
                    <div class="flex items-start justify-between gap-2">
                      <div class="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">${safeName}</div>
                      ${b.grantedPro
                        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">🌟 PRO จากติวเตอร์</span>'
                        : '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">🎓 คลาสติวเตอร์</span>'
                      }
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span class="font-semibold text-indigo-700 dark:text-indigo-300">โดย ${tutorName}</span>
                      <span>• ${safeCat}</span>
                      <span>• ${b.totalQuestions} ข้อ</span>
                    </div>
                  </div>
                  <div class="pt-2 border-t border-indigo-100 dark:border-indigo-900 flex items-center justify-between">
                    <button type="button" onclick="startExam('${b.batchId}')" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold cursor-pointer">เริ่มทำข้อสอบ →</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }

    grid.innerHTML = html;
    if (window.lucide) lucide.createIcons();
  }

  function submitTutorShareCode() {
    const input = document.getElementById('tutor-share-code-input');
    const btn = document.getElementById('btn-redeem-tutor-code');
    const code = (input ? input.value : '').trim().toUpperCase();
    if (!code) {
      if (typeof showToast === 'function') showToast('warning', 'กรุณากรอกรหัสชุดข้อสอบก่อนครับ');
      return;
    }
    if (!currentUserProfile || currentUserProfile.isGuest) {
      if (typeof openAuthModal === 'function') openAuthModal('signin');
      return;
    }

    if (btn) btn.disabled = true;
    google.script.run
      .withSuccessHandler((res) => {
        if (btn) btn.disabled = false;
        if (input) input.value = '';
        if (typeof showToast === 'function') showToast('success', res?.message || 'ปลดล็อกชุดข้อสอบเรียบร้อยแล้ว!');
        loadPrivateAndTutorBatches();
        if (res?.grantedPro && typeof _refreshSubscriptionStateAfterBilling === 'function') {
          _refreshSubscriptionStateAfterBilling();
        }
      })
      .withFailureHandler((err) => {
        if (btn) btn.disabled = false;
        Swal.fire('ไม่สามารถใช้รหัสนี้ได้', err?.message || 'กรุณาตรวจสอบรหัสอีกครั้ง', 'error');
      })
      .redeemTutorBatchCode(code, currentUserProfile);
  }

  function togglePrivateBatchVisibility(batchId, targetVisibility, regenerateCode = false) {
    if (!batchId) return;
    google.script.run
      .withSuccessHandler((res) => {
        if (targetVisibility === 'tutor_code' && res?.shareCode) {
          showToast('success', `เปิดแชร์แล้ว! รหัสคือ ${res.shareCode}`);
        } else if (targetVisibility === 'public') {
          showToast('success', 'ย้ายชุดข้อสอบเข้าคลังกลางแล้ว');
          loadBatches(true);
        } else {
          showToast('info', 'เปลี่ยนเป็นชุดข้อสอบส่วนตัวแล้ว');
        }
        loadPrivateAndTutorBatches();
      })
      .withFailureHandler((err) => {
        Swal.fire('อัปเดตสิทธิ์ไม่สำเร็จ', err?.message || 'เกิดข้อผิดพลาด', 'error');
      })
      .updateBatchVisibility(batchId, targetVisibility, Boolean(regenerateCode), currentUserProfile);
  }

  function copyTutorShareCode(code) {
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        if (typeof showToast === 'function') showToast('success', `คัดลอกรหัส ${code} แล้ว!`);
      }).catch(() => {});
    }
  }

  function findAnyBatchById(batchId) {
    if (!batchId) return null;
    if (Array.isArray(allBatches)) {
      const pub = allBatches.find(b => b && b.batchId === batchId);
      if (pub) return pub;
    }
    const owned = (_privateTutorState.ownedBatches || []).find(b => b && b.batchId === batchId);
    if (owned) return owned;
    const unlocked = (_privateTutorState.unlockedBatches || []).find(b => b && b.batchId === batchId);
    if (unlocked) return unlocked;
    return null;
  }

  window.findAnyBatchById = findAnyBatchById;
  window.loadPrivateAndTutorBatches = loadPrivateAndTutorBatches;
  window.renderPrivateAndTutorSection = renderPrivateAndTutorSection;
  window.submitTutorShareCode = submitTutorShareCode;
  window.togglePrivateBatchVisibility = togglePrivateBatchVisibility;
  window.copyTutorShareCode = copyTutorShareCode;


// ============================================================================
// QuizSilo Flagship Mock Exam (สพฐ. ครูผู้ช่วย 2568 • 30 / 60 / 80 ข้อ • Zero-Duplication)
// อ้างอิง question.id เดิมใน Supabase โดยไม่เพิ่มแถวซ้ำในคลังข้อสอบ
// ============================================================================

const FLAGSHIP_PREF_MAJOR_KEY = 'quizsilo_preferred_major';
const FLAGSHIP_SUMMARY_CACHE_PREFIX = 'quizsilo_flagship_last_summary_v2_';
const FLAGSHIP_SIZE_IDS = ['FLAGSHIP-2568-30', 'FLAGSHIP-2568-60', 'FLAGSHIP-2568-80'];
const FLAGSHIP_DEFAULT_ID = 'FLAGSHIP-2568-30';

const QUIZSILO_FLAGSHIP_MANIFESTS = {
  'FLAGSHIP-2568-30': {
    id: 'FLAGSHIP-2568-30',
    size: 30,
    badge: '⭐ แนะนำ',
    headline: 'เช็กจุดอ่อนไว • 43 นาที',
    recommendText: '',
    estMinutes: 20,
    partAMinutes: 23,
    partBMinutes: 20,
    timeLimitSeconds: 43 * 60, // 43 นาที (ภาค ก 23 นาที + ภาค ข 20 นาที)
    title: 'Flagship Mock Exam — ข้อสอบเสมือนจริง สพฐ. ครูผู้ช่วย 2568',
    shortTitle: 'Flagship สพฐ. 2568 • ชุด 30 ข้อ',
    subtitle: 'วัดระดับความพร้อมตามสัดส่วนสอบจริงครบ 6 หมวด • วิเคราะห์จุดอ่อนแยกภาค ก และ ภาค ข ทันที',
    defaultMajor: 'สังคมศึกษา',
    sectionBlueprint: [
      { part: 'A', cat: 'ความสามารถในการคิดวิเคราะห์', short: 'คิดวิเคราะห์', count: 7, range: '1–7', minutes: 11 },
      { part: 'A', cat: 'ทักษะภาษาอังกฤษ', short: 'ภาษาอังกฤษ', count: 4, range: '8–11', minutes: 7 },
      { part: 'A', cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', short: 'ข้าราชการที่ดี', count: 4, range: '12–15', minutes: 5 },
      { part: 'B', cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', short: 'วิชาเอก', count: 7, range: '16–22', minutes: 11 },
      { part: 'B', cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', short: 'การสอน', count: 6, range: '23–28', minutes: 7 },
      { part: 'B', cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', short: 'กฎหมายฯ', count: 2, range: '29–30', minutes: 2 }
    ],
    corePartA: {
      // 15 ข้อ: คิดวิเคราะห์ 7 + อังกฤษ 4 + ข้าราชการที่ดี 4
      analyticalIds: [
        'BATCH-1796315110605-t6cc-Q10', 'BATCH-1796312158628-yrxu-Q36', 'BATCH-1796751889992-c5vc-Q4',
        'BATCH-1796312158628-yrxu-Q11', 'BATCH-1796230395958-7p28-Q3',
        'BATCH-1796751173639-e9vt-Q4', 'BATCH-1796750966271-khu5-Q3'
      ],
      englishIds: [
        'BATCH-1795978564373-4ujc-Q4',
        'BATCH-1796140036370-6fig-Q22',
        'BATCH-1796029562100-l3jy-Q21',
        'BATCH-1796140036370-6fig-Q33'
      ],
      goodOfficialIds: [
        'BATCH-1796312464639-w7q4-Q5',
        'BATCH-1796230836578-wcxc-Q2',
        'BATCH-1796149394447-vx4p-Q42',
        'BATCH-1796316737623-x5hh-Q24'
      ]
    },
    corePartBShared: {
      // 8 ข้อส่วนกลางภาค ข: การสอน 6 + กฎหมายการศึกษาฯ 2
      teachingIds: [
        'BATCH-1795451142585-Q14', 'BATCH-1796438279119-mk6x-Q29',
        'BATCH-1795689413404-yinu-Q2',
        'BATCH-1795542980020-Q2',
        'BATCH-1795690786302-kigm-Q50',
        'BATCH-1795543632702-Q15'
      ],
      edLawIds: [
        'BATCH-1796747223625-tvdh-Q22',
        'BATCH-1795539948190-Q4'
      ]
    },
    majors: {
      'สังคมศึกษา': {
        enabled: true,
        label: 'สังคมศึกษา',
        subtitle: 'คัดกรองครบ 6 สาระหลัก',
        questionIds: [
          'BATCH-1796387245716-zeeb-Q63', 'QS-1794985410313-2', 'BATCH-1796387244885-cn6h-Q6',
          'BATCH-1796387245716-zeeb-Q23', 'QS-1794991668106-11', 'QS-1794985541207-108',
          'BATCH-1796384485040-5ogy-Q6'
        ]
      },
      'ภาษาไทย': {
        enabled: true,
        label: 'ภาษาไทย',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796802489874-22hk-Q32', 'BATCH-1796802945151-o9aq-Q2', 'BATCH-1796802946131-wuq9-Q25',
          'BATCH-1796802945151-o9aq-Q26', 'BATCH-1796802946131-wuq9-Q18',
          'BATCH-1796802946131-wuq9-Q27', 'BATCH-1796803324294-yk19-Q31'
        ]
      },
      'คณิตศาสตร์': {
        enabled: true,
        label: 'คณิตศาสตร์',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796804126008-jouq-Q37', 'BATCH-1796804447068-s037-Q22', 'BATCH-1796804126008-jouq-Q38',
          'BATCH-1796804447068-s037-Q21', 'BATCH-1796804126008-jouq-Q26', 'BATCH-1796804447068-s037-Q30',
          'BATCH-1796804126008-jouq-Q39'
        ]
      },
      'วิทยาศาสตร์': {
        enabled: true,
        label: 'วิทยาศาสตร์',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796804752062-vzam-Q11', 'BATCH-1796804752987-slot-Q11', 'BATCH-1796804752062-vzam-Q21',
          'BATCH-1796804752987-slot-Q13', 'BATCH-1796804752062-vzam-Q29', 'BATCH-1796804752987-slot-Q41',
          'BATCH-1796804752062-vzam-Q47'
        ]
      },
      'ภาษาอังกฤษ': {
        enabled: true,
        label: 'ภาษาอังกฤษ',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796800500248-ezu9-Q32', 'BATCH-1796800501425-4td4-Q22', 'BATCH-1796801107389-xt1m-Q18',
          'BATCH-1796800501425-4td4-Q23', 'BATCH-1796801107389-xt1m-Q26',
          'BATCH-1796801388183-atav-Q16', 'BATCH-1796801747088-imtz-Q17'
        ]
      },
      'ประถมศึกษา': { enabled: false, label: 'ประถมศึกษา', subtitle: 'กำลังจัดเตรียม', questionIds: [] },
      'ปฐมวัย': { enabled: false, label: 'ปฐมวัย', subtitle: 'กำลังจัดเตรียม', questionIds: [] }
    }
  },

  'FLAGSHIP-2568-60': {
    id: 'FLAGSHIP-2568-60',
    size: 60,
    badge: 'สมดุล',
    headline: 'วัดผลแม่นยำ • 86 นาที',
    recommendText: '',
    estMinutes: 45,
    partAMinutes: 45,
    partBMinutes: 41,
    timeLimitSeconds: 86 * 60, // 86 นาที (ภาค ก 45 นาที + ภาค ข 41 นาที)
    title: 'Flagship Mock Exam — ข้อสอบเสมือนจริง สพฐ. ครูผู้ช่วย 2568',
    shortTitle: 'Flagship สพฐ. 2568 • ชุด 60 ข้อ',
    subtitle: 'วัดระดับความพร้อมตามสัดส่วนสอบจริงครบ 6 หมวด • วิเคราะห์จุดอ่อนแยกภาค ก และ ภาค ข ทันที',
    defaultMajor: 'สังคมศึกษา',
    sectionBlueprint: [
      { part: 'A', cat: 'ความสามารถในการคิดวิเคราะห์', short: 'คิดวิเคราะห์', count: 15, range: '1–15', minutes: 22 },
      { part: 'A', cat: 'ทักษะภาษาอังกฤษ', short: 'ภาษาอังกฤษ', count: 8, range: '16–23', minutes: 14 },
      { part: 'A', cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', short: 'ข้าราชการที่ดี', count: 7, range: '24–30', minutes: 9 },
      { part: 'B', cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', short: 'วิชาเอก', count: 15, range: '31–45', minutes: 23 },
      { part: 'B', cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', short: 'การสอน', count: 11, range: '46–56', minutes: 13 },
      { part: 'B', cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', short: 'กฎหมายฯ', count: 4, range: '57–60', minutes: 5 }
    ],
    corePartA: {
      // 30 ข้อ: คิดวิเคราะห์ 15 + อังกฤษ 8 + ข้าราชการที่ดี 7
      analyticalIds: [
        'BATCH-1796315110605-t6cc-Q4', 'BATCH-1796312158628-yrxu-Q41', 'BATCH-1796230395958-7p28-Q12', 'BATCH-1796230395956-e0xc-Q9', 'BATCH-1796230395957-46y3-Q39', 'BATCH-1796230395957-av0j-Q5',
        'BATCH-1796230395957-46y3-Q9', 'BATCH-1796230395910-of3u-Q18', 'BATCH-1796230395957-av0j-Q25', 'BATCH-1796230395958-53l9-Q11', 'BATCH-1796315124033-giw3-Q3',
        'BATCH-1796230395958-53l9-Q5', 'BATCH-1796315124033-giw3-Q38', 'BATCH-1796230395957-av0j-Q21', 'BATCH-1796230395956-e0xc-Q13'
      ],
      englishIds: [
        'BATCH-1796140036370-6fig-Q3', 'BATCH-1796134637554-yb1q-Q18',
        'BATCH-1796230094073-d1pv-Q3', 'BATCH-1796230094074-5fmn-Q4',
        'BATCH-1796135312545-ivgj-Q4', 'BATCH-1796132173829-6tde-Q12',
        'BATCH-1795955324425-01w2-Q16', 'BATCH-1796230094073-d1pv-Q27'
      ],
      goodOfficialIds: [
        'BATCH-1796230836578-wcxc-Q26', 'BATCH-1796316737623-x5hh-Q2',
        'BATCH-1796316737623-x5hh-Q17',
        'BATCH-1796149398049-ogzw-Q79',
        'BATCH-1795690786301-cr8p-Q22',
        'BATCH-1796316737623-x5hh-Q23',
        'BATCH-1796149398049-ogzw-Q71'
      ]
    },
    corePartBShared: {
      // 15 ข้อส่วนกลางภาค ข: การสอน 11 + กฎหมายการศึกษาฯ 4
      teachingIds: [
        'QS-1794974277788-30', 'BATCH-1795543632702-Q16', 'BATCH-1795340534038-Q3',
        'BATCH-1795543632702-Q6', 'BATCH-1795451733744-Q2', 'BATCH-1795690786300-1t4n-Q7',
        'BATCH-1795690786299-m0oi-Q11', 'BATCH-1795689413402-b2r2-Q30',
        'BATCH-1795542980020-Q11', 'BATCH-1796230395910-of3u-Q34',
        'BATCH-1795543632702-Q41'
      ],
      edLawIds: [
        'BATCH-1795449886048-Q35', 'BATCH-1796748405075-3ww6-Q3',
        'BATCH-1796312829957-c4kc-Q1',
        'BATCH-1795689413402-6lmb-Q5'
      ]
    },
    majors: {
      'สังคมศึกษา': {
        enabled: true,
        label: 'สังคมศึกษา',
        subtitle: 'คัดกรองครบ 6 สาระหลัก',
        questionIds: [
          'BATCH-1796386563551-9lca-Q4', 'BATCH-1796385337472-j909-Q2', 'QS-1794985485623-61',
          'BATCH-1796387244885-cn6h-Q7', 'BATCH-1796385337472-j909-Q7', 'BATCH-1796386563551-9lca-Q48',
          'QS-1794985410313-21', 'BATCH-1796387245716-zeeb-Q6', 'QS-1794985410313-47',
          'QS-1794991668106-6', 'QS-1794991457499-4', 'QS-1794985541207-104',
          'BATCH-1796386563551-9lca-Q47', 'QS-1794991457499-26', 'BATCH-1796384485040-5ogy-Q5'
        ]
      },
      'ภาษาไทย': {
        enabled: true,
        label: 'ภาษาไทย',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796802489874-22hk-Q33', 'BATCH-1796802945151-o9aq-Q20', 'BATCH-1796802946131-wuq9-Q1',
          'BATCH-1796803324294-yk19-Q28', 'BATCH-1796803325161-vd47-Q23', 'BATCH-1796803588571-hhde-Q37',
          'BATCH-1796802489874-22hk-Q31', 'BATCH-1796802945151-o9aq-Q27', 'BATCH-1796802946131-wuq9-Q17',
          'BATCH-1796803324294-yk19-Q3', 'BATCH-1796803588571-hhde-Q20', 'BATCH-1796802946131-wuq9-Q3',
          'BATCH-1796803324294-yk19-Q20', 'BATCH-1796803325161-vd47-Q38', 'BATCH-1796803588571-hhde-Q5'
        ]
      },
      'คณิตศาสตร์': {
        enabled: true,
        label: 'คณิตศาสตร์',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796804126008-jouq-Q36', 'BATCH-1796804447068-s037-Q3', 'BATCH-1796804126008-jouq-Q4',
          'BATCH-1796804447068-s037-Q20', 'BATCH-1796804126008-jouq-Q31', 'BATCH-1796804447068-s037-Q38',
          'BATCH-1796804126008-jouq-Q42', 'BATCH-1796804447068-s037-Q2', 'BATCH-1796804126008-jouq-Q27',
          'BATCH-1796804447068-s037-Q31', 'BATCH-1796804126008-jouq-Q25', 'BATCH-1796804447068-s037-Q29',
          'BATCH-1796804126008-jouq-Q28', 'BATCH-1796804126008-jouq-Q40', 'BATCH-1796804447068-s037-Q41'
        ]
      },
      'วิทยาศาสตร์': {
        enabled: true,
        label: 'วิทยาศาสตร์',
        subtitle: 'คัดกรองชีวภาพ-กายภาพ',
        questionIds: [
          'BATCH-1796804752062-vzam-Q30', 'BATCH-1796804752987-slot-Q18', 'BATCH-1796804752062-vzam-Q31',
          'BATCH-1796804752987-slot-Q19', 'BATCH-1796804752062-vzam-Q39', 'BATCH-1796804752987-slot-Q21',
          'BATCH-1796804752062-vzam-Q45', 'BATCH-1796804752987-slot-Q25', 'BATCH-1796804752987-slot-Q30',
          'BATCH-1796804752987-slot-Q8', 'BATCH-1796804752062-vzam-Q1', 'BATCH-1796804752987-slot-Q42',
          'BATCH-1796804752987-slot-Q40', 'BATCH-1796804752987-slot-Q43', 'BATCH-1796804752987-slot-Q39'
        ]
      },
      'ภาษาอังกฤษ': {
        enabled: true,
        label: 'ภาษาอังกฤษ',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796800500248-ezu9-Q31', 'BATCH-1796800501425-4td4-Q24', 'BATCH-1796801107389-xt1m-Q19',
          'BATCH-1796800500248-ezu9-Q33', 'BATCH-1796800501425-4td4-Q21', 'BATCH-1796801107389-xt1m-Q17',
          'BATCH-1796800500248-ezu9-Q30', 'BATCH-1796801107389-xt1m-Q25', 'BATCH-1796801388183-atav-Q5',
          'BATCH-1796801582843-y82p-Q5', 'BATCH-1796801107389-xt1m-Q27', 'BATCH-1796801388183-atav-Q14',
          'BATCH-1796801747088-imtz-Q18', 'BATCH-1796801388183-atav-Q15', 'BATCH-1796801747088-imtz-Q19'
        ]
      },
      'ประถมศึกษา': { enabled: false, label: 'ประถมศึกษา', subtitle: 'กำลังจัดเตรียม', questionIds: [] },
      'ปฐมวัย': { enabled: false, label: 'ปฐมวัย', subtitle: 'กำลังจัดเตรียม', questionIds: [] }
    }
  },

  'FLAGSHIP-2568-80': {
    id: 'FLAGSHIP-2568-80',
    size: 80,
    badge: 'เต็มพิกัด',
    headline: 'จำลองสนามจริง • 114 นาที',
    recommendText: '',
    estMinutes: 114,
    partAMinutes: 60,
    partBMinutes: 54,
    timeLimitSeconds: 114 * 60, // 114 นาที (ภาค ก 60 นาที + ภาค ข 54 นาที)
    title: 'Flagship Mock Exam — ข้อสอบเสมือนจริง สพฐ. ครูผู้ช่วย 2568',
    shortTitle: 'Flagship สพฐ. 2568 • ชุด 80 ข้อ',
    subtitle: 'วัดระดับความพร้อมตามสัดส่วนสอบจริงครบ 6 หมวด • วิเคราะห์จุดอ่อนแยกภาค ก และ ภาค ข ทันที',
    defaultMajor: 'สังคมศึกษา',
    sectionBlueprint: [
      { part: 'A', cat: 'ความสามารถในการคิดวิเคราะห์', short: 'คิดวิเคราะห์', count: 20, range: '1–20', minutes: 30 },
      { part: 'A', cat: 'ทักษะภาษาอังกฤษ', short: 'ภาษาอังกฤษ', count: 10, range: '21–30', minutes: 18 },
      { part: 'A', cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', short: 'ข้าราชการที่ดี', count: 10, range: '31–40', minutes: 12 },
      { part: 'B', cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', short: 'วิชาเอก', count: 20, range: '41–60', minutes: 30 },
      { part: 'B', cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', short: 'การสอน', count: 15, range: '61–75', minutes: 18 },
      { part: 'B', cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', short: 'กฎหมายฯ', count: 5, range: '76–80', minutes: 6 }
    ],
    corePartA: {
      // 40 ข้อ: คิดวิเคราะห์ 20 + อังกฤษ 10 + ข้าราชการที่ดี 10
      analyticalIds: [
        'BATCH-1796230395910-of3u-Q21', 'BATCH-1796751889992-c5vc-Q2', 'BATCH-1796312158628-yrxu-Q35', 'QS-1794989951863-15',
        'QS-1794990012165-55', 'BATCH-1796315124033-giw3-Q41', 'BATCH-1796230395957-av0j-Q1', 'BATCH-1796315110605-t6cc-Q2',
        'BATCH-1796230395958-53l9-Q6', 'BATCH-1796230395958-7p28-Q2', 'BATCH-1796230395956-e0xc-Q31', 'BATCH-1796230395957-46y3-Q21',
        'BATCH-1796315110605-t6cc-Q38', 'BATCH-1796315124033-giw3-Q2', 'BATCH-1796230395910-of3u-Q15',
        'BATCH-1796230395910-of3u-Q22', 'BATCH-1796750966271-khu5-Q8', 'BATCH-1796751173639-e9vt-Q2', 'BATCH-1796315124033-giw3-Q35', 'BATCH-1796230395958-53l9-Q16'
      ],
      englishIds: [
        'BATCH-1795978564373-4ujc-Q3', 'BATCH-1796140036370-6fig-Q2', 'BATCH-1796133075806-kfgl-Q20',
        'BATCH-1796134637554-yb1q-Q10', 'BATCH-1796230094074-9syc-Q31', 'BATCH-1796230094055-ze1w-Q21',
        'BATCH-1796140036370-6fig-Q48', 'BATCH-1796135312545-ivgj-Q3',
        'BATCH-1795955324425-01w2-Q6', 'BATCH-1796140036370-6fig-Q32'
      ],
      goodOfficialIds: [
        'BATCH-1796149394447-vx4p-Q45', 'BATCH-1796149398049-ogzw-Q93',
        'BATCH-1795690786300-apc2-Q34', 'BATCH-1796316737623-x5hh-Q4',
        'BATCH-1796148376709-0hhg-Q27', 'BATCH-1796149398049-ogzw-Q51',
        'BATCH-1796149394447-vx4p-Q8', 'BATCH-1796149398049-ogzw-Q53',
        'BATCH-1796149394447-vx4p-Q24', 'BATCH-1796230836578-wcxc-Q42'
      ]
    },
    corePartBShared: {
      // 20 ข้อส่วนกลางภาค ข: การสอน 15 + กฎหมายการศึกษาฯ 5
      teachingIds: [
        'BATCH-1795451142585-Q16', 'BATCH-1795690786275-9cv8-Q39', 'BATCH-1796438279119-mk6x-Q28', 'BATCH-1795543632702-Q30',
        'BATCH-1795689413404-yinu-Q14', 'BATCH-1795690786300-x4dw-Q11', 'BATCH-1795690786300-1t4n-Q16', 'QS-1794969450153-4',
        'BATCH-1795542980020-Q45', 'BATCH-1795690786299-m0oi-Q8', 'BATCH-1795689413401-7yj9-Q16',
        'BATCH-1795689413402-b2r2-Q12', 'BATCH-1795690786302-kigm-Q47',
        'BATCH-1795543632702-Q8', 'BATCH-1795543632702-Q7'
      ],
      edLawIds: [
        'BATCH-1795539948190-Q2', 'BATCH-1796747223625-tvdh-Q21', 'BATCH-1795449886048-Q27',
        'BATCH-1795450155842-Q7', 'BATCH-1796312829957-c4kc-Q6'
      ]
    },
    majors: {
      'สังคมศึกษา': {
        enabled: true,
        label: 'สังคมศึกษา',
        subtitle: 'คัดกรองครบ 6 สาระหลัก',
        questionIds: [
          'BATCH-1796386563551-9lca-Q49', 'QS-1794985410313-10', 'BATCH-1796387244885-cn6h-Q5',
          'BATCH-1796386563551-9lca-Q1', 'QS-1794991668106-8', 'BATCH-1796385337472-j909-Q8',
          'QS-1794985485623-82', 'QS-1794985410313-12', 'BATCH-1796386563551-9lca-Q22',
          'BATCH-1796386563551-9lca-Q24', 'BATCH-1796387245716-zeeb-Q1', 'BATCH-1796387245716-zeeb-Q2',
          'QS-1794985410313-13', 'BATCH-1796387244885-cn6h-Q3', 'BATCH-1796385337472-j909-Q13',
          'QS-1794985541207-103', 'BATCH-1796386563551-9lca-Q50', 'QS-1794991668106-2',
          'BATCH-1796384485040-5ogy-Q3', 'BATCH-1796384485040-5ogy-Q2'
        ]
      },
      'ภาษาไทย': {
        enabled: true,
        label: 'ภาษาไทย',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796802489874-22hk-Q34', 'BATCH-1796802945151-o9aq-Q19', 'BATCH-1796803324294-yk19-Q30',
          'BATCH-1796803325161-vd47-Q24', 'BATCH-1796803588571-hhde-Q36', 'BATCH-1796802489874-22hk-Q30',
          'BATCH-1796802945151-o9aq-Q21', 'BATCH-1796803324294-yk19-Q29', 'BATCH-1796803325161-vd47-Q22',
          'BATCH-1796803588571-hhde-Q38', 'BATCH-1796802945151-o9aq-Q25', 'BATCH-1796802946131-wuq9-Q16',
          'BATCH-1796803324294-yk19-Q2', 'BATCH-1796803588571-hhde-Q21', 'BATCH-1796802945151-o9aq-Q28',
          'BATCH-1796802946131-wuq9-Q26', 'BATCH-1796803324294-yk19-Q39', 'BATCH-1796803325161-vd47-Q37',
          'BATCH-1796803588571-hhde-Q3', 'BATCH-1796802946131-wuq9-Q4'
        ]
      },
      'คณิตศาสตร์': {
        enabled: true,
        label: 'คณิตศาสตร์',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796804126008-jouq-Q30', 'BATCH-1796804447068-s037-Q39', 'BATCH-1796804126008-jouq-Q43',
          'BATCH-1796804447068-s037-Q19', 'BATCH-1796804126008-jouq-Q3', 'BATCH-1796804447068-s037-Q4',
          'BATCH-1796804126008-jouq-Q44', 'BATCH-1796804447068-s037-Q18', 'BATCH-1796804126008-jouq-Q2',
          'BATCH-1796804447068-s037-Q40', 'BATCH-1796804126008-jouq-Q45', 'BATCH-1796804126008-jouq-Q24',
          'BATCH-1796804447068-s037-Q32', 'BATCH-1796804126008-jouq-Q29', 'BATCH-1796804447068-s037-Q28',
          'BATCH-1796804126008-jouq-Q22', 'BATCH-1796804447068-s037-Q33', 'BATCH-1796804126008-jouq-Q32',
          'BATCH-1796804126008-jouq-Q41', 'BATCH-1796804447068-s037-Q42'
        ]
      },
      'วิทยาศาสตร์': {
        enabled: true,
        label: 'วิทยาศาสตร์',
        subtitle: 'คัดกรองชีวภาพ-กายภาพ',
        questionIds: [
          'BATCH-1796804752987-slot-Q9', 'BATCH-1796804752062-vzam-Q33', 'BATCH-1796804752987-slot-Q24',
          'BATCH-1796804752062-vzam-Q34', 'BATCH-1796804752987-slot-Q23', 'BATCH-1796804752062-vzam-Q32',
          'BATCH-1796804752987-slot-Q26', 'BATCH-1796804752062-vzam-Q35', 'BATCH-1796804752987-slot-Q22',
          'BATCH-1796804752062-vzam-Q3', 'BATCH-1796804752987-slot-Q27', 'BATCH-1796804752062-vzam-Q36',
          'BATCH-1796804752987-slot-Q20', 'BATCH-1796804752987-slot-Q44', 'BATCH-1796804752987-slot-Q38',
          'BATCH-1796804752987-slot-Q45', 'BATCH-1796804752987-slot-Q37', 'BATCH-1796804752987-slot-Q46',
          'BATCH-1796804752987-slot-Q36', 'BATCH-1796804752987-slot-Q47'
        ]
      },
      'ภาษาอังกฤษ': {
        enabled: true,
        label: 'ภาษาอังกฤษ',
        subtitle: 'คัดกรองครบ 3 สาระที่มี',
        questionIds: [
          'BATCH-1796800500248-ezu9-Q34', 'BATCH-1796800501425-4td4-Q25', 'BATCH-1796801107389-xt1m-Q2',
          'BATCH-1796800500248-ezu9-Q3', 'BATCH-1796800501425-4td4-Q20', 'BATCH-1796801107389-xt1m-Q16',
          'BATCH-1796800500248-ezu9-Q35', 'BATCH-1796800501425-4td4-Q26', 'BATCH-1796801107389-xt1m-Q20',
          'BATCH-1796800500248-ezu9-Q29', 'BATCH-1796801107389-xt1m-Q24', 'BATCH-1796801388183-atav-Q4',
          'BATCH-1796801582843-y82p-Q4', 'BATCH-1796801107389-xt1m-Q28', 'BATCH-1796801388183-atav-Q6',
          'BATCH-1796801388183-atav-Q13', 'BATCH-1796801747088-imtz-Q2', 'BATCH-1796801388183-atav-Q17',
          'BATCH-1796801747088-imtz-Q16', 'BATCH-1796801388183-atav-Q12'
        ]
      },
      'ประถมศึกษา': { enabled: false, label: 'ประถมศึกษา', subtitle: 'กำลังจัดเตรียม', questionIds: [] },
      'ปฐมวัย': { enabled: false, label: 'ปฐมวัย', subtitle: 'กำลังจัดเตรียม', questionIds: [] }
    }
  }
};

const FLAGSHIP_PART_A_CATS = new Set([
  'ความสามารถในการคิดวิเคราะห์',
  'ทักษะภาษาอังกฤษ',
  'ความรู้และลักษณะการเป็นข้าราชการที่ดี'
]);

function normalizeFlagshipId(flagshipId) {
  if (!flagshipId || flagshipId === 'FLAGSHIP-2568-S1') return FLAGSHIP_DEFAULT_ID;
  if (QUIZSILO_FLAGSHIP_MANIFESTS[flagshipId]) return flagshipId;
  return FLAGSHIP_DEFAULT_ID;
}

function getFlagshipManifest(flagshipId = FLAGSHIP_DEFAULT_ID) {
  const id = flagshipId === 'FLAGSHIP-2568-S1' ? 'FLAGSHIP-2568-80' : normalizeFlagshipId(flagshipId);
  return QUIZSILO_FLAGSHIP_MANIFESTS[id];
}

function getFlagshipTimeLimitByBatchId(batchId) {
  const rawId = String(batchId || '').split('::')[0];
  const m = getFlagshipManifest(rawId);
  return Number(m?.timeLimitSeconds || 2580);
}

function resolveFlagshipIdFromAttempt(attemptOrName, totalQ = 0) {
  if (attemptOrName && typeof attemptOrName === 'object') {
    if (attemptOrName.flagshipId) {
      return attemptOrName.flagshipId === 'FLAGSHIP-2568-S1' ? 'FLAGSHIP-2568-80' : normalizeFlagshipId(attemptOrName.flagshipId);
    }
    if (attemptOrName.batchId && String(attemptOrName.batchId).startsWith('FLAGSHIP-')) {
      const fPart = String(attemptOrName.batchId).split('::')[0];
      return fPart === 'FLAGSHIP-2568-S1' ? 'FLAGSHIP-2568-80' : normalizeFlagshipId(fPart);
    }
  }
  const nameStr = typeof attemptOrName === 'string' ? attemptOrName : String(attemptOrName?.batchName || '');
  if (/30\s*ข้อ/.test(nameStr)) return 'FLAGSHIP-2568-30';
  if (/60\s*ข้อ/.test(nameStr)) return 'FLAGSHIP-2568-60';
  if (/80\s*ข้อ/.test(nameStr) || /ชุดที่\s*1/.test(nameStr)) return 'FLAGSHIP-2568-80';
  const n = Number(totalQ || attemptOrName?.totalQuestions || attemptOrName?.total || 0);
  if (n > 0 && n <= 35) return 'FLAGSHIP-2568-30';
  if (n > 35 && n <= 65) return 'FLAGSHIP-2568-60';
  if (n > 65) return 'FLAGSHIP-2568-80';
  return FLAGSHIP_DEFAULT_ID;
}

function getPreferredFlagshipMajor(flagshipId = FLAGSHIP_DEFAULT_ID) {
  const m = getFlagshipManifest(flagshipId);
  try {
    const saved = localStorage.getItem(FLAGSHIP_PREF_MAJOR_KEY);
    if (saved && m.majors[saved] && m.majors[saved].enabled) return saved;
  } catch (_) {}
  return m.defaultMajor || 'สังคมศึกษา';
}

function setPreferredFlagshipMajor(majorKey, flagshipId = FLAGSHIP_DEFAULT_ID) {
  const m = getFlagshipManifest(flagshipId);
  if (!m.majors[majorKey] || !m.majors[majorKey].enabled) return;
  try {
    localStorage.setItem(FLAGSHIP_PREF_MAJOR_KEY, majorKey);
  } catch (_) {}
  if (typeof currentUserProfile !== 'undefined' && currentUserProfile && !currentUserProfile.preferred_major) {
    currentUserProfile.preferred_major = majorKey;
  }
}

function getFlagshipBatchId(flagshipId = FLAGSHIP_DEFAULT_ID, majorKey = null) {
  const m = getFlagshipManifest(flagshipId);
  const major = majorKey || getPreferredFlagshipMajor(m.id);
  return `${m.id}::${major}`;
}

function getFlagshipOrderedQuestionIds(flagshipId = FLAGSHIP_DEFAULT_ID, majorKey = null) {
  const m = getFlagshipManifest(flagshipId);
  const major = majorKey && m.majors[majorKey]?.enabled ? majorKey : getPreferredFlagshipMajor(m.id);
  const majorIds = m.majors[major]?.questionIds || [];
  return [
    ...(m.corePartA?.analyticalIds || []),
    ...(m.corePartA?.englishIds || []),
    ...(m.corePartA?.goodOfficialIds || []),
    ...majorIds,
    ...(m.corePartBShared?.teachingIds || []),
    ...(m.corePartBShared?.edLawIds || [])
  ].filter(Boolean);
}

function isFlagshipAttemptItem(attempt) {
  if (!attempt) return false;
  const bId = String(attempt.batchId || '');
  const bName = String(attempt.batchName || '');
  return Boolean(attempt.isFlagship || bId.startsWith('FLAGSHIP-') || /flagship/i.test(bName));
}

function extractMajorFromFlagshipName(name) {
  const m = String(name || '').match(/เอก([^\s•)]+)/);
  return m && m[1] ? m[1].trim() : getPreferredFlagshipMajor();
}

function _getFlagshipSummaryStorageKey() {
  const uid = typeof currentUserProfile !== 'undefined' && currentUserProfile?.uuid
    ? currentUserProfile.uuid
    : 'guest';
  return `${FLAGSHIP_SUMMARY_CACHE_PREFIX}${uid}`;
}

function saveLatestFlagshipSummaryCache(attemptObj) {
  if (!attemptObj || !Array.isArray(attemptObj.results)) return;
  try {
    const diag = computeFlagshipDiagnostics(attemptObj);
    const fId = resolveFlagshipIdFromAttempt(attemptObj, diag.totalQuestions);
    const compact = {
      flagshipId: fId,
      batchId: attemptObj.batchId || getFlagshipBatchId(fId, attemptObj.majorKey),
      batchName: attemptObj.batchName || '',
      correct: diag.totalCorrect,
      total: diag.totalQuestions,
      pct: diag.totalPct,
      partACorrect: diag.partA.correct,
      partATotal: diag.partA.total,
      partAPass: diag.partA.passed,
      partBCorrect: diag.partB.correct,
      partBTotal: diag.partB.total,
      partBPass: diag.partB.passed,
      savedAt: new Date().toISOString()
    };
    localStorage.setItem(_getFlagshipSummaryStorageKey(), JSON.stringify(compact));
    // Auto-collapse hero banner on Library once the user finishes a Flagship exam
    localStorage.setItem(_getFlagshipHeroCollapseKey(), 'true');
  } catch (_) {}
}

function _getFlagshipHeroCollapseKey() {
  const uid = typeof currentUserProfile !== 'undefined' && currentUserProfile?.uuid
    ? currentUserProfile.uuid
    : 'guest';
  return `quizsilo_flagship_hero_collapsed_${uid}`;
}

function isFlagshipHeroCollapsed(hasCompleted, hasActiveDraft) {
  try {
    const stored = localStorage.getItem(_getFlagshipHeroCollapseKey());
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch (_) {}
  if (hasActiveDraft) return false;
  return Boolean(hasCompleted);
}

function toggleFlagshipHeroCollapse(forceCollapsed) {
  try {
    localStorage.setItem(_getFlagshipHeroCollapseKey(), forceCollapsed ? 'true' : 'false');
  } catch (_) {}
  renderFlagshipHeroSlot();
}

function getLatestFlagshipSummaryCache() {
  try {
    const raw = localStorage.getItem(_getFlagshipSummaryStorageKey());
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  if (typeof currentAttemptsData !== 'undefined' && Array.isArray(currentAttemptsData)) {
    const found = currentAttemptsData.find(a => isFlagshipAttemptItem(a));
    if (found) {
      const fId = resolveFlagshipIdFromAttempt(found, found.totalQuestions);
      return {
        id: found.id,
        flagshipId: fId,
        batchId: found.batchId || getFlagshipBatchId(fId),
        batchName: found.batchName,
        correct: Number(found.correct || 0),
        total: Number(found.totalQuestions || getFlagshipManifest(fId).size),
        pct: Number(found.percentNum != null ? found.percentNum : parseFloat(found.percent) || 0),
        allIds: [found.id].filter(Boolean)
      };
    }
  }
  return null;
}

function findActiveFlagshipDraft(majorKey) {
  if (typeof getProfileDraft !== 'function') return null;
  const candidateIds = [...FLAGSHIP_SIZE_IDS, 'FLAGSHIP-2568-S1'];
  let latestFound = null;
  let latestTs = 0;
  for (const fId of candidateIds) {
    const bId = `${fId}::${majorKey}`;
    const d = getProfileDraft(bId);
    if (!d) continue;
    const ansCount = Object.keys(d.answers || {}).length;
    const hasQ = Array.isArray(d.questionIds) && d.questionIds.length > 0;
    if (ansCount > 0 || hasQ) {
      const ts = d.lastUpdated ? new Date(d.lastUpdated).getTime() : 0;
      if (!latestFound || ts >= latestTs) {
        latestTs = ts;
        latestFound = { flagshipId: fId === 'FLAGSHIP-2568-S1' ? 'FLAGSHIP-2568-80' : fId, batchId: bId, draft: d };
      }
    }
  }
  return latestFound;
}

// ============================================================================
// 1. PUBLIC LIBRARY HERO BANNER (ATTRACTIVE GRADIENT BANNER UNDER ANALYTICS CARD)
// ============================================================================
function renderFlagshipHeroSlot() {
  const slot = document.getElementById('lib-flagship-hero-slot');
  if (!slot) return;
  slot.innerHTML = getFlagshipHeroCardHtml();
  if (typeof lucide !== 'undefined') lucide.createIcons({ root: slot });
}

function getFlagshipHeroCardHtml() {
  const majorKey = getPreferredFlagshipMajor(FLAGSHIP_DEFAULT_ID);
  const activeDraftInfo = findActiveFlagshipDraft(majorKey);

  const latestFromHistory = (typeof currentAttemptsData !== 'undefined' && Array.isArray(currentAttemptsData))
    ? currentAttemptsData.filter(a => isFlagshipAttemptItem(a))
    : [];
  const cachedSummary = getLatestFlagshipSummaryCache();
  const latestAtt = latestFromHistory[0] || null;
  const allFlagshipIds = latestFromHistory.map(a => a.id).filter(Boolean);
  const hasCompleted = Boolean(latestAtt || cachedSummary);
  const isCollapsed = isFlagshipHeroCollapsed(hasCompleted, Boolean(activeDraftInfo));

  // Auto-collapsed or user-collapsed slim bar
  if (isCollapsed) {
    let statusBadgeHtml = '<span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/15 text-indigo-100 border border-white/20">30 / 60 / 80 ข้อ</span>';
    let quickBtnHtml = `
      <button type="button" onclick="openFlagshipExamModal('${FLAGSHIP_DEFAULT_ID}')"
        class="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-200 hover:to-amber-300 text-slate-950 shadow-xs cursor-pointer inline-flex items-center gap-1 whitespace-nowrap">
        <i data-lucide="rocket" class="w-3.5 h-3.5"></i>
        <span>เริ่มจำลองสอบ</span>
      </button>
    `;

    if (activeDraftInfo) {
      const { flagshipId, draft } = activeDraftInfo;
      const m = getFlagshipManifest(flagshipId);
      const totalQ = Number(draft.totalQuestions || m.size);
      const draftAnswered = Object.keys(draft.answers || {}).length;
      statusBadgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-amber-400/20 text-amber-200 border border-amber-300/40 tabular-nums">ทำค้างไว้ ${draftAnswered}/${totalQ} ข้อ</span>`;
      quickBtnHtml = `
        <button type="button" onclick="startFlagshipExam('${flagshipId}', '${escapeHtml(majorKey)}')"
          class="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs cursor-pointer inline-flex items-center gap-1 whitespace-nowrap">
          <i data-lucide="play" class="w-3.5 h-3.5 fill-slate-950"></i>
          <span>ทำต่อเลย</span>
        </button>
      `;
    } else if (hasCompleted) {
      const score = latestAtt ? Number(latestAtt.correct || 0) : Number(cachedSummary.correct || 0);
      const total = latestAtt ? Number(latestAtt.totalQuestions || 30) : Number(cachedSummary.total || 30);
      const pct = latestAtt
        ? Number(latestAtt.percentNum != null ? latestAtt.percentNum : parseFloat(latestAtt.percent) || 0)
        : Number(cachedSummary.pct || 0);
      const attId = latestAtt?.id || cachedSummary?.id || '';
      const diagAction = attId
        ? `openFlagshipDiagnosticFromHistory('${attId}', '${escapeHtml(JSON.stringify(allFlagshipIds))}')`
        : `openLatestFlagshipDiagnosticReport()`;
      statusBadgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${pct >= 60 ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/40' : 'bg-white/15 text-amber-200 border border-white/20'} tabular-nums">ล่าสุด ${score}/${total} (${pct.toFixed(0)}%)</span>`;
      quickBtnHtml = `
        <button type="button" onclick="${diagAction}"
          class="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-white hover:bg-indigo-50 text-indigo-700 shadow-xs cursor-pointer inline-flex items-center gap-1 whitespace-nowrap">
          <i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>
          <span>วิเคราะห์ผล</span>
        </button>
        <button type="button" onclick="openFlagshipExamModal('${FLAGSHIP_DEFAULT_ID}')"
          class="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs cursor-pointer whitespace-nowrap">
          สอบใหม่
        </button>
      `;
    }

    return `
      <div class="bg-gradient-to-r from-indigo-700 via-brand-600 to-violet-700 text-white rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-2.5 shadow-sm border border-indigo-400/30 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <i data-lucide="trophy" class="w-4 h-4 text-amber-300"></i>
          </div>
          <div class="flex items-center gap-2 flex-wrap min-w-0">
            <span class="text-xs sm:text-sm font-extrabold text-white truncate">Flagship Mock Exam — สพฐ. ครูผู้ช่วย 2568</span>
            ${statusBadgeHtml}
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0 ml-auto">
          ${quickBtnHtml}
          <button type="button" onclick="toggleFlagshipHeroCollapse(false)"
            class="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white/10 hover:bg-white/20 text-indigo-100 border border-white/20 cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
            title="ขยายการ์ด Flagship">
            <span>ขยาย</span>
            <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }

  let ctaBoxHtml = '';
  if (activeDraftInfo) {
    const { flagshipId, draft } = activeDraftInfo;
    const m = getFlagshipManifest(flagshipId);
    const totalQ = Number(draft.totalQuestions || m.size);
    const draftAnswered = Object.keys(draft.answers || {}).length;
    const draftPct = totalQ > 0 ? Math.round((draftAnswered / totalQ) * 100) : 0;
    const remSec = Number(draft.timeLimitSeconds || m.timeLimitSeconds) - Number(draft.seconds || 0);
    const timeLabel = remSec >= 0 ? `เหลือ ${Math.ceil(remSec / 60)} นาที` : `เกินเวลา ${Math.ceil((-remSec) / 60)} นาที`;

    ctaBoxHtml = `
      <div class="w-full lg:w-72 shrink-0 bg-white/12 backdrop-blur-xs border border-white/25 rounded-2xl p-3 space-y-2">
        <div class="flex items-center justify-between text-xs font-extrabold">
          <span class="text-amber-200 inline-flex items-center gap-1">
            <i data-lucide="pause-circle" class="w-3.5 h-3.5"></i>
            <span>ทำค้างไว้ (ชุด ${totalQ} ข้อ)</span>
          </span>
          <span class="text-white tabular-nums">${draftAnswered}/${totalQ} ข้อ</span>
        </div>
        <div class="w-full h-1.5 rounded-full bg-black/25 overflow-hidden">
          <div class="h-full bg-amber-300 rounded-full" style="width:${draftPct}%"></div>
        </div>
        <div class="text-[11px] text-indigo-100 flex items-center justify-between">
          <span>เอก: <b class="text-white">${escapeHtml(majorKey)}</b></span>
          <span class="font-bold text-amber-200">${timeLabel}</span>
        </div>
        <div class="grid grid-cols-3 gap-1.5 pt-0.5">
          <button type="button" onclick="startFlagshipExam('${flagshipId}', '${escapeHtml(majorKey)}')"
            class="col-span-2 py-2.5 px-3 rounded-xl text-xs font-extrabold bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:from-amber-200 hover:to-amber-400 text-slate-950 shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-1">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-slate-950"></i>
            <span>ทำต่อเลย</span>
          </button>
          <button type="button" onclick="openFlagshipExamModal('${FLAGSHIP_DEFAULT_ID}')"
            class="py-2.5 px-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition-colors cursor-pointer">
            เลือกชุด
          </button>
        </div>
      </div>
    `;
  } else if (latestAtt || cachedSummary) {
    const score = latestAtt ? Number(latestAtt.correct || 0) : Number(cachedSummary.correct || 0);
    const total = latestAtt ? Number(latestAtt.totalQuestions || 30) : Number(cachedSummary.total || 30);
    const pct = latestAtt
      ? Number(latestAtt.percentNum != null ? latestAtt.percentNum : parseFloat(latestAtt.percent) || 0)
      : Number(cachedSummary.pct || 0);
    const attId = latestAtt?.id || cachedSummary?.id || '';
    const partBadges = (!latestAtt && cachedSummary && typeof cachedSummary.partAPass === 'boolean')
      ? `<div class="flex items-center gap-1.5 text-[10.5px] font-bold">
          <span class="px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/20">ภาค ก ${cachedSummary.partACorrect}/${cachedSummary.partATotal}</span>
          <span class="px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/20">ภาค ข ${cachedSummary.partBCorrect}/${cachedSummary.partBTotal}</span>
        </div>`
      : `<div class="text-[11px] text-indigo-100">คลิกดูจุดอ่อน-จุดแข็งหรือลองขนาดใหม่ได้</div>`;

    const diagAction = attId
      ? `openFlagshipDiagnosticFromHistory('${attId}', '${escapeHtml(JSON.stringify(allFlagshipIds))}')`
      : `openLatestFlagshipDiagnosticReport()`;

    ctaBoxHtml = `
      <div class="w-full lg:w-72 shrink-0 bg-white/12 backdrop-blur-xs border border-white/25 rounded-2xl p-3 space-y-2">
        <div class="flex items-center justify-between text-xs font-extrabold">
          <span class="text-indigo-100">ผลล่าสุด (ชุด ${total} ข้อ)</span>
          <span class="${pct >= 60 ? 'text-emerald-300' : 'text-amber-200'} tabular-nums">${score}/${total} (${pct.toFixed(1)}%)</span>
        </div>
        ${partBadges}
        <div class="grid grid-cols-2 gap-1.5 pt-0.5">
          <button type="button" onclick="${diagAction}"
            class="py-2.5 px-2.5 rounded-xl text-xs font-extrabold bg-white hover:bg-indigo-50 text-indigo-700 shadow-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-1">
            <i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>
            <span>วิเคราะห์ผล</span>
          </button>
          <button type="button" onclick="openFlagshipExamModal('${FLAGSHIP_DEFAULT_ID}')"
            class="py-2.5 px-2.5 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-sm transition-colors cursor-pointer">
            จำลองสอบใหม่
          </button>
        </div>
      </div>
    `;
  } else {
    ctaBoxHtml = `
      <div class="w-full lg:w-auto shrink-0 flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2">
        <button type="button" onclick="openFlagshipExamModal('${FLAGSHIP_DEFAULT_ID}')"
          class="px-5 py-3 rounded-2xl text-xs sm:text-sm font-extrabold bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:from-amber-200 hover:to-amber-400 active:scale-[0.98] text-slate-950 shadow-lg shadow-amber-950/25 transition-all cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap">
          <i data-lucide="rocket" class="w-4 h-4"></i>
          <span>เริ่มจำลองสอบจริง</span>
          <i data-lucide="arrow-right" class="w-4 h-4"></i>
        </button>
        <div class="text-[11px] text-amber-200/95 font-bold text-center lg:text-right">
          ⭐ แนะนำเริ่มที่ 30 ข้อ • ใช้เวลาแค่ ~20 นาที
        </div>
      </div>
    `;
  }

  return `
    <div class="bg-gradient-to-r from-indigo-700 via-brand-600 to-violet-700 text-white rounded-2xl p-4 sm:p-5 shadow-md shadow-indigo-900/15 border border-indigo-400/30 relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-44 h-44 bg-white/10 rounded-full blur-3xl pointer-events-none"></div>
      <div class="absolute -left-10 -bottom-14 w-36 h-36 bg-amber-300/15 rounded-full blur-2xl pointer-events-none"></div>

      <div class="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="flex items-start gap-3.5 min-w-0 flex-1">
          <div class="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/30 flex items-center justify-center shrink-0 shadow-inner mt-0.5">
            <i data-lucide="trophy" class="w-5 h-5 sm:w-7 sm:h-7 text-amber-300"></i>
          </div>
          <div class="min-w-0 space-y-1.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-amber-400/20 text-amber-200 border border-amber-300/40 inline-flex items-center gap-1">
                <span>🎯 วัดระดับก่อนลงสนามจริง • สัดส่วน สพฐ.</span>
              </span>
              <button type="button" onclick="toggleFlagshipHeroCollapse(true)"
                class="lg:hidden px-2 py-0.5 rounded-lg text-[11px] font-bold bg-white/10 hover:bg-white/20 text-indigo-100 border border-white/20 cursor-pointer inline-flex items-center gap-1">
                <span>ย่อเก็บ</span>
                <i data-lucide="chevron-up" class="w-3 h-3"></i>
              </button>
            </div>

            <h2 class="text-sm sm:text-lg font-extrabold text-white leading-snug tracking-tight">
              Flagship Mock Exam — ข้อสอบเสมือนจริง สพฐ. ครูผู้ช่วย 2568
            </h2>

            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] sm:text-xs text-indigo-100 font-medium">
              <span class="inline-flex items-center gap-1"><i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-emerald-300 shrink-0"></i>ครบทั้ง ภาค ก &amp; ภาค ข</span>
              <span class="inline-flex items-center gap-1"><i data-lucide="target" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>กราฟวิเคราะห์จุดอ่อนรายหมวด</span>
              <span class="inline-flex items-center gap-1"><i data-lucide="clock" class="w-3.5 h-3.5 text-sky-300 shrink-0"></i>เลือกขนาด 30 / 60 / 80 ข้อได้</span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          ${ctaBoxHtml}
          <button type="button" onclick="toggleFlagshipHeroCollapse(true)"
            class="hidden lg:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-bold bg-white/10 hover:bg-white/20 text-indigo-100 border border-white/20 transition-colors cursor-pointer self-start"
            title="ย่อการ์ดเพื่อประหยัดพื้นที่">
            <span>ย่อเก็บ</span>
            <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', renderFlagshipHeroSlot);
}

// ============================================================================
// 2. FLAGSHIP LAUNCH MODAL (3 SIZES: 30 DEFAULT / 60 / 80) + ADMIN INSPECTOR
// ============================================================================
let _activeFlagshipModalId = FLAGSHIP_DEFAULT_ID;
let _selectedModalMajorKey = 'สังคมศึกษา';

function ensureFlagshipModalHost(id) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = 'hidden fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4';
    document.body.appendChild(el);
  }
  return el;
}

function closeFlagshipExamModal() {
  const el = document.getElementById('modal-flagship-launch');
  if (el) el.classList.add('hidden');
}

function selectFlagshipModalSize(flagshipId) {
  const normId = normalizeFlagshipId(flagshipId);
  _activeFlagshipModalId = normId;
  openFlagshipExamModal(normId);
}

function selectFlagshipModalMajor(majorKey) {
  const m = getFlagshipManifest(_activeFlagshipModalId);
  if (!m.majors[majorKey] || !m.majors[majorKey].enabled) return;
  _selectedModalMajorKey = majorKey;
  setPreferredFlagshipMajor(majorKey, _activeFlagshipModalId);
  openFlagshipExamModal(_activeFlagshipModalId);
}

function openFlagshipExamModal(flagshipId = FLAGSHIP_DEFAULT_ID) {
  const normId = flagshipId === 'FLAGSHIP-2568-S1' ? 'FLAGSHIP-2568-80' : normalizeFlagshipId(flagshipId);
  _activeFlagshipModalId = normId;
  const m = getFlagshipManifest(normId);
  _selectedModalMajorKey = getPreferredFlagshipMajor(normId);
  const flagshipBatchId = getFlagshipBatchId(normId, _selectedModalMajorKey);
  const draft = typeof getProfileDraft === 'function' ? getProfileDraft(flagshipBatchId) : null;
  const hasDraft = Boolean(draft && ((draft.answers && Object.keys(draft.answers).length > 0) || (Array.isArray(draft.questionIds) && draft.questionIds.length > 0)));
  const draftAnswered = hasDraft ? Object.keys(draft.answers || {}).length : 0;

  const isAdmin = Boolean(typeof currentUserProfile !== 'undefined' && currentUserProfile && currentUserProfile.role === 'admin');
  const majorQuota = (m.sectionBlueprint.find(s => s.short === 'วิชาเอก') || {}).count || 7;
  const partACount = m.sectionBlueprint.filter(s => s.part === 'A').reduce((sum, s) => sum + s.count, 0);
  const partBCount = m.sectionBlueprint.filter(s => s.part === 'B').reduce((sum, s) => sum + s.count, 0);
  const partAPassTarget = Math.ceil(partACount * 0.6);
  const partBPassTarget = Math.ceil(partBCount * 0.6);
  const totalLimitMin = Math.round(m.timeLimitSeconds / 60);

  // 3 Size Selector Cards (30 Default, 60, 80)
  const sizeCardsHtml = FLAGSHIP_SIZE_IDS.map(sId => {
    const sm = getFlagshipManifest(sId);
    const active = sm.id === normId;
    const isRec = sm.id === 'FLAGSHIP-2568-30';
    const smDraft = typeof getProfileDraft === 'function' ? getProfileDraft(getFlagshipBatchId(sm.id, _selectedModalMajorKey)) : null;
    const smDraftAns = smDraft ? Object.keys(smDraft.answers || {}).length : 0;

    return `
      <button type="button" onclick="selectFlagshipModalSize('${sm.id}')"
        class="p-3 rounded-2xl text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${active ? 'border-2 border-indigo-600 bg-indigo-50/75 shadow-xs' : 'border border-slate-200 bg-white hover:bg-slate-50'}">
        <div class="flex items-center justify-between gap-1.5">
          <span class="text-sm font-extrabold text-slate-900">${sm.size} ข้อ</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isRec ? 'bg-amber-100 text-amber-800 border border-amber-200' : (active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600')}">
            ${smDraftAns > 0 ? `ค้างไว้ ${smDraftAns}/${sm.size}` : escapeHtml(sm.badge)}
          </span>
        </div>
        <div class="text-[11px] font-semibold ${active ? 'text-indigo-700' : 'text-slate-600'}">${escapeHtml(sm.headline)}</div>
      </button>
    `;
  }).join('');

  const majorBtnsHtml = Object.entries(m.majors).map(([key, info]) => {
    const active = key === _selectedModalMajorKey;
    if (!info.enabled) {
      return `
        <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 opacity-60 cursor-not-allowed">
          <div class="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>${escapeHtml(info.label)}</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">เร็วๆ นี้</span>
          </div>
          <div class="text-[10.5px] text-slate-400 mt-0.5">${escapeHtml(info.subtitle)}</div>
        </div>
      `;
    }
    return `
      <button type="button" onclick="selectFlagshipModalMajor('${escapeHtml(key)}')"
        class="p-2.5 rounded-xl text-left transition-all cursor-pointer ${active ? 'border-2 border-indigo-600 bg-indigo-50/80 shadow-2xs' : 'border border-slate-200 bg-white hover:bg-slate-50'}">
        <div class="flex items-center justify-between text-xs font-extrabold text-slate-900">
          <span>${escapeHtml(info.label)}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">พร้อมสอบ</span>
        </div>
        <div class="text-[10.5px] text-slate-500 mt-0.5">${escapeHtml(info.subtitle)}</div>
      </button>
    `;
  }).join('');

  const buildSectionRows = (part) => m.sectionBlueprint
    .filter(s => s.part === part)
    .map(s => {
      const color = typeof getQuizSiloCatColorHex === 'function' ? getQuizSiloCatColorHex(s.cat) : '#4f46e5';
      const label = s.short === 'วิชาเอก' ? `วิชาเอก: ${_selectedModalMajorKey}` : s.cat;
      return `
        <div class="flex items-center justify-between gap-2 text-xs py-1">
          <span class="inline-flex items-center gap-1.5 min-w-0 text-slate-700">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${color}"></span>
            <span class="truncate">${escapeHtml(label)} <span class="text-slate-400">(ข้อ ${s.range})</span></span>
          </span>
          <span class="font-bold text-slate-800 shrink-0 tabular-nums">${s.count} ข้อ</span>
        </div>
      `;
    }).join('');

  const host = ensureFlagshipModalHost('modal-flagship-launch');
  host.innerHTML = `
    <div class="bg-white rounded-3xl border border-slate-200/90 shadow-2xl w-full max-w-2xl overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-gradient-to-r from-indigo-50/70 via-white to-slate-50">
        <div>
          <div class="text-[11px] font-extrabold text-indigo-600 uppercase tracking-wide flex items-center gap-1.5">
            <i data-lucide="award" class="w-3.5 h-3.5"></i>
            <span>QuizSilo Flagship Mock Exam</span>
          </div>
          <h3 class="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">${escapeHtml(m.title)}</h3>
          <p class="text-[11.5px] text-slate-500 mt-0.5">${escapeHtml(m.subtitle)}</p>
        </div>
        <button type="button" onclick="closeFlagshipExamModal()" class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>
      </div>

      <div class="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
        <!-- 1. Select Size (30 Default / 60 / 80) -->
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-extrabold text-slate-800">1. เลือกขนาดชุดข้อสอบ</label>
            <span class="text-[11px] text-indigo-600 font-bold">ข้อสอบไม่ซ้ำกันทั้ง 3 ชุด</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            ${sizeCardsHtml}
          </div>
        </div>

        <!-- 2. Select Major -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-xs font-extrabold text-slate-800">2. เลือกวิชาเอกของคุณ (${majorQuota} ข้อในภาค ข)</label>
            <span class="text-[11px] text-slate-400">บันทึกค่าให้อัตโนมัติ</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            ${majorBtnsHtml}
          </div>
        </div>

        <!-- 3. Part A & B Breakdown -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div class="flex items-center justify-between text-xs font-extrabold text-slate-900 pb-1 border-b border-slate-200/70">
              <span>ภาค ก — ความรู้ความสามารถทั่วไป</span>
              <span class="text-indigo-600">${partACount} ข้อ • ${m.partAMinutes} นาที</span>
            </div>
            ${buildSectionRows('A')}
            <div class="text-[11px] text-slate-500 pt-1.5 border-t border-slate-200/70">เกณฑ์ผ่าน สพฐ.: <b class="text-slate-800">≥ 60% (${partAPassTarget}/${partACount} ข้อ)</b></div>
          </div>

          <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div class="flex items-center justify-between text-xs font-extrabold text-slate-900 pb-1 border-b border-slate-200/70">
              <span>ภาค ข — มาตรฐานความรู้วิชาชีพ</span>
              <span class="text-emerald-700">${partBCount} ข้อ • ${m.partBMinutes} นาที</span>
            </div>
            ${buildSectionRows('B')}
            <div class="text-[11px] text-slate-500 pt-1.5 border-t border-slate-200/70">เกณฑ์ผ่าน สพฐ.: <b class="text-slate-800">≥ 60% (${partBPassTarget}/${partBCount} ข้อ)</b></div>
          </div>
        </div>

        <!-- 4. Exam Rules -->
        <div class="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 text-xs text-slate-700 space-y-1.5">
          <div class="font-extrabold text-indigo-900 flex items-center gap-1.5">
            <i data-lucide="timer" class="w-4 h-4 text-indigo-600"></i>
            <span>กติกาห้องสอบเสมือนจริง (${m.size} ข้อ • จับเวลา ${totalLimitMin} นาที)</span>
          </div>
          <ul class="text-[11.5px] text-slate-600 space-y-1 list-disc list-inside leading-relaxed">
            <li>จับเวลาถอยหลังตามสัดส่วนจริง <b>${totalLimitMin} นาที</b> (ครบแล้วยังทำต่อจนจบได้ แต่บันทึกเวลาจริงในผลวิเคราะห์)</li>
            <li>ปิดระบบเฉลยทันทีระหว่างทำ และจัดเรียงข้อเป็น <b>Sectioned Mini Grid แยก 6 หมวด</b></li>
            <li>ส่งคำตอบปุ๊บ เห็นกราฟเรดาร์วิเคราะห์จุดอ่อน-จุดแข็ง + ปุ่มซ่อมข้อผิดเฉพาะชุดนี้ทันที</li>
          </ul>
        </div>
      </div>

      <div class="px-5 py-3.5 border-t border-slate-100 bg-slate-50/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          ${isAdmin ? `
            <button type="button" onclick="openFlagshipAdminInspector('${m.id}', '${escapeHtml(_selectedModalMajorKey)}')"
              class="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5">
              <i data-lucide="search" class="w-3.5 h-3.5"></i>
              <span>ตรวจรายการ ${m.size} ข้อ (Admin)</span>
            </button>` : ''}
        </div>
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          ${hasDraft ? `
            <button type="button" onclick="closeFlagshipExamModal(); startFlagshipExam('${m.id}', '${escapeHtml(_selectedModalMajorKey)}', { forceRetake: true })"
              class="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer">
              เริ่มสอบใหม่
            </button>
            <button type="button" onclick="closeFlagshipExamModal(); startFlagshipExam('${m.id}', '${escapeHtml(_selectedModalMajorKey)}')"
              class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer inline-flex items-center justify-center gap-1.5">
              <i data-lucide="play" class="w-4 h-4 fill-white"></i>
              <span>ทำต่อ (${draftAnswered}/${m.size} ข้อ)</span>
            </button>
          ` : `
            <button type="button" onclick="closeFlagshipExamModal(); startFlagshipExam('${m.id}', '${escapeHtml(_selectedModalMajorKey)}')"
              class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-brand-600 hover:from-indigo-700 hover:to-brand-700 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-indigo-500/20 cursor-pointer inline-flex items-center justify-center gap-1.5">
              <i data-lucide="rocket" class="w-4 h-4"></i>
              <span>เริ่มทำข้อสอบ Flagship (${m.size} ข้อ)</span>
            </button>
          `}
        </div>
      </div>
    </div>
  `;
  host.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

function startFlagshipExamFromBatchId(batchId, isRetake = false) {
  const parts = String(batchId || '').split('::');
  const rawId = parts[0] || FLAGSHIP_DEFAULT_ID;
  const flagshipId = rawId === 'FLAGSHIP-2568-S1' ? 'FLAGSHIP-2568-80' : normalizeFlagshipId(rawId);
  const majorKey = parts[1] || getPreferredFlagshipMajor(flagshipId);
  startFlagshipExam(flagshipId, majorKey, { forceRetake: Boolean(isRetake) });
}

function startFlagshipExam(flagshipId = FLAGSHIP_DEFAULT_ID, majorKey = null, options = {}) {
  const manifest = getFlagshipManifest(flagshipId);
  const normId = manifest.id;
  const resolvedMajor = majorKey && manifest.majors[majorKey]?.enabled
    ? majorKey
    : getPreferredFlagshipMajor(normId);
  setPreferredFlagshipMajor(resolvedMajor, normId);

  const flagshipBatchId = getFlagshipBatchId(normId, resolvedMajor);
  const forceRetake = Boolean(options.forceRetake);
  const startAtIndex = Number.isFinite(Number(options.startAtIndex)) ? Math.max(0, Number(options.startAtIndex)) : null;

  if (forceRetake && typeof clearProfileDraft === 'function') {
    clearProfileDraft(flagshipBatchId);
  }

  const localDraft = (!forceRetake && startAtIndex === null && typeof getProfileDraft === 'function')
    ? getProfileDraft(flagshipBatchId)
    : null;

  if (typeof checkExamAccessBeforeStart === 'function' && !checkExamAccessBeforeStart({
    questionCount: manifest.size,
    isFlagship: true,
    flagshipSize: manifest.size,
    isResume: Boolean(localDraft)
  })) {
    return;
  }

  const orderedIds = getFlagshipOrderedQuestionIds(normId, resolvedMajor);
  if (orderedIds.length === 0) {
    Swal.fire('ยังไม่พบข้อสอบ', 'ยังไม่ได้กำหนดรายการข้อสอบในชุด Flagship นี้', 'warning');
    return;
  }

  Swal.fire({
    title: localDraft ? `กำลังโหลดชุด Flagship ${manifest.size} ข้อที่ค้างไว้...` : `กำลังเตรียมข้อสอบ Flagship (${manifest.size} ข้อ)...`,
    text: 'ดึงโจทย์มาตรฐานจากคลังกลางตามสัดส่วนจริง สพฐ. 2568',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  google.script.run
    .withSuccessHandler(questions => {
      Swal.close();
      if (!Array.isArray(questions) || questions.length === 0) {
        Swal.fire('โหลดข้อสอบไม่สำเร็จ', 'ไม่พบข้อสอบในฐานข้อมูล', 'error');
        return;
      }

      if (localDraft && typeof restoreVirtualExamFromDraft === 'function') {
        restoreVirtualExamFromDraft(flagshipBatchId, Object.assign({}, localDraft, {
          isFlagship: true,
          flagshipId: normId,
          majorKey: resolvedMajor,
          timeLimitSeconds: Number(localDraft.timeLimitSeconds || manifest.timeLimitSeconds)
        }), questions);
        return;
      }

      const compositionMap = Object.create(null);
      questions.forEach(q => {
        const bName = q.originBatchName || 'คลังข้อสอบกลาง';
        compositionMap[bName] = (compositionMap[bName] || 0) + 1;
      });
      const sourceSummary = Object.entries(compositionMap)
        .map(([batchName, count]) => ({
          batchName,
          count,
          percent: ((count / questions.length) * 100).toFixed(1)
        }))
        .sort((a, b) => b.count - a.count);

      const partACount = manifest.sectionBlueprint.filter(s => s.part === 'A').reduce((s, it) => s + it.count, 0);
      const partBCount = manifest.sectionBlueprint.filter(s => s.part === 'B').reduce((s, it) => s + it.count, 0);
      const limitMins = Math.round(manifest.timeLimitSeconds / 60);

      currentExamBatch = {
        batchId: flagshipBatchId,
        batchName: `Flagship สพฐ. 2568 • ชุด ${manifest.size} ข้อ (เอก${resolvedMajor})`,
        batchCategory: `เสมือนจริง 6 หมวด • เอก${resolvedMajor}`,
        sourceSummary,
        totalQuestions: questions.length,
        isVirtual: true,
        isFlagship: true,
        flagshipId: normId,
        majorKey: resolvedMajor,
        timeLimitSeconds: manifest.timeLimitSeconds,
        savedState: ''
      };

      originalExamQuestions = cloneExamQuestionsList(questions);
      isShuffleQuestions = false;
      isShuffleChoices = false;
      examShufflePlan = null;
      currentQuestions = cloneExamQuestionsList(originalExamQuestions);
      currentQuestionIndex = startAtIndex !== null ? Math.min(startAtIndex, currentQuestions.length - 1) : 0;
      userAnswers = {};
      revealedQuestions = {};
      markedQuestions = new Set();
      isExamSubmitted = false;
      isReviewMode = false;
      examSecondsElapsed = 0;
      if (typeof _flagshipOvertimeNotified !== 'undefined') _flagshipOvertimeNotified = false;
      isInstantRevealMode = false;

      document.getElementById('exam-batch-title').textContent = currentExamBatch.batchName;
      document.getElementById('exam-sub-info').textContent = `ภาค ก ${partACount} ข้อ + ภาค ข ${partBCount} ข้อ • เวลามาตรฐาน ${limitMins} นาที`;
      document.getElementById('exam-score-banner').classList.add('hidden');
      const reportBtn = document.getElementById('btn-open-flagship-report');
      if (reportBtn) reportBtn.classList.add('hidden');
      document.getElementById('btn-submit-exam').classList.remove('hidden');
      const pauseBtn = document.getElementById('btn-pause-exam');
      if (pauseBtn) pauseBtn.classList.remove('hidden');
      const pauseBtnMobile = document.getElementById('btn-pause-exam-mobile');
      if (pauseBtnMobile) pauseBtnMobile.classList.remove('hidden');

      startExamTimer();
      updateExamSidebar();
      renderCurrentQuestion();
      switchPage('exam');
    })
    .withFailureHandler(err => {
      Swal.close();
      Swal.fire('เกิดข้อผิดพลาด', err?.message || String(err), 'error');
    })
    .getQuestionsByIds(orderedIds);
}

// ============================================================================
// ADMIN QUALITY INSPECTOR (SUPPORTS SWITCHING 30 / 60 / 80 SETS)
// ============================================================================
let _inspectorQuestionsCache = [];
let _inspectorActiveCat = 'ALL';
let _inspectorFlagshipId = FLAGSHIP_DEFAULT_ID;
let _inspectorMajorKey = 'สังคมศึกษา';

function closeFlagshipAdminInspector() {
  const el = document.getElementById('modal-flagship-inspector');
  if (el) el.classList.add('hidden');
}

function filterFlagshipAdminInspector(catFilter) {
  _inspectorActiveCat = catFilter || 'ALL';
  renderFlagshipAdminInspectorList();
}

function renderFlagshipAdminInspectorList() {
  const listEl = document.getElementById('flagship-inspector-list');
  const tabsEl = document.getElementById('flagship-inspector-tabs');
  if (!listEl || !tabsEl) return;

  const manifest = getFlagshipManifest(_inspectorFlagshipId);
  const tabs = [
    { key: 'ALL', label: `ทั้งหมด (${_inspectorQuestionsCache.length})` },
    ...manifest.sectionBlueprint.map(s => ({ key: s.cat, label: `${s.short} (${s.count})` }))
  ];

  tabsEl.innerHTML = tabs.map(t => {
    const active = _inspectorActiveCat === t.key;
    return `<button type="button" onclick="filterFlagshipAdminInspector('${escapeHtml(t.key).replace(/'/g, "\\'")}')"
      class="px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border transition-colors ${active ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}">${escapeHtml(t.label)}</button>`;
  }).join('');

  const items = _inspectorQuestionsCache
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => _inspectorActiveCat === 'ALL' || (q.category || '').trim() === _inspectorActiveCat);

  listEl.innerHTML = items.map(({ q, idx }) => {
    const color = typeof getQuizSiloCatColorHex === 'function' ? getQuizSiloCatColorHex(q.category) : '#4f46e5';
    const choicesHtml = ['ก', 'ข', 'ค', 'ง'].map((k, ci) => {
      const val = [q.a, q.b, q.c, q.d][ci] || '';
      const isCorr = q.answer === k;
      return `<div class="px-2.5 py-1 rounded-lg text-[11.5px] ${isCorr ? 'bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold' : 'bg-slate-50 border border-slate-200/70 text-slate-700'}">${k}. ${escapeHtml(val)} ${isCorr ? '✅' : ''}</div>`;
    }).join('');
    return `
      <div class="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 flex-wrap text-xs">
            <span class="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-extrabold">ข้อ ${idx + 1}</span>
            <span class="w-2 h-2 rounded-full" style="background:${color}"></span>
            <span class="font-bold text-slate-800">${escapeHtml(q.subCategory || q.category)}</span>
            <span class="text-[11px] text-slate-400">• จากชุด: ${escapeHtml(q.originBatchName || '-')}</span>
          </div>
          <button type="button" onclick="closeFlagshipAdminInspector(); closeFlagshipExamModal(); startFlagshipExam('${_inspectorFlagshipId}', '${escapeHtml(_inspectorMajorKey)}', { startAtIndex: ${idx} })"
            class="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold cursor-pointer">
            เปิดข้อนี้ในห้องสอบ / แก้ด่วน
          </button>
        </div>
        <div class="text-xs sm:text-[13px] text-slate-900 font-medium leading-relaxed whitespace-pre-line">${escapeHtml(q.text || '')}</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">${choicesHtml}</div>
        ${q.explanation ? `<div class="text-[11px] text-slate-500 bg-indigo-50/50 border border-indigo-100 rounded-xl p-2"><b>คำอธิบาย:</b> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>
    `;
  }).join('');
}

function openFlagshipAdminInspector(flagshipId = FLAGSHIP_DEFAULT_ID, majorKey = null) {
  const manifest = getFlagshipManifest(flagshipId);
  _inspectorFlagshipId = manifest.id;
  _inspectorMajorKey = majorKey || getPreferredFlagshipMajor(manifest.id);
  const orderedIds = getFlagshipOrderedQuestionIds(manifest.id, _inspectorMajorKey);
  Swal.fire({ title: `กำลังโหลดรายการทั้ง ${manifest.size} ข้อ...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });

  google.script.run
    .withSuccessHandler(questions => {
      Swal.close();
      _inspectorQuestionsCache = Array.isArray(questions) ? questions : [];
      _inspectorActiveCat = 'ALL';

      const setSwitcherHtml = FLAGSHIP_SIZE_IDS.map(sId => {
        const sm = getFlagshipManifest(sId);
        const active = sm.id === _inspectorFlagshipId;
        return `<button type="button" onclick="openFlagshipAdminInspector('${sm.id}', '${escapeHtml(_inspectorMajorKey)}')"
          class="px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer border ${active ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}">ชุด ${sm.size} ข้อ</button>`;
      }).join('');

      const host = ensureFlagshipModalHost('modal-flagship-inspector');
      host.innerHTML = `
        <div class="bg-slate-50 rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
          <div class="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm sm:text-base font-extrabold text-slate-900">🔍 Admin Quality Inspector — ${_inspectorQuestionsCache.length}/${orderedIds.length} ข้อ</h3>
                <div class="flex items-center gap-1">${setSwitcherHtml}</div>
              </div>
              <p class="text-[11px] text-slate-500 mt-0.5">ตรวจสอบโจทย์ ช้อยส์ เฉลย และกดเปิดแก้รายข้อแบบ Quick Edit ได้ทันทีโดยไม่ซ้ำซ้อนในคลัง</p>
            </div>
            <button type="button" onclick="closeFlagshipAdminInspector()" class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer">
              <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>
          <div id="flagship-inspector-tabs" class="px-4 py-2.5 bg-white border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0"></div>
          <div id="flagship-inspector-list" class="p-4 space-y-3 overflow-y-auto custom-scrollbar flex-1"></div>
        </div>
      `;
      renderFlagshipAdminInspectorList();
      host.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    })
    .withFailureHandler(err => {
      Swal.close();
      Swal.fire('โหลดข้อมูลไม่สำเร็จ', err?.message || String(err), 'error');
    })
    .getQuestionsByIds(orderedIds);
}

// ============================================================================
// 3. PER-EXAM FLAGSHIP DIAGNOSTIC REPORT (60% PART A/B + RADAR + REPAIR)
// ============================================================================
function parseTimeStrToSeconds(timeStr) {
  if (!timeStr || timeStr === '-') return 0;
  const cleaned = String(timeStr).replace(/[^\d:]/g, '');
  const parts = cleaned.split(':').map(n => parseInt(n, 10) || 0);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function computeFlagshipDiagnostics(attemptObj) {
  const results = Array.isArray(attemptObj?.results) ? attemptObj.results : [];
  const totalQuestions = results.length || Number(attemptObj?.totalQuestions || attemptObj?.total || 30);
  const totalCorrect = results.length > 0 ? results.filter(r => r.isCorrect).length : Number(attemptObj?.correct || 0);
  const totalPct = totalQuestions > 0 ? (totalCorrect / totalQuestions) * 100 : 0;

  let partACorrect = 0, partATotal = 0;
  let partBCorrect = 0, partBTotal = 0;

  const catMap = Object.create(null);
  const CANONICAL = [
    'ความสามารถในการคิดวิเคราะห์',
    'ทักษะภาษาอังกฤษ',
    'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
    'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
    'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
    'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา'
  ];
  CANONICAL.forEach(name => {
    catMap[name] = { name, total: 0, correct: 0, wrong: 0, subMap: Object.create(null) };
  });

  const wrongQuestionIds = [];
  results.forEach(r => {
    const rawCat = String(r.category || 'ทั่วไป').trim();
    const isPartA = FLAGSHIP_PART_A_CATS.has(rawCat);
    if (isPartA) {
      partATotal++;
      if (r.isCorrect) partACorrect++;
    } else {
      partBTotal++;
      if (r.isCorrect) partBCorrect++;
    }

    if (!catMap[rawCat]) {
      catMap[rawCat] = { name: rawCat, total: 0, correct: 0, wrong: 0, subMap: Object.create(null) };
    }
    const cNode = catMap[rawCat];
    cNode.total++;
    if (r.isCorrect) cNode.correct++;
    else {
      cNode.wrong++;
      if (r.questionId) wrongQuestionIds.push(r.questionId);
    }

    const subName = String(r.subCategory || 'ทั่วไป').trim();
    if (!cNode.subMap[subName]) {
      cNode.subMap[subName] = { name: subName, total: 0, correct: 0, wrong: 0 };
    }
    cNode.subMap[subName].total++;
    if (r.isCorrect) cNode.subMap[subName].correct++;
    else cNode.subMap[subName].wrong++;
  });

  const partAPct = partATotal > 0 ? (partACorrect / partATotal) * 100 : 0;
  const partBPct = partBTotal > 0 ? (partBCorrect / partBTotal) * 100 : 0;
  const partAPassTarget = Math.ceil(partATotal * 0.6);
  const partBPassTarget = Math.ceil(partBTotal * 0.6);

  const categories = Object.values(catMap)
    .filter(c => c.total > 0)
    .map(c => {
      const pct = (c.correct / c.total) * 100;
      const subCategories = Object.values(c.subMap)
        .map(s => ({ ...s, pct: s.total > 0 ? (s.correct / s.total) * 100 : 0 }))
        .sort((a, b) => a.pct - b.pct || b.wrong - a.wrong);
      return {
        ...c,
        part: FLAGSHIP_PART_A_CATS.has(c.name) ? 'ภาค ก' : 'ภาค ข',
        pct,
        subCategories
      };
    })
    .sort((a, b) => a.pct - b.pct || b.wrong - a.wrong);

  const elapsedSecs = Number(attemptObj?.elapsedSeconds || parseTimeStrToSeconds(attemptObj?.timeSpent || attemptObj?.timeStr));

  return {
    totalCorrect,
    totalQuestions,
    totalPct,
    partA: { correct: partACorrect, total: partATotal, pct: partAPct, passed: partAPct >= 60, passTarget: partAPassTarget },
    partB: { correct: partBCorrect, total: partBTotal, pct: partBPct, passed: partBPct >= 60, passTarget: partBPassTarget },
    overallPassed: partATotal > 0 && partBTotal > 0 ? (partAPct >= 60 && partBPct >= 60) : (totalPct >= 60),
    elapsedSecs,
    categories,
    catMap,
    wrongQuestionIds
  };
}

let _currentDiagAttempt = null;
let _currentDiagAllIds = [];

function closeFlagshipDiagnosticModal() {
  const el = document.getElementById('modal-flagship-diagnostic');
  if (el) el.classList.add('hidden');
}

function openLatestFlagshipDiagnosticReport() {
  if (window.lastCompletedExamAttempt && Array.isArray(window.lastCompletedExamAttempt.results)) {
    const allIds = (typeof currentAttemptsData !== 'undefined' && Array.isArray(currentAttemptsData))
      ? currentAttemptsData.filter(a => isFlagshipAttemptItem(a)).map(a => a.id).filter(Boolean)
      : [];
    openFlagshipDiagnosticModal(window.lastCompletedExamAttempt, allIds);
    return;
  }
  const cache = getLatestFlagshipSummaryCache();
  if (cache?.id) {
    openFlagshipDiagnosticFromHistory(cache.id, cache.allIds || [cache.id]);
    return;
  }
  showToast('info', 'ยังไม่มีประวัติการทำข้อสอบ Flagship ที่บันทึกไว้');
}

function openFlagshipDiagnosticFromHistory(attemptId, allIdsInput = []) {
  let allIds = [];
  if (Array.isArray(allIdsInput)) allIds = allIdsInput;
  else if (typeof allIdsInput === 'string' && allIdsInput.trim().startsWith('[')) {
    try { allIds = JSON.parse(allIdsInput); } catch (_) {}
  }

  Swal.fire({ title: 'กำลังโหลดรายงานวิเคราะห์จุดอ่อน...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

  google.script.run
    .withSuccessHandler(res => {
      Swal.close();
      if (!res || !res.success || !res.attempt) {
        Swal.fire('ไม่พบข้อมูลรอบสอบ', res?.error || 'ไม่สามารถโหลดผลสอบรอบนี้ได้', 'error');
        return;
      }
      openFlagshipDiagnosticModal(res.attempt, allIds);
    })
    .withFailureHandler(err => {
      Swal.close();
      Swal.fire('โหลดข้อมูลไม่สำเร็จ', err?.message || String(err), 'error');
    })
    .getExamAttemptDetail(attemptId);
}

function retakeFlagshipFromHistory(batchName) {
  const flagshipId = resolveFlagshipIdFromAttempt(batchName);
  const majorKey = extractMajorFromFlagshipName(batchName);
  startFlagshipExam(flagshipId, majorKey, { forceRetake: true });
}

function startFlagshipWrongRepairDrill() {
  if (!_currentDiagAttempt) return;
  const diag = computeFlagshipDiagnostics(_currentDiagAttempt);
  const wrongIds = diag.wrongQuestionIds || [];
  if (wrongIds.length === 0) {
    showToast('success', '🎉 คุณตอบถูกครบทุกข้อในชุดนี้แล้ว ไม่มีข้อผิดให้ซ่อม!');
    return;
  }
  closeFlagshipDiagnosticModal();
  Swal.fire({ title: `กำลังเตรียม ${wrongIds.length} ข้อที่ผิดเฉพาะชุดนี้...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  google.script.run
    .withSuccessHandler(questions => {
      Swal.close();
      if (!Array.isArray(questions) || questions.length === 0) {
        Swal.fire('ไม่พบข้อสอบเดิม', 'ข้อสอบบางข้ออาจถูกลบออกจากคลังแล้ว', 'warning');
        return;
      }
      const now = new Date();
      const virtualBatch = {
        batchId: `VIRTUAL-FLAGSHIP-REPAIR-${now.getTime()}`,
        batchName: `ซ่อมข้อผิดเฉพาะชุด Flagship (${questions.length} ข้อ)`,
        batchCategory: 'ซ่อมข้อผิดเฉพาะชุด Flagship',
        totalQuestions: questions.length,
        createdAt: now.toISOString(),
        isVirtual: true,
        isFlagship: false,
        questions
      };
      if (typeof startCustomExam === 'function') {
        startCustomExam(virtualBatch);
      }
    })
    .withFailureHandler(err => {
      Swal.close();
      Swal.fire('เกิดข้อผิดพลาด', err?.message || String(err), 'error');
    })
    .getQuestionsByIds(wrongIds);
}

function reviewFlagshipAttemptInExamRoom() {
  if (!_currentDiagAttempt) return;
  const results = Array.isArray(_currentDiagAttempt.results) ? _currentDiagAttempt.results : [];
  if (typeof isExamSubmitted !== 'undefined' && isExamSubmitted && typeof currentExamBatch !== 'undefined' && currentExamBatch?.isFlagship && results.length === currentQuestions.length) {
    closeFlagshipDiagnosticModal();
    return;
  }

  const qIds = results.map(r => r.questionId).filter(Boolean);
  if (qIds.length === 0) {
    closeFlagshipDiagnosticModal();
    return;
  }

  Swal.fire({ title: 'กำลังเปิดโหมดดูเฉลยรายข้อ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  google.script.run
    .withSuccessHandler(questions => {
      Swal.close();
      if (!Array.isArray(questions) || questions.length === 0) {
        Swal.fire('ไม่พบข้อสอบเดิม', 'ไม่สามารถดึงเฉลยย้อนหลังได้', 'warning');
        return;
      }

      const flagshipId = resolveFlagshipIdFromAttempt(_currentDiagAttempt, questions.length);
      const manifest = getFlagshipManifest(flagshipId);
      const majorKey = extractMajorFromFlagshipName(_currentDiagAttempt.batchName);
      currentExamBatch = {
        batchId: getFlagshipBatchId(flagshipId, majorKey),
        batchName: _currentDiagAttempt.batchName || `Flagship สพฐ. 2568 • ชุด ${manifest.size} ข้อ (เอก${majorKey})`,
        batchCategory: `ย้อนหลังดูเฉลย • เอก${majorKey}`,
        totalQuestions: questions.length,
        isVirtual: true,
        isFlagship: true,
        flagshipId,
        majorKey,
        timeLimitSeconds: 0,
        savedState: ''
      };

      originalExamQuestions = cloneExamQuestionsList(questions);
      isShuffleQuestions = false;
      isShuffleChoices = false;
      examShufflePlan = null;
      currentQuestions = cloneExamQuestionsList(originalExamQuestions);

      const ansByQid = new Map();
      results.forEach(r => {
        if (r.questionId) ansByQid.set(String(r.questionId), r.userChoice || '');
      });
      userAnswers = {};
      currentQuestions.forEach((q, idx) => {
        const ch = q.id && ansByQid.has(String(q.id)) ? ansByQid.get(String(q.id)) : (results[idx]?.userChoice || '');
        if (ch && ch !== 'ข้อฟรี') userAnswers[idx] = ch;
      });
      revealedQuestions = {};
      markedQuestions = new Set();
      currentQuestionIndex = 0;
      isExamSubmitted = true;
      isReviewMode = true;
      stopExamTimer();

      const diag = computeFlagshipDiagnostics(_currentDiagAttempt);
      document.getElementById('exam-batch-title').textContent = currentExamBatch.batchName;
      document.getElementById('exam-sub-info').textContent = `โหมดดูเฉลยย้อนหลัง • ${currentQuestions.length} ข้อ`;
      document.getElementById('exam-score-text').textContent = `${diag.totalCorrect} / ${diag.totalQuestions} (${diag.totalPct.toFixed(1)}%)`;
      document.getElementById('exam-time-spent-text').textContent = `ใช้เวลา ${_currentDiagAttempt.timeSpent || _currentDiagAttempt.timeStr || '-'} นาที`;
      document.getElementById('exam-score-banner').classList.remove('hidden');
      const reportBtn = document.getElementById('btn-open-flagship-report');
      if (reportBtn) reportBtn.classList.remove('hidden');
      document.getElementById('btn-submit-exam').classList.add('hidden');
      const pauseBtn = document.getElementById('btn-pause-exam');
      if (pauseBtn) pauseBtn.classList.add('hidden');
      const pauseBtnMobile = document.getElementById('btn-pause-exam-mobile');
      if (pauseBtnMobile) pauseBtnMobile.classList.add('hidden');

      closeFlagshipDiagnosticModal();
      updateExamTimerDisplayUI();
      updateExamSidebar();
      renderCurrentQuestion();
      switchPage('exam');
    })
    .withFailureHandler(err => {
      Swal.close();
      Swal.fire('เกิดข้อผิดพลาด', err?.message || String(err), 'error');
    })
    .getQuestionsByIds(qIds);
}

function promptGuestLoginToSaveFlagship() {
  const payload = _currentDiagAttempt || window.lastCompletedExamAttempt;
  if (payload) {
    try {
      localStorage.setItem('quizsilo_pending_attempt_sync', JSON.stringify(payload));
    } catch (_) {}
  }
  closeFlagshipDiagnosticModal();
  if (typeof openAuthModal === 'function') {
    openAuthModal('signup');
  } else if (typeof handleGoogleLogin === 'function') {
    handleGoogleLogin();
  }
  if (typeof showToast === 'function') {
    showToast('info', 'เข้าสู่ระบบหรือสมัครฟรี ระบบจะบันทึกผลสอบและกราฟวิเคราะห์ชุดนี้ให้อัตโนมัติครับ');
  }
}

function openFlagshipDiagnosticModal(attemptObj, allAttemptIds = []) {
  if (!attemptObj) return;
  _currentDiagAttempt = attemptObj;
  _currentDiagAllIds = Array.isArray(allAttemptIds) ? allAttemptIds : [];
  const isGuest = !currentUserProfile || currentUserProfile.isGuest || !currentUserProfile.uuid;

  const diag = computeFlagshipDiagnostics(attemptObj);
  const flagshipId = resolveFlagshipIdFromAttempt(attemptObj, diag.totalQuestions);
  const manifest = getFlagshipManifest(flagshipId);
  const majorKey = attemptObj.majorKey || extractMajorFromFlagshipName(attemptObj.batchName);
  const benchmarkSecs = Number(attemptObj.timeLimitSeconds || manifest.timeLimitSeconds);
  const benchmarkMins = Math.round(benchmarkSecs / 60);

  const RADAR_AXES = [
    { key: 'ความสามารถในการคิดวิเคราะห์', label: 'คิดวิเคราะห์' },
    { key: 'ทักษะภาษาอังกฤษ', label: 'ภาษาอังกฤษ' },
    { key: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', label: 'ข้าราชการที่ดี' },
    { key: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', label: 'การสอน' },
    { key: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', label: 'วิชาเอก' },
    { key: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', label: 'กฎหมายฯ' }
  ];
  const radarAxes = RADAR_AXES.map(ax => {
    const c = diag.catMap[ax.key];
    const total = c ? c.total : 0;
    const correct = c ? c.correct : 0;
    const accuracyPct = total > 0 ? Number(((correct / total) * 100).toFixed(1)) : null;
    return {
      fullName: ax.key,
      label: ax.label,
      seen: total,
      total,
      correct,
      wrong: total - correct,
      accuracyPct,
      coveragePct: 100
    };
  });
  const radarSvgHtml = typeof buildGenericRadarSvg === 'function'
    ? buildGenericRadarSvg(radarAxes, { mode: 'accuracy', minSample: 1, ariaLabel: 'Flagship Exam Radar' })
    : '';

  const elapsedMin = Math.floor(diag.elapsedSecs / 60);
  const elapsedSec = diag.elapsedSecs % 60;
  const avgSecPerQ = diag.totalQuestions > 0 ? Math.round(diag.elapsedSecs / diag.totalQuestions) : 0;
  const timeText = diag.elapsedSecs > 0
    ? `${elapsedMin} นาที ${String(elapsedSec).padStart(2, '0')} วิ`
    : (attemptObj.timeSpent || attemptObj.timeStr || '-');
  const overtimeDiffSec = diag.elapsedSecs > 0 ? (diag.elapsedSecs - benchmarkSecs) : 0;
  const timeStatusHtml = diag.elapsedSecs > 0
    ? (overtimeDiffSec > 0
        ? `<span class="text-rose-600 font-bold">เกินเวลามาตรฐาน ${Math.ceil(overtimeDiffSec / 60)} นาที</span>`
        : `<span class="text-emerald-600 font-bold">ทันเวลา (เหลือ ${Math.floor((-overtimeDiffSec) / 60)} นาที)</span>`)
    : `<span class="text-slate-400">เวลามาตรฐาน ${benchmarkMins} นาที</span>`;

  const breakdownHtml = diag.categories.map((c, idx) => {
    const color = typeof getQuizSiloCatColorHex === 'function' ? getQuizSiloCatColorHex(c.name) : '#4f46e5';
    const badgeCls = c.pct < 60
      ? 'bg-rose-50 text-rose-700 border border-rose-200'
      : (c.pct < 75 ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200');
    const badgeTxt = c.pct < 60 ? 'ต้องเร่งซ่อม' : (c.pct < 75 ? 'พอใช้' : 'จุดแข็ง');
    const subsHtml = c.subCategories.map(s => {
      const sp = Math.round(s.pct);
      return `
        <div class="flex items-center justify-between gap-2 text-[11.5px] py-1.5 border-t border-slate-100">
          <span class="text-slate-600 truncate">${escapeHtml(s.name)}</span>
          <span class="font-extrabold tabular-nums shrink-0 ${sp < 60 ? 'text-rose-600' : (sp >= 75 ? 'text-emerald-600' : 'text-slate-800')}">${s.correct}/${s.total} (${sp}%)</span>
        </div>
      `;
    }).join('');
    return `
      <details ${idx < 2 ? 'open' : ''} class="rounded-2xl border border-slate-200/90 bg-white p-3">
        <summary class="list-none cursor-pointer space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1.5 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${color}"></span>
              <span class="truncate">${escapeHtml(c.name)}</span>
              <span class="text-[10.5px] font-semibold text-slate-400 shrink-0">(${c.part})</span>
            </span>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badgeCls}">${badgeTxt}</span>
              <span class="text-xs font-extrabold text-slate-900 tabular-nums">${c.correct}/${c.total} (${Math.round(c.pct)}%)</span>
            </div>
          </div>
          <div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div class="h-full rounded-full transition-all" style="width:${Math.round(c.pct)}%; background:${color}"></div>
          </div>
        </summary>
        <div class="mt-2 pt-0.5">${subsHtml}</div>
      </details>
    `;
  }).join('');

  const attemptSwitcherHtml = _currentDiagAllIds.length > 1
    ? `<div class="flex items-center gap-1.5 flex-wrap">
        <span class="text-[11px] font-bold text-slate-500">สลับดูรอบสอบ:</span>
        ${_currentDiagAllIds.slice(0, 6).map((aid, i) => {
          const isCur = String(attemptObj.id || '') === String(aid);
          const roundNo = _currentDiagAllIds.length - i;
          return `<button type="button" onclick="openFlagshipDiagnosticFromHistory('${aid}', '${escapeHtml(JSON.stringify(_currentDiagAllIds))}')"
            class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${isCur ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}">รอบที่ ${roundNo}</button>`;
        }).join('')}
      </div>`
    : '';

  const wrongCount = diag.wrongQuestionIds.length;
  const guestPromptHtml = isGuest ? `
    <div class="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-indigo-50/70 to-amber-50 border-2 border-amber-300/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-start gap-3 min-w-0">
        <div class="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
          <i data-lucide="bookmark-check" class="w-5 h-5"></i>
        </div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-extrabold text-slate-900">บันทึกผลสอบและรายงานจุดอ่อนชุดนี้ไว้ดูพัฒนาการฟรี!</div>
          <div class="text-[11.5px] text-slate-600 mt-0.5 leading-relaxed">เข้าสู่ระบบด้วย Google หรือสมัครสมาชิกฟรี ระบบจะเก็บคะแนน ประวัติ และคิวซ่อมข้อผิดของรอบนี้เข้าบัญชีของคุณทันทีโดยไม่ต้องทำใหม่</div>
        </div>
      </div>
      <button type="button" onclick="promptGuestLoginToSaveFlagship()"
        class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-brand-600 hover:from-indigo-700 hover:to-brand-700 text-white text-xs font-extrabold shadow-sm cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap">
        <i data-lucide="log-in" class="w-4 h-4"></i>
        <span>เข้าสู่ระบบ / บันทึกสถิติ</span>
      </button>
    </div>
  ` : '';

  const host = ensureFlagshipModalHost('modal-flagship-diagnostic');
  host.innerHTML = `
    <div class="bg-slate-50 rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
      <div class="px-5 py-4 bg-white border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
        <div class="space-y-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-indigo-600 text-white">📊 รายงานวิเคราะห์เฉพาะชุด Flagship</span>
            <span class="text-[11px] text-slate-400 font-medium">${escapeHtml(attemptObj.createdAt || 'เพิ่งส่งคำตอบ')}</span>
          </div>
          <h3 class="text-sm sm:text-lg font-extrabold text-slate-900 truncate">${escapeHtml(attemptObj.batchName || `Flagship สพฐ. 2568 • ชุด ${manifest.size} ข้อ (เอก${majorKey})`)}</h3>
          ${attemptSwitcherHtml}
        </div>
        <button type="button" onclick="closeFlagshipDiagnosticModal()" class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>
      </div>

      <div class="p-4 sm:p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="p-3.5 rounded-2xl border ${diag.partA.passed ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'} space-y-1">
            <div class="flex items-center justify-between text-xs font-extrabold">
              <span class="text-slate-800">ภาค ก (เกณฑ์ ≥ 60%)</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white ${diag.partA.passed ? 'bg-emerald-600' : 'bg-rose-600'}">${diag.partA.passed ? 'ผ่านเกณฑ์' : 'ยังไม่ผ่าน'}</span>
            </div>
            <div class="text-2xl font-extrabold text-slate-900 tabular-nums">${diag.partA.correct} / ${diag.partA.total} <span class="text-sm font-bold ${diag.partA.passed ? 'text-emerald-700' : 'text-rose-700'}">(${diag.partA.pct.toFixed(1)}%)</span></div>
            <div class="text-[11px] text-slate-600">${diag.partA.passed ? `สูงกว่าเกณฑ์ +${diag.partA.correct - diag.partA.passTarget} ข้อ` : `ขาดอีก ${diag.partA.passTarget - diag.partA.correct} ข้อจะผ่าน (${diag.partA.passTarget}/${diag.partA.total})`}</div>
          </div>

          <div class="p-3.5 rounded-2xl border ${diag.partB.passed ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'} space-y-1">
            <div class="flex items-center justify-between text-xs font-extrabold">
              <span class="text-slate-800">ภาค ข (เกณฑ์ ≥ 60%)</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white ${diag.partB.passed ? 'bg-emerald-600' : 'bg-rose-600'}">${diag.partB.passed ? 'ผ่านเกณฑ์' : 'ยังไม่ผ่าน'}</span>
            </div>
            <div class="text-2xl font-extrabold text-slate-900 tabular-nums">${diag.partB.correct} / ${diag.partB.total} <span class="text-sm font-bold ${diag.partB.passed ? 'text-emerald-700' : 'text-rose-700'}">(${diag.partB.pct.toFixed(1)}%)</span></div>
            <div class="text-[11px] text-slate-600">${diag.partB.passed ? `สูงกว่าเกณฑ์ +${diag.partB.correct - diag.partB.passTarget} ข้อ` : `ขาดอีก ${diag.partB.passTarget - diag.partB.correct} ข้อจะผ่าน (${diag.partB.passTarget}/${diag.partB.total})`}</div>
          </div>

          <div class="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-1">
            <div class="flex items-center justify-between text-xs font-extrabold">
              <span class="text-slate-800">สรุปรวม &amp; เวลาที่ใช้</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${diag.overallPassed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${diag.overallPassed ? 'สอบผ่านทั้ง 2 ภาค' : 'ต้องผ่าน ≥60% ทั้ง 2 ภาค'}</span>
            </div>
            <div class="text-2xl font-extrabold text-slate-900 tabular-nums">${diag.totalCorrect} / ${diag.totalQuestions} <span class="text-sm font-bold text-indigo-600">(${diag.totalPct.toFixed(1)}%)</span></div>
            <div class="text-[11px] text-slate-600">${escapeHtml(timeText)}${avgSecPerQ > 0 ? ` (${avgSecPerQ} วิ/ข้อ)` : ''} • ${timeStatusHtml}</div>
          </div>
        </div>

        ${guestPromptHtml}

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <div class="flex items-center justify-between">
              <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">เรดาร์ความแม่นยำ (เฉพาะรอบนี้)</h4>
              <span class="text-[10.5px] text-slate-400">เส้นประ = 70% • เกณฑ์หลัก 60%</span>
            </div>
            <div class="max-w-[330px] mx-auto">${radarSvgHtml}</div>
          </div>

          <div class="lg:col-span-7 space-y-2.5">
            <div class="flex items-center justify-between px-1">
              <h4 class="text-xs sm:text-sm font-extrabold text-slate-900">จัดอันดับจุดอ่อน → จุดแข็ง (กดกางดูหมวดย่อยได้)</h4>
              <span class="text-[11px] text-slate-400">เรียงจาก % ต่ำสุดขึ้นก่อน</span>
            </div>
            <div class="space-y-2">${breakdownHtml}</div>
          </div>
        </div>
      </div>

      <div class="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="reviewFlagshipAttemptInExamRoom()"
            class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
            <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
            <span>ดูเฉลยละเอียดรายข้อ</span>
          </button>
          <button type="button" onclick="closeFlagshipDiagnosticModal(); startFlagshipExam('${manifest.id}', '${escapeHtml(majorKey)}', { forceRetake: true })"
            class="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>สอบชุดนี้อีกครั้ง</span>
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          ${isGuest ? `
            <button type="button" onclick="promptGuestLoginToSaveFlagship()"
              class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-brand-600 hover:from-indigo-700 hover:to-brand-700 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer inline-flex items-center gap-1.5">
              <i data-lucide="log-in" class="w-4 h-4"></i>
              <span>เข้าสู่ระบบเพื่อบันทึกผล</span>
            </button>` : ''}
          <button type="button" onclick="startFlagshipWrongRepairDrill()" ${wrongCount === 0 ? 'disabled' : ''}
            class="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs sm:text-sm font-extrabold shadow-xs cursor-pointer inline-flex items-center gap-1.5">
            <i data-lucide="wrench" class="w-4 h-4"></i>
            <span>${wrongCount > 0 ? `ซ่อมข้อที่ผิดเฉพาะชุดนี้ (${wrongCount} ข้อ)` : 'ตอบถูกครบทั้งหมด! 🎉'}</span>
          </button>
        </div>
      </div>
    </div>
  `;
  host.classList.remove('hidden');
  if (window.lucide) lucide.createIcons();
}

window.renderFlagshipHeroSlot = renderFlagshipHeroSlot;
window.toggleFlagshipHeroCollapse = toggleFlagshipHeroCollapse;
window.promptGuestLoginToSaveFlagship = promptGuestLoginToSaveFlagship;
window.getFlagshipHeroCardHtml = getFlagshipHeroCardHtml;
window.getFlagshipTimeLimitByBatchId = getFlagshipTimeLimitByBatchId;
window.openFlagshipExamModal = openFlagshipExamModal;
window.closeFlagshipExamModal = closeFlagshipExamModal;
window.selectFlagshipModalSize = selectFlagshipModalSize;
window.selectFlagshipModalMajor = selectFlagshipModalMajor;
window.startFlagshipExam = startFlagshipExam;
window.startFlagshipExamFromBatchId = startFlagshipExamFromBatchId;
window.openFlagshipAdminInspector = openFlagshipAdminInspector;
window.closeFlagshipAdminInspector = closeFlagshipAdminInspector;
window.filterFlagshipAdminInspector = filterFlagshipAdminInspector;
window.isFlagshipAttemptItem = isFlagshipAttemptItem;
window.saveLatestFlagshipSummaryCache = saveLatestFlagshipSummaryCache;
window.openLatestFlagshipDiagnosticReport = openLatestFlagshipDiagnosticReport;
window.openFlagshipDiagnosticFromHistory = openFlagshipDiagnosticFromHistory;
window.openFlagshipDiagnosticModal = openFlagshipDiagnosticModal;
window.closeFlagshipDiagnosticModal = closeFlagshipDiagnosticModal;
window.retakeFlagshipFromHistory = retakeFlagshipFromHistory;
window.startFlagshipWrongRepairDrill = startFlagshipWrongRepairDrill;
window.reviewFlagshipAttemptInExamRoom = reviewFlagshipAttemptInExamRoom;

  /* ------------------------------------------------------------
   * ระบบอัปโหลดไฟล์ & คิวงาน
   * ---------------------------------------------------------- */
  function setupCategoryDropdownListener() {
    const catSelect = document.getElementById('upload-category');
    const customBox = document.getElementById('upload-custom-category-box');
    const customInput = document.getElementById('upload-custom-category-input');
    const majorBox = document.getElementById('upload-major-box');
    if (!catSelect || !customBox) return;

    const syncBoxes = () => {
      if (catSelect.value === 'OTHER') {
        customBox.classList.remove('hidden');
        if (customInput) customInput.focus();
      } else {
        customBox.classList.add('hidden');
      }
      if (majorBox) {
        majorBox.classList.toggle('hidden', catSelect.value !== 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)');
      }
    };

    catSelect.addEventListener('change', syncBoxes);
    syncBoxes();
  }

  function setupDropzone() {
    const dropzone = document.getElementById('dropzone');
    if (!dropzone) return;
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt => {
      dropzone.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); });
    });
    dropzone.addEventListener('drop', e => {
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) addFilesToList(Array.from(e.dataTransfer.files));
    });
  }

  function handleFileSelect(e) {
    if (e.target.files && e.target.files.length > 0) {
      addFilesToList(Array.from(e.target.files));
      e.target.value = '';
    }
  }

  function addFilesToList(files) { selectedFiles = [...selectedFiles, ...files]; renderSelectedFiles(); }
  function clearSelectedFiles() { selectedFiles = []; renderSelectedFiles(); }
  function removeSelectedFile(idx) { selectedFiles.splice(idx, 1); renderSelectedFiles(); }

  function renderSelectedFiles() {
    const container = document.getElementById('selected-files-container');
    const list = document.getElementById('selected-files-list');
    if (selectedFiles.length === 0) { container.classList.add('hidden'); return; }
    container.classList.remove('hidden');
    document.getElementById('selected-files-count').textContent = `ไฟล์ที่เลือก (${selectedFiles.length} ไฟล์)`;
    list.innerHTML = selectedFiles.map((f, i) => {
      let tag = '<span class="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[10px] font-bold">IMG</span>';
      if (f.name.endsWith('.pdf')) tag = '<span class="px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-[10px] font-bold">PDF</span>';
      else if (f.name.endsWith('.txt')) tag = '<span class="px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold">TXT</span>';
      else if (f.name.endsWith('.md')) tag = '<span class="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded text-[10px] font-bold">MD</span>';
      return `
        <li class="py-2 flex justify-between items-center text-slate-700">
          <div class="flex items-center gap-2 truncate pr-2">
            ${tag}
            <span class="truncate">${escapeHtml(f.name)}</span>
          </div>
          <button onclick="removeSelectedFile(${i})" class="text-rose-500 hover:text-rose-700 text-xs font-semibold">ลบ</button>
        </li>`;
    }).join('');
  }

  // ยุบ/ขยายกล่องคำแนะนำรูปแบบการอัปโหลดไฟล์
  function toggleUploadGuide(forceState) {
    const content = document.getElementById('upload-guide-content');
    const textEl = document.getElementById('upload-guide-toggle-text');
    const chevron = document.getElementById('upload-guide-chevron');
    if (!content) return;

    const isCurrentlyHidden = content.classList.contains('hidden');
    const shouldHide = forceState !== undefined ? forceState : !isCurrentlyHidden;

    if (shouldHide) {
      content.classList.add('hidden');
      if (textEl) textEl.textContent = 'ดูคำแนะนำ';
      if (chevron) chevron.setAttribute('data-lucide', 'chevron-down');
      localStorage.setItem('quizsilo_upload_guide_collapsed', 'true');
    } else {
      content.classList.remove('hidden');
      if (textEl) textEl.textContent = 'ซ่อนคำแนะนำ';
      if (chevron) chevron.setAttribute('data-lucide', 'chevron-up');
      localStorage.removeItem('quizsilo_upload_guide_collapsed');
    }
    if (window.lucide) lucide.createIcons();
  }

  // [แก้ปัญหาข้อ 3] รวมไฟล์ทั้งหมดแปลงเป็น Base64 แล้วส่งรอบเดียว เพื่อให้รันใน 1 คิว
  async function compressImageFile(file, maxWidth = 1600, quality = 0.8) {
    const isImage = file.type?.startsWith('image/') || /\.(jpe?g|png|webp|bmp)$/i.test(file.name);
    if (!isImage || file.type === 'image/svg+xml') {
      return new Promise((resolve, reject) => {
        let mimeType = file.type;
        if (!mimeType) {
          if (file.name.endsWith('.txt')) mimeType = 'text/plain';
          else if (file.name.endsWith('.md')) mimeType = 'text/markdown';
          else if (file.name.endsWith('.pdf')) mimeType = 'application/pdf';
          else mimeType = 'application/octet-stream';
        }
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, mimeType: mimeType, base64: reader.result.split(',')[1] });
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
        img.onload = () => {
          try {
            let width = img.width;
            let height = img.height;
            if (width > maxWidth || height > maxWidth) {
              if (width > height) {
                height = Math.round((height * maxWidth) / width);
                width = maxWidth;
              } else {
                width = Math.round((width * maxWidth) / height);
                height = maxWidth;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            const base64 = dataUrl.split(',')[1];
            resolve({
              name: file.name.replace(/\.[^/.]+$/, '') + '.jpg',
              mimeType: 'image/jpeg',
              base64: base64
            });
          } catch (canvasErr) {
            reject(canvasErr);
          }
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function submitUploadQueue() {
    if (!currentUserProfile || currentUserProfile.isGuest) {
      Swal.fire({
        title: 'เข้าสู่ระบบด้วย Google เพื่อเริ่มสกัดข้อสอบ',
        html: `ฟีเจอร์แปลงข้อสอบด้วย AI อัตโนมัติ สงวนสิทธิ์สำหรับสมาชิก<br><br><b>เข้าสู่ระบบด้วย Google ฟรี 100% ภายใน 1 คลิก</b><br>เพื่อรับโควต้าแปลงข้อสอบทันที <b>2 ไฟล์ (100 ข้อ)</b> โดยไม่มีค่าใช้จ่าย`,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: '🌐 เข้าสู่ระบบด้วย Google (ฟรีทันที)',
        cancelButtonText: 'ไว้คราวหน้า',
        confirmButtonColor: '#4f46e5',
        cancelButtonColor: '#94a3b8',
        customClass: { popup: 'rounded-3xl' }
      }).then(res => {
        if (res.isConfirmed) handleGoogleLogin();
      });
      return;
    }

    if (selectedFiles.length === 0) {
      Swal.fire('กรุณาเลือกไฟล์', 'โปรดเลือกไฟล์อย่างน้อย 1 ไฟล์', 'warning');
      return;
    }

    // Check individual file size (4.2 MB limit for non-image files like PDF)
    for (const file of selectedFiles) {
      const isImg = file.type?.startsWith('image/') || /\.(jpe?g|png|webp|bmp)$/i.test(file.name);
      if (!isImg && file.size > 4.2 * 1024 * 1024) {
        Swal.fire('ขนาดไฟล์เกินกำหนด', `ไฟล์ "${file.name}" มีขนาด ${(file.size / (1024 * 1024)).toFixed(1)} MB ซึ่งเกินขีดจำกัด 4.2 MB กรุณาลดขนาดไฟล์หรือแบ่งหน้าก่อนอัปโหลด`, 'warning');
        return;
      }
    }

    // Quota Gate Check
    const tier = getUserTierInfo(currentUserProfile);
    if (!tier.isUnlimited) {
      const usage = getUserLifetimeUsage(currentUserProfile);
      const remFiles = Math.max(0, tier.maxFiles - usage.files);
      const remQuestions = Math.max(0, tier.maxQuestions - usage.questions);
      if (remFiles <= 0 || remQuestions <= 0) {
        Swal.fire('โควต้าอัปโหลดเต็มแล้ว', `คุณใช้โควต้าอัปโหลดสะสมครบแล้ว (${tier.maxFiles} ไฟล์ หรือ ${tier.maxQuestions} ข้อ)`, 'warning');
        return;
      }
      if (selectedFiles.length > remFiles) {
        Swal.fire('เลือกไฟล์เกินโควต้า', `คุณเหลือโควต้าอัปโหลดอีกเพียง ${remFiles} ไฟล์เท่านั้น (คุณเลือกมา ${selectedFiles.length} ไฟล์)`, 'warning');
        return;
      }
    }

    const btn = document.getElementById('btn-submit-upload');
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>กำลังเตรียมบีบอัดและส่งไฟล์...</span>`;
    lucide.createIcons();

    const customName = document.getElementById('custom-batch-name').value;
    const catSelect = document.getElementById('upload-category');
    const majorSelect = document.getElementById('upload-major-select');
    let category = catSelect ? catSelect.value : 'AUTO_AI';
    if (category === 'OTHER') {
      const customInput = document.getElementById('upload-custom-category-input');
      const customVal = customInput ? customInput.value.trim() : '';
      category = customVal ? customVal : 'อื่นๆ';
    }
    const selectedMajor = (category === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' && majorSelect)
      ? majorSelect.value.trim()
      : '';

    try {
      const base64FilesArray = [];
      for (const file of selectedFiles) {
        const compressed = await compressImageFile(file);
        base64FilesArray.push(compressed);
      }

      btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>กำลังส่งเข้าคิวประมวลผล...</span>`;
      lucide.createIcons();

      // แยก Order: เอกสาร (PDF/TXT/MD) 1 ไฟล์ = 1 Order, ส่วนรูปภาพทั้งหมดรวมเป็น 1 Order
      const isDocFile = (f) => {
        const mime = (f.mimeType || '').toLowerCase();
        const name = (f.name || '').toLowerCase();
        return mime === 'application/pdf' || mime.startsWith('text/') || /\.(pdf|txt|md)$/i.test(name);
      };
      const docFiles = base64FilesArray.filter(isDocFile);
      const imageFiles = base64FilesArray.filter(f => !isDocFile(f));

      const orders = [];
      const totalOrders = docFiles.length + (imageFiles.length > 0 ? 1 : 0);
      docFiles.forEach(df => {
        const base = (df.name || 'เอกสาร').replace(/\.[^/.]+$/, '');
        const orderName = customName.trim()
          ? (totalOrders > 1 ? `${customName.trim()} - ${base}` : customName.trim())
          : '';
        orders.push({ files: [df], batchName: orderName });
      });
      if (imageFiles.length > 0) {
        orders.push({ files: imageFiles, batchName: customName.trim() });
      }

      const visSelect = document.getElementById('upload-visibility');
      const isUploadAdmin = Boolean(currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin'));
      let selectedVisibility = visSelect ? visSelect.value : (isUploadAdmin ? 'public' : 'private');
      if (selectedVisibility === 'public' && !isUploadAdmin) selectedVisibility = 'private';

      let lastBatchId = null;
      for (const order of orders) {
        const uploadRes = await new Promise((resolve, reject) => {
          google.script.run
            .withSuccessHandler((res) => resolve(res))
            .withFailureHandler(err => reject(err))
            .enqueueUploadJob(order.files, order.batchName, category, currentUserProfile, selectedMajor, selectedVisibility);
        });
        if (uploadRes && uploadRes.batchId) {
          lastBatchId = uploadRes.batchId;
          markBatchSubmitted(uploadRes.batchId);
        }
      }

      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="send" class="w-4 h-4"></i><span>ส่งไฟล์เข้าคิวประมวลผล</span>`;
      const uploadCount = selectedFiles.length;
      clearSelectedFiles();
      document.getElementById('custom-batch-name').value = '';
      const customCatInput = document.getElementById('upload-custom-category-input'); if (customCatInput) customCatInput.value = '';
      if (majorSelect) majorSelect.value = '';
      loadQueueStatus(true);
      showToast('success', `✅ ส่งเข้าคิวสำเร็จ (${uploadCount} ไฟล์ • ${orders.length} คิวงาน)`);

    } catch (e) {
      btn.disabled = false;
      btn.innerHTML = `<i data-lucide="send" class="w-4 h-4"></i><span>ส่งไฟล์เข้าคิวประมวลผล</span>`;
      Swal.fire('เกิดข้อผิดพลาด', e.message, 'error');
    }
  }

  function loadQueueStatus(showSpinner = false) {
    const icon = document.getElementById('refresh-queue-icon');
    if (showSpinner && icon) icon.classList.add('animate-spin');

    google.script.run
      .withSuccessHandler(status => {
        document.getElementById('refresh-queue-icon')?.classList.remove('animate-spin');
        if (!status) return;

        document.getElementById('stat-pending-count').textContent = `${status.pending || 0} ชุด`;
        document.getElementById('stat-processing-count').textContent = `${status.processing || 0} ชุด`;

        const navBadge = document.getElementById('nav-queue-badge');
        const activeJobs = (status.pending || 0) + (status.processing || 0);
        if (activeJobs > 0) {
          navBadge.textContent = activeJobs;
          navBadge.classList.remove('hidden');
        } else {
          navBadge.classList.add('hidden');
        }

        renderQueueTable(status.items || []);

        // ---- ข้อ 2: แจ้งเตือนเมื่อสกัดเสร็จ (Toast เล็กๆ ไม่โผล่ตอนเปิดหน้าแรก) ----
        const completedItems = (status.items || []).filter(item => item.status === 'COMPLETED');
        completedItems.forEach(item => {
          if (!previousCompletedBatchIds.has(item.batchId)) {
            previousCompletedBatchIds.add(item.batchId);
            // แสดงเฉพาะงานที่ผู้ใช้ส่งในเซสชันนี้ และสกัดเสร็จระหว่างที่เปิดเว็บอยู่เท่านั้น
            if (!isInitialQueueLoad && mySubmittedBatchIds.has(item.batchId)) {
              const dName = item.batchName === '[รอ AI ตั้งชื่อ]' ? `ชุดรหัส #${item.shortBatchId}` : escapeHtml(item.batchName);
              const Toast = Swal.mixin({
                toast: true,
                position: 'top-end',
                showConfirmButton: false,
                showCloseButton: true,
                timer: 3000,
                timerProgressBar: false
              });
              Toast.fire({
                icon: 'success',
                html: `
                  <div class="text-left text-xs pr-2">
                    <div class="font-extrabold text-slate-800 text-sm flex items-center gap-1.5">
                      <span>สกัดข้อสอบสำเร็จ! 🎉</span>
                    </div>
                    <div class="text-slate-600 font-semibold mt-1 truncate max-w-[230px]">
                      ชุด "${dName}"
                    </div>
                    <div class="text-[11px] text-slate-400 mt-0.5">
                      ตรวจทานเฉลยได้ที่หน้าแดชบอร์ด
                    </div>
                    <div class="mt-2.5">
                      <button onclick="switchPage('dashboard'); Swal.close();" class="px-2.5 py-1 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-bold text-[11px] shadow-xs cursor-pointer transition-all inline-flex items-center gap-1">
                        <span>📊 ไปที่หน้าแดชบอร์ด</span>
                      </button>
                    </div>
                  </div>
                `
              });
            }
          }
        });
        if (isInitialQueueLoad) isInitialQueueLoad = false;

      })
      .withFailureHandler(() => { if (icon) icon.classList.remove('animate-spin'); })
      .getQueueStatus();
  }

  // อัปเดตตารางคิวประมวลผล (แสดง 5 งานล่าสุด)
  function renderQueueTable(items) {
    const tbody = document.getElementById('queue-table-body');
    if (!tbody) return;
    if (!items || items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="py-8 text-center text-slate-400">ยังไม่มีรายการคิวงาน</td></tr>`;
      return;
    }

    const recentItems = (items || []).slice(0, 10);
    tbody.innerHTML = recentItems.map(item => {
      let badge = item.status === 'COMPLETED' ? `<span class="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-full font-semibold text-xs">สำเร็จ</span>` :
                  item.status === 'PROCESSING' ? `<span class="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-300 rounded-full animate-pulse font-semibold text-xs">กำลังประมวลผล</span>` :
                  item.status === 'ERROR' ? `<span class="px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-300 rounded-full font-semibold text-xs">ล้มเหลว</span>` :
                  `<span class="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-300 rounded-full font-semibold text-xs">รอคิว</span>`;

      // แสดงชื่อชุด และมีรหัสชุดชัดเจน
      let dispName = escapeHtml(item.batchName);
      if (!dispName || dispName === '[รอ AI ตั้งชื่อ]') {
        dispName = `รหัสชุด #${item.shortBatchId}`;
      } else {
        dispName = `${dispName} <span class="text-xs text-brand-600 font-mono font-bold">(#${item.shortBatchId})</span>`;
      }
      let dispCat = (item.category === 'AUTO_AI' || !item.category) ? '<span class="text-slate-400 italic">คุณไม่ได้เลือก</span>' : escapeHtml(item.category);

      let uName = 'ผู้ใช้';
      let uAvatarHtml = '👤';
      if (item.uploader) {
        uName = item.uploader.name || 'ผู้ใช้';
        if (item.uploader.avatar && item.uploader.avatar.startsWith('http')) {
          uAvatarHtml = `<img src="${item.uploader.avatar}" class="w-full h-full rounded-full object-cover" alt="avatar">`;
        } else {
          uAvatarHtml = item.uploader.avatar || '👤';
        }
      }

      const rawErr = item.errorMessage;
      const safeErrText = !rawErr ? '-'
        : (typeof rawErr === 'string' ? rawErr
        : (rawErr.message && typeof rawErr.message === 'string' ? rawErr.message
        : (rawErr.error && typeof rawErr.error === 'string' ? rawErr.error
        : (() => { try { return JSON.stringify(rawErr); } catch(e) { return 'เกิดข้อผิดพลาด'; } })())));

      return `
        <tr class="hover:bg-slate-50 transition-colors">
          <td class="py-3 px-3 min-w-[165px] max-w-[240px]">
            <div class="font-bold text-slate-800 text-xs sm:text-sm [overflow-wrap:anywhere] leading-snug">${dispName}</div>
            <div class="text-[10px] text-slate-500 mt-0.5">เวลา: ${item.createdAt} • ประเภท: <span class="font-bold text-brand-600">${item.fileType || 'TXT'}</span></div>
          </td>
          <td class="py-3 px-3 text-slate-700 text-xs font-medium min-w-[90px] max-w-[130px] break-words">${dispCat}</td>
          <td class="py-3 px-3 text-center whitespace-nowrap">${badge}</td>
          <td class="py-3 px-3 text-center">
            <div class="flex items-center justify-center gap-1.5" title="${escapeHtml(uName)}">
              <div class="w-6 h-6 rounded-full overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center text-xs shrink-0">${uAvatarHtml}</div>
              <span class="text-xs text-slate-700 truncate max-w-[80px] font-medium hidden sm:inline">${escapeHtml(uName)}</span>
            </div>
          </td>
          <td class="py-3 px-3 text-slate-600 text-xs max-w-[170px] truncate" title="${escapeHtml(safeErrText)}">${escapeHtml(safeErrText)}</td>
        </tr>`;
    }).join('');

    if (window.lucide) lucide.createIcons();
  }

  /* ------------------------------------------------------------
   * ระบบห้องสอบ & สัญลักษณ์ Flag ⚠️
   * ---------------------------------------------------------- */
  function buildCurrentExamDraftPayload() {
    if (!currentExamBatch) return null;
    const isVirt = Boolean(
      currentExamBatch.isVirtual ||
      currentExamBatch.isFlagship ||
      String(currentExamBatch.batchId || '').startsWith('VIRTUAL-') ||
      String(currentExamBatch.batchId || '').startsWith('FLAGSHIP-')
    );
    const base = {
      batchName: currentExamBatch.batchName || 'ชุดข้อสอบ',
      batchCategory: currentExamBatch.batchCategory || 'ทั่วไป',
      totalQuestions: currentQuestions.length,
      answers: userAnswers,
      seconds: examSecondsElapsed,
      currentIndex: currentQuestionIndex,
      revealed: revealedQuestions,
      marked: Array.from(markedQuestions || []),
      shufflePlan: examShufflePlan
    };
    if (isVirt) {
      base.isVirtual = true;
      base.isFlagship = Boolean(currentExamBatch.isFlagship);
      base.flagshipId = currentExamBatch.flagshipId || null;
      base.majorKey = currentExamBatch.majorKey || null;
      base.timeLimitSeconds = Number(currentExamBatch.timeLimitSeconds || 0);
      base.sourceSummary = currentExamBatch.sourceSummary || '';
      base.questionIds = currentQuestions.map(q => q && q.id).filter(Boolean);
    }
    return base;
  }

  function restoreVirtualExamFromDraft(batchId, draft, questionsList) {
    const isFlagshipDraft = Boolean(draft.isFlagship || String(batchId || '').startsWith('FLAGSHIP-'));
    currentExamBatch = {
      batchId: batchId,
      batchName: draft.batchName || 'ชุดฝึกทำแบบกำหนดเอง',
      batchCategory: draft.batchCategory || 'รวมทุกวิชา',
      sourceSummary: draft.sourceSummary || '',
      totalQuestions: questionsList.length,
      isVirtual: true,
      isFlagship: isFlagshipDraft,
      flagshipId: draft.flagshipId || (isFlagshipDraft ? String(batchId).split('::')[0] : null),
      majorKey: draft.majorKey || (isFlagshipDraft ? (String(batchId).split('::')[1] || 'สังคมศึกษา') : null),
      timeLimitSeconds: Number(draft.timeLimitSeconds || (isFlagshipDraft ? (typeof getFlagshipTimeLimitByBatchId === 'function' ? getFlagshipTimeLimitByBatchId(batchId) : 2580) : 0)),
      savedState: ''
    };
    originalExamQuestions = cloneExamQuestionsList(questionsList);
    isShuffleQuestions = false;
    isShuffleChoices = false;
    examShufflePlan = null;
    currentQuestions = cloneExamQuestionsList(originalExamQuestions);
    userAnswers = draft.answers || {};
    revealedQuestions = isFlagshipDraft ? {} : (draft.revealed || {});
    examSecondsElapsed = Number(draft.seconds) || 0;
    currentQuestionIndex = Math.min(Math.max(0, Number(draft.currentIndex) || 0), currentQuestions.length - 1);
    markedQuestions = new Set(Array.isArray(draft.marked) ? draft.marked.map(Number).filter(n => !Number.isNaN(n)) : []);
    isExamSubmitted = false;
    isReviewMode = false;
    _flagshipOvertimeNotified = Boolean(isFlagshipDraft && currentExamBatch.timeLimitSeconds > 0 && examSecondsElapsed > currentExamBatch.timeLimitSeconds);
    isInstantRevealMode = isFlagshipDraft ? false : (localStorage.getItem('quizsilo_instant_reveal') === 'true');

    document.getElementById('exam-batch-title').textContent = currentExamBatch.batchName;
    document.getElementById('exam-sub-info').textContent = isFlagshipDraft
      ? `${currentExamBatch.batchCategory} • ${currentQuestions.length} ข้อ (สัดส่วนจริง สพฐ. 2568)`
      : `${currentExamBatch.batchCategory} • ${currentQuestions.length} ข้อ (ชุดสุ่มฝึกซ้อม)`;
    document.getElementById('exam-score-banner').classList.add('hidden');
    const reportBtn = document.getElementById('btn-open-flagship-report');
    if (reportBtn) reportBtn.classList.add('hidden');
    document.getElementById('btn-submit-exam').classList.remove('hidden');
    const pauseBtn = document.getElementById('btn-pause-exam');
    if (pauseBtn) pauseBtn.classList.remove('hidden');
    const pauseBtnMobile = document.getElementById('btn-pause-exam-mobile');
    if (pauseBtnMobile) pauseBtnMobile.classList.remove('hidden');

    startExamTimer();
    updateExamSidebar();
    renderCurrentQuestion();
    switchPage('exam');
    showToast('info', `โหลดชุดฝึกทำที่ค้างไว้แล้ว (${Object.keys(userAnswers).length}/${currentQuestions.length} ข้อ)`);
  }

  function startExam(batchId, isRetake = false) {
    if (typeof resetExamCrossCheckState === 'function') resetExamCrossCheckState();
    if (String(batchId || '').startsWith('FLAGSHIP-') && (isRetake || !getProfileDraft(batchId))) {
      if (typeof startFlagshipExamFromBatchId === 'function') {
        startFlagshipExamFromBatchId(batchId, isRetake);
        return;
      }
    }
    // รองรับการเปิดทำต่อสำหรับชุดจัดฝึกทำแบบสุ่มและ Flagship (Cloud + Local Draft โดยเก็บเฉพาะ questionIds)
    const localDraftCheck = !isRetake ? getProfileDraft(batchId) : null;
    const isVirtualId = Boolean((localDraftCheck && (localDraftCheck.isVirtual || localDraftCheck.isFlagship)) || String(batchId).startsWith('VIRTUAL-') || String(batchId).startsWith('FLAGSHIP-'));
    if (localDraftCheck && isVirtualId) {
      if (Array.isArray(localDraftCheck.questionIds) && localDraftCheck.questionIds.length > 0) {
        Swal.fire({ title: 'กำลังโหลดชุดฝึกทำที่ค้างไว้...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(questions => {
            Swal.close();
            if (!questions || questions.length === 0) {
              Swal.fire('ไม่พบข้อสอบเดิม', 'ข้อสอบในชุดนี้อาจถูกลบออกจากคลังแล้ว', 'warning');
              clearProfileDraft(batchId);
              if (typeof renderInProgressExams === 'function') renderInProgressExams();
              return;
            }
            restoreVirtualExamFromDraft(batchId, localDraftCheck, questions);
          })
          .withFailureHandler(err => {
            Swal.close();
            Swal.fire('โหลดข้อสอบไม่สำเร็จ', err?.message || String(err), 'error');
          })
          .getQuestionsByIds(localDraftCheck.questionIds);
        return;
      }
      if (Array.isArray(localDraftCheck.questions) && localDraftCheck.questions.length > 0) {
        restoreVirtualExamFromDraft(batchId, localDraftCheck, localDraftCheck.questions);
        return;
      }
    }

    const batch = (typeof findAnyBatchById === 'function')
      ? findAnyBatchById(batchId)
      : allBatches.find(b => b.batchId === batchId);
    if (batch && (batch.autoHidden || Number(batch.flagCount) > 10)) {
      Swal.fire({
        icon: 'warning',
        title: 'ชุดข้อสอบนี้ถูกระงับชั่วคราว ⚠️',
        html: `ชุดข้อสอบ <b>"${escapeHtml(batch.batchName)}"</b> มีรายงานข้อผิดพลาดสะสมเกิน 10 ครั้ง<br><br><span class="text-xs text-slate-600">ระบบจึงระงับการเข้าสอบชั่วคราวเพื่อรักษามาตรฐานคุณภาพ กรุณาเข้าสู่โหมด Review & Edit เพื่อตรวจสอบและแก้ไขเฉลยให้ครบ 100% จึงจะสามารถปลดระงับได้ครับ</span>`,
        confirmButtonColor: '#e11d48',
        confirmButtonText: '✏️ เข้าสู่หน้าแก้ไขข้อสอบ',
        showCancelButton: true,
        cancelButtonText: 'ปิด',
        customClass: { popup: 'rounded-3xl' }
      }).then(res => {
        if (res.isConfirmed) {
          openReviewMode(batchId);
        }
      });
      return;
    }

    currentExamBatch = batch ? Object.assign({}, batch) : { batchId: batchId, batchName: 'ชุดข้อสอบ', batchCategory: 'ทั่วไป', savedState: '' };
    if (isRetake) {
      clearProfileDraft(batchId);
    }

    const hasExistingDraft = !isRetake && typeof getProfileDraft === 'function' && Boolean(getProfileDraft(batchId));
    const isViewingSubmittedResult = Boolean(!isRetake && batch && batch.savedState === 'SUBMITTED');
    if (typeof checkExamAccessBeforeStart === 'function' && !checkExamAccessBeforeStart({
      questionCount: batch?.totalQuestions || 0,
      isResume: hasExistingDraft || isViewingSubmittedResult
    })) {
      return;
    }

    Swal.fire({ title: 'กำลังโหลดข้อสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    google.script.run
      .withSuccessHandler(questions => {
        Swal.close();
        if (!questions || questions.length === 0) {
          Swal.fire('ไม่พบข้อสอบ', 'ชุดข้อสอบนี้ยังไม่มีโจทย์', 'info');
          return;
        }
        originalExamQuestions = cloneExamQuestionsList(questions);
        isShuffleQuestions = false;
        isShuffleChoices = false;
        examShufflePlan = null;
        currentQuestions = cloneExamQuestionsList(originalExamQuestions);
        currentQuestionIndex = 0;
        userAnswers = {};
        revealedQuestions = {};
        markedQuestions = new Set();
        isExamSubmitted = false;
        isReviewMode = false;
        examSecondsElapsed = 0;
        _flagshipOvertimeNotified = false;
        isInstantRevealMode = localStorage.getItem('quizsilo_instant_reveal') === 'true';
        const reportBtn = document.getElementById('btn-open-flagship-report');
        if (reportBtn) reportBtn.classList.add('hidden');

        // ตรวจสอบ In-Progress Draft เฉพาะของ Profile ตนเอง
        const draft = !isRetake ? getProfileDraft(batchId) : null;
        if (draft && draft.answers && Object.keys(draft.answers).length > 0) {
          if (draft.shufflePlan) {
            isShuffleQuestions = Boolean(draft.shufflePlan.shuffleQ);
            isShuffleChoices = Boolean(draft.shufflePlan.shuffleC);
            examShufflePlan = draft.shufflePlan;
            currentQuestions = applyShufflePlanToQuestions(originalExamQuestions, examShufflePlan);
          }
          userAnswers = draft.answers || {};
          examSecondsElapsed = draft.seconds || 0;
          currentQuestionIndex = Math.min(draft.currentIndex || 0, Math.max(0, currentQuestions.length - 1));
          revealedQuestions = draft.revealed || {};
          if (Array.isArray(draft.marked)) {
            markedQuestions = new Set(draft.marked.map(Number).filter(n => !Number.isNaN(n)));
          }
          showToast('info', `โหลดข้อสอบที่คุณทำค้างไว้แล้ว (${Object.keys(userAnswers).length}/${currentQuestions.length} ข้อ)`);
        }

        let dispName = currentExamBatch.batchName === '[รอ AI ตั้งชื่อ]' ? `ชุดรหัส #${currentExamBatch.batchId.slice(-4)}` : currentExamBatch.batchName;
        document.getElementById('exam-batch-title').textContent = dispName;
        
        const cleanCategory = currentExamBatch.batchCategory ? currentExamBatch.batchCategory.split('|')[0].trim() : 'ทั่วไป';
        document.getElementById('exam-sub-info').textContent = `${cleanCategory} • ${currentQuestions.length} ข้อ`;
        
        const pauseBtn = document.getElementById('btn-pause-exam');
        const pauseBtnMobile = document.getElementById('btn-pause-exam-mobile');
        if (isExamSubmitted) {
          document.getElementById('exam-score-banner').classList.remove('hidden');
          const footer = document.getElementById('exam-sidebar-footer');
          if (footer) footer.classList.remove('hidden');
          document.getElementById('btn-submit-exam').classList.add('hidden');
          if (pauseBtn) pauseBtn.classList.add('hidden');
          if (pauseBtnMobile) pauseBtnMobile.classList.add('hidden');
          
          const total = currentQuestions.length;
          const correct = currentExamBatch.correctCount || 0;
          const pct = parseScorePercentage(currentExamBatch.scorePercent, correct, currentExamBatch.wrongCount) || 0;
          const attemptInfo = splitAttemptRecord(currentExamBatch.lastAttemptDate);
          
          document.getElementById('exam-score-text').textContent = `${correct} / ${total} (${pct.toFixed(1)}%)`;
          if (attemptInfo.durationStr) {
            document.getElementById('exam-time-spent-text').textContent = `ใช้เวลา ${attemptInfo.durationStr} นาที`;
          } else {
            document.getElementById('exam-time-spent-text').textContent = `ทำเมื่อ ${formatThaiDateTime(attemptInfo.dateStr)}`;
          }
        } else {
          document.getElementById('exam-score-banner').classList.add('hidden');
          document.getElementById('btn-submit-exam').classList.remove('hidden');
          setExamGridMobileOpen(false);
          if (pauseBtn) pauseBtn.classList.remove('hidden');
          if (pauseBtnMobile) pauseBtnMobile.classList.remove('hidden');
          startExamTimer();
        }

        updateExamSidebar();
        renderCurrentQuestion();
        switchPage('exam');
      })
      .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
      .getQuestionsByBatch(batchId);
  }

  let _flagshipOvertimeNotified = false;

  function getFormattedElapsedTime() {
    return `${String(Math.floor(examSecondsElapsed / 60)).padStart(2, '0')}:${String(examSecondsElapsed % 60).padStart(2, '0')}`;
  }

  function formatCountdownHMS(totalSecs) {
    const abs = Math.max(0, Math.floor(Math.abs(totalSecs)));
    const hrs = Math.floor(abs / 3600);
    const mins = Math.floor((abs % 3600) / 60);
    const secs = abs % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function updateExamTimerDisplayUI() {
    const displayEl = document.getElementById('exam-timer-display');
    const labelEl = document.getElementById('exam-timer-label');
    if (!displayEl) return;

    const limitSecs = Number(currentExamBatch?.timeLimitSeconds || 0);
    const isCountdown = Boolean(currentExamBatch && currentExamBatch.isFlagship && limitSecs > 0 && !isExamSubmitted);

    if (isCountdown) {
      if (labelEl) labelEl.textContent = 'เวลาคงเหลือ';
      const remaining = limitSecs - examSecondsElapsed;
      if (remaining >= 0) {
        displayEl.textContent = formatCountdownHMS(remaining);
        displayEl.className = remaining <= 600
          ? 'font-bold text-xs sm:text-sm text-amber-600 dark:text-amber-400 font-mono tracking-wide animate-pulse'
          : 'font-bold text-xs sm:text-sm text-brand-700 dark:text-brand-400 font-mono tracking-wide';
      } else {
        displayEl.textContent = `+${formatCountdownHMS(-remaining)} เกินเวลา`;
        displayEl.className = 'font-bold text-xs sm:text-sm text-rose-600 dark:text-rose-400 font-mono tracking-wide';
        if (!_flagshipOvertimeNotified) {
          _flagshipOvertimeNotified = true;
          showToast('warning', `⏰ ครบเวลามาตรฐาน ${Math.round(limitSecs / 60)} นาทีแล้ว สามารถทำต่อจนจบได้ ระบบจะบันทึกเวลาจริงไว้ในผลวิเคราะห์`, 5500);
        }
      }
    } else {
      if (labelEl) labelEl.textContent = 'เวลาที่ใช้';
      displayEl.textContent = getFormattedElapsedTime();
      displayEl.className = 'font-bold text-xs sm:text-sm text-brand-700 dark:text-brand-400 font-mono tracking-wide';
    }
  }

  function startExamTimer() {
    stopExamTimer();
    updateExamTimerDisplayUI();
    examTimerInterval = setInterval(() => {
      if (isExamSubmitted) return;
      examSecondsElapsed++;
      updateExamTimerDisplayUI();
    }, 1000);
  }

  function stopExamTimer() { if (examTimerInterval) { clearInterval(examTimerInterval); examTimerInterval = null; } }

  function goToMasteryAfterExam() {
    guardExitWithPendingQuickEdits(() => {
      closeExamQuickEditDrawer();
      stopExamTimer();
      switchPage('dashboard');
      if (typeof switchDashboardSubTab === 'function') {
        switchDashboardSubTab('mastery');
      }
    });
  }

  // [แก้ข้อ 7] แยกฟังก์ชันพักสอบ
  function pauseExam() {
    if (isExamSubmitted || isReviewMode) {
      goToMasteryAfterExam();
      return;
    }
    guardExitWithPendingQuickEdits(() => {
      closeExamQuickEditDrawer();
      if (currentExamBatch) {
        const draftPayload = buildCurrentExamDraftPayload();
        if (draftPayload) {
          saveProfileDraft(currentExamBatch.batchId, draftPayload, true);
        }
      }
      stopExamTimer();
      showToast('info', '⏸️ พักการทำข้อสอบและซิงค์ขึ้นเซิร์ฟเวอร์แล้ว ทำต่อได้จากหน้าแดชบอร์ดครับ');
      switchPage('dashboard');
      if (typeof renderInProgressExams === 'function') renderInProgressExams();
      if (currentExamBatch && !currentExamBatch.isVirtual) {
        loadBatches(false);
      }
    });
  }

  // [แก้ข้อ 7] แยกฟังก์ชันออกและล้างข้อมูล
  function exitAndClearExam() {
    if (isExamSubmitted || isReviewMode) {
      goToMasteryAfterExam();
      return;
    }
    Swal.fire({
      title: 'ยืนยันออกจากห้องสอบ?',
      text: 'ข้อมูลการทำข้อสอบรอบนี้จะไม่ถูกบันทึก คุณจะต้องเริ่มทำใหม่ในครั้งหน้า',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'ออกและล้างข้อมูล',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) {
        guardExitWithPendingQuickEdits(() => {
          if (typeof resetExamCrossCheckState === 'function') resetExamCrossCheckState();
          closeExamQuickEditDrawer();
          stopExamTimer();
          if (currentExamBatch && currentExamBatch.batchId) {
            clearProfileDraft(currentExamBatch.batchId);
          }
          userAnswers = {};
          revealedQuestions = {};
          markedQuestions = new Set();
          currentQuestions = [];
          examSecondsElapsed = 0;
          currentExamBatch = null;
          switchPage('library');
          loadBatches(true);
        });
      }
    });
  }

  function handleGuestSaveAttemptAndRegister() {
    if (window.lastCompletedExamAttempt) {
      try {
        localStorage.setItem('quizsilo_pending_attempt_sync', JSON.stringify(window.lastCompletedExamAttempt));
      } catch (e) {}
    }
    openAuthModal('signup');
  }

  function exitExamWithoutSave() {
    if (typeof resetExamCrossCheckState === 'function') resetExamCrossCheckState();
    stopExamTimer();
    switchPage('library');
  }

  // ฟังก์ชันรีวิวชุดข้อสอบ (1-5 ดาว) และออกจากห้องสอบ
  function openRatingModalAndExit() {
    if (!currentExamBatch || !currentExamBatch.batchId || currentExamBatch.isVirtual) {
      goToMasteryAfterExam();
      return;
    }

    const batchName = currentExamBatch.batchName || 'ชุดข้อสอบ';
    let selectedRating = 5; // default 5 stars

    const starDesc = {
      1: '1 ดาว - ควรปรับปรุง ⚠️',
      2: '2 ดาว - พอใช้ได้ 😐',
      3: '3 ดาว - ปานกลาง เหมาะแก่การฝึกซ้อม 👍',
      4: '4 ดาว - ข้อสอบดีมาก เฉลยเข้าใจง่าย ⭐',
      5: '5 ดาว - ยอดเยี่ยมมาก แนะนำให้ทุกคนทำ! 🌟'
    };

    Swal.fire({
      title: 'ให้คะแนนชุดข้อสอบนี้',
      html: `
        <div class="text-xs text-slate-500 mb-2 font-medium truncate max-w-xs mx-auto">"${escapeHtml(batchName)}"</div>
        <div class="text-xs text-slate-600 mb-3">คุณพึงพอใจกับคุณภาพและความถูกต้องของชุดข้อสอบนี้กี่ดาวครับ?</div>
        <div id="swal-star-picker" class="flex justify-center items-center gap-2.5 my-3 text-3xl select-none">
          <span class="swal-star cursor-pointer transition-transform hover:scale-125 text-amber-400" data-val="1">★</span>
          <span class="swal-star cursor-pointer transition-transform hover:scale-125 text-amber-400" data-val="2">★</span>
          <span class="swal-star cursor-pointer transition-transform hover:scale-125 text-amber-400" data-val="3">★</span>
          <span class="swal-star cursor-pointer transition-transform hover:scale-125 text-amber-400" data-val="4">★</span>
          <span class="swal-star cursor-pointer transition-transform hover:scale-125 text-amber-400" data-val="5">★</span>
        </div>
        <div id="swal-star-desc" class="text-xs font-bold text-amber-600 min-h-[20px] transition-all">5 ดาว - ยอดเยี่ยมมาก แนะนำให้ทุกคนทำ! 🌟</div>
      `,
      showCancelButton: true,
      confirmButtonText: '⭐ ส่งรีวิวและออก',
      cancelButtonText: 'ข้ามและออก',
      confirmButtonColor: '#f59e0b',
      cancelButtonColor: '#94a3b8',
      customClass: { popup: 'rounded-3xl' },
      didOpen: () => {
        const stars = document.querySelectorAll('#swal-star-picker .swal-star');
        const descEl = document.getElementById('swal-star-desc');
        
        function updateStarUI(val) {
          stars.forEach(s => {
            const sVal = parseInt(s.getAttribute('data-val'), 10);
            if (sVal <= val) {
              s.classList.remove('text-slate-300');
              s.classList.add('text-amber-400');
            } else {
              s.classList.remove('text-amber-400');
              s.classList.add('text-slate-300');
            }
          });
          if (descEl) descEl.textContent = starDesc[val] || '';
        }

        stars.forEach(s => {
          s.addEventListener('click', () => {
            selectedRating = parseInt(s.getAttribute('data-val'), 10) || 5;
            updateStarUI(selectedRating);
          });
          s.addEventListener('mouseenter', () => {
            const hVal = parseInt(s.getAttribute('data-val'), 10) || 5;
            updateStarUI(hVal);
          });
        });

        const picker = document.getElementById('swal-star-picker');
        if (picker) {
          picker.addEventListener('mouseleave', () => {
            updateStarUI(selectedRating);
          });
        }
      }
    }).then(res => {
      stopExamTimer();
      if (isExamSubmitted && currentExamBatch && currentExamBatch.batchId && !currentExamBatch.isVirtual) {
        clearProfileDraft(currentExamBatch.batchId);
      }
      if (res.isConfirmed) {
        google.script.run
          .withSuccessHandler(() => {
            showToast('success', 'ขอบคุณสำหรับคะแนนรีวิว ' + selectedRating + ' ดาวครับ ⭐');
            loadBatches(false);
          })
          .withFailureHandler(() => {})
          .submitBatchRating(currentExamBatch.batchId, selectedRating, currentUserProfile);
      }
      goToMasteryAfterExam();
    });
  }

  function buildExamGridButtonHtml(q, idx, isBatchVerified) {
    const isCurrent = (idx === currentQuestionIndex);
    const isAnswered = (userAnswers[idx] !== undefined);
    const flagMeta = getSourceFlagMeta(q.sourceType);
    const isFlagged = !isBatchVerified && flagMeta.isFlag;
    const isMarked = markedQuestions && markedQuestions.has(idx);

    const isRevealed = !!revealedQuestions[idx];
    let cls = 'h-9 sm:h-10 rounded-xl font-bold text-xs flex items-center justify-center transition-all relative cursor-pointer ';
    if (isExamSubmitted || isRevealed) {
      if (userAnswers[idx] === q.answer) {
        cls += isCurrent ? 'bg-emerald-600 text-white ring-2 ring-emerald-400 ring-offset-1 dark:ring-offset-slate-900' : 'bg-emerald-500 text-white';
      } else {
        cls += isCurrent ? 'bg-rose-600 text-white ring-2 ring-rose-400 ring-offset-1 dark:ring-offset-slate-900' : 'bg-rose-500 text-white';
      }
    } else {
      cls += isCurrent
        ? 'bg-white dark:bg-slate-800 text-brand-700 dark:text-brand-300 border-2 border-brand-600 dark:border-brand-500 shadow-sm'
        : isAnswered
          ? 'bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 dark:border dark:border-brand-800/60'
          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700';
    }

    const ccKey = q.id || `idx:${idx}`;
    const ccRes = window._examCrossCheckResults && window._examCrossCheckResults[ccKey];
    const isCcFlagged = ccRes && ccRes.status === 'flagged';
    const isCcVerified = ccRes && ccRes.status === 'verified';

    const markBadge = isMarked
      ? `<span class="w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-white dark:border-slate-900 absolute -top-0.5 -right-0.5 shadow-2xs" title="ทำเครื่องหมายทบทวน"></span>`
      : '';
    const flagBadge = isCcFlagged
      ? `<span class="w-4 h-4 rounded-full bg-amber-500 text-white border border-white dark:border-slate-900 absolute -bottom-1 -right-1 flex items-center justify-center shadow-xs" title="Cross-Check พบความขัดแย้ง — เปิดแก้ไขด่วนเพื่อตรวจสอบ"><svg class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/></svg></span>`
      : (isFlagged
        ? `<span class="w-4 h-4 rounded-full bg-amber-400 text-amber-950 border border-white dark:border-slate-900 absolute -bottom-1 -right-1 flex items-center justify-center shadow-xs" title="AI ไม่แน่ใจ/แนะนำต่าง"><svg class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/></svg></span>`
        : (isCcVerified
          ? `<span class="w-4 h-4 rounded-full bg-emerald-600 text-white border border-white dark:border-slate-900 absolute -bottom-1 -right-1 flex items-center justify-center shadow-xs" title="Cross-Check ผ่าน 2/2 โมเดล (ยืนยัน 2 ชั้น)"><svg class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg></span>`
          : ''));
    const seqNo = idx + 1;
    const origNo = q.qNo || q.no;
    const btnTitle = (origNo && Number(origNo) !== seqNo) ? `ข้อ ${seqNo} (เลขเดิมในไฟล์ #${origNo})` : `ข้อ ${seqNo}`;

    return `<button onclick="jumpToQuestion(${idx})" title="${btnTitle}" class="${cls}">${seqNo}${markBadge}${flagBadge}</button>`;
  }

  function updateExamSidebar() {
    const total = currentQuestions.length;
    const answered = Object.keys(userAnswers).length;
    document.getElementById('exam-answered-ratio').textContent = `${answered} / ${total}`;
    const mobileRatioEl = document.getElementById('exam-answered-ratio-mobile');
    if (mobileRatioEl) mobileRatioEl.textContent = `${answered}/${total}`;
    document.getElementById('exam-answered-bar').style.width = `${total > 0 ? (answered / total) * 100 : 0}%`;

    const isBatchVerified = currentExamBatch && (function() {
      if (!currentExamBatch.verifiedSummary) return false;
      const p = String(currentExamBatch.verifiedSummary).split('/');
      return p.length === 2 && parseInt(p[0]) === parseInt(p[1]) && parseInt(p[0]) > 0;
    })();

    const gridEl = document.getElementById('exam-number-grid');
    if (!gridEl) return;

    const useSectioned = Boolean(currentExamBatch && currentExamBatch.isFlagship && total > 0);
    if (useSectioned) {
      gridEl.className = 'space-y-3';
      const sections = [];
      let curSec = null;
      currentQuestions.forEach((q, idx) => {
        const cat = (q.category || 'ทั่วไป').trim();
        const isPartA = ['ความสามารถในการคิดวิเคราะห์', 'ทักษะภาษาอังกฤษ', 'ความรู้และลักษณะการเป็นข้าราชการที่ดี'].includes(cat);
        const partLabel = isPartA ? 'ภาค ก • ความรู้ความสามารถทั่วไป' : 'ภาค ข • มาตรฐานความรู้วิชาชีพ';
        if (!curSec || curSec.cat !== cat || curSec.partLabel !== partLabel) {
          curSec = { cat, partLabel, items: [] };
          sections.push(curSec);
        }
        curSec.items.push({ q, idx });
      });

      const SHORT_CAT_NAMES = {
        'ความสามารถในการคิดวิเคราะห์': 'คิดวิเคราะห์',
        'ทักษะภาษาอังกฤษ': 'ภาษาอังกฤษ',
        'ความรู้และลักษณะการเป็นข้าราชการที่ดี': 'ข้าราชการที่ดี',
        'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)': currentExamBatch?.majorKey ? `วิชาเอก (${currentExamBatch.majorKey})` : 'วิชาเอก',
        'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน': 'การสอน',
        'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา': 'กฎหมายการศึกษาฯ'
      };

      let lastPart = '';
      gridEl.innerHTML = sections.map(sec => {
        const partBanner = sec.partLabel !== lastPart
          ? `<div class="text-[10.5px] font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase ${lastPart ? 'pt-2.5 border-t border-slate-200/80 dark:border-slate-800' : ''}">${sec.partLabel}</div>`
          : '';
        lastPart = sec.partLabel;
        const startNo = sec.items[0].idx + 1;
        const endNo = sec.items[sec.items.length - 1].idx + 1;
        const doneInSec = sec.items.filter(it => userAnswers[it.idx] !== undefined).length;
        const dotColor = typeof getQuizSiloCatColorHex === 'function' ? getQuizSiloCatColorHex(sec.cat) : '#4f46e5';
        const shortName = SHORT_CAT_NAMES[sec.cat] || sec.cat;
        const btns = sec.items.map(it => buildExamGridButtonHtml(it.q, it.idx, isBatchVerified)).join('');
        return `
          ${partBanner}
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <span class="font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-w-0 truncate">
                <span class="w-2 h-2 rounded-full shrink-0" style="background:${dotColor}"></span>
                <span class="truncate">${escapeHtml(shortName)} • ข้อ ${startNo}–${endNo}</span>
              </span>
              <span class="text-[10.5px] font-bold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">${doneInSec}/${sec.items.length}</span>
            </div>
            <div class="grid grid-cols-5 gap-1.5">${btns}</div>
          </div>
        `;
      }).join('');
    } else {
      gridEl.className = 'grid grid-cols-5 gap-2';
      gridEl.innerHTML = currentQuestions.map((q, idx) => buildExamGridButtonHtml(q, idx, isBatchVerified)).join('');
    }
  }

  function applyExamDarkMode(isDark) {
    isExamDarkMode = !!isDark;
    localStorage.setItem('quizsilo_exam_dark_mode', isExamDarkMode ? 'true' : 'false');
    const examPage = document.getElementById('page-exam');
    const darkIcon = document.getElementById('exam-dark-icon');
    const darkLabel = document.getElementById('exam-dark-label');
    const darkBtn = document.getElementById('btn-exam-dark-toggle');

    if (examPage) {
      if (isExamDarkMode) {
        examPage.classList.add('dark');
        document.documentElement.classList.add('dark');
      } else {
        examPage.classList.remove('dark');
        document.documentElement.classList.remove('dark');
      }
    }
    if (darkIcon) {
      darkIcon.setAttribute('data-lucide', isExamDarkMode ? 'sun' : 'moon');
      if (isExamDarkMode) {
        darkIcon.classList.remove('text-indigo-500');
        darkIcon.classList.add('text-amber-400');
      } else {
        darkIcon.classList.remove('text-amber-400');
        darkIcon.classList.add('text-indigo-500');
      }
    }
    if (darkLabel) {
      darkLabel.textContent = isExamDarkMode ? 'โหมดสว่าง' : 'โหมดมืด';
    }
    if (darkBtn) {
      darkBtn.title = isExamDarkMode ? 'สลับกลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด (สบายตาตอนกลางคืน)';
    }
    if (window.lucide) lucide.createIcons();
  }

  function toggleExamDarkMode() {
    applyExamDarkMode(!isExamDarkMode);
    updateExamSidebar();
    renderCurrentQuestion();
  }

  function handleInstantRevealToggle(checked) {
    isInstantRevealMode = checked;
    localStorage.setItem('quizsilo_instant_reveal', checked ? 'true' : 'false');
    if (checked && userAnswers[currentQuestionIndex] && !revealedQuestions[currentQuestionIndex]) {
      revealedQuestions[currentQuestionIndex] = true;
      updateExamSidebar();
    }
    renderCurrentQuestion();
  }

  function handleAutoNextToggle(checked) {
    isAutoNextMode = checked;
    localStorage.setItem('quizsilo_auto_next', checked ? 'true' : 'false');
    if (!checked && autoNextTimer) {
      clearTimeout(autoNextTimer);
      autoNextTimer = null;
    }
  }

  function syncExamTogglesUI() {
    const isFlagshipActive = Boolean(currentExamBatch && currentExamBatch.isFlagship && !isExamSubmitted && !isReviewMode);
    if (isFlagshipActive) {
      isInstantRevealMode = false;
    }
    const tReveal = document.getElementById('toggle-instant-reveal');
    const wrapReveal = document.getElementById('wrap-toggle-instant-reveal');
    if (wrapReveal) wrapReveal.classList.toggle('hidden', isFlagshipActive);
    const tNext = document.getElementById('toggle-auto-next');
    if (tReveal && tReveal.checked !== isInstantRevealMode) tReveal.checked = isInstantRevealMode;
    if (tNext && tNext.checked !== isAutoNextMode) tNext.checked = isAutoNextMode;

    const markBtn = document.getElementById('btn-exam-mark-q');
    if (markBtn) {
      const isMarked = Boolean(markedQuestions && markedQuestions.has(currentQuestionIndex));
      markBtn.className = isMarked
        ? 'min-h-[32px] sm:min-h-[36px] px-2 sm:px-2.5 py-1 bg-amber-100 dark:bg-amber-950/60 rounded-xl text-[11px] sm:text-xs font-extrabold text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 transition-colors inline-flex items-center gap-1 cursor-pointer select-none shrink-0'
        : 'min-h-[32px] sm:min-h-[36px] px-2 sm:px-2.5 py-1 bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-amber-950/40 rounded-xl text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 transition-colors inline-flex items-center gap-1 cursor-pointer select-none shrink-0';
    }

    applyExamDarkMode(isExamDarkMode);
    syncExamShuffleButtonsUI();
    updateExamTimerDisplayUI();
  }

  let originalExamQuestions = [];
  let isShuffleQuestions = false;
  let isShuffleChoices = false;
  let examShufflePlan = null;

  function cloneExamQuestionsList(list) {
    return (Array.isArray(list) ? list : []).map(q => ({
      ...q,
      choices: Array.isArray(q.choices) ? q.choices.map(c => ({ ...c })) : []
    }));
  }

  function fisherYatesShuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function isChoiceOrderDependent(text) {
    return /ถูกทุกข้อ|ผิดทุกข้อ|ไม่มีข้อ.*ถูก|ไม่มีคำตอบ|ถูกทั้ง|ผิดทั้ง|ทั้ง\s*[กขคง]|ข้อ\s*[กขคง]\s*และ/i.test(String(text || ''));
  }

  function buildExamShufflePlan(origList, shuffleQ, shuffleC) {
    const n = origList.length;
    const baseIndices = Array.from({ length: n }, (_, i) => i);
    const qOrder = shuffleQ ? fisherYatesShuffle(baseIndices) : baseIndices;
    const cOrders = {};

    if (shuffleC) {
      origList.forEach((q, origIdx) => {
        const ch = Array.isArray(q.choices) ? q.choices : [];
        if (ch.length <= 1) return;
        const hasDependent = ch.some(c => isChoiceOrderDependent(c.text));
        if (hasDependent) return; // Smart Lock: skip shuffling choices that reference other choices
        const perm = fisherYatesShuffle(ch.map(c => c.key));
        cOrders[origIdx] = perm;
      });
    }

    return { shuffleQ: Boolean(shuffleQ), shuffleC: Boolean(shuffleC), qOrder, cOrders };
  }

  function applyShufflePlanToQuestions(origList, plan) {
    if (!Array.isArray(origList) || origList.length === 0) return [];
    if (!plan || (!plan.shuffleQ && !plan.shuffleC)) return cloneExamQuestionsList(origList);

    const qOrder = Array.isArray(plan.qOrder) && plan.qOrder.length === origList.length
      ? plan.qOrder
      : Array.from({ length: origList.length }, (_, i) => i);
    const cOrders = plan.cOrders || {};

    return qOrder.map((origIdx) => {
      const srcQ = origList[origIdx];
      if (!srcQ) return null;
      const cloned = {
        ...srcQ,
        choices: Array.isArray(srcQ.choices) ? srcQ.choices.map(c => ({ ...c })) : []
      };
      const perm = cOrders[origIdx];
      if (plan.shuffleC && Array.isArray(perm) && perm.length === cloned.choices.length) {
        const originalKeys = cloned.choices.map(c => c.key);
        const byOldKey = new Map(cloned.choices.map(c => [c.key, c]));
        let newAnswer = cloned.answer;
        const newChoices = perm.map((oldKey, pos) => {
          const origChoice = byOldKey.get(oldKey);
          const newKey = originalKeys[pos];
          if (oldKey === cloned.answer) newAnswer = newKey;
          return { key: newKey, text: origChoice ? origChoice.text : '' };
        });
        cloned.choices = newChoices;
        cloned.answer = newAnswer;
      }
      return cloned;
    }).filter(Boolean);
  }

  function syncExamShuffleButtonsUI() {
    const btnQ = document.getElementById('btn-shuffle-questions');
    const hideControls = Boolean(isExamSubmitted || isReviewMode || (currentExamBatch && currentExamBatch.isFlagship));
    if (btnQ) {
      btnQ.className = (hideControls ? 'hidden ' : 'inline-flex ') +
        'items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer select-none ' +
        (isShuffleQuestions
          ? 'bg-brand-600 text-white border-brand-600 shadow-2xs'
          : 'bg-slate-50 hover:bg-brand-50 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-500 hover:text-brand-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700');
    }
  }

  async function applyExamShuffleToggle(nextShuffleQ, toastMsg) {
    if (isExamSubmitted || isReviewMode || originalExamQuestions.length === 0) return;
    const hasAnswers = Object.keys(userAnswers || {}).length > 0;
    if (hasAnswers) {
      const res = await Swal.fire({
        title: 'จัดเรียงข้อสอบใหม่?',
        text: 'คุณตอบคำถามไปแล้วบางข้อ หากสลับลำดับข้อตอนนี้ระบบจะล้างคำตอบรอบนี้เพื่อเริ่มทำใหม่',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'ยืนยันสุ่มใหม่',
        cancelButtonText: 'ยกเลิก',
        confirmButtonColor: '#4f46e5'
      });
      if (!res.isConfirmed) return;
      userAnswers = {};
      revealedQuestions = {};
      if (currentExamBatch && !currentExamBatch.isVirtual) {
        clearProfileDraft(currentExamBatch.batchId);
      }
    }

    isShuffleQuestions = nextShuffleQ;
    isShuffleChoices = false;
    examShufflePlan = isShuffleQuestions
      ? buildExamShufflePlan(originalExamQuestions, true, false)
      : null;
    currentQuestions = applyShufflePlanToQuestions(originalExamQuestions, examShufflePlan);
    currentQuestionIndex = 0;
    updateExamSidebar();
    renderCurrentQuestion();
    showToast('info', toastMsg);
  }

  function toggleExamShuffleQuestions() {
    const next = !isShuffleQuestions;
    applyExamShuffleToggle(next, next ? '🔀 สุ่มลำดับข้อสอบเรียบร้อยแล้ว' : 'เรียงลำดับข้อสอบตามต้นฉบับแล้ว');
  }

  function jumpToQuestion(idx) {
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    currentQuestionIndex = idx;
    if (typeof window !== 'undefined' && window.innerWidth < 768 && !isExamSubmitted) {
      const drawer = document.getElementById('exam-grid-drawer');
      if (drawer && !drawer.classList.contains('hidden')) {
        setExamGridMobileOpen(false);
      }
    }
    updateExamSidebar();
    renderCurrentQuestion();
  }
  function prevQuestion() { if (currentQuestionIndex > 0) jumpToQuestion(currentQuestionIndex - 1); }
  function nextQuestion() { if (currentQuestionIndex < currentQuestions.length - 1) jumpToQuestion(currentQuestionIndex + 1); }
  function handleNextOrSubmitExam() {
    const isLastQ = currentQuestions.length > 0 && currentQuestionIndex === currentQuestions.length - 1;
    const allAnswered = currentQuestions.length > 0 && Object.keys(userAnswers).length === currentQuestions.length;
    if (isLastQ && allAnswered && !isExamSubmitted && !isReviewMode) {
      submitExamAnswers();
      return;
    }
    nextQuestion();
  }
  function toggleMarkCurrentQuestion() {
    markedQuestions.has(currentQuestionIndex) ? markedQuestions.delete(currentQuestionIndex) : markedQuestions.add(currentQuestionIndex);
    if (currentExamBatch && !isExamSubmitted) {
      const draftPayload = buildCurrentExamDraftPayload();
      if (draftPayload) saveProfileDraft(currentExamBatch.batchId, draftPayload);
    }
    syncExamTogglesUI();
    updateExamSidebar();
  }
  function toggleExamFontSize() { isLargeFont = !isLargeFont; renderCurrentQuestion(); }

  function parseQuestionRichContent(rawText) {
    let text = String(rawText || '');
    const imageUrls = [];
    text = text.replace(/\[IMG:(https?:\/\/[^\]\s]+)\]\s*/g, (_, url) => {
      imageUrls.push(url);
      return '';
    });

    let passageText = '';
    let bodyText = text.trim();
    const sepIdx = bodyText.indexOf('\n---\n');
    if (sepIdx !== -1) {
      passageText = bodyText.slice(0, sepIdx).replace(/^\[บริบทอ้างอิง\]\s*/i, '').trim();
      bodyText = bodyText.slice(sepIdx + 5).trim();
    } else if (bodyText.startsWith('[บริบทอ้างอิง]')) {
      bodyText = bodyText.replace(/^\[บริบทอ้างอิง\]\s*/i, '').trim();
    }

    if (imageUrls.length > 0) {
      const stripImagePlaceholders = (s) => {
        if (!s) return '';
        let hadBracketDesc = false;
        let cleaned = s
          .replace(/\[🖼️[^\]]*\]\s*/g, '')
          .replace(/\[(?:Image|Picture|Illustration|Diagram|Chart|Graph|Photo)\s+(?:of|showing|depicting)[^\]]*\]/gi, () => {
            hadBracketDesc = true;
            return '';
          })
          .replace(/\[(?:ภาพ|รูปภาพ|รูป)\s*[^\]]*(?:แสดง|นาฬิกา|กราฟ|แผนภูมิ|ตาราง)[^\]]*\]/g, () => {
            hadBracketDesc = true;
            return '';
          });
        if (hadBracketDesc) {
          // Remove orphan question-number labels left behind after stripping [Image of ...] blocks
          cleaned = cleaned
            .split(/\r?\n/)
            .filter(line => !/^\s*\d{1,3}\s*$/.test(line))
            .join('\n');
        }
        return cleaned.replace(/\n{3,}/g, '\n\n').trim();
      };
      passageText = stripImagePlaceholders(passageText);
      bodyText = stripImagePlaceholders(bodyText);
    }

    return { imageUrls, passageText, bodyText };
  }

  function previewQuestionImage(url) {
    if (!url || typeof Swal === 'undefined') return;
    Swal.fire({
      imageUrl: url,
      imageAlt: 'ภาพประกอบข้อสอบ',
      showConfirmButton: false,
      showCloseButton: true,
      width: 'auto',
      padding: '0.75rem'
    });
  }

  function toggleExamPassageCard() {
    const body = document.getElementById('exam-passage-body');
    const lbl = document.getElementById('exam-passage-toggle-lbl');
    if (!body) return;
    const isHidden = body.classList.toggle('hidden');
    if (lbl) lbl.textContent = isHidden ? 'ดูบทความ' : 'ซ่อน';
  }

  function formatPlainMathHtml(text) {
    let safe = escapeHtml(text || '');
    safe = safe
      .replace(/&lt;=/g, '≤')
      .replace(/&gt;=/g, '≥')
      .replace(/!=/g, '≠')
      .replace(/([a-zA-Z0-9\)\]])\^(\{[^}]+\}|\([^)]+\)|[a-zA-Z0-9\-]+)/g, (_, base, exp) => {
        const cleanExp = exp.replace(/^[\{\(]|[\}\)]$/g, '');
        return `${base}<sup class="text-[0.72em] font-semibold">${cleanExp}</sup>`;
      });

    // Convert math fractions like 1/x, 1/(x+1), (a+b)/c, 5/4 into stacked fractions (skip dates like 01/12/69)
    safe = safe.replace(/(^|[\s(=+\-×÷,;:])(\([^()]{1,24}\)|[a-zA-Z0-9]{1,8})\/(\([^()]{1,24}\)|[a-zA-Z0-9]{1,8})(?=$|[\s)=+\-×÷,;:.?!\u0E00-\u0E7F])/g, (m, pre, num, den, offset, full) => {
      const rest = full.slice(offset + m.length);
      if (rest.startsWith('/') || pre.endsWith('/')) return m;
      const cleanNum = num.startsWith('(') && num.endsWith(')') ? num.slice(1, -1) : num;
      const cleanDen = den.startsWith('(') && den.endsWith(')') ? den.slice(1, -1) : den;
      return `${pre}<span class="inline-flex flex-col items-center justify-center align-middle mx-1 leading-[1.05] text-[0.84em] font-semibold"><span class="px-1 border-b border-current pb-[1px]">${cleanNum}</span><span class="px-1 pt-[1px]">${cleanDen}</span></span>`;
    });
    return safe;
  }

  function formatMathAndTextHtml(rawText) {
    const str = String(rawText || '');
    if (!str) return '';
    const tokens = str.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
    return tokens.map(part => {
      if (!part) return '';
      const isDisplay = part.startsWith('$$') && part.endsWith('$$') && part.length > 4;
      const isInline = !isDisplay && part.startsWith('$') && part.endsWith('$') && part.length > 2;
      if ((isDisplay || isInline) && typeof window !== 'undefined' && window.katex) {
        const expr = isDisplay ? part.slice(2, -2).trim() : part.slice(1, -1).trim();
        if (/[\\^_{}=+\-*/<>]|frac|sqrt|sum|int/.test(expr)) {
          try {
            return window.katex.renderToString(expr, { throwOnError: false, displayMode: isDisplay });
          } catch (e) {}
        }
      }
      return formatPlainMathHtml(part);
    }).join('');
  }

  function renderPipeTableHtml(pipeLines) {
    const rows = pipeLines
      .map(l => l.trim().replace(/^\|+|\|+$/g, '').split('|').map(c => c.trim()))
      .filter(cells => cells.length >= 2 && !cells.every(c => /^:?-{2,}:?$/.test(c)));
    if (rows.length < 2) return null;

    const headCells = rows[0].map((c, idx) =>
      `<th class="px-3 py-2 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap ${idx === 0 ? 'text-left' : 'text-center'}">${formatMathAndTextHtml(c)}</th>`
    ).join('');
    const bodyRows = rows.slice(1).map(cells => {
      const tds = cells.map((c, idx) => {
        const isNum = /^[\d,.\-+%]+$/.test(c);
        const align = idx === 0 ? 'text-left font-medium text-slate-800 dark:text-slate-200' : (isNum ? 'text-center tabular-nums text-slate-700 dark:text-slate-300' : 'text-center text-slate-700 dark:text-slate-300');
        return `<td class="px-3 py-2 ${align}">${formatMathAndTextHtml(c)}</td>`;
      }).join('');
      return `<tr class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">${tds}</tr>`;
    }).join('');

    return `<div class="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs">` +
      `<table class="w-full text-sm border-collapse">` +
      `<thead class="bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700"><tr>${headCells}</tr></thead>` +
      `<tbody class="divide-y divide-slate-200/70 dark:divide-slate-700/70">${bodyRows}</tbody>` +
      `</table></div>`;
  }

  function formatQuestionBodyHtml(bodyText) {
    const raw = String(bodyText || '').trim();
    if (!raw) return '';
    const lines = raw.split(/\r?\n/);
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if ((line.match(/\|/g) || []).length >= 1) {
        const tableLines = [];
        while (i < lines.length && (lines[i].match(/\|/g) || []).length >= 1) {
          tableLines.push(lines[i]);
          i++;
        }
        const tblHtml = renderPipeTableHtml(tableLines);
        if (tblHtml) {
          blocks.push({ type: 'table', html: tblHtml });
          continue;
        }
        tableLines.forEach(tl => blocks.push({ type: 'text', text: tl }));
      } else {
        if (line.trim()) blocks.push({ type: 'text', text: line.trim() });
        i++;
      }
    }

    return blocks.map(b => {
      if (b.type === 'table') return b.html;
      return `<p class="font-medium text-slate-900 dark:text-slate-100 leading-relaxed">${formatMathAndTextHtml(b.text)}</p>`;
    }).join('');
  }

  function formatPassageContentHtml(passageText, highlightNo) {
    const raw = String(passageText || '').trim();
    if (!raw) return { html: '', hasTable: false };

    const applyBlankHighlight = (htmlStr) => {
      if (!highlightNo) return htmlStr;
      const numEsc = String(highlightNo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const blankRx = new RegExp(`(_{2,}\\s*${numEsc}\\s*_{2,}|\\.{2,}\\s*${numEsc}\\s*\\.{2,}|\\(\\s*_{0,}\\s*${numEsc}\\s*_{0,}\\s*\\))`, 'g');
      return htmlStr.replace(blankRx, '<mark class="px-1.5 py-0.5 rounded bg-amber-200/90 dark:bg-amber-500/30 text-amber-950 dark:text-amber-200 font-extrabold">$1</mark>');
    };

    const lines = raw.split(/\r?\n/);
    const blocks = [];
    let i = 0;
    let hasTable = false;

    while (i < lines.length) {
      if ((lines[i].match(/\|/g) || []).length >= 1) {
        const tableLines = [];
        while (i < lines.length && (lines[i].match(/\|/g) || []).length >= 1) {
          tableLines.push(lines[i]);
          i++;
        }
        const tblHtml = renderPipeTableHtml(tableLines);
        if (tblHtml) {
          hasTable = true;
          blocks.push({ type: 'table', html: tblHtml });
          continue;
        }
        blocks.push({ type: 'text', lines: tableLines });
      } else {
        const textLines = [];
        while (i < lines.length && (lines[i].match(/\|/g) || []).length === 0) {
          textLines.push(lines[i]);
          i++;
        }
        const joined = textLines.join('\n').trim();
        if (joined) blocks.push({ type: 'text', text: joined });
      }
    }

    if (!hasTable) {
      return { html: applyBlankHighlight(formatMathAndTextHtml(raw)), hasTable: false };
    }

    const html = blocks.map(b => {
      if (b.type === 'table') return b.html;
      const txt = b.text !== undefined ? b.text : (b.lines || []).join('\n');
      return `<div class="whitespace-pre-line font-semibold text-slate-800 dark:text-slate-100">${applyBlankHighlight(formatMathAndTextHtml(txt))}</div>`;
    }).join('');
    return { html, hasTable: true };
  }

  function formatQuestionTextToHtml(q, dispNo) {
    const { imageUrls, passageText, bodyText } = parseQuestionRichContent(q?.text || '');
    let effectiveBody = bodyText || ((passageText || imageUrls.length > 0) ? '' : (q?.text || ''));
    let highlightNo = dispNo;

    // Detect broken cloze stem where Choice A was accidentally copied into the question text (e.g. "7. a. Where are you going?")
    const stripChoicePrefix = (s) => String(s || '').trim()
      .replace(/^(?:ข้อ\s*)?(?:\d+\s*[\.\)]\s*)?(?:[a-fA-Fก-ฉ1-6]\s*[\.\)]\s*|\([a-fA-Fก-ฉ1-6]\)\s*)/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    const normBody = stripChoicePrefix(effectiveBody);
    const normChoiceA = stripChoicePrefix(q?.a || '');
    const stemNumMatch = String(effectiveBody || '').trim().match(/^(?:ข้อ\s*)?(\d+)\s*[\.\)]/);
    const isDuplicateChoiceA = Boolean(normBody && normChoiceA && normBody === normChoiceA);
    const isBlankOnlyStem = Boolean(passageText && (!effectiveBody.trim() || /^(?:ข้อ\s*)?\d+\s*[\.\)]?\s*$/.test(effectiveBody.trim())));

    if (isDuplicateChoiceA || isBlankOnlyStem) {
      const blankNo = (stemNumMatch && stemNumMatch[1]) || dispNo || '';
      if (blankNo) highlightNo = blankNo;
      effectiveBody = passageText
        ? `เลือกคำตอบที่เหมาะสมที่สุดเพื่อเติมลงในช่องว่าง (${blankNo ? `ข้อ ${blankNo}` : 'ตามบทความด้านบน'})`
        : `เลือกคำตอบที่ถูกต้องที่สุด${blankNo ? ` (ข้อ ${blankNo})` : ''}`;
    }

    let html = '';

    if (imageUrls.length > 0) {
      const imgWrapMargin = (passageText || effectiveBody.trim()) ? 'mb-3 ' : '';
      html += `<div class="${imgWrapMargin}space-y-2">` +
        imageUrls.map(u =>
          `<div class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-2 inline-block max-w-full shadow-2xs">` +
          `<img src="${escapeHtml(u)}" alt="ภาพประกอบข้อสอบ" onclick="previewQuestionImage('${escapeHtml(u)}')" class="max-h-60 sm:max-h-72 w-auto mx-auto rounded-lg object-contain cursor-zoom-in" loading="lazy">` +
          `<div class="text-[10px] text-slate-400 text-center mt-1">แตะที่ภาพเพื่อขยาย</div></div>`
        ).join('') +
        '</div>';
    }

    if (passageText) {
      const parsedPassage = formatPassageContentHtml(passageText, highlightNo);
      const passageTitle = parsedPassage.hasTable ? '📊 ตารางข้อมูลอ้างอิง' : '📖 บทความ / บทสนทนาอ้างอิง';
      const bodyCls = parsedPassage.hasTable
        ? 'p-3.5 text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-slate-200 max-h-72 overflow-y-auto space-y-2 font-normal'
        : 'p-3.5 text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-slate-200 max-h-48 sm:max-h-64 overflow-y-auto whitespace-pre-line font-normal';
      html += `<div class="mb-3.5 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/30 overflow-hidden">` +
        `<div class="px-3.5 py-2 bg-indigo-100/70 dark:bg-indigo-900/40 border-b border-indigo-200/60 dark:border-indigo-800/50 flex items-center justify-between gap-2">` +
        `<span class="text-xs font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-1.5">${passageTitle}</span>` +
        `<button type="button" onclick="toggleExamPassageCard()" class="text-[11px] font-bold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer" id="exam-passage-toggle-lbl">ซ่อน</button>` +
        `</div>` +
        `<div id="exam-passage-body" class="${bodyCls}">${parsedPassage.html}</div>` +
        `</div>`;
    }

    html += formatQuestionBodyHtml(effectiveBody);
    return html;
  }

  function renderCurrentQuestion() {
    syncExamTogglesUI();
    const q = currentQuestions[currentQuestionIndex];
    if (!q) return;

    const dispNo = q.qNo || q.no || (currentQuestionIndex + 1);
    const seqNo = currentQuestionIndex + 1;
    const headerTxt = `ข้อ ${seqNo} / ${currentQuestions.length}`;
    document.getElementById('current-q-header').textContent = headerTxt;
    const mobileHeaderEl = document.getElementById('current-q-header-mobile');
    if (mobileHeaderEl) mobileHeaderEl.textContent = headerTxt;
    const catEl = document.getElementById('current-q-category');
    if (catEl) {
      catEl.textContent = q.category || 'ทั่วไป';
      catEl.title = q.category || 'ทั่วไป';
    }
    const subCatEl = document.getElementById('current-q-subcategory');
    const subSepEl = document.getElementById('current-q-subcat-sep');
    const cleanSub = String(q.subCategory || '').trim();
    if (subCatEl) {
      if (cleanSub && cleanSub !== (q.category || '').trim()) {
        subCatEl.textContent = cleanSub;
        subCatEl.title = cleanSub;
        subCatEl.classList.remove('hidden');
        if (subSepEl) subSepEl.classList.remove('hidden');
      } else {
        subCatEl.classList.add('hidden');
        if (subSepEl) subSepEl.classList.add('hidden');
      }
    }
    
    const sourceBadge = document.getElementById('current-q-source-badge');
    const editBtn = document.getElementById('btn-edit-on-the-fly');

    const isBatchVerified = currentExamBatch && (function() {
      if (!currentExamBatch.verifiedSummary) return false;
      const p = String(currentExamBatch.verifiedSummary).split('/');
      return p.length === 2 && parseInt(p[0]) === parseInt(p[1]) && parseInt(p[0]) > 0;
    })();

    if (sourceBadge) {
      if (isBatchVerified) {
        sourceBadge.className = 'text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-emerald-600 text-white shadow-sm';
        sourceBadge.textContent = '🛡️ ผู้ใช้ตรวจสอบเรียบร้อย';
      } else {
        const flagMeta = getSourceFlagMeta(q.sourceType);
        sourceBadge.className = flagMeta.examBadgeCls;
        sourceBadge.textContent = (flagMeta.type === 'VERIFIED') ? '📖 เฉลยจากไฟล์' : flagMeta.label;
      }
    }

    // Double-Checkmark Verification Badge (✓✓ = ผู้อัปโหลด + Admin/AI Cross-Check, ✓ = ตรวจทานเบื้องต้น)
    const verifyBadgeEl = document.getElementById('current-q-verify-badge');
    if (verifyBadgeEl) {
      const isFlagshipExam = Boolean(currentExamBatch && (currentExamBatch.isFlagship || String(currentExamBatch.batchId || '').startsWith('FLAGSHIP')));
      const rawVLevel = Number(q.verifyLevel ?? q.verify_level ?? 0);
      const effectiveVLevel = (rawVLevel >= 2 || q.sourceType === 'ยืนยันแล้ว (2 ชั้น)' || isFlagshipExam)
        ? 2
        : ((rawVLevel >= 1 || isBatchVerified || q.isVerified) ? 1 : 0);

      if (effectiveVLevel >= 2) {
        verifyBadgeEl.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-extrabold text-[10px] sm:text-[10.5px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/90 dark:border-emerald-800 shrink-0';
        verifyBadgeEl.title = 'ยืนยันความถูกต้อง 2 ชั้น: ผ่านการตรวจทานโดยผู้อัปโหลดและยืนยันโดย Admin / AI Cross-Check แล้ว';
        verifyBadgeEl.innerHTML = '<svg class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg><span>ยืนยัน 2 ชั้น</span>';
      } else if (effectiveVLevel === 1) {
        verifyBadgeEl.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] sm:text-[10.5px] bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70 shrink-0';
        verifyBadgeEl.title = 'ผ่านการตรวจทานเบื้องต้นแล้ว (1 ชั้น)';
        verifyBadgeEl.innerHTML = '<svg class="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span>ตรวจแล้ว</span>';
      } else {
        verifyBadgeEl.className = 'hidden';
        verifyBadgeEl.innerHTML = '';
      }
    }
    if (editBtn) {
      if (currentExamBatch && currentExamBatch.isVirtual) {
        editBtn.classList.add('hidden');
      } else {
        editBtn.classList.remove('hidden');
      }
    }

    // Admin / Assistant Exclusive: ปุ่มเตรียมโปรโมท & ปุ่มแก้ไขข้อสอบด่วน (0 ms Drawer)
    const isAdminOrAssistant = currentUserProfile && 
      (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    const quickEditBtn = document.getElementById('btn-exam-quick-edit');
    if (quickEditBtn) {
      quickEditBtn.classList.toggle('hidden', !isAdminOrAssistant);
    }
    if (typeof syncPendingQuickEditsBadge === 'function') syncPendingQuickEditsBadge();
    const drawerEl = document.getElementById('exam-quick-edit-drawer');
    if (drawerEl && !drawerEl.classList.contains('hidden') && typeof populateExamQuickEditDrawer === 'function') {
      populateExamQuickEditDrawer(currentQuestionIndex);
    }

    const examPromoBtn = document.getElementById('btn-exam-promo');
    const examPromoLabel = document.getElementById('btn-exam-promo-label');
    if (examPromoBtn) {
      if (isAdminOrAssistant) {
        examPromoBtn.classList.remove('hidden');
        const bId = currentExamBatch?.batchId || '';
        const qId = q.row || currentQuestionIndex;
        const pStatus = getQuestionPromoStatus(bId, qId);
        if (pStatus.isPromoted) {
          examPromoBtn.className = 'w-full px-3.5 py-2.5 text-left text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors cursor-pointer';
          if (examPromoLabel) examPromoLabel.textContent = '✅ โปรโมทแล้ว';
          examPromoBtn.title = `โปรโมทแล้วเมื่อ ${pStatus.dateStr} (คลิกเพื่อเปิดสตูดิโอ/จัดการ)`;
        } else if (pStatus.isQueued) {
          examPromoBtn.className = 'w-full px-3.5 py-2.5 text-left text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors cursor-pointer';
          if (examPromoLabel) examPromoLabel.textContent = '⏳ ในคิวโปรโมท';
          examPromoBtn.title = 'อยู่ในคิวเตรียมโปรโมทแล้ว (คลิกเพื่อเปิดสตูดิโอ/จัดการ)';
        } else {
          examPromoBtn.className = 'w-full px-3.5 py-2.5 text-left text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors cursor-pointer';
          if (examPromoLabel) examPromoLabel.textContent = '📌 เตรียมโปรโมท';
          examPromoBtn.title = 'เพิ่มข้อนี้เข้าคิวเตรียมโปรโมท';
        }
      } else {
        examPromoBtn.classList.add('hidden');
      }
    }

    // แหล่งที่มาของข้อสอบ (Batch Provenance Traceability)
    const originBadge = document.getElementById('current-q-origin-badge');
    const originText = document.getElementById('current-q-origin-batch');
    const originMobile = document.getElementById('current-q-origin-badge-mobile');
    if (originBadge && originText) {
      if (q.originBatchName) {
        originText.textContent = q.originBatchName;
        originBadge.classList.remove('hidden');
        if (originMobile) {
          originMobile.textContent = `🏷️ ${q.originBatchName}`;
          originMobile.classList.remove('hidden');
        }
      } else {
        originBadge.classList.add('hidden');
        if (originMobile) originMobile.classList.add('hidden');
      }
    }

    document.getElementById('current-q-text').innerHTML = formatQuestionTextToHtml(q, dispNo);

    const isRevealed = isExamSubmitted || !!revealedQuestions[currentQuestionIndex];
    const userAns = userAnswers[currentQuestionIndex] || '';
    const isFree = !!q.isFreeQuestion || q.answer === 'FREE' || q.answer === 'ฟรี';

    if (isFree) {
      document.getElementById('current-q-choices').innerHTML = `
        <div class="p-5 bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-300 dark:border-emerald-600/60 rounded-2xl flex items-center gap-3.5 text-emerald-900 dark:text-emerald-100 shadow-xs">
          <div class="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-2xl shrink-0 shadow-sm">🎁</div>
          <div class="space-y-1">
            <div class="text-sm font-extrabold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
              <span>ข้อนี้ได้รับคะแนนฟรี!</span>
              <span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-200/80 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 font-bold uppercase">Free Point</span>
            </div>
            <p class="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed font-medium">โจทย์ข้อนี้เป็นรูปแบบพิเศษหรือไม่อยู่ในระบบช้อยส์ ระบบจะมอบคะแนนเต็ม 1 คะแนนให้คุณโดยอัตโนมัติเมื่อส่งข้อสอบ</p>
          </div>
        </div>
      `;
    } else {
      const candidateChoices = [
        { key: 'ก', text: q.a },
        { key: 'ข', text: q.b },
        { key: 'ค', text: q.c },
        { key: 'ง', text: q.d },
        { key: 'จ', text: q.e },
        { key: 'ฉ', text: q.f },
        { key: 'ช', text: q.g },
        { key: 'ซ', text: q.h }
      ].filter(c => c.text !== undefined && c.text !== null && String(c.text).trim() !== '');

      document.getElementById('current-q-choices').innerHTML = candidateChoices.map(c => {
        let card = 'w-full text-left p-4 rounded-2xl border transition-all flex items-center gap-3.5 ' + (isRevealed ? 'cursor-not-allowed ' : '');
        let circle = 'w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ';
        if (isRevealed) {
          if (c.key === q.answer) {
            card += 'border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold dark:border-emerald-500/80 dark:bg-emerald-950/40 dark:text-emerald-100';
            circle += 'bg-emerald-600 text-white dark:bg-emerald-500';
          } else if (c.key === userAns) {
            card += 'border-rose-400 bg-rose-50 text-rose-950 font-semibold dark:border-rose-500/80 dark:bg-rose-950/40 dark:text-rose-100';
            circle += 'bg-rose-500 text-white';
          } else {
            card += 'border-slate-200 bg-white opacity-70 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400';
            circle += 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500';
          }
        } else {
          if (c.key === userAns) {
            card += 'border-brand-600 bg-brand-50 text-brand-950 font-semibold dark:border-brand-500 dark:bg-brand-950/50 dark:text-brand-100';
            circle += 'bg-brand-600 text-white dark:bg-brand-500';
          } else {
            card += 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/80 dark:text-slate-200';
            circle += 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
          }
        }
        const disabledAttr = isRevealed ? 'disabled' : '';
        return `<button onclick="selectChoice(${currentQuestionIndex}, '${c.key}')" ${disabledAttr} class="${card}"><span class="${circle}">${c.key}</span><span>${formatMathAndTextHtml(c.text)}</span></button>`;
      }).join('');
    }

    document.getElementById('btn-prev-q').disabled = (currentQuestionIndex === 0);
    const nextBtn = document.getElementById('btn-next-q');
    if (nextBtn) {
      const isLastQ = (currentQuestionIndex === currentQuestions.length - 1);
      const allAnswered = (currentQuestions.length > 0 && Object.keys(userAnswers).length === currentQuestions.length);
      if (isLastQ && allAnswered && !isExamSubmitted && !isReviewMode) {
        nextBtn.disabled = false;
        nextBtn.className = 'px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-emerald-500/20 transition-all flex items-center gap-1.5 cursor-pointer';
        nextBtn.innerHTML = '<i data-lucide="check-circle-2" class="w-4 h-4"></i><span>ส่งกระดาษคำตอบ</span>';
      } else {
        nextBtn.disabled = isLastQ;
        nextBtn.className = 'px-5 py-2.5 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 disabled:opacity-40 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5';
        nextBtn.innerHTML = '<span>ข้อถัดไป</span><i data-lucide="chevron-right" class="w-4 h-4"></i>';
      }
      if (typeof lucide !== 'undefined') lucide.createIcons({ root: nextBtn });
    }

    // ปุ่มตรวจเฉลยข้อนี้ (Instant Reveal Button - แสดงเฉพาะเมื่อปิดโหมดเฉลยทันที และไม่ใช่ Flagship ก่อนส่ง)
    const btnReveal = document.getElementById('btn-instant-reveal');
    if (btnReveal) {
      const isFlagshipActive = Boolean(currentExamBatch && currentExamBatch.isFlagship && !isExamSubmitted && !isReviewMode);
      if (!isFlagshipActive && !isInstantRevealMode && !isRevealed && !isExamSubmitted && !isReviewMode && userAns) {
        btnReveal.classList.remove('hidden');
      } else {
        btnReveal.classList.add('hidden');
      }
    }

    const feedback = document.getElementById('current-q-feedback');
    if (isRevealed) {
      feedback.classList.remove('hidden');
      if (isFree) {
        document.getElementById('current-q-result-badge').innerHTML = `<span class="text-emerald-600 font-bold">🎁 ข้อนี้ได้รับคะแนนฟรี (+1 คะแนน)</span>`;
      } else {
        document.getElementById('current-q-result-badge').innerHTML = (userAns === q.answer) 
          ? `<span class="text-emerald-600 font-bold">✅ ถูกต้อง</span>` 
          : `<span class="text-rose-600 font-bold">❌ ตอบผิด (เฉลยที่ถูกต้อง: ข้อ ${q.answer})</span>`;
      }
      const expBox = document.getElementById('current-q-explanation');
      const cleanExp = typeof q.explanation === 'string' ? q.explanation.trim() : '';
      if (cleanExp && cleanExp !== 'ไม่มีคำอธิบายเพิ่มเติม') {
        renderExplanationIntoBox(expBox, cleanExp);
        expBox.classList.remove('hidden');
      } else {
        expBox.classList.add('hidden');
      }
      const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
      const tutorBtn = document.getElementById('current-q-tutor-btn');
      if (tutorBtn) {
        tutorBtn.disabled = false;
        tutorBtn.innerHTML = `
          <i data-lucide="sparkles" class="w-4 h-4"></i>
          <span>ดูคำอธิบายเฉลย (AI Tutor)</span>
          <i id="current-q-tutor-chevron" data-lucide="chevron-down" class="${isAdminOrAssistant ? '' : 'hidden '}w-3.5 h-3.5 opacity-75"></i>
        `;
      }
      closeAiTutorDropdown();
    } else {
      feedback.classList.add('hidden');
      closeAiTutorDropdown();
    }
    lucide.createIcons();
  }

  function selectChoice(idx, key) {
    if (isExamSubmitted || isReviewMode || revealedQuestions[idx]) return;
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }

    userAnswers[idx] = key;
    
    // โหมดเฉลยทันที: เมื่อตอบปุ๊บ เปิดเฉลยและล็อกคำตอบทันที
    if (isInstantRevealMode) {
      revealedQuestions[idx] = true;
    }

    if (currentExamBatch) {
      const draftPayload = buildCurrentExamDraftPayload();
      if (draftPayload) saveProfileDraft(currentExamBatch.batchId, draftPayload);
    }
    
    updateExamSidebar();
    renderCurrentQuestion();

    // โหมดเลื่อนข้ออัตโนมัติ: หน่วงเวลาเล็กน้อยแล้วเลื่อนไปข้อถัดไป
    if (isAutoNextMode && idx < currentQuestions.length - 1) {
      const delay = isInstantRevealMode ? 1200 : 350;
      autoNextTimer = setTimeout(() => {
        if (currentQuestionIndex === idx) {
          nextQuestion();
        }
      }, delay);
    }
  }

  function revealCurrentQuestion() {
    if (isExamSubmitted || isReviewMode) return;
    const userAns = userAnswers[currentQuestionIndex];
    if (!userAns) {
      Swal.fire('กรุณาเลือกคำตอบ', 'โปรดเลือกช้อยส์ ก, ข, ค หรือ ง ก่อนกดตรวจเฉลย', 'info');
      return;
    }
    revealedQuestions[currentQuestionIndex] = true;
    
    if (currentExamBatch) {
      const draftPayload = buildCurrentExamDraftPayload();
      if (draftPayload) saveProfileDraft(currentExamBatch.batchId, draftPayload);
    }

    updateExamSidebar();
    renderCurrentQuestion();
    // นำ Toast แจ้งตอบถูก/ผิด ออกตามที่ตกลงไว้
  }

  function editCurrentQuestionOnTheFly() {
    Swal.fire({
      title: 'ไปหน้า Review & Edit?',
      text: 'ระบบจะพาไปที่หน้าตรวจสอบและแก้ไขโจทย์ต้นฉบับ โดยประวัติการทำข้อสอบรอบนี้จะไม่ถูกบันทึก',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#f59e0b',
      confirmButtonText: 'ตกลง, ไปแก้ไข',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed && currentExamBatch) {
        stopExamTimer();
        openReviewMode(currentExamBatch.batchId);
      }
    });
  }

  function setupKeyboardShortcuts() {
    window.addEventListener('keydown', e => {
      const examPage = document.getElementById('page-exam');
      if (!examPage || examPage.classList.contains('hidden')) return;
      if (['INPUT', 'TEXTAREA'].includes(e.target.tagName) || e.target.isContentEditable) return;
      if (document.querySelector('.swal2-container')) return;

      const key = e.key;
      if (key === 'ArrowLeft') {
        prevQuestion();
      } else if (key === 'ArrowRight' || key === 'Enter' || key === ' ') {
        if (key === ' ') e.preventDefault(); // ป้องกันหน้าเลื่อน scroll
        nextQuestion();
      } else {
        const choiceMap = {
          '1': 'ก', '2': 'ข', '3': 'ค', '4': 'ง', '5': 'จ', '6': 'ฉ',
          'a': 'ก', 'b': 'ข', 'c': 'ค', 'd': 'ง', 'e': 'จ', 'f': 'ฉ',
          'A': 'ก', 'B': 'ข', 'C': 'ค', 'D': 'ง', 'E': 'จ', 'F': 'ฉ',
          'ก': 'ก', 'ข': 'ข', 'ค': 'ค', 'ง': 'ง', 'จ': 'จ', 'ฉ': 'ฉ'
        };
        if (choiceMap[key]) {
          selectChoice(currentQuestionIndex, choiceMap[key]);
        }
      }
    });
  }

  function submitExamAnswers() {
    if (Object.keys(userAnswers).length < currentQuestions.length) {
      Swal.fire({
        title: 'ยังตอบไม่ครบทุกข้อ',
        text: 'ต้องการส่งกระดาษคำตอบเลย หรือกลับไปทบทวนข้อที่เหลือ?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'ส่งคำตอบเลย',
        cancelButtonText: 'กลับไปทำต่อ',
        confirmButtonColor: '#4f46e5',
        cancelButtonColor: '#94a3b8'
      }).then(res => { if (res.isConfirmed) gradeExam(); });
    } else {
      Swal.fire({
        title: 'ยืนยันส่งกระดาษคำตอบ',
        text: 'ตอบครบทุกข้อแล้ว พร้อมตรวจคำตอบและดูเฉลยเลยไหม?',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'ส่งตรวจคำตอบ',
        cancelButtonText: 'ทบทวนอีกครั้ง',
        confirmButtonColor: '#4f46e5',
        cancelButtonColor: '#94a3b8'
      }).then(res => { if (res.isConfirmed) gradeExam(); });
    }
  }

  function gradeExam() {
    isExamSubmitted = true;
    isReviewMode = true;
    stopExamTimer();
    let correct = 0;
    
    const results = currentQuestions.map((q, idx) => {
      const uAns = userAnswers[idx] || '';
      const isFree = !!q.isFreeQuestion || q.answer === 'FREE' || q.answer === 'ฟรี';
      const isCorr = isFree || (uAns === q.answer);
      if (isCorr) correct++;
      return {
        row: q.row,
        questionId: q.id || null,
        batchId: q.batchId || q.originBatchId || (currentExamBatch && !currentExamBatch.isVirtual ? currentExamBatch.batchId : null),
        category: q.category || '',
        subCategory: q.subCategory || '',
        isCorrect: isCorr,
        userChoice: isFree ? 'ข้อฟรี' : uAns
      };
    });

    const total = currentQuestions.length;
    const pct = ((correct / total) * 100).toFixed(1);
    const timeStr = getFormattedElapsedTime();

    document.getElementById('exam-score-text').textContent = `${correct} / ${total} (${pct}%)`;
    document.getElementById('exam-time-spent-text').textContent = `ใช้เวลา ${timeStr} นาที`;
    document.getElementById('exam-score-banner').classList.remove('hidden');
    const footer = document.getElementById('exam-sidebar-footer');
    if (footer) footer.classList.remove('hidden');
    document.getElementById('btn-submit-exam').classList.add('hidden');
    const pauseBtn = document.getElementById('btn-pause-exam');
    if (pauseBtn) pauseBtn.classList.add('hidden');
    const pauseBtnMobile = document.getElementById('btn-pause-exam-mobile');
    if (pauseBtnMobile) pauseBtnMobile.classList.add('hidden');

    // Guest vs Member Banner Buttons
    const isGuest = !currentUserProfile || currentUserProfile.isGuest;
    const btnReviewExit = document.getElementById('btn-review-and-exit');
    const guestConvBox = document.getElementById('exam-guest-conversion-box');

    if (isGuest) {
      if (btnReviewExit) btnReviewExit.classList.add('hidden');
      if (guestConvBox) guestConvBox.classList.remove('hidden');
    } else {
      if (btnReviewExit) {
        btnReviewExit.classList.remove('hidden');
        if (currentExamBatch && currentExamBatch.isVirtual) {
          btnReviewExit.className = 'w-full mt-2 py-2.5 px-3 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer';
          btnReviewExit.innerHTML = '<i data-lucide="log-out" class="w-4 h-4"></i><span>ออกจากห้องสอบ</span>';
        } else {
          btnReviewExit.className = 'w-full mt-2 py-2.5 px-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm shadow-amber-500/20 cursor-pointer';
          btnReviewExit.innerHTML = '<i data-lucide="star" class="w-4 h-4 fill-white"></i><span>⭐ รีวิวและออก</span>';
        }
      }
      if (guestConvBox) guestConvBox.classList.add('hidden');
    }

    // Cache completed exam data for instant sync if guest converts & Flagship diagnostic report
    const isFlagshipAttempt = Boolean(currentExamBatch && currentExamBatch.isFlagship);
    window.lastCompletedExamAttempt = {
      batchId: currentExamBatch ? currentExamBatch.batchId : null,
      batchName: currentExamBatch ? (currentExamBatch.batchName || 'ชุดข้อสอบ') : 'ชุดข้อสอบ',
      isFlagship: isFlagshipAttempt,
      flagshipId: currentExamBatch ? (currentExamBatch.flagshipId || null) : null,
      majorKey: currentExamBatch ? (currentExamBatch.majorKey || null) : null,
      timeLimitSeconds: currentExamBatch ? Number(currentExamBatch.timeLimitSeconds || 0) : 0,
      elapsedSeconds: examSecondsElapsed,
      results: results,
      timeStr: timeStr,
      correct: correct,
      total: total,
      pct: pct
    };

    const reportBtn = document.getElementById('btn-open-flagship-report');
    if (reportBtn) reportBtn.classList.toggle('hidden', !isFlagshipAttempt);

    if (isFlagshipAttempt && typeof saveLatestFlagshipSummaryCache === 'function') {
      saveLatestFlagshipSummaryCache(window.lastCompletedExamAttempt);
    }

    if (window.lucide) lucide.createIcons();

    updateExamTimerDisplayUI();
    updateExamSidebar();
    renderCurrentQuestion();

    if (isFlagshipAttempt && typeof openLatestFlagshipDiagnosticReport === 'function') {
      setTimeout(() => openLatestFlagshipDiagnosticReport(), 350);
    }
    
    if (currentExamBatch) {
      if (typeof _masteryAnalyticsCache !== 'undefined') _masteryAnalyticsCache = null;
      window._pendingMasteryExamDelta = { count: total, ts: Date.now() };
      google.script.run
        .withSuccessHandler(() => {
          if (typeof _masteryAnalyticsCache !== 'undefined') _masteryAnalyticsCache = null;
          showToast('success', 'บันทึกผลการทำข้อสอบเรียบร้อยแล้ว');
          const masteryView = document.getElementById('dash-subview-mastery');
          const dashPage = document.getElementById('page-dashboard');
          if (dashPage && !dashPage.classList.contains('hidden') && masteryView && !masteryView.classList.contains('hidden') && typeof loadUserMasteryAnalytics === 'function') {
            loadUserMasteryAnalytics(true);
          }
          const libPage = document.getElementById('page-library');
          if (libPage && !libPage.classList.contains('hidden') && typeof libraryViewMode !== 'undefined' && libraryViewMode === 'pool' && typeof loadPublicPoolView === 'function') {
            loadPublicPoolView(true);
          }
        })
        .withFailureHandler(err => {
          console.error('Save exam attempt error:', err);
        })
        .recordExamAttempt(
          currentExamBatch.batchId,
          results,
          timeStr,
          currentUserProfile,
          currentExamBatch.batchName
        );
      clearProfileDraft(currentExamBatch.batchId);
      currentExamBatch.savedState = '';
    }
  }

  function closeAiTutorDropdown() {
    const dd = document.getElementById('ai-tutor-model-dropdown');
    if (dd) dd.classList.add('hidden');
  }

  function renderExplanationIntoBox(expBox, rawExplanation) {
    if (!expBox) return;
    const parsed = typeof window !== 'undefined' && typeof window.parseAiExplanationPayload === 'function'
      ? window.parseAiExplanationPayload(rawExplanation)
      : { provider: '', label: '', status: '', dbAnswer: '', aiAnswer: '', disputeMode: '', disputeSummary: '', body: String(rawExplanation || ''), sources: [] };

    const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    const badgeStyle = parsed.provider === 'perplexity'
      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
      : parsed.provider === 'gemini'
        ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60'
        : parsed.provider === 'claude'
          ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/60'
          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';

    const badgeIcon = parsed.provider === 'perplexity' ? 'globe' : 'sparkles';
    const badgeText = parsed.label
      ? `เฉลยโดย ${parsed.label}`
      : 'คำอธิบายเฉลย (AI Tutor)';

    const verifiedBadgeHtml = parsed.status === 'verified'
      ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
           <i data-lucide="shield-check" class="w-3 h-3"></i>
           <span>ยืนยันตรงกับเฉลย</span>
         </span>`
      : '';

    const disputeBannerHtml = parsed.status === 'disputed'
      ? `<div class="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 text-xs space-y-1.5">
           <div class="flex items-center justify-between gap-2 flex-wrap">
             <div class="flex items-center gap-1.5 font-extrabold text-amber-900 dark:text-amber-200">
               <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"></i>
               <span>${parsed.disputeMode === 'both_agree' ? 'AI 2 ตัวตรวจพบว่าเฉลยข้อนี้อาจคลาดเคลื่อน' : 'ข้อนี้มีความเห็นต่างระหว่าง AI และเฉลยในระบบ'}</span>
             </div>
             ${isAdminOrAssistant ? `
               <button type="button" onclick="openExamQuickEditDrawer()"
                 class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors">
                 <i data-lucide="pencil" class="w-3 h-3"></i>
                 <span>แก้ไขเฉลยข้อนี้</span>
               </button>` : ''}
           </div>
           <div class="text-[11px] text-amber-800 dark:text-amber-300/90 leading-snug">
             เฉลยในระบบ: <b>ข้อ ${escapeHtml(parsed.dbAnswer || '-')}</b> • ผลวิเคราะห์ AI: <b>${escapeHtml(parsed.disputeSummary || ('ข้อ ' + (parsed.aiAnswer || '-')))}</b> • ส่งแจ้งแอดมินตรวจสอบอัตโนมัติแล้ว
           </div>
         </div>`
      : '';

    const sourcesHtml = Array.isArray(parsed.sources) && parsed.sources.length > 0
      ? `
        <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 flex-wrap">
          <span class="text-[11px] font-bold text-slate-500 dark:text-slate-400">แหล่งอ้างอิง:</span>
          ${parsed.sources.map((url, idx) => {
            let host = 'แหล่งอ้างอิง';
            try { host = new URL(url).hostname.replace(/^www\./i, ''); } catch (_) {}
            return `
              <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 transition-colors"
                title="${escapeHtml(url)}">
                <span>[${idx + 1}] ${escapeHtml(host)}</span>
                <i data-lucide="external-link" class="w-3 h-3 opacity-75"></i>
              </a>`;
          }).join('')}
        </div>`
      : '';

    const isPaidActive = Boolean(!isAdminOrAssistant && currentUserProfile?.subscription?.isPaidActive);
    const isAlreadyPerplexity = parsed.provider === 'perplexity';
    const currentQ = (typeof currentQuestions !== 'undefined' && currentQuestions) ? currentQuestions[currentQuestionIndex] : null;
    const hasCachedPro = Boolean(currentQ && typeof currentQ.explanation_pro === 'string' && currentQ.explanation_pro.trim() && currentQ.explanation_pro.trim() !== 'ไม่มีคำอธิบายเพิ่มเติม');

    let deepDiveHtml = '';
    if (!isAlreadyPerplexity) {
      if (isAdminOrAssistant || isPaidActive) {
        deepDiveHtml = `
          <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">${hasCachedPro ? 'มีเฉลยละเอียดพร้อมแหล่งอ้างอิงพร้อมเปิดทันที' : 'ต้องการคำอธิบายเจาะลึกและแหล่งอ้างอิงเพิ่มเติม?'}</span>
            <button type="button" id="btn-lazy-deep-perplexity" onclick="loadDeepPerplexityExplanation()"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition cursor-pointer">
              <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
              <span>${hasCachedPro ? 'เปิดเฉลยละเอียด (Perplexity + แหล่งอ้างอิง)' : 'เจาะลึกด้วย Perplexity + แหล่งอ้างอิง'}</span>
            </button>
          </div>`;
      } else {
        deepDiveHtml = `
          <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <span class="text-[11px] text-slate-500 dark:text-slate-400">ต้องการเฉลยละเอียดพร้อมแหล่งอ้างอิงจริง?</span>
            <button type="button" onclick="switchPage('pricing')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition cursor-pointer">
              <svg class="w-3.5 h-3.5 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>เจาะลึกด้วย Perplexity + แหล่งอ้างอิง</span>
              <span class="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9.5px] font-black leading-none">PRO</span>
            </button>
          </div>`;
      }
    }

    expBox.innerHTML = `
      ${disputeBannerHtml}
      <div class="flex items-center gap-2 flex-wrap">
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${badgeStyle}">
          <i data-lucide="${badgeIcon}" class="w-3 h-3"></i>
          <span>${escapeHtml(badgeText)}</span>
        </span>
        ${verifiedBadgeHtml}
      </div>
      <div class="whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">${escapeHtml(parsed.body)}</div>
      ${sourcesHtml}
      ${deepDiveHtml}
    `;
    if (window.lucide) lucide.createIcons();
  }

  function loadDeepPerplexityExplanation() {
    const q = currentQuestions && currentQuestions[currentQuestionIndex];
    const expBox = document.getElementById('current-q-explanation');
    if (!q || !expBox) return;

    const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    const isPaidActive = Boolean(!isAdminOrAssistant && currentUserProfile?.subscription?.isPaidActive);
    if (!isAdminOrAssistant && !isPaidActive) {
      switchPage('pricing');
      return;
    }

    const cachedProExp = typeof q.explanation_pro === 'string' ? q.explanation_pro.trim() : '';
    if (cachedProExp && cachedProExp !== 'ไม่มีคำอธิบายเพิ่มเติม') {
      renderExplanationIntoBox(expBox, cachedProExp);
      expBox.classList.remove('hidden');
      return;
    }

    const deepBtn = document.getElementById('btn-lazy-deep-perplexity');
    if (deepBtn) {
      deepBtn.disabled = true;
      deepBtn.innerHTML = `<svg class="w-3.5 h-3.5 animate-spin shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg><span>Perplexity กำลังค้นแหล่งอ้างอิง...</span>`;
    }
    askAiTutorWithProvider('perplexity', false);
  }
  window.loadDeepPerplexityExplanation = loadDeepPerplexityExplanation;

  function askAiTutorCurrent(evt) {
    if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
    const q = currentQuestions[currentQuestionIndex];
    if (!q) return;
    const expBox = document.getElementById('current-q-explanation');
    const btn = document.getElementById('current-q-tutor-btn');
    if (!btn || !expBox) return;

    const cachedExp = typeof q.explanation === 'string' ? q.explanation.trim() : '';
    const cachedProExp = typeof q.explanation_pro === 'string' ? q.explanation_pro.trim() : '';
    const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    const isPaidActive = Boolean(!isAdminOrAssistant && currentUserProfile?.subscription?.isPaidActive);

    if (isAdminOrAssistant) {
      const adminPreview = (cachedProExp && cachedProExp !== 'ไม่มีคำอธิบายเพิ่มเติม') ? cachedProExp : cachedExp;
      if (adminPreview && adminPreview !== 'ไม่มีคำอธิบายเพิ่มเติม') {
        renderExplanationIntoBox(expBox, adminPreview);
        expBox.classList.remove('hidden');
      }
      const dd = document.getElementById('ai-tutor-model-dropdown');
      if (dd) dd.classList.toggle('hidden');
      return;
    }

    if (isPaidActive) {
      // 2-Layer Flow for PRO: show Layer 1 (3.1) first, or generate Layer 1 (3.1) if empty; Perplexity is Lazy-Loaded via button below
      if (cachedExp && cachedExp !== 'ไม่มีคำอธิบายเพิ่มเติม') {
        renderExplanationIntoBox(expBox, cachedExp);
        expBox.classList.remove('hidden');
        return;
      }
      askAiTutorWithProvider('gemini', false);
      return;
    }

    if (cachedExp && cachedExp !== 'ไม่มีคำอธิบายเพิ่มเติม') {
      renderExplanationIntoBox(expBox, cachedExp);
      expBox.classList.remove('hidden');
      return;
    }

    askAiTutorWithProvider('auto', false);
  }

  function askAiTutorWithProvider(provider = 'auto', forceRegenerate = true) {
    closeAiTutorDropdown();
    const q = currentQuestions[currentQuestionIndex];
    if (!q) return;
    const expBox = document.getElementById('current-q-explanation');
    const btn = document.getElementById('current-q-tutor-btn');
    if (!btn || !expBox) return;

    const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    const loadingText = provider === 'perplexity'
      ? 'Perplexity กำลังค้นแหล่งอ้างอิง...'
      : provider === 'claude'
        ? 'Claude กำลังวิเคราะห์เฉลย...'
        : provider === 'gemini'
          ? 'Gemini กำลังวิเคราะห์เฉลย...'
          : 'AI กำลังวิเคราะห์เฉลย...';

    const targetIdx = currentQuestionIndex;
    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>${loadingText}</span>`;
    if (window.lucide) lucide.createIcons();

    google.script.run
      .withSuccessHandler(txt => {
        btn.disabled = false;
        btn.innerHTML = `
          <i data-lucide="sparkles" class="w-4 h-4"></i>
          <span>ดูคำอธิบายเฉลย (AI Tutor)</span>
          <i id="current-q-tutor-chevron" data-lucide="chevron-down" class="${isAdminOrAssistant ? '' : 'hidden '}w-3.5 h-3.5 opacity-75"></i>
        `;
        if (window.lucide) lucide.createIcons();
        if (txt) {
          const isPaidNow = Boolean(!isAdminOrAssistant && currentUserProfile?.subscription?.isPaidActive);
          if (isPaidNow) {
            q.explanation_pro = txt;
            if (!q.explanation) q.explanation = txt;
          } else {
            q.explanation = txt;
          }
          if (Array.isArray(originalExamQuestions)) {
            const origQ = originalExamQuestions.find(oq => (q.id && oq.id === q.id) || (oq.row === q.row));
            if (origQ) {
              if (isPaidNow) {
                origQ.explanation_pro = txt;
                if (!origQ.explanation) origQ.explanation = txt;
              } else {
                origQ.explanation = txt;
              }
            }
          }
          if (currentQuestionIndex === targetIdx) {
            renderExplanationIntoBox(expBox, txt);
            expBox.classList.remove('hidden');
          }
        }
      })
      .withFailureHandler(err => {
        btn.disabled = false;
        btn.innerHTML = `
          <i data-lucide="sparkles" class="w-4 h-4"></i>
          <span>ดูคำอธิบายเฉลย (AI Tutor)</span>
          <i id="current-q-tutor-chevron" data-lucide="chevron-down" class="${isAdminOrAssistant ? '' : 'hidden '}w-3.5 h-3.5 opacity-75"></i>
        `;
        if (window.lucide) lucide.createIcons();
        const errMsg = err?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ AI';
        if (err?.code === 'AI_DAILY_LIMIT_REACHED' || /30\s*ข้อ/.test(errMsg)) {
          Swal.fire({
            title: 'โควต้าเฉลย AI ฟรีวันนี้ครบแล้ว',
            html: `<p class="text-xs sm:text-sm text-slate-600 leading-relaxed">${escapeHtml(errMsg)}</p>`,
            icon: 'info',
            showCancelButton: true,
            confirmButtonText: 'ดูแพ็กเกจ (เริ่ม ฿99)',
            cancelButtonText: 'ไว้คราวหน้า',
            confirmButtonColor: '#4f46e5'
          }).then(res => {
            if (res.isConfirmed && typeof switchPage === 'function') {
              switchPage('pricing');
            }
          });
          return;
        }
        Swal.fire('ไม่สามารถขอคำอธิบายได้', errMsg, 'error');
      })
      .generateExplanation(q.row || 0, q, {
        provider,
        forceRegenerate,
        batchId: q.originBatchId || q.batchId || (currentExamBatch && !currentExamBatch.isVirtual ? currentExamBatch.batchId : '')
      });
  }

  if (typeof document !== 'undefined' && !window._aiTutorOutsideClickBound) {
    window._aiTutorOutsideClickBound = true;
    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('current-q-tutor-wrap');
      if (wrap && !wrap.contains(e.target)) closeAiTutorDropdown();
    });
  }

  // =========================================================================
  // Admin Quick Edit Slide-Over Drawer (0 ms, Staged Queue + Batch Confirm on Exit)
  // =========================================================================
  const PENDING_QUICK_EDITS_SS_KEY = 'quizsilo_pending_quick_edits_v1';
  let pendingAdminQuickEdits = (() => {
    try {
      const raw = sessionStorage.getItem(PENDING_QUICK_EDITS_SS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  })();

  function _savePendingQuickEditsToSession() {
    try {
      sessionStorage.setItem(PENDING_QUICK_EDITS_SS_KEY, JSON.stringify(pendingAdminQuickEdits));
    } catch (_) {}
    syncPendingQuickEditsBadge();
  }

  function syncPendingQuickEditsBadge() {
    const btn = document.getElementById('btn-exam-pending-edits');
    const lbl = document.getElementById('btn-exam-pending-edits-label');
    const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    const count = Object.keys(pendingAdminQuickEdits || {}).length;
    if (!btn) return;
    if (isAdminOrAssistant && count > 0) {
      btn.classList.remove('hidden');
      if (lbl) lbl.textContent = `รอบันทึก ${count} ข้อ`;
    } else {
      btn.classList.add('hidden');
    }
  }

  function _populateQuickEditMajorDropdown(selectedMajor) {
    const majorSel = document.getElementById('qe-major');
    if (!majorSel) return '';
    const majorMap = (typeof window !== 'undefined' && window.QUIZSILO_MAJOR_SUB_CATEGORIES_MAP) || {};
    const majors = Object.keys(majorMap);
    majorSel.innerHTML = majors.map(m => `<option value="${escapeHtml(m)}">วิชาเอก${escapeHtml(m)}</option>`).join('');
    const chosen = majors.includes(selectedMajor) ? selectedMajor : (majors.includes('สังคมศึกษา') ? 'สังคมศึกษา' : (majors[0] || ''));
    if (chosen) majorSel.value = chosen;
    return chosen;
  }

  function _populateQuickEditSubCatOptions(mainCat, selectedSub, questionTextForGuess = '', forcedMajor = '') {
    const subSel = document.getElementById('qe-subcat');
    const majorWrap = document.getElementById('qe-major-wrap');
    if (!subSel) return;

    const isMajorCat = mainCat === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)';
    const majorMap = (typeof window !== 'undefined' && window.QUIZSILO_MAJOR_SUB_CATEGORIES_MAP) || {};
    let activeMajor = '';
    let list = [];

    if (isMajorCat && Object.keys(majorMap).length > 0) {
      if (majorWrap) majorWrap.classList.remove('hidden');
      const inferredMajor = typeof window.extractMajorFromSubCategory === 'function'
        ? window.extractMajorFromSubCategory(selectedSub)
        : '';
      activeMajor = _populateQuickEditMajorDropdown(forcedMajor || inferredMajor || 'สังคมศึกษา');
      list = majorMap[activeMajor] || [];
    } else {
      if (majorWrap) majorWrap.classList.add('hidden');
      const subMap = (typeof window !== 'undefined' && window.QUIZSILO_SUB_CATEGORIES_MAP) || {};
      list = subMap[mainCat] || [];
    }

    const aiLabel = isMajorCat && activeMajor
      ? `✨ ให้ AI วิเคราะห์สาระย่อยของเอก${activeMajor} (ตอนบันทึก)`
      : '✨ ให้ AI วิเคราะห์หมวดย่อยอัตโนมัติ (ตอนบันทึก)';
    let html = `<option value="__AUTO_AI__">${escapeHtml(aiLabel)}</option>`;
    list.forEach(s => {
      const display = (isMajorCat && s.includes(' : ')) ? s.split(' : ').slice(1).join(' : ') : s;
      html += `<option value="${escapeHtml(s)}">${escapeHtml(display)}</option>`;
    });
    if (list.length === 0) {
      html += `<option value="ทั่วไป">ทั่วไป</option>`;
    }
    subSel.innerHTML = html;

    if (selectedSub === '__AUTO_AI__') {
      subSel.value = '__AUTO_AI__';
    } else if (selectedSub && list.includes(selectedSub)) {
      subSel.value = selectedSub;
    } else if (typeof normalizeQuestionCategoryAndSub === 'function' && (questionTextForGuess || activeMajor)) {
      const guessed = normalizeQuestionCategoryAndSub(mainCat, selectedSub || '', questionTextForGuess, activeMajor).subCategory;
      subSel.value = list.includes(guessed) ? guessed : '__AUTO_AI__';
    } else {
      subSel.value = '__AUTO_AI__';
    }
  }

  function populateExamQuickEditDrawer(idx) {
    const q = currentQuestions && currentQuestions[idx];
    if (!q) return;

    const titleEl = document.getElementById('qe-drawer-title');
    if (titleEl) {
      const origTxt = (currentExamBatch && currentExamBatch.isVirtual && q.origQNo) ? ` • ต้นฉบับ #${q.origQNo}` : '';
      titleEl.textContent = `แก้ไขข้อที่ ${idx + 1}/${currentQuestions.length}${origTxt}`;
    }

    const catSel = document.getElementById('qe-cat');
    const mainCats = (typeof window !== 'undefined' && window.QUIZSILO_MAIN_CATEGORIES) || [
      'ความสามารถในการคิดวิเคราะห์',
      'ทักษะภาษาอังกฤษ',
      'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
      'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
      'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
      'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา'
    ];
    if (catSel) {
      const sixCats = mainCats.slice(0, 6);
      catSel.innerHTML = sixCats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      const curCat = (q.category || '').split('|')[0].trim();
      catSel.value = sixCats.includes(curCat) ? curCat : sixCats[0];
    }

    const editKey = q.id || `${(currentExamBatch && currentExamBatch.batchId) || 'B'}#${q.origQNo || q.row || idx}`;
    const existingStaged = pendingAdminQuickEdits[editKey];
    const targetSub = existingStaged && existingStaged.autoAiSubCategory ? '__AUTO_AI__' : (q.subCategory || '');
    const stagedMajorHint = existingStaged?.majorHint || '';
    _populateQuickEditSubCatOptions(catSel ? catSel.value : q.category, targetSub, q.text || '', stagedMajorHint);

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setVal('qe-text', q.text || '');
    if (typeof renderQuickEditCrossCheckReport === 'function') {
      renderQuickEditCrossCheckReport(idx);
    }
    setVal('qe-a', q.a || '');
    setVal('qe-b', q.b || '');
    setVal('qe-c', q.c || '');
    setVal('qe-d', q.d || '');
    setVal('qe-e', q.e || '');
    setVal('qe-f', q.f || '');
    setVal('qe-g', q.g || '');
    setVal('qe-h', q.h || '');
    setVal('qe-explanation', (q.explanation && q.explanation !== 'ไม่มีคำอธิบายเพิ่มเติม') ? q.explanation : '');

    const extraWrap = document.getElementById('qe-extra-choices-wrap');
    if (extraWrap) {
      const hasExtra = Boolean(q.e || q.f || q.g || q.h || ['จ', 'ฉ', 'ช', 'ซ'].includes(String(q.answer || '').trim()));
      extraWrap.classList.toggle('hidden', !hasExtra);
    }

    const ansSel = document.getElementById('qe-answer');
    const freeCb = document.getElementById('qe-is-free');
    const isFree = Boolean(q.isFreeQuestion || q.answer === 'FREE');
    if (ansSel) ansSel.value = isFree ? 'FREE' : (q.answer || 'ก');
    if (freeCb) freeCb.checked = isFree;

    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function openExamQuickEditDrawer() {
    const isAdminOrAssistant = currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
    if (!isAdminOrAssistant) return;
    const drawer = document.getElementById('exam-quick-edit-drawer');
    if (!drawer) return;
    populateExamQuickEditDrawer(currentQuestionIndex);
    drawer.classList.remove('hidden');
  }

  function closeExamQuickEditDrawer() {
    const drawer = document.getElementById('exam-quick-edit-drawer');
    if (drawer) drawer.classList.add('hidden');
  }

  function handleQuickEditCatChange() {
    const catSel = document.getElementById('qe-cat');
    const textEl = document.getElementById('qe-text');
    if (!catSel) return;
    // 0 ms instant keyword-based guess (falls back to __AUTO_AI__ if unsure)
    _populateQuickEditSubCatOptions(catSel.value, '', textEl ? textEl.value : '');
  }

  function handleQuickEditMajorChange() {
    const catSel = document.getElementById('qe-cat');
    const majorSel = document.getElementById('qe-major');
    const textEl = document.getElementById('qe-text');
    if (!catSel || !majorSel) return;
    _populateQuickEditSubCatOptions(catSel.value, '__AUTO_AI__', textEl ? textEl.value : '', majorSel.value);
  }

  function predictQuickEditSubCatNow() {
    const catSel = document.getElementById('qe-cat');
    const majorSel = document.getElementById('qe-major');
    const subSel = document.getElementById('qe-subcat');
    const textEl = document.getElementById('qe-text');
    const btn = document.getElementById('btn-qe-ai-subcat');
    if (!catSel || !subSel || !btn) return;
    const majorHint = (catSel.value === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' && majorSel) ? majorSel.value : '';

    btn.disabled = true;
    btn.innerHTML = `<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i><span>กำลังวิเคราะห์...</span>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();

    google.script.run
      .withSuccessHandler(res => {
        btn.disabled = false;
        btn.innerHTML = `<i data-lucide="sparkles" class="w-3 h-3"></i><span>AI วิเคราะห์ให้</span>`;
        if (typeof lucide !== 'undefined') lucide.createIcons();
        if (res && res.success && res.subCategory) {
          const opts = Array.from(subSel.options).map(o => o.value);
          if (opts.includes(res.subCategory)) {
            subSel.value = res.subCategory;
            showToast('success', `✨ AI แนะนำ: ${res.subCategory}`);
          }
        }
      })
      .withFailureHandler(() => {
        btn.disabled = false;
        btn.innerHTML = `<i data-lucide="sparkles" class="w-3 h-3"></i><span>AI วิเคราะห์ให้</span>`;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      })
      .predictSubCategoryWithAi(catSel.value, textEl ? textEl.value : '', {
        a: document.getElementById('qe-a')?.value || '',
        b: document.getElementById('qe-b')?.value || '',
        c: document.getElementById('qe-c')?.value || '',
        d: document.getElementById('qe-d')?.value || ''
      }, majorHint);
  }

  function stageCurrentExamQuickEdit() {
    const q = currentQuestions && currentQuestions[currentQuestionIndex];
    if (!q) return;

    const getVal = (id) => (document.getElementById(id)?.value ?? '');
    const newCat = getVal('qe-cat').trim() || q.category || 'ทั่วไป';
    const majorHint = newCat === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' ? getVal('qe-major').trim() : '';
    const rawSub = getVal('qe-subcat').trim();
    const isAutoAiSub = rawSub === '__AUTO_AI__';
    const newSub = isAutoAiSub
      ? (typeof normalizeQuestionCategoryAndSub === 'function' ? normalizeQuestionCategoryAndSub(newCat, '', getVal('qe-text'), majorHint).subCategory : (q.subCategory || 'ทั่วไป'))
      : rawSub;
    const newText = getVal('qe-text').trim();
    const newA = getVal('qe-a').trim();
    const newB = getVal('qe-b').trim();
    const newC = getVal('qe-c').trim();
    const newD = getVal('qe-d').trim();
    const newE = getVal('qe-e').trim();
    const newF = getVal('qe-f').trim();
    const newG = getVal('qe-g').trim();
    const newH = getVal('qe-h').trim();
    const isFree = Boolean(document.getElementById('qe-is-free')?.checked) || getVal('qe-answer') === 'FREE';
    const newAns = isFree ? 'FREE' : (getVal('qe-answer') || 'ก');
    const newExp = getVal('qe-explanation').trim();

    const changedFields = [];
    if (newCat !== (q.category || '')) changedFields.push(`หมวดหลัก → ${newCat}`);
    if (isAutoAiSub) changedFields.push('หมวดย่อย → ✨ AI วิเคราะห์ตอนบันทึก');
    else if (newSub !== (q.subCategory || '')) changedFields.push(`หมวดย่อย → ${newSub}`);
    if (newText !== (q.text || '')) changedFields.push('โจทย์');
    if (newA !== (q.a || '') || newB !== (q.b || '') || newC !== (q.c || '') || newD !== (q.d || '') || newE !== (q.e || '') || newF !== (q.f || '') || newG !== (q.g || '') || newH !== (q.h || '')) {
      changedFields.push('ตัวเลือก');
    }
    if (newAns !== (q.answer || '') || isFree !== Boolean(q.isFreeQuestion)) {
      changedFields.push(`เฉลย ${q.answer || '-'} → ${newAns}`);
    }
    if (newExp !== (q.explanation || '')) changedFields.push('คำอธิบาย');

    if (changedFields.length === 0) {
      closeExamQuickEditDrawer();
      showToast('info', 'ไม่มีการเปลี่ยนแปลงในข้อนี้');
      return;
    }

    // Mutate current question in RAM immediately (zero answer wipe, live grading uses new answer immediately!)
    q.category = newCat;
    q.subCategory = newSub;
    q.text = newText;
    q.a = newA; q.b = newB; q.c = newC; q.d = newD;
    q.e = newE; q.f = newF; q.g = newG; q.h = newH;
    q.answer = newAns;
    q.isFreeQuestion = isFree;
    q.explanation = newExp;

    // Also update matching item in originalExamQuestions if present
    if (Array.isArray(originalExamQuestions)) {
      const origQ = originalExamQuestions.find(oq => (q.id && oq.id === q.id) || (oq.row === q.row));
      if (origQ) Object.assign(origQ, { category: newCat, subCategory: newSub, text: newText, a: newA, b: newB, c: newC, d: newD, e: newE, f: newF, g: newG, h: newH, answer: newAns, isFreeQuestion: isFree, explanation: newExp });
    }

    const editKey = q.id || `${(currentExamBatch && currentExamBatch.batchId) || 'B'}#${q.origQNo || q.row || currentQuestionIndex}`;
    pendingAdminQuickEdits[editKey] = {
      id: q.id || null,
      batchId: q.originBatchId || q.batchId || (currentExamBatch && !currentExamBatch.isVirtual ? currentExamBatch.batchId : null),
      questionNo: q.origQNo || q.row || (currentQuestionIndex + 1),
      displaySeq: currentQuestionIndex + 1,
      category: newCat,
      majorHint,
      subCategory: newSub,
      autoAiSubCategory: isAutoAiSub,
      text: newText,
      a: newA, b: newB, c: newC, d: newD, e: newE, f: newF, g: newG, h: newH,
      answer: newAns,
      explanation: newExp,
      isFreeQuestion: isFree,
      summaryChanges: changedFields
    };
    _savePendingQuickEditsToSession();

    // Live refresh current question UI (keeps userAnswers & timer untouched!)
    closeExamQuickEditDrawer();
    renderCurrentQuestion();
    updateExamSidebar();
    showToast('success', `✅ เก็บข้อ #${currentQuestionIndex + 1} เข้าคิวรอบันทึกแล้ว (${Object.keys(pendingAdminQuickEdits).length} ข้อ)`);
  }

  function guardExitWithPendingQuickEdits(proceedFn) {
    const items = Object.values(pendingAdminQuickEdits || {});
    if (items.length === 0) {
      if (typeof proceedFn === 'function') proceedFn();
      return;
    }

    const listHtml = items.map(it => `
      <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-left text-xs space-y-0.5">
        <div class="font-extrabold text-slate-800">ข้อที่ ${it.displaySeq || it.questionNo}${it.id ? ` <span class="text-[10px] font-mono text-slate-400">(${escapeHtml(String(it.id).slice(-12))})</span>` : ''}</div>
        <div class="text-[11px] text-brand-700 font-semibold">${(it.summaryChanges || []).map(c => escapeHtml(c)).join(' • ')}</div>
      </div>
    `).join('');

    Swal.fire({
      title: `ยืนยันบันทึกการแก้ไข ${items.length} ข้อ?`,
      html: `
        <div class="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">${listHtml}</div>
        <p class="text-[11px] text-slate-500 mt-3">หากยืนยัน ระบบจะบันทึกการแก้ไขทั้งหมดลงฐานข้อมูลรวดเดียวใน 1 ครั้ง</p>
      `,
      icon: 'question',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: `💾 บันทึกทั้งหมด (${items.length} ข้อ)`,
      denyButtonText: 'ไม่บันทึกแล้วออก',
      cancelButtonText: 'อยู่หน้านี้ต่อ',
      confirmButtonColor: '#4f46e5',
      denyButtonColor: '#ef4444',
      customClass: { popup: 'rounded-3xl' }
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: `กำลังบันทึกการแก้ไข ${items.length} ข้อ...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(saveRes => {
            Swal.close();
            if (saveRes && saveRes.success) {
              pendingAdminQuickEdits = {};
              _savePendingQuickEditsToSession();
              if (typeof _masteryAnalyticsCache !== 'undefined') _masteryAnalyticsCache = null;
              showToast('success', `💾 บันทึกการแก้ไข ${saveRes.updatedCount || items.length} ข้อลงฐานข้อมูลเรียบร้อยแล้ว!`);
              if (typeof proceedFn === 'function') proceedFn();
            } else {
              Swal.fire('บันทึกไม่สำเร็จ', saveRes?.error || 'กรุณาลองใหม่อีกครั้ง', 'error');
            }
          })
          .withFailureHandler(err => {
            Swal.close();
            Swal.fire('เกิดข้อผิดพลาด', err?.message || String(err), 'error');
          })
          .saveQuickEditedQuestions(items, currentUserProfile);
      } else if (res.isDenied) {
        pendingAdminQuickEdits = {};
        _savePendingQuickEditsToSession();
        if (typeof proceedFn === 'function') proceedFn();
      }
    });
  }

  function confirmAndFlushQuickEdits() {
    guardExitWithPendingQuickEdits(() => {});
  }

  function toggleExamMoreMenu(e) {
    if (e) e.stopPropagation();
    const dd = document.getElementById('exam-more-menu-dropdown');
    if (dd) dd.classList.toggle('hidden');
  }

  function closeExamMoreMenu() {
    const dd = document.getElementById('exam-more-menu-dropdown');
    if (dd) dd.classList.add('hidden');
  }

  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('exam-more-menu-wrap');
    const dd = document.getElementById('exam-more-menu-dropdown');
    if (dd && !dd.classList.contains('hidden') && wrap && !wrap.contains(e.target)) {
      dd.classList.add('hidden');
    }
  });

  // =========================================================================
  // Admin Background Batch Cross-Check Engine V2 (1+1: Gemini 3.1 -> Perplexity)
  // =========================================================================
  window._examCrossCheckResults = window._examCrossCheckResults || Object.create(null);
  window._examCrossCheckRunning = false;
  window._examCrossCheckCancel = false;
  window._examCrossCheckRunId = window._examCrossCheckRunId || 0;

  function resetExamCrossCheckState() {
    window._examCrossCheckRunId = (window._examCrossCheckRunId || 0) + 1;
    window._examCrossCheckCancel = true;
    window._examCrossCheckRunning = false;
    window._examCrossCheckResults = Object.create(null);
    const bar = document.getElementById('exam-crosscheck-status-bar');
    if (bar) bar.classList.add('hidden');
    const qeReport = document.getElementById('qe-crosscheck-report');
    if (qeReport) {
      qeReport.classList.add('hidden');
      qeReport.innerHTML = '';
    }
  }
  window.resetExamCrossCheckState = resetExamCrossCheckState;

  function _isQuestionAlreadyDoubleVerified(q) {
    if (!q) return false;
    return Number(q.verifyLevel ?? q.verify_level ?? 0) >= 2 || q.sourceType === 'ยืนยันแล้ว (2 ชั้น)';
  }

  function _extractCrossCheckCitations(resJson) {
    const urls = [];
    const addUrl = (u) => {
      const s = String(u || '').trim();
      if (!s || !/^https?:\/\//i.test(s)) return;
      if (!urls.includes(s)) urls.push(s);
    };
    if (Array.isArray(resJson?.citations)) resJson.citations.forEach(addUrl);
    const msg = resJson?.choices?.[0]?.message;
    if (Array.isArray(msg?.annotations)) {
      msg.annotations.forEach((ann) => {
        if (ann?.url_citation?.url) addUrl(ann.url_citation.url);
        else if (ann?.url) addUrl(ann.url);
      });
    }
    return urls.slice(0, 6);
  }

  function _formatCrossCheckPayload({ provider, label, body, sources = [] }) {
    const cleanBody = String(body || '').trim();
    if (!cleanBody) return '';
    if (typeof window.formatAiExplanationPayload === 'function') {
      return window.formatAiExplanationPayload(provider, label, cleanBody, sources, { status: 'verified' });
    }
    const srcBlock = sources.length > 0 ? `\n\n[SOURCES]\n${sources.join('\n')}` : '';
    return `[[AI_META:${provider}|${label}|verified]]\n${cleanBody}${srcBlock}`;
  }

  function _updateCrossCheckStatusBar({ visible = true, running = false, done = 0, total = 0, passed = 0, flagged = 0, skipped = 0 }) {
    const bar = document.getElementById('exam-crosscheck-status-bar');
    const spin = document.getElementById('exam-cc-spin-icon');
    const txt = document.getElementById('exam-cc-status-text');
    const prog = document.getElementById('exam-cc-progress-bar');
    const counts = document.getElementById('exam-cc-summary-counts');
    const stopBtn = document.getElementById('btn-exam-cc-stop');
    if (!bar) return;

    bar.classList.toggle('hidden', !visible);
    if (!visible) return;

    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 100;
    if (prog) prog.style.width = pct + '%';

    if (spin) {
      if (running) {
        spin.classList.add('animate-spin');
        spin.innerHTML = '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>';
      } else {
        spin.classList.remove('animate-spin');
        spin.innerHTML = '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>';
      }
    }
    if (txt) {
      txt.textContent = running
        ? `Cross-Check ${done}/${total} ข้อ...`
        : (window._examCrossCheckCancel ? `หยุดแล้ว (${done}/${total} ข้อ)` : `Cross-Check เสร็จสิ้น (${total} ข้อ)`);
    }
    if (stopBtn) {
      stopBtn.textContent = running ? 'หยุด' : 'ซ่อน';
      stopBtn.onclick = running ? stopExamBatchCrossCheck : () => bar.classList.add('hidden');
    }
    if (counts) {
      counts.innerHTML = `
        <span class="text-emerald-700 dark:text-emerald-400">ผ่าน ✓✓ ${passed}${skipped > 0 ? ` (+ข้าม ${skipped})` : ''}</span>
        <span class="${flagged > 0 ? 'text-amber-700 dark:text-amber-400 font-extrabold' : 'text-slate-400'}">รอตรวจ ${flagged} ข้อ</span>
      `;
    }
  }

  async function _callExamCrossCheckModel(modelId, q, token, isPerplexity = false) {
    const prompt = isPerplexity
      ? `คุณคือผู้เชี่ยวชาญข้อสอบครูผู้ช่วย สพฐ. จงวิเคราะห์โจทย์และค้นหาข้อมูลยืนยันจากแหล่งราชการหรือแหล่งวิชาการที่เชื่อถือได้ เลือกคำตอบที่ถูกต้องที่สุดเพียง 1 ข้อ (ก, ข, ค, หรือ ง) พร้อมคำอธิบายภาษาไทยที่ชัดเจน ครบถ้วน (อธิบายหลักการ/ข้อกฎหมายสำคัญ และเหตุผลที่ตัวเลือกอื่นไม่ถูกต้อง) ตอบเป็น JSON เท่านั้น:
{"answer": "ก|ข|ค|ง", "explanation": "คำอธิบายละเอียดพร้อมสาระสำคัญ"}

โจทย์: ${q.text || ''}
ก. ${q.a || ''}
ข. ${q.b || ''}
ค. ${q.c || ''}
ง. ${q.d || ''}`
      : `คุณคือผู้เชี่ยวชาญข้อสอบครูผู้ช่วย สพฐ. จงวิเคราะห์โจทย์ด้วยตนเอง (ห้ามเดาสุ่ม) และเลือกคำตอบที่ถูกต้องที่สุดเพียง 1 ข้อ (ก, ข, ค, หรือ ง) พร้อมคำอธิบายเหตุผลภาษาไทยกระชับเข้าใจง่าย 3-4 บรรทัด ตอบเป็น JSON เท่านั้น:
{"answer": "ก|ข|ค|ง", "explanation": "คำอธิบายเหตุผลสั้นกระชับ ชัดเจน"}

โจทย์: ${q.text || ''}
ก. ${q.a || ''}
ข. ${q.b || ''}
ค. ${q.c || ''}
ง. ${q.d || ''}`;

    const headers = {
      'Content-Type': 'application/json',
      'X-QS-Purpose': 'admin_crosscheck'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const payload = {
      model: modelId,
      temperature: 0.1,
      max_tokens: isPerplexity ? 900 : 480,
      messages: [{ role: 'user', content: prompt }]
    };
    if (isPerplexity) {
      payload.web_search_options = { search_context_size: 'low' };
    }

    const res = await fetch('/api/openrouter', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || data?.error || `HTTP ${res.status}`);
    const raw = data?.choices?.[0]?.message?.content || '';
    const sources = isPerplexity ? _extractCrossCheckCitations(data) : [];
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        const ans = String(parsed.answer || '').trim().match(/[กขคง]/)?.[0] || '?';
        const expl = String(parsed.explanation || parsed.reason || '').trim();
        return { answer: ans, explanation: expl, sources, model: modelId };
      } catch (_) {}
    }
    const fallbackAns = raw.match(/[กขคง]/)?.[0] || '?';
    return { answer: fallbackAns, explanation: raw.slice(0, 400).trim(), sources, model: modelId };
  }

  async function _persistQuestionDoubleVerifyToDb(q, newExplanation, options = {}) {
    if (typeof sbClient === 'undefined' || !sbClient || !q || !q.id) return;
    const { overwriteExplanation = false, explanationPro = '' } = options;
    const verifierLabel = (currentUserProfile && (currentUserProfile.name || currentUserProfile.email)) || 'admin';
    const hasExistingExpl = q.explanation && q.explanation.trim().length > 10 && q.explanation.trim() !== 'ไม่มีคำอธิบายเพิ่มเติม';
    const patchFull = {
      verify_level: 2,
      verified_by: verifierLabel,
      verified_at: new Date().toISOString(),
      source_type: 'ยืนยันแล้ว (2 ชั้น)'
    };
    const patchFallback = { source_type: 'ยืนยันแล้ว (2 ชั้น)' };
    if ((overwriteExplanation || !hasExistingExpl) && newExplanation && newExplanation.trim().length > 10) {
      patchFull.explanation = newExplanation.trim();
      patchFallback.explanation = newExplanation.trim();
      q.explanation = newExplanation.trim();
    }
    if (explanationPro && explanationPro.trim().length > 10) {
      patchFull.explanation_pro = explanationPro.trim();
      q.explanation_pro = explanationPro.trim();
    }
    try {
      const { error } = await sbClient.from('questions').update(patchFull).eq('id', q.id);
      if (error) {
        await sbClient.from('questions').update(patchFallback).eq('id', q.id);
      }
      window.__quizsiloPoolMetaCache = null;
    } catch (err) {
      console.warn('Cross-Check DB persist warning:', err?.message || err);
    }
  }

  function stopExamBatchCrossCheck() {
    window._examCrossCheckCancel = true;
    showToast('info', 'กำลังหยุด Cross-Check หลังจบข้อปัจจุบัน...');
  }
  window.stopExamBatchCrossCheck = stopExamBatchCrossCheck;

  async function startExamBatchCrossCheck() {
    if (!currentUserProfile || (currentUserProfile.role !== 'admin' && currentUserProfile.role !== 'assistant_admin')) return;
    if (!Array.isArray(currentQuestions) || currentQuestions.length === 0) return;

    if (typeof Swal !== 'undefined' && Swal.isVisible()) Swal.close();

    if (window._examCrossCheckRunning) {
      showToast('info', 'กำลังรัน Cross-Check อยู่ในพื้นหลังแล้ว');
      return;
    }

    const queue = [];
    let skipped = 0;
    currentQuestions.forEach((q, idx) => {
      if (_isQuestionAlreadyDoubleVerified(q)) {
        skipped++;
      } else {
        queue.push({ q, idx });
      }
    });

    if (queue.length === 0) {
      showToast('success', 'ข้อสอบทุกข้อในชุดนี้ผ่านการยืนยัน 2 ชั้น (✓✓) ครบแล้ว');
      return;
    }

    let token = '';
    try {
      if (typeof sbClient !== 'undefined' && sbClient) {
        const { data: sessData } = await sbClient.auth.getSession();
        token = sessData?.session?.access_token || '';
      }
    } catch (_) {}

    const myRunId = (window._examCrossCheckRunId || 0) + 1;
    window._examCrossCheckRunId = myRunId;
    window._examCrossCheckRunning = true;
    window._examCrossCheckCancel = false;

    let done = 0;
    let passed = 0;
    let flagged = 0;
    const totalToRun = queue.length;

    _updateCrossCheckStatusBar({ visible: true, running: true, done: 0, total: totalToRun, passed: 0, flagged: 0, skipped });
    showToast('info', `เริ่ม Cross-Check ${totalToRun} ข้อในพื้นหลัง (ทำข้อสอบต่อได้เลย)`);

    let cursor = 0;
    const CONCURRENCY = 2;

    const worker = async () => {
      while (cursor < queue.length && !window._examCrossCheckCancel && window._examCrossCheckRunId === myRunId) {
        const job = queue[cursor++];
        const { q, idx } = job;
        const ccKey = q.id || `idx:${idx}`;
        const dbAns = String(q.answer || 'ก').trim();

        try {
          // Step 1: Gemini 3.1 Flash Lite blind check against DB answer
          const m31 = await _callExamCrossCheckModel('google/gemini-3.1-flash-lite', q, token, false);
          if (window._examCrossCheckRunId !== myRunId) return;

          const formatted31 = _formatCrossCheckPayload({
            provider: 'gemini',
            label: 'Gemini 3.1 Flash Lite',
            body: m31.explanation
          });

          if (m31.answer === dbAns) {
            q.verifyLevel = 2;
            q.sourceType = 'ยืนยันแล้ว (2 ชั้น)';
            await _persistQuestionDoubleVerifyToDb(q, formatted31, { overwriteExplanation: false });
            if (window._examCrossCheckRunId !== myRunId) return;
            window._examCrossCheckResults[ccKey] = {
              status: 'verified',
              dbAns,
              m31: { ...m31, formatted: formatted31 }
            };
            passed++;
          } else {
            // Step 2: Escalate mismatch to Perplexity Sonar (with citations!) + flag in Mini Grid
            let pplx = null;
            try {
              const rawPplx = await _callExamCrossCheckModel('perplexity/sonar', q, token, true);
              const formattedPplx = _formatCrossCheckPayload({
                provider: 'perplexity',
                label: 'Perplexity (มีแหล่งอ้างอิง)',
                body: rawPplx.explanation,
                sources: rawPplx.sources || []
              });
              pplx = { ...rawPplx, formatted: formattedPplx };
            } catch (pErr) {
              pplx = { answer: '?', explanation: `Perplexity error: ${pErr?.message || pErr}`, sources: [], formatted: '', model: 'perplexity/sonar' };
            }
            if (window._examCrossCheckRunId !== myRunId) return;
            window._examCrossCheckResults[ccKey] = {
              status: 'flagged',
              dbAns,
              m31: { ...m31, formatted: formatted31 },
              pplx
            };
            flagged++;
          }
        } catch (err) {
          if (window._examCrossCheckRunId !== myRunId) return;
          window._examCrossCheckResults[ccKey] = {
            status: 'flagged',
            dbAns,
            error: err?.message || String(err)
          };
          flagged++;
        }

        if (window._examCrossCheckRunId !== myRunId) return;
        done++;
        _updateCrossCheckStatusBar({ visible: true, running: true, done, total: totalToRun, passed, flagged, skipped });
        if (typeof updateExamSidebar === 'function') updateExamSidebar();
        if (idx === currentQuestionIndex && typeof renderCurrentQuestion === 'function') {
          renderCurrentQuestion();
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
    } finally {
      if (window._examCrossCheckRunId === myRunId) {
        window._examCrossCheckRunning = false;
        _updateCrossCheckStatusBar({ visible: true, running: false, done, total: totalToRun, passed, flagged, skipped });
        if (typeof updateExamSidebar === 'function') updateExamSidebar();
        if (typeof renderCurrentQuestion === 'function') renderCurrentQuestion();
        showToast(
          flagged > 0 ? 'warning' : 'success',
          `Cross-Check เสร็จสิ้น: ผ่าน ✓✓ ${passed} ข้อ • รอตรวจ ${flagged} ข้อ`
        );
      }
    }
  }
  window.startExamBatchCrossCheck = startExamBatchCrossCheck;

  function renderQuickEditCrossCheckReport(idx) {
    const box = document.getElementById('qe-crosscheck-report');
    if (!box) return;
    const q = currentQuestions && currentQuestions[idx];
    if (!q) {
      box.classList.add('hidden');
      return;
    }
    const ccKey = q.id || `idx:${idx}`;
    const res = window._examCrossCheckResults && window._examCrossCheckResults[ccKey];
    if (!res) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }

    if (res.status === 'verified') {
      box.className = 'rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 p-3 space-y-1.5 text-xs';
      box.innerHTML = `
        <div class="flex items-center gap-1.5 font-extrabold text-emerald-800 dark:text-emerald-300">
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>
          <span>Gemini 3.1 ยืนยันตรงเฉลย (ข้อ ${escapeHtml(res.dbAns)})</span>
        </div>
        <div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">บันทึกยืนยัน 2 ชั้น (✓✓) เรียบร้อยแล้ว</div>
      `;
      return;
    }

    const ans31 = res.m31?.answer || '?';
    const pplxAns = res.pplx?.answer || '?';
    const canApply31 = ['ก', 'ข', 'ค', 'ง'].includes(ans31);
    const canApplyPplx = ['ก', 'ข', 'ค', 'ง'].includes(pplxAns);
    const pplxSources = Array.isArray(res.pplx?.sources) ? res.pplx.sources : [];
    const pplxLinksHtml = pplxSources.length > 0
      ? `<div class="flex flex-wrap items-center gap-1 pt-1">
           <span class="text-[10px] font-bold text-slate-500">แหล่งอ้างอิง:</span>
           ${pplxSources.map((url, sIdx) => {
             let host = 'ลิงก์อ้างอิง';
             try { host = new URL(url).hostname.replace(/^www\./i, ''); } catch (_) {}
             return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 text-[10px] font-semibold hover:underline">[${sIdx + 1}] ${escapeHtml(host)}</a>`;
           }).join('')}
         </div>`
      : '';

    box.className = 'rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 p-3 space-y-2.5 text-xs';
    box.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 font-extrabold text-amber-900 dark:text-amber-200">
          <svg class="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
          <span>Cross-Check พบความขัดแย้ง (DB: ข้อ ${escapeHtml(res.dbAns)})</span>
        </div>
      </div>
      ${res.error ? `<div class="text-[11px] text-rose-700 font-semibold">${escapeHtml(res.error)}</div>` : `
        <div class="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-200 bg-white/85 dark:bg-slate-900/60 p-2.5 rounded-xl border border-amber-200/70 dark:border-amber-800/50">
          <div><b class="text-sky-700 dark:text-sky-300">Gemini 3.1 Lite:</b> ข้อ <span class="font-black">${escapeHtml(ans31)}</span> — ${escapeHtml((res.m31?.explanation || '-').slice(0, 220))}</div>
          ${res.pplx ? `<div class="pt-1.5 border-t border-amber-200/60 dark:border-amber-800/50"><b class="text-emerald-700 dark:text-emerald-300">Perplexity Sonar:</b> ข้อ <span class="font-black text-emerald-700 dark:text-emerald-300">${escapeHtml(pplxAns)}</span> — ${escapeHtml(res.pplx.explanation || '-')}${pplxLinksHtml}</div>` : ''}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-0.5">
          <button type="button" onclick="applyCrossCheckChoiceToQuickEdit(${idx}, 'gemini31')" ${canApply31 ? '' : 'disabled'}
            class="px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-[11px] font-extrabold cursor-pointer transition text-center">
            เฉลยตาม 3.1 (ข้อ ${escapeHtml(ans31)})
          </button>
          <button type="button" onclick="applyCrossCheckChoiceToQuickEdit(${idx}, 'perplexity')" ${canApplyPplx ? '' : 'disabled'}
            class="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-extrabold cursor-pointer transition text-center">
            เฉลยตาม Perplexity (ข้อ ${escapeHtml(pplxAns)})
          </button>
          <button type="button" id="btn-qe-explain-db-${idx}" onclick="generateDbAlignedExplanationInQuickEdit(${idx})"
            class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-extrabold cursor-pointer transition text-center">
            พยายามอธิบายตาม DB (3.1)
          </button>
        </div>
        <div class="pt-0.5">
          <button type="button" onclick="confirmQuickEditDoubleVerify(${idx})" class="w-full px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-300 text-[11px] font-extrabold cursor-pointer transition">
            ✓✓ ยืนยันข้อนี้ถูกต้องแล้ว (บันทึกตามฟอร์มด้านล่าง)
          </button>
        </div>
      `}
    `;
  }
  window.renderQuickEditCrossCheckReport = renderQuickEditCrossCheckReport;

  function applyCrossCheckChoiceToQuickEdit(idx, sourceMode) {
    const q = currentQuestions && currentQuestions[idx];
    if (!q) return;
    const ccKey = q.id || `idx:${idx}`;
    const res = window._examCrossCheckResults && window._examCrossCheckResults[ccKey];
    if (!res) return;

    const picked = sourceMode === 'perplexity' ? res.pplx : res.m31;
    if (!picked) return;

    const ansEl = document.getElementById('qe-answer');
    const explEl = document.getElementById('qe-explanation');
    if (ansEl && ['ก', 'ข', 'ค', 'ง'].includes(picked.answer)) {
      ansEl.value = picked.answer;
    }
    if (explEl && (picked.formatted || picked.explanation)) {
      explEl.value = picked.formatted || picked.explanation;
    }
    const label = sourceMode === 'perplexity' ? 'Perplexity (พร้อมลิงก์อ้างอิง)' : 'Gemini 3.1';
    showToast('success', `นำเฉลยตาม ${label} (ข้อ ${picked.answer}) ใส่ฟอร์มแล้ว`);
  }
  window.applyCrossCheckChoiceToQuickEdit = applyCrossCheckChoiceToQuickEdit;

  async function generateDbAlignedExplanationInQuickEdit(idx) {
    const q = currentQuestions && currentQuestions[idx];
    if (!q) return;
    const btn = document.getElementById(`btn-qe-explain-db-${idx}`);
    const ansEl = document.getElementById('qe-answer');
    const explEl = document.getElementById('qe-explanation');
    const dbAns = String(q.answer || 'ก').trim();

    if (ansEl && ['ก', 'ข', 'ค', 'ง'].includes(dbAns)) ansEl.value = dbAns;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '3.1 กำลังเขียนคำอธิบาย...';
    }

    try {
      let token = '';
      if (typeof sbClient !== 'undefined' && sbClient) {
        const { data: sessData } = await sbClient.auth.getSession();
        token = sessData?.session?.access_token || '';
      }
      const prompt = `คุณคือผู้เชี่ยวชาญข้อสอบครูผู้ช่วย สพฐ. ข้อสอบข้อนี้เฉลยที่ถูกต้องคือ "ข้อ ${dbAns}" จงเขียนคำอธิบายเหตุผลภาษาไทยที่ชัดเจน กระชับ 3-4 บรรทัด เพื่ออธิบายว่าทำไม "ข้อ ${dbAns}" จึงเป็นคำตอบที่ถูกต้อง (ตอบเป็นข้อความคำอธิบายตรง ๆ ไม่ต้องใส่ JSON หรือคำนำ):

โจทย์: ${q.text || ''}
ก. ${q.a || ''}
ข. ${q.b || ''}
ค. ${q.c || ''}
ง. ${q.d || ''}`;

      const headers = { 'Content-Type': 'application/json', 'X-QS-Purpose': 'admin_crosscheck' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/openrouter', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: 'google/gemini-3.1-flash-lite',
          temperature: 0.2,
          max_tokens: 480,
          messages: [{ role: 'user', content: prompt }]
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || data?.error || `HTTP ${res.status}`);
      const rawText = String(data?.choices?.[0]?.message?.content || '').trim();
      const formatted = _formatCrossCheckPayload({
        provider: 'gemini',
        label: 'Gemini 3.1 Flash Lite',
        body: rawText
      });
      if (explEl && formatted) {
        explEl.value = formatted;
      }
      showToast('success', `Gemini 3.1 เขียนคำอธิบายตามเฉลย DB (ข้อ ${dbAns}) เรียบร้อยแล้ว`);
    } catch (err) {
      showToast('error', `เขียนคำอธิบายไม่สำเร็จ: ${err?.message || err}`);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'พยายามอธิบายตาม DB (3.1)';
      }
    }
  }
  window.generateDbAlignedExplanationInQuickEdit = generateDbAlignedExplanationInQuickEdit;

  async function confirmQuickEditDoubleVerify(idx) {
    const q = currentQuestions && currentQuestions[idx];
    if (!q) return;
    const ccKey = q.id || `idx:${idx}`;
    const ansEl = document.getElementById('qe-answer');
    const explEl = document.getElementById('qe-explanation');
    const explVal = explEl ? String(explEl.value || '').trim() : '';
    const nextAns = ansEl ? String(ansEl.value || '').trim() : (q.answer || 'ก');
    if (['ก', 'ข', 'ค', 'ง'].includes(nextAns)) {
      q.answer = nextAns;
    }
    q.verifyLevel = 2;
    q.sourceType = 'ยืนยันแล้ว (2 ชั้น)';

    const isPerplexityExpl = explVal.includes('Perplexity') || explVal.includes('[SOURCES]');
    await _persistQuestionDoubleVerifyToDb(q, explVal, {
      overwriteExplanation: Boolean(explVal),
      explanationPro: isPerplexityExpl ? explVal : ''
    });

    if (typeof sbClient !== 'undefined' && sbClient && q.id && ['ก', 'ข', 'ค', 'ง'].includes(nextAns)) {
      try {
        await sbClient.from('questions').update({ answer: nextAns }).eq('id', q.id);
      } catch (_) {}
    }

    window._examCrossCheckResults[ccKey] = {
      status: 'verified',
      dbAns: q.answer || 'ก'
    };
    renderQuickEditCrossCheckReport(idx);
    if (typeof updateExamSidebar === 'function') updateExamSidebar();
    if (typeof renderCurrentQuestion === 'function') renderCurrentQuestion();
    showToast('success', 'ยืนยัน 2 ชั้น (✓✓) และบันทึกเฉลยเรียบร้อยแล้ว');
  }
  window.confirmQuickEditDoubleVerify = confirmQuickEditDoubleVerify;



  // ==========================================
  // Question Issue Reporting (Flagged Questions)
  // ==========================================
  function getIssueTypeLabel(type) {
    const map = {
      'ANSWER_WRONG': '❌ เฉลยไม่ถูกต้อง (ผิดข้อ)',
      'QUESTION_UNCLEAR': '❓ โจทย์ไม่ชัดเจน / ข้อมูลตกหล่น',
      'TYPO_ERROR': '🔤 พิมพ์ผิด / ตัวเลือกไม่ครบ',
      'CHOICE_DUPLICATE': '🔄 ตัวเลือกซ้ำ / ไม่มีข้อที่ถูก',
      'OTHER': '📝 อื่นๆ'
    };
    return map[type] || type || 'ข้อบกพร่อง';
  }

  function openFlagQuestionModal() {
    if (!currentQuestions || currentQuestions.length === 0 || !currentExamBatch) {
      showToast('info', 'ไม่พบข้อสอบที่กำลังทำอยู่');
      return;
    }
    const qIndex = currentQuestionIndex;
    const q = currentQuestions[qIndex];
    if (!q) return;

    const isVirtual = Boolean(currentExamBatch.isVirtual);
    const targetBatchId = (isVirtual && (q.originBatchId || q.batchId))
      ? (q.originBatchId || q.batchId)
      : currentExamBatch.batchId;
    const targetBatchName = (isVirtual && q.originBatchName)
      ? q.originBatchName
      : (currentExamBatch.batchName || '');
    const targetQText = q.text || q.question || '';
    const targetQId = q.id || (isVirtual ? (q.origQNo || null) : (q.row || null));
    const targetQIdx = (isVirtual && q.origQNo)
      ? Math.max(0, parseInt(q.origQNo, 10) - 1)
      : qIndex;

    if (!targetBatchId || String(targetBatchId).startsWith('VIRTUAL-')) {
      Swal.fire('ไม่สามารถรายงานข้อนี้ได้', 'ไม่พบรหัสชุดข้อสอบต้นฉบับของข้อนี้', 'warning');
      return;
    }

    const qSnippet = targetQText.replace(/\[IMG:[^\]]+\]/g, '[รูปภาพ]').replace(/\s+/g, ' ').slice(0, 150) + (targetQText.length > 150 ? '...' : '');

    Swal.fire({
      title: `<div class="flex items-center gap-2 text-rose-600 font-extrabold text-base text-left">
        <i data-lucide="flag" class="w-5 h-5 text-rose-600"></i>
        <span>รายงานข้อสอบหรือเฉลยมีปัญหา</span>
      </div>`,
      html: `
        <div class="text-left text-xs space-y-3 pt-2">
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
            <div class="font-bold text-slate-700 mb-1 flex items-center justify-between gap-2">
              <span>ข้อที่ ${qIndex + 1} จาก ${currentQuestions.length}${isVirtual && q.origQNo ? ` (ต้นฉบับ #${escapeHtml(q.origQNo)})` : ''}</span>
              <span class="text-[10px] text-slate-400 font-mono truncate max-w-[160px]" title="${escapeHtml(targetBatchName)}">${escapeHtml(targetBatchName)}</span>
            </div>
            <div class="text-slate-600 line-clamp-3 leading-relaxed">${escapeHtml(qSnippet)}</div>
          </div>

          <div>
            <label class="block font-bold text-slate-700 mb-1.5">เลือกประเภทปัญหาที่พบ <span class="text-rose-500">*</span></label>
            <select id="flag-issue-type" class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500">
              <option value="ANSWER_WRONG">❌ เฉลยไม่ถูกต้อง (ผิดข้อ)</option>
              <option value="QUESTION_UNCLEAR">❓ โจทย์ไม่ชัดเจน / ข้อมูลตกหล่น</option>
              <option value="TYPO_ERROR">🔤 พิมพ์ผิด / ตัวเลือกไม่ครบ</option>
              <option value="CHOICE_DUPLICATE">🔄 ตัวเลือกซ้ำ / ไม่มีข้อที่ถูก</option>
              <option value="OTHER">📝 อื่นๆ (ระบุในรายละเอียด)</option>
            </select>
          </div>

          <div>
            <label class="block font-bold text-slate-700 mb-1.5">รายละเอียดเพิ่มเติม (ไม่บังคับ แต่ช่วยแอดมินได้มาก)</label>
            <textarea id="flag-user-note" rows="3" placeholder="เช่น ข้อนี้เฉลย ก. แต่ที่ถูกต้องควรเป็น ค. ตาม พ.ร.บ. มาตรา 12..." class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 resize-none"></textarea>
          </div>
          <div class="text-[11px] text-slate-400 leading-relaxed">
            💡 ขอบคุณที่ร่วมพัฒนาคลังข้อสอบ รายงานของคุณจะถูกส่งไปยังผู้ดูแลระบบเพื่อตรวจสอบแก้ไข
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: '🚩 ส่งรายงาน',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' },
      didOpen: () => {
        if (window.lucide) lucide.createIcons();
      },
      preConfirm: () => {
        const typeEl = document.getElementById('flag-issue-type');
        const noteEl = document.getElementById('flag-user-note');
        return {
          issueType: typeEl ? typeEl.value : 'ANSWER_WRONG',
          userNote: noteEl ? noteEl.value.trim() : ''
        };
      }
    }).then(res => {
      if (res.isConfirmed && res.value) {
        Swal.fire({
          title: 'กำลังส่งรายงาน...',
          allowOutsideClick: false,
          didOpen: () => Swal.showLoading()
        });

        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              if (r.isAutoHidden) {
                Swal.fire({
                  icon: 'warning',
                  title: 'ขอบคุณสำหรับการรายงาน 🙏',
                  html: `รายงานของคุณถูกบันทึกแล้ว<br><br><span class="text-xs text-slate-600">เนื่องจากชุดข้อสอบนี้มีผู้ใช้รายงานสะสมครบ ${r.flagCount} ครั้ง ระบบจึงได้ซ่อนชุดข้อสอบนี้จากคลังชั่วคราวเพื่อรอให้ Admin เข้ามาตรวจสอบแก้ไข</span>`,
                  confirmButtonColor: '#4f46e5',
                  confirmButtonText: 'รับทราบ',
                  customClass: { popup: 'rounded-3xl' }
                });
              } else {
                showToast('success', '🚩 ส่งรายงานเรียบร้อยแล้ว ขอบคุณที่ช่วยตรวจทานครับ!', 4000);
              }
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.error) || 'ไม่สามารถส่งรายงานได้', 'error');
            }
          })
          .withFailureHandler(err => {
            Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error');
          })
          .reportQuestionIssue(
            targetBatchId,
            targetQIdx,
            targetQId,
            targetQText,
            res.value.issueType,
            res.value.userNote,
            currentUserProfile
          );
      }
    });
  }

  /* ------------------------------------------------------------
   * ระบบ Review & Edit (Split-Screen & Base64 Viewer)
   * ---------------------------------------------------------- */

  // ---- Isolated Document Zoom Helper ----
  function zoomPreview(delta) {
    previewZoomLevel = Math.min(Math.max(previewZoomLevel + delta, 0.5), 2.5);
    applyPreviewZoom();
  }

  function resetPreviewZoom() {
    previewZoomLevel = 1.0;
    applyPreviewZoom();
  }

  function applyPreviewZoom() {
    const target = document.getElementById('review-zoom-target');
    const label = document.getElementById('zoom-level-text');
    if (target) {
      target.style.transform = 'scale(' + previewZoomLevel + ')';
    }
    if (label) {
      label.textContent = Math.round(previewZoomLevel * 100) + '%';
    }
  }

  function handleReviewCategoryChange() {
    const select = document.getElementById('review-batch-category-select');
    const customBox = document.getElementById('review-custom-category-box');
    const customInput = document.getElementById('review-custom-category-input');
    if (!select || !customBox) return;

    if (select.value === 'OTHER') {
      customBox.classList.remove('hidden');
      if (customInput) customInput.focus();
    } else {
      customBox.classList.add('hidden');
    }
  }

  function setupReviewHeaderMeta(batch) {
    if (!batch) return;
    const nameInput = document.getElementById('review-batch-name-input');
    const catSelect = document.getElementById('review-batch-category-select');
    const customBox = document.getElementById('review-custom-category-box');
    const customInput = document.getElementById('review-custom-category-input');

    if (nameInput) {
      nameInput.value = (batch.batchName && batch.batchName !== '[รอ AI ตั้งชื่อ]') ? batch.batchName : '';
    }

    if (catSelect) {
      const currentCat = (batch.batchCategory ? batch.batchCategory.split('|')[0].trim() : '');
      let hasOption = false;
      for (let i = 0; i < catSelect.options.length; i++) {
        if (catSelect.options[i].value === currentCat) {
          catSelect.selectedIndex = i;
          hasOption = true;
          break;
        }
      }

      if (!hasOption && currentCat) {
        catSelect.value = 'OTHER';
        if (customBox) customBox.classList.remove('hidden');
        if (customInput) {
          customInput.value = currentCat.startsWith('อื่นๆ:') ? currentCat.replace(/^อื่นๆs*[:-]?s*/, '') : currentCat;
        }
      } else {
        if (customBox) customBox.classList.add('hidden');
        if (customInput) customInput.value = '';
      }
    }

    // Configure batch flag alert banner
    const flagAlert = document.getElementById('review-batch-flag-alert');
    const flagCountPill = document.getElementById('review-flag-count-pill');
    const autoHiddenPill = document.getElementById('review-auto-hidden-pill');
    if (flagAlert) {
      const bFlagCount = Number(batch.flagCount || 0);
      const isAutoHidden = Boolean(batch.autoHidden || bFlagCount >= 10);
      if (bFlagCount > 0 || isAutoHidden) {
        flagAlert.classList.remove('hidden');
        if (flagCountPill) flagCountPill.textContent = `${bFlagCount}/10 ครั้ง`;
        if (autoHiddenPill) {
          if (isAutoHidden) autoHiddenPill.classList.remove('hidden');
          else autoHiddenPill.classList.add('hidden');
        }
      } else {
        flagAlert.classList.add('hidden');
      }
    }
  }

  function openReviewMode(batchId) {
    const batch = (typeof findAnyBatchById === 'function')
      ? findAnyBatchById(batchId)
      : allBatches.find(b => b.batchId === batchId);
    if (!batch) return;

    const isBatchOwner = isOwner(batch);
    if (currentUserProfile && currentUserProfile.role !== 'admin' && !isBatchOwner) {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะเจ้าของชุดข้อสอบหรือผู้ดูแลระบบเท่านั้นที่สามารถตรวจข้อสอบนี้ได้', 'warning');
      return;
    }

    currentExamBatch = batch;
    Swal.fire({ title: 'กำลังดึงข้อมูลต้นฉบับและรายงานข้อสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    Promise.all([
      new Promise((resolve, reject) => {
        google.script.run
          .withSuccessHandler(resolve)
          .withFailureHandler(reject)
          .getQuestionsByBatch(batchId);
      }),
      new Promise((resolve) => {
        google.script.run
          .withSuccessHandler(resolve)
          .withFailureHandler(() => resolve({ success: true, flags: [], pendingFlags: [] }))
          .getBatchFlags(batchId);
      })
    ]).then(([questions, flagsRes]) => {
      Swal.close();
      if (!questions || questions.length === 0) {
        Swal.fire('ไม่พบข้อมูล', 'ชุดข้อสอบนี้ไม่มีรายการโจทย์', 'info');
        return;
      }

      const pendingFlags = (flagsRes && flagsRes.pendingFlags) ? flagsRes.pendingFlags : [];
      const flagsByQuestionId = {};
      const flagsByQuestionIndex = {};
      pendingFlags.forEach(f => {
        const fQid = (f.questionId !== undefined && f.questionId !== null && String(f.questionId).trim() !== '')
          ? String(f.questionId).trim()
          : '';
        if (fQid) {
          if (!flagsByQuestionId[fQid]) flagsByQuestionId[fQid] = [];
          flagsByQuestionId[fQid].push(f);
        } else if (f.questionIndex !== undefined && f.questionIndex !== null) {
          const qIdx = Number(f.questionIndex);
          if (!flagsByQuestionIndex[qIdx]) flagsByQuestionIndex[qIdx] = [];
          flagsByQuestionIndex[qIdx].push(f);
        }
      });

      questions.forEach((q, idx) => {
        const matched = [];
        const seenLedger = new Set();
        const pushUnique = (arr) => {
          (arr || []).forEach(fl => {
            const key = fl.ledgerId || `${fl.createdAt}-${fl.issueType}`;
            if (!seenLedger.has(key)) {
              seenLedger.add(key);
              matched.push(fl);
            }
          });
        };
        if (q.id) pushUnique(flagsByQuestionId[String(q.id).trim()]);
        if (q.row !== undefined && q.row !== null) pushUnique(flagsByQuestionId[String(q.row).trim()]);
        pushUnique(flagsByQuestionIndex[idx]);

        q.flagReports = matched;
        q.flagCount = matched.length; // จำนวนครั้งที่ข้อนี้โดนรายงาน
        if (matched.length > 0) {
          q.flaggedReport = matched[0];
          // Unverify this question so admin/owner must re-verify it!
          q.isVerified = false;
        } else {
          q.flaggedReport = null;
        }
      });

      // ซิงค์ยอดรายงานค้างจริงเข้ากับ Header Banner ทันที
      batch.flagCount = pendingFlags.length;
      if (pendingFlags.length < 10 && batch.autoHidden) {
        batch.autoHidden = false;
      }

      currentQuestions = questions;
      setupReviewHeaderMeta(batch);
      resetPreviewZoom();
      renderReviewFiles(batch.sourceFiles);
      renderReviewForm(questions);
      switchReviewMobileTab('questions');
      switchPage('review');
    }).catch(err => {
      Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error');
    });
  }

  // [แก้ข้อ 2] ดึงรูปภาพทั้งหมดมาเรนเดอร์เรียงกัน

  // ---- ข้อ 3: Render PDF ทุกหน้าด้วย PDF.js ----
  async function renderPdfAllPages(dataUri, containerEl) {
    if (typeof pdfjsLib === 'undefined') {
      containerEl.innerHTML = '<div class="p-4 text-center text-amber-400 text-xs">กำลังโหลดตัวอ่าน PDF กรุณารอสักครู่...</div>';
      return;
    }
    try {
      const loadingTask = pdfjsLib.getDocument({ url: dataUri });
      const pdf = await loadingTask.promise;
      containerEl.innerHTML = '';
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.className = 'w-full rounded-lg shadow-sm mb-2 block';
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        containerEl.appendChild(canvas);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      }
    } catch (err) {
      containerEl.innerHTML = '<div class="p-4 text-center text-rose-400 text-xs">ไม่สามารถแสดง PDF ได้: ' + err.message + '</div>';
    }
  }

  function renderReviewFiles(sourceFilesJson) {
    const previewContainer = document.getElementById('review-file-preview-container');
    const container = document.getElementById('review-zoom-target') || previewContainer;
    const infoBox = document.getElementById('review-file-info');
    let fileIds = [];
    try { fileIds = JSON.parse(sourceFilesJson || '[]'); } catch(e) {}

    if (fileIds.length === 0) {
      if (infoBox) infoBox.textContent = 'ไม่พบไฟล์ต้นฉบับ';
      container.innerHTML = `<div class="p-6 text-center text-slate-400 text-sm flex flex-col items-center gap-2"><i data-lucide="image-off" class="w-8 h-8"></i> ไม่พบไฟล์ต้นฉบับในระบบ<br>(อาจถูกลบไปแล้วหรือพ้นระยะ 24 ชม.)</div>`;
      lucide.createIcons();
      return;
    }

    if (infoBox) infoBox.textContent = `ไฟล์แนบทั้งหมด: ${fileIds.length} ไฟล์`;
    
    // เคลียร์ container และสร้างที่ใส่รูปรอไว้
    container.innerHTML = '';
    // ลบคลาสที่ล็อคความสูงออก เพื่อให้ภาพเรียงยาวลงมาและเลื่อน(Scroll)ได้อิสระ
    

    fileIds.forEach((id) => {
      const imgWrap = document.createElement('div');
      imgWrap.id = `preview-file-${id}`;
      imgWrap.className = 'w-full mb-3 bg-slate-800 rounded-lg flex items-center justify-center min-h-[200px]';
      imgWrap.innerHTML = `<div class="flex flex-col items-center justify-center text-slate-400 text-xs gap-2 py-8"><i data-lucide="loader-2" class="w-5 h-5 animate-spin"></i> โหลดภาพ...</div>`;
      container.appendChild(imgWrap);

      google.script.run
        .withSuccessHandler(res => {
          const target = document.getElementById(`preview-file-${id}`);
          if (!target) return;
          if (!res.success) {
            target.innerHTML = `<div class="p-4 text-center text-rose-400 text-xs">${escapeHtml(res.message)}</div>`;
            return;
          }
          if (res.mimeType === 'application/pdf') {
            target.innerHTML = '<div class="w-full p-2 space-y-2" id="pdf-pages-' + id + '"></div>';
            renderPdfAllPages(res.dataUri, document.getElementById('pdf-pages-' + id));
          } else if (res.mimeType && (res.mimeType.startsWith('text/') || res.mimeType === 'text/plain' || res.mimeType === 'text/markdown')) {
            target.className = 'w-full mb-3 rounded-xl overflow-hidden';
            let rawText = '';
            try {
              const base64Str = (res.dataUri || '').split(',')[1] || '';
              rawText = decodeBase64Utf8(base64Str);
            } catch(e) {
              rawText = 'ไม่สามารถอ่านข้อความได้: ' + e.message;
            }
            const lineCount = rawText ? rawText.split('\n').length : 0;
            target.innerHTML = `
              <div class="w-full p-4 bg-slate-900 text-slate-100 rounded-xl font-mono text-xs sm:text-sm leading-relaxed overflow-x-auto whitespace-pre-wrap select-text border border-slate-700 shadow-inner">
                <div class="text-[11px] text-slate-400 border-b border-slate-800 pb-2 mb-3 flex items-center justify-between">
                  <span class="flex items-center gap-1.5 font-bold text-slate-300">
                    <i data-lucide="file-text" class="w-4 h-4 text-brand-400"></i>
                    <span>${escapeHtml(res.fileName || 'ไฟล์ข้อสอบต้นฉบับ')}</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">${escapeHtml(res.mimeType)}</span>
                  </span>
                  <span class="text-[10px] text-slate-500">${lineCount} บรรทัด</span>
                </div>
                ${escapeHtml(rawText)}
              </div>`;
            lucide.createIcons();
          } else {
            target.innerHTML = `<img src="${res.dataUri}" alt="ไฟล์ต้นฉบับ" class="w-full h-auto object-contain rounded-lg shadow-sm">`;
          }
        })
        .withFailureHandler(err => {
          const target = document.getElementById(`preview-file-${id}`);
          if (target) target.innerHTML = `<div class="p-4 text-center text-rose-400 text-xs">ดึงไฟล์ไม่สำเร็จ</div>`;
        })
        .getFileBase64ForReview(id);
    });
    
    setTimeout(() => lucide.createIcons(), 100);
  }

  function parseExtraChoicesFromText(text) {
    const extracted = { a: '', b: '', c: '', d: '', e: '', f: '', g: '', h: '' };
    if (!text || typeof text !== 'string') return extracted;
    const regex = /(?:^|\s|\n)(?:([กขคงจฉชซ])[\.\)]|(?:\(([กขคงจฉชซ])\)))\s*([\s\S]*?)(?=(?:(?:^|\s|\n)(?:[กขคงจฉชซ][\.\)]|(?:\([กขคงจฉชซ]\)))|$))/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      const char = match[1] || match[2];
      const content = (match[3] || '').trim();
      if (char === 'ก') extracted.a = content;
      else if (char === 'ข') extracted.b = content;
      else if (char === 'ค') extracted.c = content;
      else if (char === 'ง') extracted.d = content;
      else if (char === 'จ') extracted.e = content;
      else if (char === 'ฉ') extracted.f = content;
      else if (char === 'ช') extracted.g = content;
      else if (char === 'ซ') extracted.h = content;
    }
    return extracted;
  }

  // [แก้ข้อ 5] เพิ่ม Grid ตัวเลขด้านบนฟอร์ม
  function renderReviewForm(questions) {
    document.getElementById('review-total-q').textContent = `${questions.length} ข้อ`;
    const container = document.getElementById('review-questions-form-container');

    // นับประเภทความผิดปกติและตรวจจับ OMR
    let countInvalid = 0;
    let countAmber = 0;
    let countNeedImg = 0;
    let isOmrDetected = false;
    if (currentExamBatch && currentExamBatch.sourceSummary && currentExamBatch.sourceSummary.includes('ตาราง OMR')) {
      isOmrDetected = true;
    }

    questions.forEach(q => {
      const meta = getSourceFlagMeta(q.sourceType);
      if (meta.type === 'INVALID') countInvalid++;
      else if (meta.isFlag) countAmber++;
      if (String(q.text || '').includes('[🖼️') && parseQuestionRichContent(q.text).imageUrls.length === 0) countNeedImg++;
      if (q.sourceType && q.sourceType.includes('OMR')) isOmrDetected = true;
    });

    // แสดง Alert Banner สรุปผลการตรวจสอบเฉลย (Section 5)
    const bannerEl = document.getElementById('review-alert-banner');
    if (bannerEl) {
      if (countInvalid > 0 || countAmber > 0 || countNeedImg > 0 || isOmrDetected) {
        bannerEl.className = 'rounded-xl p-3 border text-xs bg-amber-50/90 border-amber-300 text-amber-900 shadow-2xs space-y-1 block';
        let bannerHtml = `
          <div class="flex items-center gap-1.5 font-bold">
            <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-600 shrink-0"></i>
            <span>สรุปการตรวจสอบความสมบูรณ์ของเฉลย:</span>
          </div>
          <div class="text-[11px] text-amber-800 pl-5 space-y-0.5">
        `;
        if (isOmrDetected) {
          bannerHtml += `<div>• <b>ตรวจพบตารางแรเงา (OMR):</b> ตรวจสอบระดับความเข้มของช่องแรเงาเทียบกับไฟล์ทางซ้าย</div>`;
        }
        if (countNeedImg > 0) {
          bannerHtml += `<div>• <b>ข้อที่ต้องแนบรูปภาพ (สัญลักษณ์ 🖼️):</b> พบ ${countNeedImg} ข้อ (กด <b>✂️ ครอปจากไฟล์</b> หรือ <b>🖼️ อัปโหลดรูป</b> ได้เลย)</div>`;
        }
        if (countInvalid > 0) {
          bannerHtml += `<div>• <b>ข้อผิดพลาด/ไม่ตรงช้อยส์ (ปุ่มสีแดง):</b> พบ ${countInvalid} ข้อ (โปรดระบุช้อยส์ที่ถูกต้อง)</div>`;
        }
        if (countAmber > 0) {
          bannerHtml += `<div>• <b>ข้อที่ต้องตรวจทาน/ไม่มีเฉลยในเอกสาร (ปุ่มสีส้ม):</b> พบ ${countAmber} ข้อ (AI แนะนำคำตอบเบื้องต้น)</div>`;
        }
        bannerHtml += `
            <div class="text-[10px] text-amber-700 font-medium pt-0.5">💡 คลิกหมายเลขข้อในแถบ Mini Grid ด้านล่างเพื่อเลื่อนไปยังข้อนั้นได้ทันที</div>
          </div>
        `;
        bannerEl.innerHTML = bannerHtml;
      } else {
        bannerEl.className = 'rounded-xl p-2.5 border text-xs bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs flex items-center gap-2 block';
        bannerEl.innerHTML = `<i data-lucide="check-circle" class="w-4 h-4 text-emerald-600 shrink-0"></i><span><b>เฉลยสมบูรณ์ 100%:</b> ทุกข้อดึงมาจากไฟล์ต้นฉบับอย่างถูกต้อง ไม่พบจุดบกพร่อง</span>`;
      }
    }

    // สร้างส่วนของ Mini Grid เพื่อคลิกเลื่อนลงไปแก้ไขข้อที่ AI ท้วงติงได้ง่ายๆ
    let gridHtml = `<div class="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded-xl shadow-inner max-h-[120px] overflow-y-auto custom-scrollbar">`;
    questions.forEach((q, idx) => {
      const meta = getSourceFlagMeta(q.sourceType);
      const isVer = !!q.isVerified;
      const isFlagged = Boolean(q.flaggedReport || (q.flagReports && q.flagReports.length > 0));
      const flagCountOnQ = q.flagCount || (q.flagReports ? q.flagReports.length : (q.flaggedReport ? 1 : 0));
      const needsImgFlag = String(q.text || '').includes('[🖼️') && parseQuestionRichContent(q.text).imageUrls.length === 0;
      const flagBadge = isFlagged
        ? `<span class="absolute -top-1.5 -right-1.5 text-[9px] font-black bg-rose-600 text-white rounded-full w-4 h-4 flex items-center justify-center shadow-xs ring-1 ring-white" title="ข้อนี้ถูกรายงานข้อบกพร่อง ${flagCountOnQ} ครั้ง">${flagCountOnQ}</span>`
        : (meta.isFlag ? ('<span class="absolute -top-1 -right-1 text-[10px]" title="' + meta.tooltip + '">⚠️</span>') : '');
      const imgGridBadge = `<span id="review-grid-img-badge-${idx}" class="${needsImgFlag ? '' : 'hidden '}absolute -top-1.5 -left-1.5 text-[10px] bg-amber-400 text-amber-950 rounded-full w-4 h-4 flex items-center justify-center shadow-xs ring-1 ring-white" title="ข้อนี้ต้องแนบรูปภาพประกอบ">🖼️</span>`;
      let bgClass = isFlagged
        ? 'bg-rose-50 text-rose-700 border-rose-300 ring-2 ring-rose-400 font-black'
        : (isVer ? 'bg-sky-500 text-white border-sky-600' : meta.gridCls);
      const dispNo = q.qNo || q.no || (idx + 1);
      gridHtml += `<button id="review-grid-btn-${idx}" type="button" onclick="document.getElementById('review-q-item-${idx}').scrollIntoView({behavior: 'smooth', block: 'center'})" class="relative h-8 rounded-lg font-bold text-xs ${bgClass} border hover:opacity-90 transition-all shadow-sm">${dispNo}${imgGridBadge}${flagBadge}</button>`;
    });
    gridHtml += '</div>';

    // สร้างส่วนของฟอร์มรายการข้อสอบ พร้อมแสดงหลักฐานหน้า/บริเวณที่ใช้สกัด (Evidence)
    let formHtml = questions.map((q, idx) => {
      const meta = getSourceFlagMeta(q.sourceType);
      const isVer = !!q.isVerified;
      const isFlagged = Boolean(q.flaggedReport || (q.flagReports && q.flagReports.length > 0));
      const flagCountOnQ = q.flagCount || (q.flagReports ? q.flagReports.length : (q.flaggedReport ? 1 : 0));
      const isFree = !!q.isFreeQuestion || q.answer === 'FREE';
      const dispNo = q.qNo || q.no || (idx + 1);
      
      let borderStyle = isFlagged
        ? 'border-rose-400 bg-rose-50/20 ring-1 ring-rose-300'
        : (isVer ? 'border-sky-400 bg-sky-50/40' : meta.cardBorder);
      let flagBadge = isFlagged
        ? `<span class="px-2 py-0.5 rounded text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">🚩 ถูกรายงาน ${flagCountOnQ} ครั้ง</span>`
        : `<span class="px-2 py-0.5 rounded text-[10px] border ${meta.badgeCls}">${meta.label}</span>`;
      let freeBadge = `<span id="review-free-badge-${idx}" class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 ${isFree ? '' : 'hidden'}">🎁 ข้อฟรี</span>`;

      // Three-Tier Auto-Detection Engine (กฎตรวจจับ 3 ชั้น)
      // Tier 1: ดึงจากฟิลด์ q.a - q.h
      let valA = String(q.a || '').trim();
      let valB = String(q.b || '').trim();
      let valC = String(q.c || '').trim();
      let valD = String(q.d || '').trim();
      let valE = String(q.e || '').trim();
      let valF = String(q.f || '').trim();
      let valG = String(q.g || '').trim();
      let valH = String(q.h || '').trim();

      // Tier 3: Regex Smart Extraction Fallback สกัดช้อยส์จากตัวโจทย์หากช่องยังว่าง
      if (!valE || !valF || !valG || !valH || !valA || !valB || !valC || !valD) {
        const textExtracted = parseExtraChoicesFromText(q.text);
        if (!valA && textExtracted.a) valA = textExtracted.a;
        if (!valB && textExtracted.b) valB = textExtracted.b;
        if (!valC && textExtracted.c) valC = textExtracted.c;
        if (!valD && textExtracted.d) valD = textExtracted.d;
        if (!valE && textExtracted.e) valE = textExtracted.e;
        if (!valF && textExtracted.f) valF = textExtracted.f;
        if (!valG && textExtracted.g) valG = textExtracted.g;
        if (!valH && textExtracted.h) valH = textExtracted.h;
      }

      // Tier 2: ตรวจจากเฉลย (Answer-Driven Expansion) เช่น เฉลยคือ 'ฉ' ให้กางช่อง จ และ ฉ ทันที!
      const ansUpper = String(q.answer || '').trim();
      const isAnsExtra = ['จ', 'ฉ', 'ช', 'ซ'].includes(ansUpper);
      const hasExtra = !!(valE || valF || valG || valH || isAnsExtra);

      // Admin / Assistant Exclusive: ปุ่มเตรียมโปรโมท
      const isAdminOrAssistant = currentUserProfile && 
        (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin');
      let promoBtnReviewHtml = '';
      if (isAdminOrAssistant) {
        const batchId = currentExamBatch?.batchId || '';
        const qId = q.row || idx;
        const pStatus = getQuestionPromoStatus(batchId, qId);
        if (pStatus.isPromoted) {
          promoBtnReviewHtml = `
            <button type="button" onclick="togglePromoQueueFromReview(${idx})" class="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200 flex items-center gap-1 transition-all cursor-pointer" title="โปรโมทแล้วเมื่อ ${pStatus.dateStr} (คลิกเพื่อเปิดสตูดิโอ)">
              <span>✅ โปรโมทแล้ว</span>
            </button>
          `;
        } else if (pStatus.isQueued) {
          promoBtnReviewHtml = `
            <button type="button" onclick="togglePromoQueueFromReview(${idx})" class="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 flex items-center gap-1 transition-all cursor-pointer" title="อยู่ในคิวเตรียมโปรโมท (คลิกเพื่อเปิดสตูดิโอ)">
              <span>⏳ ในคิวโปรโมท</span>
            </button>
          `;
        } else {
          promoBtnReviewHtml = `
            <button type="button" onclick="togglePromoQueueFromReview(${idx})" class="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 flex items-center gap-1 transition-all cursor-pointer" title="เพิ่มข้อนี้เข้าคิวเตรียมโปรโมท">
              <i data-lucide="pin" class="w-3 h-3 text-indigo-600"></i>
              <span>📌 เตรียมโปรโมท</span>
            </button>
          `;
        }
      }

      return `
        <div id="review-q-item-${idx}" class="p-4 rounded-2xl border transition-all ${borderStyle} space-y-3 review-question-item" data-row="${q.row}" data-qid="${escapeHtml(q.id || '')}" data-is-free="${isFree ? 'true' : 'false'}">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <label class="inline-flex items-center cursor-pointer select-none" title="เลือกข้อนี้เพื่อลบพร้อมกันหลายข้อ">
                <input type="checkbox" class="review-select-del-cb w-4 h-4 rounded accent-rose-600 cursor-pointer" data-idx="${idx}" data-row="${q.row}" data-qid="${escapeHtml(q.id || '')}" data-disp="${dispNo}" onchange="updateReviewBulkDeleteBar()">
              </label>
              <span class="text-xs font-bold px-2.5 py-1 bg-brand-600 text-white rounded-lg shadow-sm">ข้อที่ ${dispNo}</span>
              ${flagBadge}
              ${freeBadge}
              
              <button id="btn-free-toggle-${idx}" type="button" onclick="toggleFreeQuestionItem(${idx})" class="px-2 py-0.5 rounded text-[11px] font-medium ${isFree ? 'bg-emerald-600 text-white border border-emerald-700 shadow-xs' : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'} flex items-center gap-1 transition-all" title="กำหนดเป็นข้อฟรี (กรณีโจทย์เขียน/จับคู่/รูปเสีย)">
                <i data-lucide="gift" class="w-3 h-3"></i>
                <span>${isFree ? 'ข้อฟรีแล้ว' : '🎁 ข้อฟรี'}</span>
              </button>

              <button type="button" onclick="deleteQuestionItem(${idx}, ${q.row})" class="px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 flex items-center gap-1 transition-all" title="ลบข้อนี้ทิ้งถาวร">
                <i data-lucide="trash-2" class="w-3 h-3"></i>
                <span>ลบ</span>
              </button>

              ${promoBtnReviewHtml}
            </div>
            
            <div class="flex items-center gap-1.5 flex-wrap ml-auto">
              <input type="text" value="${escapeHtml(q.category)}" onchange="refreshReviewSubCatDropdown(this)" class="text-xs px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-600 w-28 sm:w-32 review-q-cat" placeholder="หมวดหมู่">
              <select class="text-xs px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-600 max-w-[190px] sm:max-w-[230px] review-q-subcat" title="หมวดย่อย">
                ${buildReviewSubCatOptionsHtml(q.category, q.subCategory || '')}
              </select>
              <label class="flex items-center gap-1 cursor-pointer select-none" title="ตรวจสอบแล้ว">
                <input type="checkbox" class="review-verify-cb w-4 h-4 accent-emerald-600 cursor-pointer" ${q.isVerified ? 'checked' : ''} onchange="toggleVerifyItem(${idx})">
                <span class="review-verify-label text-[11px] font-semibold ${q.isVerified ? 'text-sky-600 font-bold' : 'text-slate-400'}">${q.isVerified ? 'ตรวจแล้ว' : 'ยังไม่ตรวจ'}</span>
              </label>
              ${(currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin')) ? `
                <button type="button" id="review-v2-btn-${idx}" onclick="toggleAdminDoubleVerify(${idx})"
                  class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-extrabold border transition-all cursor-pointer ${(Number(q.verifyLevel || 0) >= 2 || q.sourceType === 'ยืนยันแล้ว (2 ชั้น)') ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs' : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'}"
                  title="ยืนยันความถูกต้อง 2 ชั้น (แสดงสัญลักษณ์ ✓✓ ในห้องสอบ)">
                  <span>✓✓</span><span>${(Number(q.verifyLevel || 0) >= 2 || q.sourceType === 'ยืนยันแล้ว (2 ชั้น)') ? 'ยืนยัน 2 ชั้นแล้ว' : 'ยืนยัน 2 ชั้น'}</span>
                </button>
                <button type="button" id="review-cc-btn-${idx}" onclick="runAdminAiCrossCheck(${idx})"
                  class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-extrabold bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 border border-indigo-200 transition-all cursor-pointer"
                  title="ให้ AI 2 โมเดล (Lazy 2-Pass) ทำโจทย์แบบไม่ดูเฉลย เพื่อตรวจความแม่นยำ">
                  <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>
                  <span>Cross-Check</span>
                </button>
              ` : ''}
            </div>
          </div>

          <div id="review-crosscheck-box-${idx}" class="hidden rounded-xl border p-3 text-xs space-y-2"></div>

          ${isFlagged ? `
            <div class="p-3.5 bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-300 rounded-2xl text-xs space-y-2 shadow-2xs">
              <div class="flex items-center justify-between flex-wrap gap-2">
                <div class="flex items-center gap-1.5 font-black text-rose-800 text-xs sm:text-sm">
                  <span class="text-base">🚩</span>
                  <span>ข้อนี้ถูกรายงานข้อบกพร่องสะสม <span class="px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 font-black">${flagCountOnQ} ครั้ง</span></span>
                </div>
                <span class="text-[10px] text-rose-600 font-bold bg-white/80 px-2 py-0.5 rounded-md border border-rose-200">
                  ⚠️ ปลดสถานะตรวจแล้ว โปรดตรวจทานและแก้ไข
                </span>
              </div>
              <div class="space-y-1.5 mt-1">
                ${(q.flagReports && q.flagReports.length > 0 ? q.flagReports : [q.flaggedReport]).map((fr, frIdx) => `
                  <div class="text-slate-700 bg-white/90 p-2.5 rounded-xl border border-rose-100 text-[11px] space-y-1">
                    <div class="flex items-center justify-between text-[10px] text-slate-500 font-semibold flex-wrap gap-1">
                      <span class="text-rose-700 font-black">ครั้งที่ ${frIdx + 1}: ${getIssueTypeLabel(fr?.issueType || 'ANSWER_WRONG')}</span>
                      <span>${fr?.createdAt ? new Date(fr.createdAt).toLocaleDateString('th-TH') : ''} โดย <b>${escapeHtml(fr?.reporterName || 'ผู้เรียน')}</b></span>
                    </div>
                    ${fr?.userNote ? `<div class="italic text-slate-800 bg-rose-50/50 p-2 rounded-lg border border-rose-100/60 font-medium leading-relaxed">"${escapeHtml(fr.userNote)}"</div>` : ''}
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div id="review-free-banner-${idx}" class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs flex items-center gap-2 ${isFree ? '' : 'hidden'}">
            <span class="text-base">🎁</span>
            <span class="font-medium">ข้อนี้ถูกกำหนดเป็น <b>ข้อฟรี</b> (ในห้องสอบระบบจะให้คะแนนเต็ม 1 คะแนนแก่ผู้เรียนทุกคนโดยอัตโนมัติ)</span>
          </div>

          <div data-review-q-wrap="${idx}">
            <div class="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <div class="flex items-center gap-1.5 flex-wrap">
                <label class="block text-[11px] font-semibold text-slate-600">โจทย์ปัญหา</label>
                <span id="review-q-need-img-badge-${idx}" class="${String(q.text || '').includes('[🖼️') && parseQuestionRichContent(q.text).imageUrls.length === 0 ? '' : 'hidden '}text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">🖼️ ข้อนี้ต้องแนบรูป</span>
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" onclick="startCropFromReviewSource(${idx})" class="text-[11px] font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-200/80 transition-colors cursor-pointer">✂️ ครอปจากไฟล์</button>
                <button type="button" onclick="attachImageToReviewQuestion(${idx})" class="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-lg border border-indigo-200/80 transition-colors cursor-pointer">🖼️ อัปโหลดรูป</button>
                <button type="button" id="btn-apply-review-img-${idx}" onclick="openApplyReviewImageModal(${idx})" class="${parseQuestionRichContent(q.text).imageUrls.length > 0 ? '' : 'hidden '}text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200/80 transition-colors cursor-pointer">📋 ใช้รูปนี้กับข้ออื่น</button>
                <button type="button" id="btn-remove-review-img-${idx}" onclick="removeImageFromReviewQuestion(${idx})" class="${parseQuestionRichContent(q.text).imageUrls.length > 0 ? '' : 'hidden '}text-[11px] font-bold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2 py-0.5 rounded-lg border border-rose-200/80 transition-colors cursor-pointer">🗑️ ลบรูป</button>
              </div>
            </div>
            <div id="review-q-img-preview-${idx}" class="mb-2 flex flex-wrap gap-2 ${parseQuestionRichContent(q.text).imageUrls.length > 0 ? '' : 'hidden'}">
              ${parseQuestionRichContent(q.text).imageUrls.map(u => `<img src="${escapeHtml(u)}" class="h-20 w-auto rounded-lg border border-slate-200 object-contain bg-white p-0.5 cursor-zoom-in" onclick="previewQuestionImage('${escapeHtml(u)}')">`).join('')}
            </div>
            <textarea rows="2" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 review-q-text">${escapeHtml(q.text)}</textarea>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ก.</label>
              <input type="text" value="${escapeHtml(valA)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-a">
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ข.</label>
              <input type="text" value="${escapeHtml(valB)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-b">
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ค.</label>
              <input type="text" value="${escapeHtml(valC)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-c">
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ง.</label>
              <input type="text" value="${escapeHtml(valD)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-d">
            </div>
          </div>

          <!-- Extra choices จ, ฉ, ช, ซ -->
          <div>
            <button id="btn-extra-choices-${idx}" type="button" onclick="toggleExtraChoices(${idx})" class="text-[11px] text-brand-600 hover:text-brand-700 font-semibold flex items-center gap-1 transition-all">
              <i data-lucide="${hasExtra ? 'chevron-up' : 'plus'}" class="w-3 h-3"></i>
              <span>${hasExtra ? 'ย่อตัวเลือก จ-ซ' : '+ เพิ่มตัวเลือก (จ, ฉ, ช, ซ)'}</span>
            </button>
            <div id="review-extra-choices-${idx}" class="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-100 ${hasExtra ? '' : 'hidden'}">
              <div>
                <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">จ.</label>
                <input type="text" value="${escapeHtml(valE)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-e" placeholder="ตัวเลือก จ">
              </div>
              <div>
                <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ฉ.</label>
                <input type="text" value="${escapeHtml(valF)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-f" placeholder="ตัวเลือก ฉ">
              </div>
              <div>
                <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ช.</label>
                <input type="text" value="${escapeHtml(valG)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-g" placeholder="ตัวเลือก ช">
              </div>
              <div>
                <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">ซ.</label>
                <input type="text" value="${escapeHtml(valH)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs review-q-h" placeholder="ตัวเลือก ซ">
              </div>
            </div>
          </div>

          <div class="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100">
            <div class="flex-1">
              <label class="block text-[11px] font-semibold text-slate-600 mb-1">เฉลยที่ถูกต้อง</label>
              <select class="w-full sm:w-56 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-brand-700 review-q-ans">
                <option value="ก" ${ansUpper === 'ก' ? 'selected' : ''}>ข้อ ก</option>
                <option value="ข" ${ansUpper === 'ข' ? 'selected' : ''}>ข้อ ข</option>
                <option value="ค" ${ansUpper === 'ค' ? 'selected' : ''}>ข้อ ค</option>
                <option value="ง" ${ansUpper === 'ง' ? 'selected' : ''}>ข้อ ง</option>
                <option value="จ" ${ansUpper === 'จ' ? 'selected' : ''}>ข้อ จ</option>
                <option value="ฉ" ${ansUpper === 'ฉ' ? 'selected' : ''}>ข้อ ฉ</option>
                <option value="ช" ${ansUpper === 'ช' ? 'selected' : ''}>ข้อ ช</option>
                <option value="ซ" ${ansUpper === 'ซ' ? 'selected' : ''}>ข้อ ซ</option>
                <option value="FREE" ${isFree || ansUpper === 'FREE' ? 'selected' : ''}>🎁 ข้อฟรี (ให้คะแนนทุกคน)</option>
              </select>
            </div>
            <div class="text-[10px] text-slate-400 font-mono flex items-center gap-1">
              <i data-lucide="info" class="w-3 h-3 text-slate-400"></i>
              <span>แหล่งที่มา: ${escapeHtml(q.sourceType)}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const stickyGrid = document.getElementById('review-grid-sticky');
    if (stickyGrid) stickyGrid.innerHTML = gridHtml;
    container.innerHTML = formHtml;
    updateVerifyCountDisplay();
    updateReviewBulkDeleteBar();
    lucide.createIcons();
  }

    function toggleVerifyItem(idx) {
    const item = document.getElementById('review-q-item-' + idx);
    const cb = item ? item.querySelector('.review-verify-cb') : null;
    const labelSpan = item ? item.querySelector('.review-verify-label') : null;
    const btn = document.getElementById('review-grid-btn-' + idx);
    if (!item || !cb) return;

    if (cb.checked) {
      item.className = 'p-4 rounded-2xl border transition-all space-y-3 review-question-item border-sky-400 bg-sky-50/40';
      if (labelSpan) {
        labelSpan.className = 'review-verify-label text-[11px] font-bold text-sky-600';
        labelSpan.textContent = 'ตรวจแล้ว';
      }
      if (btn) {
        btn.className = 'relative h-8 rounded-lg font-bold text-xs bg-sky-500 text-white border-sky-600 border hover:opacity-90 transition-all shadow-sm';
      }
    } else {
      if (labelSpan) {
        labelSpan.className = 'review-verify-label text-[11px] font-semibold text-slate-400';
        labelSpan.textContent = 'ยังไม่ตรวจ';
      }
      const q = currentQuestions && currentQuestions[idx] ? currentQuestions[idx] : null;
      const meta = getSourceFlagMeta(q ? q.sourceType : '');
      item.className = 'p-4 rounded-2xl border transition-all space-y-3 review-question-item ' + meta.cardBorder;
      if (btn) {
        btn.className = 'relative h-8 rounded-lg font-bold text-xs border hover:opacity-90 transition-all shadow-sm ' + meta.gridCls;
      }
    }
    updateVerifyCountDisplay();
  }

  function verifyAllQuestions() {
    const cbs = document.querySelectorAll('.review-verify-cb');
    cbs.forEach((cb, idx) => {
      cb.checked = true;
      toggleVerifyItem(idx);
    });
    updateVerifyCountDisplay();
    showToast('success', '✅ ยืนยันตรวจสอบครบทุกข้อแล้ว');
  }

  // ==========================================
  // Admin 2-Pass Double-Verify (✓✓) & Lazy 2-Pass AI Cross-Check
  // ==========================================
  async function toggleAdminDoubleVerify(idx, forceOn = null) {
    if (!currentUserProfile || (currentUserProfile.role !== 'admin' && currentUserProfile.role !== 'assistant_admin')) return;
    const q = currentQuestions && currentQuestions[idx];
    if (!q) return;

    const currentlyV2 = Number(q.verifyLevel || 0) >= 2 || q.sourceType === 'ยืนยันแล้ว (2 ชั้น)';
    const nextV2 = forceOn !== null ? Boolean(forceOn) : !currentlyV2;
    const nextLevel = nextV2 ? 2 : 1;
    const nextSourceType = nextV2 ? 'ยืนยันแล้ว (2 ชั้น)' : 'ยืนยันแล้ว';

    q.verifyLevel = nextLevel;
    q.sourceType = nextSourceType;
    q.isVerified = true;

    const btn = document.getElementById(`review-v2-btn-${idx}`);
    if (btn) {
      btn.className = nextV2
        ? 'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-extrabold border transition-all cursor-pointer bg-emerald-600 text-white border-emerald-600 shadow-2xs'
        : 'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-extrabold border transition-all cursor-pointer bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50';
      btn.innerHTML = `<span>✓✓</span><span>${nextV2 ? 'ยืนยัน 2 ชั้นแล้ว' : 'ยืนยัน 2 ชั้น'}</span>`;
    }

    const item = document.getElementById(`review-q-item-${idx}`);
    const cb = item ? item.querySelector('.review-verify-cb') : null;
    if (cb && !cb.checked && nextV2) {
      cb.checked = true;
      toggleVerifyItem(idx);
    }

    // Persist immediately to Supabase (with graceful fallback if verify_level column not yet migrated)
    if (typeof sbClient !== 'undefined' && sbClient && q.id) {
      try {
        const verifierLabel = currentUserProfile.name || currentUserProfile.email || 'admin';
        const { error } = await sbClient
          .from('questions')
          .update({
            verify_level: nextLevel,
            verified_by: verifierLabel,
            verified_at: new Date().toISOString(),
            source_type: nextSourceType
          })
          .eq('id', q.id);
        if (error) {
          // Fallback: save source_type only if verify_level column not yet added
          await sbClient
            .from('questions')
            .update({ source_type: nextSourceType })
            .eq('id', q.id);
        }
        window.__quizsiloPoolMetaCache = null;
        showToast('success', nextV2 ? '✓✓ บันทึกยืนยัน 2 ชั้นแล้ว' : 'ปรับเป็นตรวจทาน 1 ชั้นแล้ว');
      } catch (err) {
        console.warn('toggleAdminDoubleVerify DB save warning:', err);
      }
    }
  }
  window.toggleAdminDoubleVerify = toggleAdminDoubleVerify;

  function _readReviewCardSnapshot(idx) {
    const item = document.getElementById(`review-q-item-${idx}`);
    const q = (currentQuestions && currentQuestions[idx]) || {};
    if (!item) return { text: q.text || '', a: q.a || '', b: q.b || '', c: q.c || '', d: q.d || '', answer: q.answer || 'ก' };
    const getVal = (sel, fallback) => {
      const el = item.querySelector(sel);
      return el ? String(el.value || '').trim() : String(fallback || '').trim();
    };
    return {
      text: getVal('.review-q-text', q.text),
      a: getVal('.review-q-a', q.a),
      b: getVal('.review-q-b', q.b),
      c: getVal('.review-q-c', q.c),
      d: getVal('.review-q-d', q.d),
      answer: getVal('.review-q-ans', q.answer) || 'ก'
    };
  }

  async function _callBlindCrossCheckModel(modelId, snap, token) {
    const prompt = `คุณคือผู้เชี่ยวชาญข้อสอบครูผู้ช่วย สพฐ. จงวิเคราะห์โจทย์ต่อไปนี้ด้วยตนเองและเลือกคำตอบที่ถูกต้องที่สุดเพียง 1 ข้อ (ก, ข, ค, หรือ ง) โดยตอบเป็น JSON เท่านั้น:
{"answer": "ก|ข|ค|ง", "reason": "เหตุผลสั้น ๆ ไม่เกิน 2 ประโยค"}

โจทย์: ${snap.text}
ก. ${snap.a}
ข. ${snap.b}
ค. ${snap.c}
ง. ${snap.d}`;

    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch('/api/openrouter', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: modelId,
        temperature: 0.1,
        max_tokens: 350,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || data?.error || `HTTP ${res.status}`);
    const raw = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        const ans = String(parsed.answer || '').trim().match(/[กขคง]/)?.[0] || '?';
        return { answer: ans, reason: String(parsed.reason || '').trim(), model: modelId };
      } catch (_) {}
    }
    const fallbackAns = raw.match(/[กขคง]/)?.[0] || '?';
    return { answer: fallbackAns, reason: raw.slice(0, 180), model: modelId };
  }

  function applyCrossCheckAnswer(idx, newAns) {
    const item = document.getElementById(`review-q-item-${idx}`);
    const ansSel = item ? item.querySelector('.review-q-ans') : null;
    if (ansSel && ['ก', 'ข', 'ค', 'ง'].includes(newAns)) {
      ansSel.value = newAns;
      if (currentQuestions && currentQuestions[idx]) currentQuestions[idx].answer = newAns;
      showToast('success', `เปลี่ยนเฉลยข้อนี้เป็น "ข้อ ${newAns}" แล้ว (อย่าลืมกดบันทึกชุดข้อสอบ)`);
    }
  }
  window.applyCrossCheckAnswer = applyCrossCheckAnswer;

  async function runAdminAiCrossCheck(idx, usePerplexity = false) {
    if (!currentUserProfile || (currentUserProfile.role !== 'admin' && currentUserProfile.role !== 'assistant_admin')) return;
    const box = document.getElementById(`review-crosscheck-box-${idx}`);
    const btn = document.getElementById(`review-cc-btn-${idx}`);
    if (!box) return;

    const snap = _readReviewCardSnapshot(idx);
    const dbAns = String(snap.answer || 'ก').trim();

    box.className = 'rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs space-y-2';
    box.innerHTML = `<div class="flex items-center gap-2 font-bold text-indigo-700"><span class="animate-spin inline-block">⏳</span><span>${usePerplexity ? 'กำลังตรวจเชิงลึกด้วย Perplexity Sonar...' : 'กำลังให้ AI 2 โมเดล (Gemini 2.5 + 3.1 Flash Lite) ทำโจทย์แบบไม่ดูเฉลย...'}</span></div>`;
    if (btn) btn.disabled = true;

    try {
      let token = '';
      if (typeof sbClient !== 'undefined' && sbClient) {
        const { data: sessData } = await sbClient.auth.getSession();
        token = sessData?.session?.access_token || '';
      }

      if (usePerplexity) {
        const rPplx = await _callBlindCrossCheckModel('perplexity/sonar', snap, token);
        const matchPplx = rPplx.answer === dbAns;
        box.className = matchPplx
          ? 'rounded-xl border border-emerald-300 bg-emerald-50/90 p-3 text-xs space-y-2'
          : 'rounded-xl border border-rose-300 bg-rose-50/90 p-3 text-xs space-y-2';
        box.innerHTML = `
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-extrabold ${matchPplx ? 'text-emerald-800' : 'text-rose-800'}">
              ${matchPplx ? `✅ Perplexity ยืนยันตรงเฉลย (ข้อ ${dbAns})` : `⚠️ Perplexity ตอบ "ข้อ ${rPplx.answer}" (ต่างจาก DB: ข้อ ${dbAns})`}
            </span>
            <div class="flex items-center gap-1.5">
              ${!matchPplx && ['ก', 'ข', 'ค', 'ง'].includes(rPplx.answer) ? `<button type="button" onclick="applyCrossCheckAnswer(${idx}, '${rPplx.answer}')" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer">แก้เป็นข้อ ${rPplx.answer}</button>` : ''}
              <button type="button" onclick="toggleAdminDoubleVerify(${idx}, true)" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer">✓✓ ยืนยัน 2 ชั้น</button>
            </div>
          </div>
          <p class="text-[11px] text-slate-700 leading-relaxed"><b>Perplexity Sonar:</b> ${escapeHtml(rPplx.reason || '-')}</p>
        `;
        return;
      }

      const [r1, r2] = await Promise.all([
        _callBlindCrossCheckModel('google/gemini-2.5-flash-lite', snap, token),
        _callBlindCrossCheckModel('google/gemini-3.1-flash-lite', snap, token)
      ]);

      const m1Ok = r1.answer === dbAns;
      const m2Ok = r2.answer === dbAns;
      const allAgree = m1Ok && m2Ok;
      const bothAgreeNew = !allAgree && r1.answer === r2.answer && ['ก', 'ข', 'ค', 'ง'].includes(r1.answer);

      box.className = allAgree
        ? 'rounded-xl border border-emerald-300 bg-emerald-50/90 p-3 text-xs space-y-2'
        : 'rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs space-y-2';

      box.innerHTML = `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="font-extrabold ${allAgree ? 'text-emerald-800' : 'text-amber-900'}">
            ${allAgree
              ? `✅ ตรงกัน 2/2 โมเดล (เฉลย DB: ข้อ ${dbAns})`
              : `⚠️ พบความขัดแย้ง — DB: ข้อ ${dbAns} | AI#1: ข้อ ${r1.answer} | AI#2: ข้อ ${r2.answer}`}
          </span>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${allAgree
              ? `<button type="button" onclick="toggleAdminDoubleVerify(${idx}, true)" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer">✓✓ ยืนยัน 2 ชั้นทันที</button>`
              : `${bothAgreeNew ? `<button type="button" onclick="applyCrossCheckAnswer(${idx}, '${r1.answer}')" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold cursor-pointer">แก้เป็นข้อ ${r1.answer}</button>` : ''}
                 <button type="button" onclick="runAdminAiCrossCheck(${idx}, true)" class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold cursor-pointer">🔍 ตรวจลึกด้วย Perplexity</button>`}
          </div>
        </div>
        <div class="space-y-1 text-[11px] text-slate-700">
          <div><b>Gemini 2.5 Lite (ตอบ ${escapeHtml(r1.answer)}):</b> ${escapeHtml(r1.reason || '-')}</div>
          <div><b>Gemini 3.1 Lite (ตอบ ${escapeHtml(r2.answer)}):</b> ${escapeHtml(r2.reason || '-')}</div>
        </div>
      `;
    } catch (err) {
      box.className = 'rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 font-bold';
      box.textContent = `❌ AI Cross-Check ไม่สำเร็จ: ${err?.message || err}`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  window.runAdminAiCrossCheck = runAdminAiCrossCheck;

  function updateVerifyCountDisplay() {
    const total = document.querySelectorAll('.review-verify-cb').length;
    const checked = document.querySelectorAll('.review-verify-cb:checked').length;
    const el = document.getElementById('review-verify-count');
    if (el) {
      if (checked === total && total > 0) {
        el.className = 'text-xs px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-bold';
        el.textContent = '✅ ตรวจครบแล้ว (' + total + ' ข้อ)';
      } else {
        el.className = 'text-xs px-2.5 py-0.5 bg-slate-100 text-slate-600 rounded-full font-medium';
        el.textContent = 'ตรวจแล้ว ' + checked + '/' + total + ' ข้อ';
      }
    }
  }

  function toggleFreeQuestionItem(idx) {
    const item = document.getElementById('review-q-item-' + idx);
    if (!item) return;
    const isCurrentlyFree = item.getAttribute('data-is-free') === 'true';
    const newFreeState = !isCurrentlyFree;
    item.setAttribute('data-is-free', newFreeState ? 'true' : 'false');

    const ansSelect = item.querySelector('.review-q-ans');
    const freeCard = document.getElementById('review-free-banner-' + idx);
    const freeBadge = document.getElementById('review-free-badge-' + idx);
    const btnFree = document.getElementById('btn-free-toggle-' + idx);

    if (newFreeState) {
      if (ansSelect) ansSelect.value = 'FREE';
      if (freeCard) freeCard.classList.remove('hidden');
      if (freeBadge) freeBadge.classList.remove('hidden');
      if (btnFree) {
        btnFree.className = 'px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-600 text-white border border-emerald-700 shadow-xs flex items-center gap-1 transition-all';
        btnFree.innerHTML = '<i data-lucide="gift" class="w-3 h-3"></i><span>ข้อฟรีแล้ว</span>';
      }
      const cb = item.querySelector('.review-verify-cb');
      if (cb && !cb.checked) {
        cb.checked = true;
        toggleVerifyItem(idx);
      }
      showToast('info', '🎁 กำหนดข้อนี้เป็นข้อฟรีแล้ว (ผู้สอบทุกคนจะได้รับ 1 คะแนน)');
    } else {
      if (ansSelect && ansSelect.value === 'FREE') ansSelect.value = 'ก';
      if (freeCard) freeCard.classList.add('hidden');
      if (freeBadge) freeBadge.classList.add('hidden');
      if (btnFree) {
        btnFree.className = 'px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 flex items-center gap-1 transition-all';
        btnFree.innerHTML = '<i data-lucide="gift" class="w-3 h-3"></i><span>🎁 ข้อฟรี</span>';
      }
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function toggleExtraChoices(idx) {
    const box = document.getElementById('review-extra-choices-' + idx);
    const btn = document.getElementById('btn-extra-choices-' + idx);
    if (!box) return;
    const isHidden = box.classList.contains('hidden');
    if (isHidden) {
      box.classList.remove('hidden');
      if (btn) btn.innerHTML = '<i data-lucide="chevron-up" class="w-3 h-3"></i><span>ย่อตัวเลือก จ-ซ</span>';
    } else {
      box.classList.add('hidden');
      if (btn) btn.innerHTML = '<i data-lucide="plus" class="w-3 h-3"></i><span>+ เพิ่มตัวเลือก (จ, ฉ, ช, ซ)</span>';
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function updateReviewBulkDeleteBar() {
    const allCbs = Array.from(document.querySelectorAll('.review-select-del-cb'));
    const checkedCbs = allCbs.filter(cb => cb.checked);
    const count = checkedCbs.length;

    const selectAllCb = document.getElementById('review-select-all-del-cb');
    if (selectAllCb) {
      selectAllCb.checked = allCbs.length > 0 && count === allCbs.length;
      selectAllCb.indeterminate = count > 0 && count < allCbs.length;
    }

    const countPill = document.getElementById('review-selected-del-count');
    if (countPill) {
      if (count > 0) {
        countPill.textContent = `เลือกแล้ว ${count} ข้อ`;
        countPill.classList.remove('hidden');
      } else {
        countPill.classList.add('hidden');
      }
    }

    const btn = document.getElementById('btn-review-bulk-delete');
    const lbl = document.getElementById('btn-review-bulk-delete-label');
    if (lbl) lbl.textContent = `ลบที่เลือก (${count})`;
    if (btn) {
      if (count > 0) {
        btn.disabled = false;
        btn.className = 'px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-all bg-rose-600 hover:bg-rose-700 text-white shadow-xs cursor-pointer';
      } else {
        btn.disabled = true;
        btn.className = 'px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-all bg-slate-200 text-slate-400 cursor-not-allowed';
      }
    }
  }

  function toggleSelectAllReviewQuestions(checked) {
    document.querySelectorAll('.review-select-del-cb').forEach(cb => {
      cb.checked = !!checked;
    });
    updateReviewBulkDeleteBar();
  }

  function applyAfterReviewQuestionDelete(res, deletedCount) {
    if (currentExamBatch) {
      currentExamBatch.totalQuestions = res.newTotal;
      currentExamBatch.verifiedSummary = res.newSummary;
      if (typeof res.remainingFlagCount === 'number') {
        currentExamBatch.flagCount = res.remainingFlagCount;
        if (res.remainingFlagCount < 10) currentExamBatch.autoHidden = false;
      }
    }
    const bIdx = allBatches.findIndex(b => b.batchId === currentExamBatch.batchId);
    if (bIdx !== -1) {
      allBatches[bIdx].totalQuestions = res.newTotal;
      allBatches[bIdx].verifiedSummary = res.newSummary;
      if (typeof res.remainingFlagCount === 'number') {
        allBatches[bIdx].flagCount = res.remainingFlagCount;
        if (res.remainingFlagCount < 10) allBatches[bIdx].autoHidden = false;
      }
    }
    const flagNote = res.resolvedFlagsCount > 0 ? ` (ล้างรายงาน ${res.resolvedFlagsCount} รายการแล้ว)` : '';
    showToast('success', `🗑️ ลบข้อสอบ ${deletedCount} ข้อเรียบร้อยแล้ว${flagNote}`);
    if (res.newTotal > 0) {
      openReviewMode(currentExamBatch.batchId);
    } else {
      switchPage('library');
      loadBatches(true);
    }
  }

  function deleteSelectedReviewQuestions() {
    if (!currentExamBatch) return;
    const checkedCbs = Array.from(document.querySelectorAll('.review-select-del-cb:checked'));
    if (checkedCbs.length === 0) return;

    const items = checkedCbs.map(cb => ({
      index: Number(cb.getAttribute('data-idx')),
      row: cb.getAttribute('data-row'),
      id: cb.getAttribute('data-qid') || null,
      disp: cb.getAttribute('data-disp') || cb.getAttribute('data-row')
    }));

    const previewNums = items.slice(0, 12).map(it => `#${it.disp}`).join(', ') + (items.length > 12 ? ` และอีก ${items.length - 12} ข้อ` : '');

    Swal.fire({
      title: `ยืนยันลบข้อสอบ ${items.length} ข้อ?`,
      html: `<div class="text-sm text-slate-600 space-y-1.5">
        <p>ข้อที่เลือก: <b class="text-rose-700">${previewNums}</b></p>
        <p class="text-xs text-slate-500">ข้อสอบและประวัติรายงานข้อบกพร่อง (Flag) ของข้อเหล่านี้จะถูกลบออกถาวรทันที</p>
      </div>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: `🗑️ ลบทั้ง ${items.length} ข้อ`,
      cancelButtonText: 'ยกเลิก'
    }).then(result => {
      if (result.isConfirmed) {
        Swal.fire({ title: `กำลังลบข้อสอบ ${items.length} ข้อ...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(res => {
            if (res && res.success) {
              applyAfterReviewQuestionDelete(res, items.length);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (res && res.message) || 'ไม่สามารถลบข้อสอบได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .deleteMultipleQuestions(currentExamBatch.batchId, items, currentUserProfile);
      }
    });
  }

  function deleteQuestionItem(idx, row) {
    if (!currentExamBatch) return;
    const qObj = Array.isArray(currentQuestions) ? currentQuestions[idx] : null;
    Swal.fire({
      title: 'ยืนยันลบข้อสอบข้อนี้?',
      text: 'ข้อนี้และรายงานข้อบกพร่อง (Flag) ของข้อนี้จะถูกลบออกจากชุดอย่างถาวร และจำนวนข้อรวมจะปรับลดลงทันที',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: '🗑️ ลบข้อสอบ',
      cancelButtonText: 'ยกเลิก'
    }).then(result => {
      if (result.isConfirmed) {
        Swal.fire({ title: 'กำลังลบข้อสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(res => {
            if (res && res.success) {
              applyAfterReviewQuestionDelete(res, 1);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (res && res.message) || 'ไม่สามารถลบข้อสอบได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
          .deleteSingleQuestion(currentExamBatch.batchId, row, qObj ? qObj.id : null, idx, currentUserProfile);
      }
    });
  }

  function buildReviewSubCatOptionsHtml(category, selectedSub) {
    const cleanCat = String(category || '').split('|')[0].trim();
    const curSub = String(selectedSub || '').trim();
    const majorMap = (typeof window !== 'undefined' && window.QUIZSILO_MAJOR_SUB_CATEGORIES_MAP) || {};
    const subMap = (typeof window !== 'undefined' && window.QUIZSILO_SUB_CATEGORIES_MAP) || {};
    let html = '';
    const seen = new Set();

    if (cleanCat === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' && Object.keys(majorMap).length > 0) {
      Object.entries(majorMap).forEach(([major, subs]) => {
        html += `<optgroup label="วิชาเอก${escapeHtml(major)}">`;
        subs.forEach(s => {
          seen.add(s);
          const shortLabel = s.includes(' : ') ? s.split(' : ').slice(1).join(' : ') : s;
          html += `<option value="${escapeHtml(s)}"${s === curSub ? ' selected' : ''}>${escapeHtml(shortLabel)}</option>`;
        });
        html += `</optgroup>`;
      });
    } else {
      const list = subMap[cleanCat] || [];
      list.forEach(s => {
        seen.add(s);
        html += `<option value="${escapeHtml(s)}"${s === curSub ? ' selected' : ''}>${escapeHtml(s)}</option>`;
      });
    }

    if (curSub && !seen.has(curSub)) {
      html = `<option value="${escapeHtml(curSub)}" selected>${escapeHtml(curSub)}</option>` + html;
    } else if (!html) {
      html = `<option value="ทั่วไป"${!curSub || curSub === 'ทั่วไป' ? ' selected' : ''}>ทั่วไป</option>`;
    }
    return html;
  }

  function refreshReviewSubCatDropdown(catInput) {
    const card = catInput && catInput.closest('.review-question-item');
    const subSel = card && card.querySelector('.review-q-subcat');
    if (!subSel) return;
    subSel.innerHTML = buildReviewSubCatOptionsHtml(catInput.value, subSel.value);
  }

  function saveReviewedQuestions() {
    if (!currentExamBatch) return;

    const items = document.querySelectorAll('.review-question-item');
    const updatedData = [];

    items.forEach(el => {
      const qe = el.querySelector('.review-q-e');
      const qf = el.querySelector('.review-q-f');
      const qg = el.querySelector('.review-q-g');
      const qh = el.querySelector('.review-q-h');
      const subEl = el.querySelector('.review-q-subcat');
      const isFree = el.getAttribute('data-is-free') === 'true';
      const ansVal = el.querySelector('.review-q-ans').value;

      updatedData.push({
        id: el.getAttribute('data-qid') || '',
        row: el.getAttribute('data-row'),
        category: el.querySelector('.review-q-cat').value,
        subCategory: subEl ? subEl.value : '',
        text: el.querySelector('.review-q-text').value,
        a: el.querySelector('.review-q-a').value,
        b: el.querySelector('.review-q-b').value,
        c: el.querySelector('.review-q-c').value,
        d: el.querySelector('.review-q-d').value,
        e: qe ? qe.value : '',
        f: qf ? qf.value : '',
        g: qg ? qg.value : '',
        h: qh ? qh.value : '',
        answer: ansVal,
        isFreeQuestion: isFree || ansVal === 'FREE'
      });
    });

    const verifiedRows = [];
    document.querySelectorAll('.review-verify-cb:checked').forEach(cb => {
      verifiedRows.push(cb.closest('.review-question-item').getAttribute('data-row'));
    });

    Swal.fire({ title: 'กำลังบันทึกข้อมูลและสถานะการตรวจสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    const editName = document.getElementById('review-batch-name-input') ? document.getElementById('review-batch-name-input').value.trim() : '';
    const catSelect = document.getElementById('review-batch-category-select');
    let editCat = catSelect ? catSelect.value : '';
    if (editCat === 'OTHER') {
      const customInput = document.getElementById('review-custom-category-input');
      const customVal = customInput ? customInput.value.trim() : '';
      editCat = customVal ? customVal : 'อื่นๆ';
    }

    const extraMeta = {
      batchName: editName || currentExamBatch.batchName,
      batchCategory: editCat || currentExamBatch.batchCategory
    };

    google.script.run
      .withSuccessHandler(res => {
        if (res.success) {
          if (res.unhidden || res.wasAutoHidden) {
            Swal.fire({
              icon: 'success',
              title: 'ตรวจทานครบ 100% เรียบร้อย! 🎉',
              html: `ชุดข้อสอบ <b>"${escapeHtml(res.updatedBatchName || currentExamBatch.batchName)}"</b> ได้รับการตรวจทานเฉลยครบทุกข้อแล้ว<br><br><span class="text-xs text-emerald-700 font-semibold">ระบบได้ปลดการระงับ คืนสถานะแสดงผลในคลังสาธารณะ และรีเซ็ตคะแนนรายงานข้อผิดพลาดเป็น 0 ให้อัตโนมัติแล้วครับ</span>`,
              confirmButtonColor: '#10b981',
              confirmButtonText: 'ยอดเยี่ยม!',
              customClass: { popup: 'rounded-3xl' }
            });
          } else {
            showToast('success', '✅ บันทึกการแก้ไขและข้อมูลชุดข้อสอบเรียบร้อย!');
          }

          if (res.updatedBatchName && currentExamBatch) {
            currentExamBatch.batchName = res.updatedBatchName;
          }
          if (res.updatedBatchCategory && currentExamBatch) {
            currentExamBatch.batchCategory = res.updatedBatchCategory;
          }
          if (res.verifiedSummary && currentExamBatch) {
            currentExamBatch.verifiedSummary = res.verifiedSummary;
          }
          const bIndex = allBatches.findIndex(b => b.batchId === currentExamBatch.batchId);
          if (bIndex !== -1) {
            if (res.updatedBatchName) allBatches[bIndex].batchName = res.updatedBatchName;
            if (res.updatedBatchCategory) allBatches[bIndex].batchCategory = res.updatedBatchCategory;
            if (res.verifiedSummary) allBatches[bIndex].verifiedSummary = res.verifiedSummary;
            if (res.isBatchAllVerified) {
              allBatches[bIndex].autoHidden = false;
              allBatches[bIndex].flagCount = 0;
              allBatches[bIndex].isHidden = false;
            }
          }
          switchPage('dashboard');
          loadBatches(true);
        } else {
          Swal.fire('เกิดข้อผิดพลาด', res.message, 'error');
        }
      })
      .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
      .saveReviewedQuestions(currentExamBatch.batchId, updatedData, verifiedRows, extraMeta);
  }

  function switchReviewMobileTab(tab) {
    const colPreview = document.getElementById('review-col-preview');
    const colQuestions = document.getElementById('review-col-questions');
    const btnPreview = document.getElementById('btn-tab-preview');
    const btnQuestions = document.getElementById('btn-tab-questions');
    if (!colPreview || !colQuestions) return;

    if (tab === 'preview') {
      colPreview.classList.remove('hidden');
      colQuestions.classList.add('hidden');
      if (btnPreview) {
        btnPreview.className = 'flex-1 py-2 px-3 rounded-lg bg-white text-brand-700 shadow-xs flex items-center justify-center gap-1.5 transition-all font-bold';
      }
      if (btnQuestions) {
        btnQuestions.className = 'flex-1 py-2 px-3 rounded-lg text-slate-600 hover:text-slate-800 flex items-center justify-center gap-1.5 transition-all font-bold';
      }
    } else {
      colPreview.classList.add('hidden');
      colQuestions.classList.remove('hidden');
      if (btnQuestions) {
        btnQuestions.className = 'flex-1 py-2 px-3 rounded-lg bg-white text-brand-700 shadow-xs flex items-center justify-center gap-1.5 transition-all font-bold';
      }
      if (btnPreview) {
        btnPreview.className = 'flex-1 py-2 px-3 rounded-lg text-slate-600 hover:text-slate-800 flex items-center justify-center gap-1.5 transition-all font-bold';
      }
    }
  }

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function decodeBase64Utf8(base64Str) {
    try {
      const binaryString = atob(base64Str);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) {
      try {
        return decodeURIComponent(escape(atob(base64Str)));
      } catch (err) {
        return atob(base64Str);
      }
    }
  }

  /* ------------------------------------------------------------
   * Custom Quiz Generator (ระบบสุ่มชุดข้อสอบฝึกซ้อมขั้นสูง)
   * ---------------------------------------------------------- */
  let verifiedCategoriesCache = [];
  let selectedQuizCategories = new Set();
  let customQuizCount = 20;
  let currentQuizSourceScope = 'public';

  function handleQuizSourceScopeChange(scope) {
    currentQuizSourceScope = scope;
    const lblPub = document.getElementById('lbl-source-public');
    const lblMy = document.getElementById('lbl-source-my-uploads');
    if (scope === 'public') {
      if (lblPub) lblPub.className = 'flex items-center gap-2 p-2.5 rounded-xl border border-brand-500 bg-brand-50 text-brand-900 cursor-pointer transition-all text-xs font-bold shadow-xs';
      if (lblMy) lblMy.className = 'flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer transition-all text-xs font-bold';
    } else {
      if (lblPub) lblPub.className = 'flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer transition-all text-xs font-bold';
      if (lblMy) lblMy.className = 'flex items-center gap-2 p-2.5 rounded-xl border border-brand-500 bg-brand-50 text-brand-900 cursor-pointer transition-all text-xs font-bold shadow-xs';
    }
    loadCustomQuizCategories();
  }

  let currentQuizPoolMode = 'all';
  let pendingPreselectQuizTargets = null;

  function setCustomQuizPoolMode(mode) {
    currentQuizPoolMode = mode || 'all';
    const modes = ['all', 'unseen', 'wrong', 'blueprint'];
    modes.forEach(m => {
      const btn = document.getElementById('btn-pool-mode-' + m);
      if (!btn) return;
      if (m === currentQuizPoolMode) {
        btn.className = 'quiz-pool-mode-btn p-2.5 rounded-xl border-2 border-brand-600 bg-brand-50 text-left transition-all cursor-pointer shadow-2xs';
      } else {
        btn.className = 'quiz-pool-mode-btn p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition-all cursor-pointer';
      }
    });
  }

  function openCustomQuizModal(defaultMode = 'all', preselectTargets = null, defaultCount = 20) {
    const modal = document.getElementById('modal-custom-quiz');
    if (!modal) return;
    modal.classList.remove('hidden');
    selectedQuizCategories = new Set();
    pendingPreselectQuizTargets = Array.isArray(preselectTargets) && preselectTargets.length > 0
      ? new Set(preselectTargets.map(t => String(t).trim().toLowerCase()))
      : null;
    setCustomQuizPoolMode(defaultMode || 'all');
    setCustomQuizCount(defaultCount || 20);
    handleQuizSourceScopeChange(currentQuizSourceScope || 'public');
  }

  function loadCustomQuizCategories() {
    const container = document.getElementById('custom-quiz-category-container');
    if (!container) return;
    container.innerHTML = `
      <div class="py-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
        <i data-lucide="loader-2" class="w-4 h-4 animate-spin text-brand-500"></i>
        <span>กำลังโหลดหมวดหมู่และหัวข้อย่อย...</span>
      </div>
    `;
    if (window.lucide) lucide.createIcons();

    google.script.run
      .withSuccessHandler(res => {
        if (!res || !res.success || !res.categories || res.categories.length === 0) {
          const emptyMsg = currentQuizSourceScope === 'my_uploads'
            ? '⚠️ ยังไม่พบข้อสอบที่ผ่านการ Review ในชุดที่คุณอัปโหลด กรุณาตรวจเฉลยในหน้า My Dashboard อย่างน้อย 1 ชุด'
            : '⚠️ ยังไม่พบข้อสอบที่ผ่านการ Review ในคลัง กรุณาตรวจทานข้อสอบในหน้า Review & Edit อย่างน้อย 1 ชุด';
          container.innerHTML = `
            <div class="p-3 text-center text-xs text-amber-700 bg-amber-50 rounded-xl border border-amber-200">
              ${emptyMsg}
            </div>
          `;
          const availEl = document.getElementById('custom-quiz-total-available');
          if (availEl) availEl.textContent = 'มีข้อสอบในคลัง 0 ข้อ';
          return;
        }

        verifiedCategoriesCache = res.categories;
        const availEl = document.getElementById('custom-quiz-total-available');
        if (availEl) availEl.textContent = `มีข้อสอบผ่านการตรวจสอบ ${res.totalVerified || 0} ข้อ`;

        selectedQuizCategories = new Set();
        const preTargets = pendingPreselectQuizTargets;
        pendingPreselectQuizTargets = null;

        const getMajorFromSub = (subName) => {
          const s = String(subName || '').trim();
          if (typeof window !== 'undefined' && typeof window.extractMajorFromSubCategory === 'function') {
            return window.extractMajorFromSubCategory(s) || 'อื่นๆ';
          }
          return s.includes(' : ') ? s.split(' : ')[0].trim() : 'อื่นๆ';
        };
        const getDotColor = (catName) => (typeof getCategoryColor === 'function' ? getCategoryColor(catName) : '#6366f1');
        const pendingIndeterminateMajor = [];
        const pendingIndeterminateMain = [];

        // Render accordion tree with main categories, optional 3-layer Major groups, and child subcategories
        container.innerHTML = res.categories.map((cat, cIdx) => {
          const hasSubs = Array.isArray(cat.subCategories) && cat.subCategories.length > 0;
          const catLower = String(cat.name || '').trim().toLowerCase();
          const isCatTargeted = !preTargets || preTargets.has(catLower);
          const isMajorCat = cat.name === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' ||
            (hasSubs && cat.subCategories.some(s => String(s.name || '').includes(' : ')));

          let checkedSubCount = 0;
          let totalSubsCount = hasSubs ? cat.subCategories.length : 0;
          let subCatsHtml = '';

          if (hasSubs && isMajorCat) {
            const majorGroupsMap = new Map();
            cat.subCategories.forEach(sub => {
              const majorName = getMajorFromSub(sub.name);
              if (!majorGroupsMap.has(majorName)) {
                majorGroupsMap.set(majorName, { majorName, totalCount: 0, checkedCount: 0, subs: [] });
              }
              const grp = majorGroupsMap.get(majorName);
              const majorLower = majorName.toLowerCase();
              const subLower = String(sub.name || '').trim().toLowerCase();
              const isSubChecked = !preTargets || isCatTargeted || preTargets.has(subLower) || preTargets.has(majorLower);
              if (isSubChecked) {
                checkedSubCount++;
                grp.checkedCount++;
                selectedQuizCategories.add(sub.name);
              }
              grp.totalCount += Number(sub.count || 0);
              grp.subs.push({ sub, isSubChecked });
            });

            const majorGroups = Array.from(majorGroupsMap.values())
              .sort((a, b) => b.totalCount - a.totalCount)
              .map(g => ({
                ...g,
                subs: g.subs.sort((a, b) => Number(b.sub.count || 0) - Number(a.sub.count || 0))
              }));

            subCatsHtml = `
              <div id="quiz-subcat-group-${cIdx}" class="${(preTargets && checkedSubCount > 0) ? '' : 'hidden '}ml-4 pl-2.5 border-l-2 border-brand-200/80 space-y-1.5 mt-2 pt-0.5 pb-0.5">
                ${majorGroups.map((grp, mIdx) => {
                  const isMajorChecked = grp.checkedCount > 0;
                  const isMajorPartial = grp.checkedCount > 0 && grp.checkedCount < grp.subs.length;
                  if (isMajorPartial) pendingIndeterminateMajor.push([cIdx, mIdx]);

                  const majorTargetedByStrand = Boolean(preTargets) && grp.subs.some(x => preTargets.has(String(x.sub.name || '').trim().toLowerCase()));
                  const isMajorExpanded = Boolean(preTargets) && grp.checkedCount > 0 && (grp.checkedCount < grp.subs.length || majorTargetedByStrand || preTargets.has(grp.majorName.toLowerCase()));
                  const majorTitle = grp.majorName === 'อื่นๆ' ? 'วิชาเอกอื่นๆ' : `วิชาเอก${grp.majorName}`;

                  return `
                    <div class="bg-slate-50/80 rounded-lg border border-slate-200/80 p-2">
                      <div class="flex items-center justify-between gap-1.5">
                        <label class="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                          <input type="checkbox" data-cidx="${cIdx}" data-midx="${mIdx}" ${isMajorChecked ? 'checked' : ''}
                                 onchange="handleMajorGroupToggle(${cIdx}, ${mIdx}, this)"
                                 class="quiz-major-cat-cb quiz-major-cat-cb-${cIdx} w-3.5 h-3.5 text-brand-600 rounded border-slate-300 focus:ring-brand-500 shrink-0">
                          <span class="font-bold text-xs text-slate-800 truncate">${escapeHtml(majorTitle)}</span>
                          <span class="text-[10px] font-semibold text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200/80 shrink-0">${grp.subs.length} สาระ</span>
                        </label>
                        <div class="flex items-center gap-1 shrink-0">
                          <span class="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded-full border border-indigo-200/60">${grp.totalCount} ข้อ</span>
                          <button type="button" onclick="toggleQuizMajorAccordion(${cIdx}, ${mIdx})" title="ย่อ/ขยายสาระย่อยของ${escapeHtml(majorTitle)}"
                                  class="p-0.5 text-slate-400 hover:text-slate-600 rounded hover:bg-slate-200/60 transition-colors cursor-pointer">
                            <i data-lucide="chevron-down" id="quiz-major-chevron-${cIdx}-${mIdx}" class="w-3.5 h-3.5 transition-transform duration-200" style="transform: rotate(${isMajorExpanded ? '0deg' : '-90deg'})"></i>
                          </button>
                        </div>
                      </div>
                      <div id="quiz-major-group-${cIdx}-${mIdx}" class="${isMajorExpanded ? '' : 'hidden '}ml-4 pl-2.5 border-l-2 border-emerald-200 space-y-0.5 mt-1.5">
                        ${grp.subs.map(({ sub, isSubChecked }) => {
                          const shortStrand = String(sub.name || '').includes(' : ')
                            ? String(sub.name).split(' : ').slice(1).join(' : ').trim()
                            : sub.name;
                          return `
                            <label class="flex items-center justify-between p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer text-xs" title="${escapeHtml(sub.name)}">
                              <div class="flex items-center gap-2 min-w-0">
                                <input type="checkbox" data-cidx="${cIdx}" data-midx="${mIdx}" data-count="${sub.count}" value="${escapeHtml(sub.name)}" ${isSubChecked ? 'checked' : ''}
                                       onchange="handleSubCatToggle(${cIdx}, this, ${mIdx})"
                                       class="quiz-sub-cat-cb quiz-sub-cat-cb-${cIdx} quiz-sub-cat-cb-${cIdx}-${mIdx} w-3.5 h-3.5 text-brand-600 rounded border-slate-300 focus:ring-brand-500 shrink-0">
                                <span class="text-slate-700 truncate">${escapeHtml(shortStrand)}</span>
                              </div>
                              <span class="text-[10px] text-slate-400 font-medium shrink-0 ml-1.5 bg-white px-1.5 py-0.5 rounded border border-slate-200/60">${sub.count} ข้อ</span>
                            </label>
                          `;
                        }).join('')}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `;
          } else if (hasSubs) {
            const subStates = cat.subCategories.map(sub => {
              const subLower = String(sub.name || '').trim().toLowerCase();
              const isSubChecked = !preTargets || isCatTargeted || preTargets.has(subLower);
              if (isSubChecked) {
                checkedSubCount++;
                selectedQuizCategories.add(sub.name);
              }
              return { sub, isSubChecked };
            });

            subCatsHtml = `
              <div id="quiz-subcat-group-${cIdx}" class="${(preTargets && checkedSubCount > 0) ? '' : 'hidden '}ml-4 pl-2.5 border-l-2 border-brand-200 space-y-0.5 mt-1.5 pt-0.5 pb-0.5">
                ${subStates.map(({ sub, isSubChecked }) => `
                  <label class="flex items-center justify-between p-1.5 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-colors cursor-pointer text-xs">
                    <div class="flex items-center gap-2 min-w-0">
                      <input type="checkbox" data-cidx="${cIdx}" data-count="${sub.count}" value="${escapeHtml(sub.name)}" ${isSubChecked ? 'checked' : ''} 
                             onchange="handleSubCatToggle(${cIdx}, this)"
                             class="quiz-sub-cat-cb quiz-sub-cat-cb-${cIdx} w-3.5 h-3.5 text-brand-600 rounded border-slate-300 focus:ring-brand-500 shrink-0">
                      <span class="text-slate-700 truncate">${escapeHtml(sub.name)}</span>
                    </div>
                    <span class="text-[10px] text-slate-400 font-medium shrink-0 ml-1.5 bg-slate-100 px-1.5 py-0.5 rounded">${sub.count} ข้อ</span>
                  </label>
                `).join('')}
              </div>
            `;
          }

          const isMainChecked = hasSubs ? checkedSubCount > 0 : isCatTargeted;
          if (!hasSubs && isMainChecked) {
            selectedQuizCategories.add(cat.name);
          }
          if (hasSubs && checkedSubCount > 0 && checkedSubCount < totalSubsCount) {
            pendingIndeterminateMain.push(cIdx);
          }
          const isExpanded = Boolean(preTargets) && isMainChecked;

          return `
            <div class="bg-white rounded-xl border ${preTargets && isMainChecked ? 'border-brand-400 ring-1 ring-brand-200' : 'border-slate-200/90'} p-2.5 transition-all shadow-2xs">
              <div class="flex items-center justify-between gap-1.5">
                <label class="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                  <input type="checkbox" data-cidx="${cIdx}" data-count="${cat.count}" value="${escapeHtml(cat.name)}" ${isMainChecked ? 'checked' : ''} 
                         onchange="handleMainCatToggle(${cIdx}, this)"
                         class="quiz-main-cat-cb w-4 h-4 text-brand-600 rounded border-slate-300 focus:ring-brand-500 shrink-0">
                  <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${getDotColor(cat.name)}"></span>
                  <span class="font-bold text-xs text-slate-800 truncate">${escapeHtml(cat.name)}</span>
                </label>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-200/60">${cat.count} ข้อ</span>
                  ${hasSubs ? `
                    <button type="button" onclick="toggleQuizSubCatAccordion(${cIdx})" title="ย่อ/ขยายหัวข้อย่อย"
                            class="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer">
                      <i data-lucide="chevron-down" id="quiz-cat-chevron-${cIdx}" class="w-4 h-4 transition-transform duration-200" style="transform: rotate(${isExpanded ? '0deg' : '-90deg'})"></i>
                    </button>
                  ` : ''}
                </div>
              </div>
              ${subCatsHtml}
            </div>
          `;
        }).join('');

        pendingIndeterminateMajor.forEach(([cIdx, mIdx]) => {
          const cb = document.querySelector(`.quiz-major-cat-cb[data-cidx="${cIdx}"][data-midx="${mIdx}"]`);
          if (cb) cb.indeterminate = true;
        });
        pendingIndeterminateMain.forEach(cIdx => {
          const cb = document.querySelector(`.quiz-main-cat-cb[data-cidx="${cIdx}"]`);
          if (cb) cb.indeterminate = true;
        });
        syncExpandAllQuizButtonText();
        updateCustomQuizSelectedSummary();
        if (window.lucide) lucide.createIcons();
      })
      .withFailureHandler(err => {
        container.innerHTML = `<div class="p-3 text-center text-xs text-rose-600">โหลดหมวดหมู่ไม่สำเร็จ: ${err.message}</div>`;
      })
      .getAvailableVerifiedCategories(currentUserProfile, currentQuizSourceScope);
  }

  function updateCustomQuizSelectedSummary() {
    const pill = document.getElementById('custom-quiz-selected-pill');
    if (!pill) return;
    let sum = 0;
    document.querySelectorAll('.quiz-sub-cat-cb:checked').forEach(cb => {
      sum += Number(cb.getAttribute('data-count') || 0);
    });
    document.querySelectorAll('.quiz-main-cat-cb:checked').forEach(cb => {
      const cIdx = cb.getAttribute('data-cidx');
      if (document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}`).length === 0) {
        sum += Number(cb.getAttribute('data-count') || 0);
      }
    });
    if (sum > 0) {
      pill.textContent = `เลือกอยู่ ${sum.toLocaleString()} ข้อ`;
      pill.classList.remove('hidden');
    } else {
      pill.textContent = 'ยังไม่เลือก';
      pill.classList.remove('hidden');
    }
  }

  function syncExpandAllQuizButtonText() {
    const btn = document.getElementById('btn-toggle-expand-quiz-cats');
    if (!btn) return;
    const groups = Array.from(document.querySelectorAll('[id^="quiz-subcat-group-"]'));
    const anyHidden = groups.some(g => g.classList.contains('hidden'));
    btn.textContent = anyHidden ? 'ขยายทั้งหมด' : 'ย่อทั้งหมด';
  }

  function toggleQuizSubCatAccordion(cIdx) {
    const group = document.getElementById(`quiz-subcat-group-${cIdx}`);
    const chevron = document.getElementById(`quiz-cat-chevron-${cIdx}`);
    if (!group) return;
    if (group.classList.contains('hidden')) {
      group.classList.remove('hidden');
      if (chevron) chevron.style.transform = 'rotate(0deg)';
    } else {
      group.classList.add('hidden');
      if (chevron) chevron.style.transform = 'rotate(-90deg)';
    }
    syncExpandAllQuizButtonText();
  }

  function toggleQuizMajorAccordion(cIdx, mIdx) {
    const group = document.getElementById(`quiz-major-group-${cIdx}-${mIdx}`);
    const chevron = document.getElementById(`quiz-major-chevron-${cIdx}-${mIdx}`);
    if (!group) return;
    if (group.classList.contains('hidden')) {
      group.classList.remove('hidden');
      if (chevron) chevron.style.transform = 'rotate(0deg)';
    } else {
      group.classList.add('hidden');
      if (chevron) chevron.style.transform = 'rotate(-90deg)';
    }
  }

  function toggleExpandAllQuizCategories() {
    const l1Groups = Array.from(document.querySelectorAll('[id^="quiz-subcat-group-"]'));
    const shouldExpand = l1Groups.some(g => g.classList.contains('hidden'));

    l1Groups.forEach(g => {
      const cIdx = g.id.replace('quiz-subcat-group-', '');
      const chevron = document.getElementById(`quiz-cat-chevron-${cIdx}`);
      g.classList.toggle('hidden', !shouldExpand);
      if (chevron) chevron.style.transform = shouldExpand ? 'rotate(0deg)' : 'rotate(-90deg)';
    });

    document.querySelectorAll('[id^="quiz-major-group-"]').forEach(mg => {
      const suffix = mg.id.replace('quiz-major-group-', '');
      const chevron = document.getElementById(`quiz-major-chevron-${suffix}`);
      mg.classList.toggle('hidden', !shouldExpand);
      if (chevron) chevron.style.transform = shouldExpand ? 'rotate(0deg)' : 'rotate(-90deg)';
    });

    syncExpandAllQuizButtonText();
  }

  function handleMainCatToggle(cIdx, mainCb) {
    const isChecked = mainCb.checked;
    mainCb.indeterminate = false;
    document.querySelectorAll(`.quiz-major-cat-cb-${cIdx}`).forEach(mcb => {
      mcb.checked = isChecked;
      mcb.indeterminate = false;
    });
    const subCbs = document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}`);
    if (subCbs.length > 0) {
      subCbs.forEach(subCb => {
        subCb.checked = isChecked;
        if (isChecked) selectedQuizCategories.add(subCb.value);
        else selectedQuizCategories.delete(subCb.value);
      });
    } else {
      if (isChecked) selectedQuizCategories.add(mainCb.value);
      else selectedQuizCategories.delete(mainCb.value);
    }
    updateCustomQuizSelectedSummary();
  }

  function handleMajorGroupToggle(cIdx, mIdx, majorCb) {
    const isChecked = majorCb.checked;
    majorCb.indeterminate = false;
    document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}-${mIdx}`).forEach(subCb => {
      subCb.checked = isChecked;
      if (isChecked) selectedQuizCategories.add(subCb.value);
      else selectedQuizCategories.delete(subCb.value);
    });

    const allSubCbs = document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}`);
    const mainCb = document.querySelector(`.quiz-main-cat-cb[data-cidx="${cIdx}"]`);
    if (mainCb && allSubCbs.length > 0) {
      const allChecked = Array.from(allSubCbs).every(cb => cb.checked);
      const someChecked = Array.from(allSubCbs).some(cb => cb.checked);
      mainCb.checked = allChecked || someChecked;
      mainCb.indeterminate = someChecked && !allChecked;
    }
    updateCustomQuizSelectedSummary();
  }

  function handleSubCatToggle(cIdx, subCb, mIdx = null) {
    if (subCb.checked) {
      selectedQuizCategories.add(subCb.value);
    } else {
      selectedQuizCategories.delete(subCb.value);
    }

    if (mIdx !== null && mIdx !== undefined) {
      const majorSubCbs = document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}-${mIdx}`);
      const majorCb = document.querySelector(`.quiz-major-cat-cb[data-cidx="${cIdx}"][data-midx="${mIdx}"]`);
      if (majorCb && majorSubCbs.length > 0) {
        const mAll = Array.from(majorSubCbs).every(cb => cb.checked);
        const mSome = Array.from(majorSubCbs).some(cb => cb.checked);
        majorCb.checked = mAll || mSome;
        majorCb.indeterminate = mSome && !mAll;
      }
    }

    const subCbs = document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}`);
    const mainCb = document.querySelector(`.quiz-main-cat-cb[data-cidx="${cIdx}"]`);
    if (mainCb && subCbs.length > 0) {
      const allChecked = Array.from(subCbs).every(cb => cb.checked);
      const someChecked = Array.from(subCbs).some(cb => cb.checked);
      mainCb.checked = allChecked || someChecked;
      mainCb.indeterminate = someChecked && !allChecked;
    }
    updateCustomQuizSelectedSummary();
  }

  function toggleSelectAllQuizCategories(select) {
    const mainCbs = document.querySelectorAll('.quiz-main-cat-cb');
    const majorCbs = document.querySelectorAll('.quiz-major-cat-cb');
    const subCbs = document.querySelectorAll('.quiz-sub-cat-cb');
    selectedQuizCategories.clear();

    mainCbs.forEach(cb => {
      cb.checked = select;
      cb.indeterminate = false;
    });

    majorCbs.forEach(cb => {
      cb.checked = select;
      cb.indeterminate = false;
    });

    subCbs.forEach(cb => {
      cb.checked = select;
      if (select) selectedQuizCategories.add(cb.value);
    });

    if (select) {
      mainCbs.forEach(cb => {
        const cIdx = cb.getAttribute('data-cidx');
        const hasSubs = document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}`).length > 0;
        if (!hasSubs) {
          selectedQuizCategories.add(cb.value);
        }
      });
    }
    updateCustomQuizSelectedSummary();
  }

  function closeCustomQuizModal() {
    const modal = document.getElementById('modal-custom-quiz');
    if (modal) modal.classList.add('hidden');
  }

  function handleQuizCategoryToggle(cb) {
    if (cb.checked) {
      selectedQuizCategories.add(cb.value);
    } else {
      selectedQuizCategories.delete(cb.value);
    }
  }

  function setCustomQuizCount(n) {
    customQuizCount = n;
    const input = document.getElementById('custom-quiz-count-input');
    if (input) input.value = n;

    document.querySelectorAll('.quiz-preset-btn').forEach(btn => {
      const isMatch = btn.textContent.includes(n + ' ข้อ');
      btn.className = isMatch 
        ? 'quiz-preset-btn py-2 px-2.5 text-xs font-bold rounded-xl border border-brand-500 bg-brand-50 text-brand-700 shadow-xs transition-all text-center'
        : 'quiz-preset-btn py-2 px-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-all text-center';
    });
  }

  function handleCustomQuizCountChange() {
    const val = parseInt(document.getElementById('custom-quiz-count-input').value, 10);
    if (!isNaN(val) && val > 0) {
      customQuizCount = val;
      document.querySelectorAll('.quiz-preset-btn').forEach(btn => {
        const isMatch = btn.textContent.includes(val + ' ข้อ');
        btn.className = isMatch 
          ? 'quiz-preset-btn py-2 px-2.5 text-xs font-bold rounded-xl border border-brand-500 bg-brand-50 text-brand-700 shadow-xs transition-all text-center'
          : 'quiz-preset-btn py-2 px-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-all text-center';
      });
    }
  }

  function triggerQuickRandomQuiz() {
    closeCustomQuizModal();
    const count = customQuizCount || 20;

    Swal.fire({
      title: 'กำลังสุ่มข้อสอบด่วน...',
      text: 'ระบบกำลังคัดเลือกข้อสอบที่ Review แล้วตามเงื่อนไขที่เลือก',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    google.script.run
      .withSuccessHandler(res => {
        Swal.close();
        if (!res || !res.success) {
          Swal.fire('ไม่สามารถสุ่มข้อสอบได้', res ? res.message : 'เกิดข้อผิดพลาด', 'warning');
          return;
        }
        showPreExamBriefingModal(res);
      })
      .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
      .generateAdvancedRandomExam([], count, true, currentQuizSourceScope, currentUserProfile);
  }

  function startGenerateCustomQuiz() {
    // Re-sync selected categories & subcategories from DOM
    selectedQuizCategories.clear();
    const subCbs = document.querySelectorAll('.quiz-sub-cat-cb:checked');
    if (subCbs.length > 0) {
      subCbs.forEach(cb => selectedQuizCategories.add(cb.value));
    }
    const mainCbs = document.querySelectorAll('.quiz-main-cat-cb:checked');
    mainCbs.forEach(cb => {
      const cIdx = cb.getAttribute('data-cidx');
      const hasSubs = document.querySelectorAll(`.quiz-sub-cat-cb-${cIdx}`).length > 0;
      if (!hasSubs) {
        selectedQuizCategories.add(cb.value);
      }
    });

    const cats = Array.from(selectedQuizCategories);
    if (currentQuizPoolMode !== 'blueprint' && cats.length === 0) {
      Swal.fire('กรุณาเลือกหมวดหมู่', 'โปรดเลือกหมวดหมู่วิชาหรือหัวข้อย่อยอย่างน้อย 1 หัวข้อ หรือกดปุ่มสุ่มด่วนจากทุกชุด', 'info');
      return;
    }

    const count = parseInt(document.getElementById('custom-quiz-count-input').value, 10) || 20;
    const chosenMode = currentQuizPoolMode || 'all';
    closeCustomQuizModal();

    Swal.fire({
      title: chosenMode === 'unseen'
        ? 'กำลังคัดข้อสอบใหม่ที่ยังไม่เคยทำ...'
        : chosenMode === 'wrong'
          ? 'กำลังรวบรวมข้อที่เคยตอบผิดมาซ่อม...'
          : chosenMode === 'blueprint'
            ? 'กำลังจัดชุดจำลองสอบจริง (Blueprint)...'
            : 'กำลังสุ่มข้อสอบฝึกซ้อม...',
      text: chosenMode === 'blueprint'
        ? `จัดสัดส่วนวิชาตามเกณฑ์สอบจริง (${count} ข้อ)`
        : `กำลังคัดเลือกข้อสอบที่ Review แล้วใน ${cats.length} หัวข้อย่อย/วิชา`,
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    google.script.run
      .withSuccessHandler(res => {
        Swal.close();
        if (!res || !res.success) {
          Swal.fire('ไม่สามารถสุ่มข้อสอบได้', res ? res.message : 'เกิดข้อผิดพลาด', 'warning');
          return;
        }
        showPreExamBriefingModal(res);
      })
      .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message, 'error'))
      .generateAdvancedRandomExam(cats, count, false, currentQuizSourceScope, currentUserProfile, chosenMode);
  }

  function showPreExamBriefingModal(virtualBatch) {
    const compHtml = (virtualBatch.sourceSummary || []).map(item => `
      <div class="flex items-center justify-between py-1.5 px-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full bg-brand-500"></span>
          <span class="font-medium text-slate-700">${escapeHtml(item.batchName)}</span>
        </div>
        <span class="font-bold text-slate-800 bg-white px-2 py-0.5 rounded-lg border border-slate-200">${item.count} ข้อ (${item.percent}%)</span>
      </div>
    `).join('');

    const isAdminOrAssistant = Boolean(
      currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin')
    );
    const uncheckedCount = (virtualBatch.questions || []).filter(
      q => !(Number(q?.verifyLevel ?? q?.verify_level ?? 0) >= 2 || q?.sourceType === 'ยืนยันแล้ว (2 ชั้น)')
    ).length;

    Swal.fire({
      title: `<div class="flex items-center justify-center gap-2 text-brand-700 font-extrabold text-lg"><i data-lucide="clipboard-check" class="w-5 h-5"></i><span>สรุปข้อมูลชุดข้อสอบฝึกซ้อม</span></div>`,
      html: `
        <div class="text-left space-y-3.5 pt-2">
          <div class="bg-brand-50/70 p-3 rounded-2xl border border-brand-100 space-y-1">
            <div class="text-xs font-bold text-brand-800">${escapeHtml(virtualBatch.batchName)}</div>
            <div class="text-[11px] text-slate-600">หมวดหมู่: <span class="font-semibold text-slate-800">${escapeHtml(virtualBatch.batchCategory)}</span></div>
            <div class="text-[11px] text-slate-600">สร้างเมื่อ: <span class="font-semibold text-slate-800">${virtualBatch.createdAtFormatted}</span></div>
          </div>

          <div class="space-y-1.5">
            <div class="text-xs font-bold text-slate-700 flex items-center justify-between">
              <span>สัดส่วนแหล่งที่มาของข้อสอบ (Verified Batches):</span>
              <span class="text-brand-600 font-extrabold">${virtualBatch.totalQuestions} ข้อ</span>
            </div>
            <div class="max-h-48 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
              ${compHtml}
            </div>
          </div>
        </div>
      `,
      showDenyButton: isAdminOrAssistant && uncheckedCount > 0,
      denyButtonText: `<span class="inline-flex items-center gap-1.5"><svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg><span>ตรวจสอบและเริ่มทำ (${uncheckedCount})</span></span>`,
      denyButtonColor: '#059669',
      showCancelButton: true,
      confirmButtonText: 'พร้อมแล้ว, เริ่มทำข้อสอบ!',
      cancelButtonText: 'ปิดหน้าต่าง',
      confirmButtonColor: '#4f46e5',
      cancelButtonColor: '#94a3b8',
      didOpen: () => lucide.createIcons()
    }).then(result => {
      if (result.isConfirmed) {
        startCustomExam(virtualBatch);
      } else if (result.isDenied) {
        startCustomExam(virtualBatch);
        if (typeof startExamBatchCrossCheck === 'function') {
          setTimeout(() => startExamBatchCrossCheck(), 150);
        }
      }
    });
  }

  function startCustomExam(virtualBatch) {
    if (typeof resetExamCrossCheckState === 'function') resetExamCrossCheckState();
    if (typeof checkExamAccessBeforeStart === 'function' && !checkExamAccessBeforeStart({
      questionCount: virtualBatch?.questions?.length || 0
    })) {
      return;
    }
    currentExamBatch = virtualBatch;
    currentQuestions = virtualBatch.questions;
    currentQuestionIndex = 0;
    userAnswers = {};
    revealedQuestions = {};
    markedQuestions = new Set();
    isExamSubmitted = false;
    isReviewMode = false;
    examSecondsElapsed = 0;
    if (typeof _flagshipOvertimeNotified !== 'undefined') _flagshipOvertimeNotified = false;
    isInstantRevealMode = localStorage.getItem('quizsilo_instant_reveal') === 'true';

    document.getElementById('exam-batch-title').textContent = virtualBatch.batchName;
    document.getElementById('exam-sub-info').textContent = `${virtualBatch.batchCategory} • ${currentQuestions.length} ข้อ (ชุดสุ่มฝึกซ้อม)`;

    document.getElementById('exam-score-banner').classList.add('hidden');
    const reportBtn = document.getElementById('btn-open-flagship-report');
    if (reportBtn) reportBtn.classList.add('hidden');
    document.getElementById('btn-submit-exam').classList.remove('hidden');

    startExamTimer();
    updateExamSidebar();
    renderCurrentQuestion();
    switchPage('exam');
  }

  function showExamInfoModal() {
    if (!currentExamBatch) return;

    let sourceComp = currentExamBatch.sourceSummary;
    if (typeof sourceComp === 'string' && sourceComp.startsWith('[CUSTOM_QUIZ]')) {
      try {
        sourceComp = JSON.parse(sourceComp.replace('[CUSTOM_QUIZ]', ''));
      } catch(e) {}
    }

    const isAdminOrAssistant = Boolean(
      currentUserProfile && (currentUserProfile.role === 'admin' || currentUserProfile.role === 'assistant_admin')
    );
    const uncheckedCount = (currentQuestions || []).filter(
      q => !(Number(q?.verifyLevel ?? q?.verify_level ?? 0) >= 2 || q?.sourceType === 'ยืนยันแล้ว (2 ชั้น)')
    ).length;
    const isRunningCc = Boolean(window._examCrossCheckRunning);
    const adminCrossCheckBlock = isAdminOrAssistant ? `
      <div class="pt-2 border-t border-slate-100">
        <button type="button" onclick="startExamBatchCrossCheck()"
          class="w-full py-2.5 px-3.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${uncheckedCount === 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'}"
          ${isRunningCc ? 'disabled' : ''}>
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>
          <span>${isRunningCc ? 'กำลัง Cross-Check ในพื้นหลัง...' : (uncheckedCount === 0 ? 'ทุกข้อในชุดนี้ยืนยัน 2 ชั้น (✓✓) ครบแล้ว' : `Cross-Check ทั้งชุดในพื้นหลัง (${uncheckedCount} ข้อที่ยังไม่ตรวจ)`)}</span>
        </button>
        <p class="text-[10.5px] text-slate-400 text-center mt-1.5">ข้ามข้อที่เป็น ✓✓ แล้ว • ตรงกัน 2/2 บันทึก ✓✓ + เฉลยอัตโนมัติ • ขัดแย้งส่งต่อ Perplexity และขึ้นธงใน Mini Grid</p>
      </div>
    ` : '';

    if (Array.isArray(sourceComp) && sourceComp.length > 0) {
      const compHtml = sourceComp.map(item => `
        <div class="flex items-center justify-between py-1.5 px-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
          <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-brand-500"></span>
            <span class="font-medium text-slate-700">${escapeHtml(item.batchName)}</span>
          </div>
          <span class="font-bold text-slate-800 bg-white px-2 py-0.5 rounded-lg border border-slate-200">${item.count} ข้อ (${item.percent}%)</span>
        </div>
      `).join('');

      Swal.fire({
        title: `<div class="flex items-center justify-center gap-2 text-brand-700 font-extrabold text-base"><i data-lucide="info" class="w-5 h-5"></i><span>ข้อมูลชุดข้อสอบฝึกซ้อม</span></div>`,
        html: `
          <div class="text-left space-y-3 pt-2">
            <div class="bg-brand-50 p-3 rounded-2xl border border-brand-100 space-y-1">
              <div class="text-xs font-bold text-brand-900">${escapeHtml(currentExamBatch.batchName)}</div>
              <div class="text-[11px] text-slate-600">วันที่สร้าง/สุ่ม: <b>${currentExamBatch.createdAtFormatted || formatThaiDateTime(currentExamBatch.createdAt)}</b></div>
              <div class="text-[11px] text-slate-600">จำนวนข้อทั้งหมด: <b>${currentQuestions.length} ข้อ</b></div>
              <div class="text-[11px] text-slate-600">หมวดหมู่: <b>${escapeHtml(currentExamBatch.batchCategory || 'ทั่วไป')}</b></div>
            </div>
            <div class="space-y-1.5">
              <div class="text-xs font-bold text-slate-700">สัดส่วนแหล่งที่มาของข้อสอบ (Verified):</div>
              <div class="max-h-48 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                ${compHtml}
              </div>
            </div>
            ${adminCrossCheckBlock}
          </div>
        `,
        confirmButtonText: 'รับทราบ',
        confirmButtonColor: '#4f46e5',
        didOpen: () => lucide.createIcons()
      });
    } else {
      Swal.fire({
        title: `<div class="flex items-center justify-center gap-2 text-slate-800 font-extrabold text-base"><i data-lucide="info" class="w-5 h-5 text-brand-600"></i><span>ข้อมูลชุดข้อสอบ</span></div>`,
        html: `
          <div class="text-left space-y-2 pt-2 text-xs text-slate-700">
            <div>• ชื่อชุด: <b>${escapeHtml(currentExamBatch.batchName)}</b></div>
            <div>• หมวดหมู่: <b>${escapeHtml(currentExamBatch.batchCategory || 'ทั่วไป')}</b></div>
            <div>• จำนวนข้อ: <b>${currentQuestions.length} ข้อ</b></div>
            <div>• วันที่นำเข้า: <b>${formatUploadDateTime(currentExamBatch.createdAt)}</b></div>
            <div>• สถานะการตรวจสอบ: <b>${currentExamBatch.verifiedSummary ? 'ตรวจแล้ว ' + currentExamBatch.verifiedSummary + ' ข้อ' : 'เฉลยต้นฉบับ'}</b></div>
            ${adminCrossCheckBlock}
          </div>
        `,
        confirmButtonText: 'ปิดหน้าต่าง',
        confirmButtonColor: '#4f46e5',
        didOpen: () => lucide.createIcons()
      });
    }
  }

  function showCustomQuizLibraryInfo(batchId, event) {
    if (event) event.stopPropagation();
    const b = allBatches.find(x => x.batchId === batchId);
    if (!b) return;

    let rawSummary = b.sourceSummary || '';
    if (rawSummary.startsWith('[CUSTOM_QUIZ]')) {
      rawSummary = rawSummary.replace('[CUSTOM_QUIZ]', '');
    }

    let compList = [];
    try {
      compList = JSON.parse(rawSummary);
    } catch(e) {}

    if (!Array.isArray(compList) || compList.length === 0) {
      Swal.fire({
        icon: 'info',
        title: escapeHtml(b.batchName),
        text: 'ชุดข้อสอบนี้เป็นชุดสุ่มฝึกซ้อมที่ผ่านการตรวจสอบแล้ว',
        confirmButtonText: 'ตกลง'
      });
      return;
    }

    const compHtml = compList.map(item => `
      <div class="flex items-center justify-between py-1.5 px-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full bg-amber-500"></span>
          <span class="font-medium text-slate-700">${escapeHtml(item.batchName)}</span>
        </div>
        <span class="font-bold text-slate-800 bg-white px-2 py-0.5 rounded-lg border border-slate-200">${item.count} ข้อ (${item.percent}%)</span>
      </div>
    `).join('');

    Swal.fire({
      title: `<div class="flex items-center justify-center gap-2 text-slate-800 font-extrabold text-base"><i data-lucide="info" class="w-5 h-5 text-brand-600"></i><span>ข้อมูลแหล่งที่มาของชุดสุ่ม</span></div>`,
      html: `
        <div class="text-left space-y-3 pt-2">
          <div class="bg-amber-50/80 p-3 rounded-2xl border border-amber-200/80 space-y-1">
            <div class="text-xs font-bold text-amber-950">${escapeHtml(b.batchName)}</div>
            <div class="text-[11px] text-amber-800">วันที่สร้าง: <b>${formatThaiDateTime(b.createdAt)}</b></div>
            <div class="text-[11px] text-amber-800">จำนวนข้อสอบทั้งหมด: <b>${b.totalQuestions} ข้อ</b></div>
          </div>
          <div class="space-y-1.5">
            <div class="text-xs font-bold text-slate-700">สัดส่วนที่มาจากแต่ละชุด (Verified Batches):</div>
            <div class="max-h-48 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
              ${compHtml}
            </div>
          </div>
        </div>
      `,
      confirmButtonText: 'ปิดหน้าต่าง',
      confirmButtonColor: '#4f46e5',
      didOpen: () => lucide.createIcons()
    });
  }

  // ==========================================
  // Onboarding & Profile Insight Survey Logic
  // ==========================================
  let allAdminUsers = [];

  function openOnboardingModal(isEditMode = false) {
    const modal = document.getElementById('modal-onboarding-dialog');
    if (!modal) return;
    const title = document.getElementById('onboard-modal-title');
    if (title) {
      title.textContent = isEditMode ? 'แก้ไขข้อมูลส่วนตัว & เป้าหมายสอบ ✨' : 'ยินดีต้อนรับสู่ QuizSilo! ✨';
    }

    if (currentUserProfile) {
      const inputNick = document.getElementById('onboard-nickname');
      const selectAge = document.getElementById('onboard-age');
      const selectOcc = document.getElementById('onboard-occupation');
      const selectTarget = document.getElementById('onboard-target-exam');
      const selectMajor = document.getElementById('onboard-major');
      const selectRef = document.getElementById('onboard-referral');

      const parsedExam = typeof parseTargetExamAndMajor === 'function'
        ? parseTargetExamAndMajor(currentUserProfile.target_exams || '', currentUserProfile.preferred_major || '')
        : { examGoal: currentUserProfile.target_exams || '', major: currentUserProfile.preferred_major || '' };

      if (inputNick) inputNick.value = currentUserProfile.nickname || currentUserProfile.name || '';
      if (selectAge) selectAge.value = currentUserProfile.age_group || '';
      if (selectOcc) selectOcc.value = currentUserProfile.occupation || '';
      if (selectTarget) selectTarget.value = parsedExam.examGoal || '';
      if (selectMajor) {
        const curMajor = parsedExam.major || (typeof getUserSelectedMajor === 'function' ? getUserSelectedMajor() : '');
        selectMajor.value = curMajor || '';
      }
      if (selectRef) selectRef.value = currentUserProfile.referral_source || '';
    }

    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
  }

  function closeOnboardingModal(isSkip = false) {
    const modal = document.getElementById('modal-onboarding-dialog');
    if (modal) modal.classList.add('hidden');
    if (isSkip && currentUserProfile && currentUserProfile.uuid) {
      sessionStorage.setItem('qs_onboard_skipped_' + currentUserProfile.uuid, 'true');
    }
  }

  async function saveOnboardingProfile() {
    const inputNick = document.getElementById('onboard-nickname');
    const selectAge = document.getElementById('onboard-age');
    const selectOcc = document.getElementById('onboard-occupation');
    const selectTarget = document.getElementById('onboard-target-exam');
    const selectMajor = document.getElementById('onboard-major');
    const selectRef = document.getElementById('onboard-referral');

    const nick = (inputNick?.value || '').trim();
    if (!nick) {
      showToast('warning', 'กรุณาระบุชื่อเล่นที่คุณต้องการให้ระบบเรียกครับ');
      if (inputNick) inputNick.focus();
      return;
    }

    const age = selectAge?.value || '';
    const occ = selectOcc?.value || '';
    const target = selectTarget?.value || '';
    const major = (selectMajor?.value || '').trim();
    const ref = selectRef?.value || '';

    currentUserProfile.name = nick;
    currentUserProfile.nickname = nick;
    currentUserProfile.age_group = age;
    currentUserProfile.occupation = occ;
    currentUserProfile.target_exams = target;
    currentUserProfile.preferred_major = major;
    currentUserProfile.referral_source = ref;
    currentUserProfile.is_onboarded = true;

    if (major) {
      try { localStorage.setItem('quizsilo_preferred_major', major); } catch (_) {}
    }
    if (!currentUserProfile._isSimulated) {
      localStorage.setItem('quizsilo_active_profile', JSON.stringify(currentUserProfile));
    }
    updateNavbarProfile();

    const encodedTarget = typeof formatTargetExamWithMajor === 'function'
      ? formatTargetExamWithMajor(target, major)
      : target;

    if (window.sbClient && currentUserProfile.uuid && !currentUserProfile.isGuest) {
      try {
        await sbClient.from('profiles').update({
          nickname: nick,
          display_name: nick,
          age_group: age,
          occupation: occ,
          target_exams: encodedTarget,
          referral_source: ref,
          is_onboarded: true,
          updated_at: new Date().toISOString()
        }).eq('id', currentUserProfile.uuid);
      } catch (err) {
        console.error('Update profile error:', err);
      }
    }

    const profilingCard = document.getElementById('dash-profiling-card');
    if (profilingCard) profilingCard.classList.add('hidden');

    closeOnboardingModal(false);
    if (typeof rerenderMasteryForCurrentMajor === 'function') rerenderMasteryForCurrentMajor();
    if (typeof rerenderPublicPoolForCurrentMajor === 'function') rerenderPublicPoolForCurrentMajor();
    if (typeof renderFlagshipHeroSlot === 'function') renderFlagshipHeroSlot();
    showToast('success', 'บันทึกข้อมูลส่วนตัวและวิชาเอกเรียบร้อยแล้วครับ 🎉');
  }

  function handleInlineMajorSwitch(newMajor) {
    const cleanMajor = String(newMajor || '').trim();
    const majorMap = (typeof window !== 'undefined' && window.QUIZSILO_MAJOR_SUB_CATEGORIES_MAP) || {};
    if (!cleanMajor || !majorMap[cleanMajor]) return;

    try { localStorage.setItem('quizsilo_preferred_major', cleanMajor); } catch (_) {}

    if (typeof currentUserProfile !== 'undefined' && currentUserProfile) {
      currentUserProfile.preferred_major = cleanMajor;
      if (!currentUserProfile._isSimulated) {
        try { localStorage.setItem('quizsilo_active_profile', JSON.stringify(currentUserProfile)); } catch (_) {}
      }

      if (window.sbClient && currentUserProfile.uuid && !currentUserProfile.isGuest) {
        const cleanGoal = typeof parseTargetExamAndMajor === 'function'
          ? parseTargetExamAndMajor(currentUserProfile.target_exams || '').examGoal
          : (currentUserProfile.target_exams || '');
        const encodedTarget = typeof formatTargetExamWithMajor === 'function'
          ? formatTargetExamWithMajor(cleanGoal, cleanMajor)
          : cleanGoal;
        sbClient.from('profiles').update({
          target_exams: encodedTarget,
          updated_at: new Date().toISOString()
        }).eq('id', currentUserProfile.uuid).catch(() => {});
      }
    }

    if (typeof rerenderMasteryForCurrentMajor === 'function') rerenderMasteryForCurrentMajor();
    if (typeof rerenderPublicPoolForCurrentMajor === 'function') rerenderPublicPoolForCurrentMajor();
    if (typeof renderFlagshipHeroSlot === 'function') renderFlagshipHeroSlot();
    showToast('success', `สลับการแสดงผลเป็นวิชาเอก${cleanMajor}แล้ว`);
  }

  function checkOnboardingStatus() {
    if (!currentUserProfile || currentUserProfile.isGuest || !currentUserProfile.uuid) return;
    const profilingCard = document.getElementById('dash-profiling-card');
    if (profilingCard) {
      if (!currentUserProfile.target_exams || !currentUserProfile.is_onboarded) {
        profilingCard.classList.remove('hidden');
      } else {
        profilingCard.classList.add('hidden');
      }
    }
  }

  window.openOnboardingModal = openOnboardingModal;
  window.closeOnboardingModal = closeOnboardingModal;
  window.saveOnboardingProfile = saveOnboardingProfile;
  window.handleInlineMajorSwitch = handleInlineMajorSwitch;
  window.checkOnboardingStatus = checkOnboardingStatus;


  // ==========================================
  // Admin Console Functions
  // ==========================================
  function loadAdminConsoleData(forceRefresh = false) {
    const icon = document.getElementById('admin-refresh-icon');
    if (forceRefresh && icon) icon.classList.add('animate-spin');

    // Pre-fetch flagged questions so Tab 3 count badge is immediately updated
    loadAdminFlags(forceRefresh);
    if (typeof updatePromoBadgesCount === 'function') updatePromoBadgesCount();

    google.script.run
      .withSuccessHandler(res => {
        const curIcon = document.getElementById('admin-refresh-icon');
        if (curIcon) curIcon.classList.remove('animate-spin');
        renderAdminConsole(res);
      })
      .withFailureHandler(err => {
        const curIcon = document.getElementById('admin-refresh-icon');
        if (curIcon) curIcon.classList.remove('animate-spin');
        console.error('loadAdminConsoleData error:', err);
        showToast('error', 'โหลดข้อมูลแอดมินไม่สำเร็จ: ' + (err.message || err));
      })
      .getAdminConsoleStats();
  }

  function renderAdminConsole(data) {
    if (!data || !data.success) return;
    const kpis = data.kpis || {};
    const insights = data.insights || {};
    allAdminUsers = data.users || [];

    // 1. KPI Cards
    const elTotalU = document.getElementById('admin-kpi-total-users');
    const elActiveU = document.getElementById('admin-kpi-active-users');
    const elAttempts = document.getElementById('admin-kpi-total-attempts');
    const elQ = document.getElementById('admin-kpi-total-questions');
    const elAcc = document.getElementById('admin-kpi-avg-accuracy');

    if (elTotalU) elTotalU.textContent = (kpis.totalUsers || 0) + ' คน';
    if (elActiveU) elActiveU.innerHTML = `<span>${kpis.activeUsers || 0} คน</span><span class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>`;
    if (elAttempts) elAttempts.textContent = (kpis.totalAttempts || 0).toLocaleString() + ' ครั้ง';
    if (elQ) elQ.textContent = (kpis.totalQuestionsDone || 0).toLocaleString() + ' ข้อสอบที่ถูกทำ';
    if (elAcc) elAcc.textContent = kpis.avgAccuracy || '0.0%';

    // 1.5 Upload Trend Chart (6 Categories)
    renderAdminUploadTrendChart(data.uploadTrend || null);

    // 2. Insight Breakdowns
    renderInsightBreakdown('admin-exam-insight-list', 'admin-exam-insight-total', insights.targetExams, kpis.totalUsers);
    renderInsightBreakdown('admin-referral-insight-list', 'admin-referral-insight-total', insights.referrals, kpis.totalUsers);

    // 3. User Table
    filterAdminUserTable();
  }

  // ==========================================
  // Admin Upload Trend Chart (6 Canonical Categories, Pure Inline SVG)
  // ==========================================
  const ADMIN_UPLOAD_CAT_META = QUIZSILO_CANONICAL_CAT_META.map(c => ({ short: c.short, color: c.color }));
  let _adminUploadTrendData = null;
  let _adminUploadDays = 14;
  let _adminUploadMode = 'daily'; // 'daily' | 'cumulative'
  let _adminUploadStacked = false; // false = 6 separate lines (default), true = stacked area/line
  const _adminUploadHiddenCats = new Set();

  function _syncAdminUploadChartPills() {
    const activeCls = 'px-2.5 py-0.5 rounded-full bg-white text-brand-700 shadow-2xs transition-all cursor-pointer';
    const idleCls = 'px-2.5 py-0.5 rounded-full text-slate-500 hover:text-slate-800 transition-all cursor-pointer';
    [7, 14, 30].forEach(d => {
      const el = document.getElementById(`btn-admin-up-days-${d}`);
      if (el) el.className = (_adminUploadDays === d) ? activeCls : idleCls;
    });
    const elDaily = document.getElementById('btn-admin-up-mode-daily');
    const elCum = document.getElementById('btn-admin-up-mode-cum');
    if (elDaily) elDaily.className = (_adminUploadMode === 'daily') ? activeCls : idleCls;
    if (elCum) elCum.className = (_adminUploadMode === 'cumulative') ? activeCls : idleCls;

    const elLines = document.getElementById('btn-admin-up-style-lines');
    const elStacked = document.getElementById('btn-admin-up-style-stacked');
    if (elLines) elLines.className = !_adminUploadStacked ? activeCls : idleCls;
    if (elStacked) elStacked.className = _adminUploadStacked ? activeCls : idleCls;
  }

  function setAdminUploadChartDays(days) {
    _adminUploadDays = [7, 14, 30].includes(days) ? days : 14;
    _syncAdminUploadChartPills();
    renderAdminUploadTrendChart(_adminUploadTrendData);
  }

  function setAdminUploadChartMode(mode) {
    _adminUploadMode = (mode === 'cumulative') ? 'cumulative' : 'daily';
    _syncAdminUploadChartPills();
    renderAdminUploadTrendChart(_adminUploadTrendData);
  }

  function setAdminUploadChartStack(isStacked) {
    _adminUploadStacked = Boolean(isStacked);
    _syncAdminUploadChartPills();
    renderAdminUploadTrendChart(_adminUploadTrendData);
  }

  function toggleAdminUploadCat(catIdx) {
    if (_adminUploadHiddenCats.has(catIdx)) {
      _adminUploadHiddenCats.delete(catIdx);
    } else {
      if (_adminUploadHiddenCats.size >= ADMIN_UPLOAD_CAT_META.length - 1) return; // keep at least 1 line visible
      _adminUploadHiddenCats.add(catIdx);
    }
    renderAdminUploadTrendChart(_adminUploadTrendData);
  }

  function formatThaiShortDateKey(dateKey, isLast) {
    if (isLast) return 'วันนี้';
    const parts = String(dateKey || '').split('-');
    if (parts.length !== 3) return dateKey;
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    return `${parseInt(parts[2], 10)} ${months[mIdx]}`;
  }

  function showAdminUploadTooltip(dayIdx) {
    const tip = document.getElementById('admin-upload-chart-tooltip');
    const guide = document.getElementById('admin-upload-chart-guide');
    const state = window._adminUploadChartState;
    if (!tip || !state || dayIdx < 0 || dayIdx >= state.days.length) return;

    if (guide) {
      guide.setAttribute('x1', state.xCoords[dayIdx].toFixed(1));
      guide.setAttribute('x2', state.xCoords[dayIdx].toFixed(1));
      guide.setAttribute('opacity', '1');
    }

    const dLabel = formatThaiShortDateKey(state.days[dayIdx], dayIdx === state.days.length - 1);
    const fullDate = state.days[dayIdx];
    let sum = 0;
    const rowsHtml = ADMIN_UPLOAD_CAT_META.map((m, cIdx) => {
      if (_adminUploadHiddenCats.has(cIdx)) return '';
      const val = state.displaySeries[cIdx][dayIdx] || 0;
      sum += val;
      return `<div class="flex items-center justify-between gap-3 text-[11px]">
        <span class="flex items-center gap-1.5 text-slate-600 font-medium">
          <span class="w-2 h-2 rounded-full shrink-0" style="background:${m.color}"></span>
          <span>${m.short}</span>
        </span>
        <span class="font-extrabold ${val > 0 ? 'text-slate-900' : 'text-slate-400'}">${val > 0 && _adminUploadMode === 'daily' ? '+' : ''}${val.toLocaleString()}</span>
      </div>`;
    }).join('');

    tip.innerHTML = `
      <div class="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100">
        <span class="text-[11px] font-extrabold text-slate-800">${dLabel} <span class="text-[10px] font-normal text-slate-400">(${fullDate})</span></span>
        <span class="text-[11px] font-black text-brand-700">รวม ${sum.toLocaleString()} ข้อ</span>
      </div>
      <div class="space-y-1">${rowsHtml}</div>
    `;
    tip.classList.remove('hidden');

    const pctX = (state.xCoords[dayIdx] / state.viewW) * 100;
    if (pctX > 62) {
      tip.style.left = 'auto';
      tip.style.right = `${Math.max(2, 100 - pctX + 2)}%`;
    } else {
      tip.style.right = 'auto';
      tip.style.left = `${Math.max(2, pctX + 2)}%`;
    }
  }

  function hideAdminUploadTooltip() {
    const tip = document.getElementById('admin-upload-chart-tooltip');
    const guide = document.getElementById('admin-upload-chart-guide');
    if (tip) tip.classList.add('hidden');
    if (guide) guide.setAttribute('opacity', '0');
  }

  function renderAdminUploadTrendChart(trend) {
    _adminUploadTrendData = trend;
    _syncAdminUploadChartPills();

    const wrap = document.getElementById('admin-upload-chart-wrap');
    const legendEl = document.getElementById('admin-upload-chart-legend');
    const todayPill = document.getElementById('admin-upload-today-pill');
    if (!wrap || !legendEl) return;

    if (!trend || !Array.isArray(trend.days) || trend.days.length === 0) {
      wrap.innerHTML = '<div class="py-10 text-center text-xs text-slate-400">ยังไม่มีข้อมูลการอัปโหลดในช่วง 30 วันที่ผ่านมา</div>';
      legendEl.innerHTML = '';
      return;
    }

    const todayTotal = Number(trend.todayTotal || 0);
    if (todayPill) {
      todayPill.textContent = `วันนี้ +${todayTotal.toLocaleString()} ข้อ`;
      todayPill.className = todayTotal > 0
        ? 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/80'
        : 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200';
    }

    const totalLen = trend.days.length;
    const sliceStart = Math.max(0, totalLen - _adminUploadDays);
    const days = trend.days.slice(sliceStart);
    const rawSeries = (trend.series || []).map(arr => (arr || []).slice(sliceStart));
    const nDays = days.length;

    // Build daily or cumulative series
    const displaySeries = rawSeries.map(arr => {
      if (_adminUploadMode === 'daily') return arr;
      let run = 0;
      return arr.map(v => { run += (Number(v) || 0); return run; });
    });

    // Compute stacked baselines if stacked mode
    const visibleIndices = ADMIN_UPLOAD_CAT_META.map((_, i) => i).filter(i => !_adminUploadHiddenCats.has(i));
    const stackedTop = {};
    const stackedBase = {};
    let maxVal = 0;

    if (_adminUploadStacked) {
      const running = Array(nDays).fill(0);
      visibleIndices.forEach(cIdx => {
        stackedBase[cIdx] = [...running];
        stackedTop[cIdx] = running.map((base, dIdx) => {
          const next = base + (displaySeries[cIdx][dIdx] || 0);
          running[dIdx] = next;
          if (next > maxVal) maxVal = next;
          return next;
        });
      });
    } else {
      visibleIndices.forEach(cIdx => {
        (displaySeries[cIdx] || []).forEach(v => {
          if (v > maxVal) maxVal = v;
        });
      });
    }

    // Nice Y-axis max
    const niceMax = (() => {
      if (maxVal <= 4) return 4;
      const mag = Math.pow(10, Math.floor(Math.log10(maxVal)));
      const norm = maxVal / mag;
      const step = norm <= 1.5 ? 1.5 : (norm <= 2 ? 2 : (norm <= 3 ? 3 : (norm <= 5 ? 5 : (norm <= 8 ? 8 : 10))));
      return Math.ceil(step * mag);
    })();

    const viewW = 760;
    const viewH = 246;
    const padL = 44;
    const padR = 18;
    const padT = 16;
    const padB = 34;
    const plotW = viewW - padL - padR;
    const plotH = viewH - padT - padB;

    const xCoords = days.map((_, i) => nDays > 1 ? padL + (i * plotW / (nDays - 1)) : padL + plotW / 2);
    const yCoord = (v) => padT + plotH - ((Math.max(0, v) / niceMax) * plotH);

    // Y Gridlines (5 levels: 0, 25%, 50%, 75%, 100%)
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map(ratio => {
      const val = Math.round(niceMax * ratio);
      const y = yCoord(val).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${viewW - padR}" y2="${y}" stroke="${ratio === 0 ? '#cbd5e1' : '#e2e8f0'}" stroke-width="1" ${ratio === 0 ? '' : 'stroke-dasharray="3,3"'} />
        <text x="${padL - 8}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="600" fill="#94a3b8">${val.toLocaleString()}</text>
      `;
    }).join('');

    // X-axis date labels (auto-skip for 30 days)
    const labelStep = nDays <= 10 ? 1 : (nDays <= 16 ? 2 : 5);
    const xLabels = days.map((d, i) => {
      const isLast = (i === nDays - 1);
      if (!isLast && (i % labelStep !== 0)) return '';
      if (!isLast && (nDays - 1 - i) < Math.ceil(labelStep / 2)) return '';
      const lbl = formatThaiShortDateKey(d, isLast);
      return `<text x="${xCoords[i].toFixed(1)}" y="${viewH - 10}" text-anchor="middle" font-size="10" font-weight="${isLast ? '800' : '600'}" fill="${isLast ? '#4f46e5' : '#64748b'}">${lbl}</text>`;
    }).join('');

    // Series Paths & Dots
    let pathsHtml = '';
    if (_adminUploadStacked) {
      visibleIndices.forEach(cIdx => {
        const color = ADMIN_UPLOAD_CAT_META[cIdx].color;
        const topPts = stackedTop[cIdx].map((v, i) => `${xCoords[i].toFixed(1)},${yCoord(v).toFixed(1)}`);
        const basePts = stackedBase[cIdx].map((v, i) => `${xCoords[i].toFixed(1)},${yCoord(v).toFixed(1)}`).reverse();
        const areaD = `M ${topPts.join(' L ')} L ${basePts.join(' L ')} Z`;
        const lineD = `M ${topPts.join(' L ')}`;
        pathsHtml += `<path d="${areaD}" fill="${color}" fill-opacity="0.18" />`;
        pathsHtml += `<path d="${lineD}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`;
      });
    } else {
      visibleIndices.forEach(cIdx => {
        const color = ADMIN_UPLOAD_CAT_META[cIdx].color;
        const arr = displaySeries[cIdx] || [];
        const pts = arr.map((v, i) => `${xCoords[i].toFixed(1)},${yCoord(v).toFixed(1)}`);
        pathsHtml += `<path d="M ${pts.join(' L ')}" fill="none" stroke="${color}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" />`;
        arr.forEach((v, i) => {
          if (v > 0 || i === nDays - 1) {
            pathsHtml += `<circle cx="${xCoords[i].toFixed(1)}" cy="${yCoord(v).toFixed(1)}" r="${i === nDays - 1 ? 3.5 : 2.8}" fill="${color}" stroke="#ffffff" stroke-width="1.3" />`;
          }
        });
      });
    }

    // Hover hit zones
    const colW = nDays > 1 ? (plotW / (nDays - 1)) : plotW;
    const hitZones = days.map((_, i) => {
      const x = Math.max(padL, xCoords[i] - colW / 2);
      const w = Math.min(viewW - padR - x, colW);
      return `<rect x="${x.toFixed(1)}" y="${padT}" width="${Math.max(4, w).toFixed(1)}" height="${plotH}" fill="transparent" class="cursor-crosshair" onmouseenter="showAdminUploadTooltip(${i})" onclick="showAdminUploadTooltip(${i})" />`;
    }).join('');

    window._adminUploadChartState = { days, displaySeries, xCoords, viewW };

    wrap.innerHTML = `
      <svg viewBox="0 0 ${viewW} ${viewH}" class="w-full h-auto overflow-visible" role="img" aria-label="กราฟสถิติการอัปโหลดข้อสอบ 6 หมวด" onmouseleave="hideAdminUploadTooltip()">
        ${yTicks}
        ${xLabels}
        <line id="admin-upload-chart-guide" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="#6366f1" stroke-width="1.2" stroke-dasharray="3,3" opacity="0" />
        ${pathsHtml}
        ${hitZones}
      </svg>
      <div id="admin-upload-chart-tooltip" class="hidden absolute top-2 z-20 min-w-[185px] bg-white/95 backdrop-blur-xs border border-slate-200 rounded-2xl shadow-lg p-2.5 pointer-events-none"></div>
    `;

    // Clickable 6-Category Legend with Today Counts
    const todayCounts = trend.todayCounts || [];
    legendEl.innerHTML = ADMIN_UPLOAD_CAT_META.map((m, idx) => {
      const isHidden = _adminUploadHiddenCats.has(idx);
      const tCount = Number(todayCounts[idx] || 0);
      const rangeSum = (rawSeries[idx] || []).reduce((a, b) => a + (Number(b) || 0), 0);
      return `
        <button type="button" onclick="toggleAdminUploadCat(${idx})"
          class="flex flex-col items-start gap-1 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${isHidden ? 'bg-slate-50 border-slate-200/70 opacity-45' : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'}"
          title="คลิกเพื่อ${isHidden ? 'แสดง' : 'ซ่อน'}เส้น ${m.short} (รวม ${_adminUploadDays} วัน: ${rangeSum} ข้อ)">
          <div class="w-full flex items-center justify-between gap-1">
            <span class="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 truncate">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${m.color}"></span>
              <span class="truncate">${m.short}</span>
            </span>
          </div>
          <div class="w-full flex items-center justify-between text-[10px]">
            <span class="font-extrabold ${tCount > 0 ? 'text-emerald-600' : 'text-slate-400'}">วันนี้ +${tCount}</span>
            <span class="text-slate-400 font-medium">${_adminUploadDays}ว. +${rangeSum}</span>
          </div>
        </button>
      `;
    }).join('');
  }

  function renderInsightBreakdown(listId, totalId, items, totalUsers) {
    const listEl = document.getElementById(listId);
    const totalEl = document.getElementById(totalId);
    if (!listEl) return;

    const arr = items || [];
    const totalAnswered = arr.reduce((acc, i) => acc + i.count, 0);
    if (totalEl) totalEl.textContent = totalAnswered + ' คนตอบ';

    if (arr.length === 0) {
      listEl.innerHTML = '<p class="text-slate-400 text-center py-3 text-xs">ยังไม่มีผู้ใช้กรอกข้อมูลส่วนนี้</p>';
      return;
    }

    arr.sort((a, b) => b.count - a.count);
    const html = arr.slice(0, 5).map(item => {
      const pct = totalAnswered > 0 ? ((item.count / totalAnswered) * 100).toFixed(0) : 0;
      return `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-slate-700 truncate max-w-[200px]">${escapeHtml(item.label)}</span>
            <span class="text-slate-500 font-semibold">${item.count} คน (${pct}%)</span>
          </div>
          <div class="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div class="bg-gradient-to-r from-brand-500 to-indigo-600 h-1.5 rounded-full" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    listEl.innerHTML = html;
  }

  function filterAdminUserTable() {
    const searchVal = (document.getElementById('admin-user-search')?.value || '').toLowerCase().trim();
    const filterStatus = document.getElementById('admin-user-filter-status')?.value || 'ALL';

    let filtered = allAdminUsers.filter(u => {
      const matchSearch = (u.name || '').toLowerCase().includes(searchVal) || (u.email || '').toLowerCase().includes(searchVal);
      if (!matchSearch) return false;

      if (filterStatus === 'ONLINE') return u.isOnline;
      if (filterStatus === 'MEMBER') return !u.isGuest && u.role !== 'guest';
      if (filterStatus === 'GUEST') return u.isGuest || u.role === 'guest';
      return true;
    });

    if (filterStatus === 'ACTIVE_TRAINER') {
      filtered.sort((a, b) => (b.questionsCount || 0) - (a.questionsCount || 0));
    } else if (filterStatus === 'TOP_UPLOADER') {
      filtered.sort((a, b) => (b.uploadBatches || 0) - (a.uploadBatches || 0));
    } else {
      // Default: online first, then latest
      filtered.sort((a, b) => (b.isOnline ? 1 : 0) - (a.isOnline ? 1 : 0));
    }

    const badge = document.getElementById('admin-user-count-badge');
    if (badge) badge.textContent = `${filtered.length} รายการ`;

    const tbody = document.getElementById('admin-users-table-body');
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-10 text-center text-slate-400">ไม่พบข้อมูลผู้ใช้ที่ค้นหา</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(u => {
      const avatarHtml = u.avatar 
        ? `<img src="${u.avatar}" class="w-8 h-8 rounded-full border border-slate-200 object-cover" alt="avatar">` 
        : `<div class="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs">👤</div>`;

      const statusBadge = u.isOnline
        ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
             <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>ออนไลน์
           </span>`
        : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-slate-500 bg-slate-100">
             ${u.lastSeenStr}
           </span>`;

      return `
        <tr class="hover:bg-slate-50/70 transition-colors">
          <td class="py-3 px-4">
            <div class="flex items-center gap-2.5">
              ${avatarHtml}
              <div class="min-w-0">
                <div class="font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                  <span>${escapeHtml(u.name)}</span>
                  ${u.role === 'admin' ? '<span class="text-[9px] px-1.5 py-0.2 bg-amber-100 text-amber-800 font-extrabold rounded">ADMIN</span>' : (u.role === 'assistant_admin' ? '<span class="text-[9px] px-1.5 py-0.2 bg-indigo-100 text-indigo-800 font-bold rounded">ผู้ช่วย</span>' : (u.isGuest || u.role === 'guest' ? '<span class="text-[9px] px-1.5 py-0.2 bg-purple-100 text-purple-800 font-bold rounded">GUEST</span>' : '<span class="text-[9px] px-1.5 py-0.2 bg-slate-100 text-slate-600 font-medium rounded">สมาชิก</span>'))}
                </div>
                <div class="text-[10px] text-slate-400 truncate">${escapeHtml(u.email)}</div>
              </div>
            </div>
          </td>
          <td class="py-3 px-3 whitespace-nowrap">
            ${statusBadge}
          </td>
          <td class="py-3 px-3">
            <div class="space-y-0.5">
              <span class="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">${escapeHtml(u.targetExams)}</span>
              <div class="text-[10px] text-slate-400">${escapeHtml(u.occupation)} (${escapeHtml(u.ageGroup)})</div>
            </div>
          </td>
          <td class="py-3 px-3 text-center whitespace-nowrap">
            <div class="font-extrabold text-slate-800">${u.attemptsCount} ชุด (${u.questionsCount} ข้อ)</div>
            <div class="text-[10px] font-bold ${u.accuracy !== '-' && parseFloat(u.accuracy) >= 60 ? 'text-emerald-600' : 'text-amber-600'}">แม่นยำ ${u.accuracy}</div>
          </td>
          <td class="py-3 px-3 text-center whitespace-nowrap">
            <div class="font-extrabold text-slate-800">${u.uploadBatches} ชุด</div>
            <div class="text-[10px] text-slate-400">${u.uploadQuestions} ข้อ</div>
          </td>
          <td class="py-3 px-3">
            <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">${escapeHtml(u.targetExams.split(' ')[0] || 'ทั่วไป')}</span>
          </td>
          <td class="py-3 px-3 text-center whitespace-nowrap">
            <button onclick="showAdminUserDetails('${u.id}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-brand-600 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer" title="ดูรายละเอียดผู้ใช้">
              <i data-lucide="eye" class="w-3.5 h-3.5"></i>
              <span>ดูเพิ่มเติม</span>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  }

  function showAdminUserDetails(userId) {
    const u = allAdminUsers.find(x => x.id === userId);
    if (!u) return;
    const avatarImg = (u.avatar && u.avatar.startsWith('http')) 
      ? `<img src="${u.avatar}" class="w-12 h-12 rounded-full border border-slate-200 object-cover shadow-xs" alt="avatar">` 
      : `<div class="w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-lg shadow-xs">👤</div>`;

    Swal.fire({
      title: `<div class="flex items-center gap-3 text-left pb-1">
        ${avatarImg}
        <div class="min-w-0">
          <div class="font-black text-base text-slate-900 flex items-center gap-2">
            <span>${escapeHtml(u.name)}</span>
            ${u.role === 'admin' ? '<span class="text-[9px] px-2 py-0.5 bg-amber-100 text-amber-800 font-extrabold rounded-full">ADMIN</span>' : ''}
          </div>
          <div class="text-xs text-slate-400 font-normal truncate mt-0.5">${escapeHtml(u.email)}</div>
        </div>
      </div>`,
      html: `
        <div class="text-left text-xs space-y-3 pt-3 border-t border-slate-100">
          <div class="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            <div><span class="text-slate-400 font-medium">เป้าหมายสอบ:</span> <b class="text-indigo-700 block mt-0.5">${escapeHtml(u.targetExams)}</b></div>
            <div><span class="text-slate-400 font-medium">อาชีพ:</span> <b class="text-slate-800 block mt-0.5">${escapeHtml(u.occupation)}</b></div>
            <div><span class="text-slate-400 font-medium">ช่วงอายุ:</span> <b class="text-slate-800 block mt-0.5">${escapeHtml(u.ageGroup)}</b></div>
            <div><span class="text-slate-400 font-medium">รู้จักเว็บจาก:</span> <b class="text-slate-800 block mt-0.5">${escapeHtml(u.referralSource)}</b></div>
          </div>
          <div class="grid grid-cols-2 gap-2 bg-indigo-50/50 p-3 rounded-xl border border-indigo-100">
            <div><span class="text-slate-500 font-medium">ทำข้อสอบไปแล้ว:</span> <b class="text-slate-900 block mt-0.5">${u.attemptsCount} ชุด (${u.questionsCount} ข้อ)</b></div>
            <div><span class="text-slate-500 font-medium">ความแม่นยำเฉลี่ย:</span> <b class="text-emerald-600 block mt-0.5 font-bold">${u.accuracy}</b></div>
            <div><span class="text-slate-500 font-medium">อัปโหลดข้อสอบ:</span> <b class="text-slate-900 block mt-0.5">${u.uploadBatches} ชุด (${u.uploadQuestions} ข้อ)</b></div>
            <div><span class="text-slate-500 font-medium">วันที่ลงทะเบียน:</span> <b class="text-slate-700 block mt-0.5">${u.createdAt}</b></div>
          </div>
          ${u.isGuest || u.role === 'guest' ? `
            <div class="p-3 rounded-xl bg-purple-50 text-purple-900 border border-purple-200 text-xs">
              <div class="font-bold flex items-center gap-1.5 mb-1">
                <span>👤 ข้อมูลผู้เยี่ยมชม (Guest Profile)</span>
              </div>
              <p class="text-[11px] text-purple-700 leading-relaxed">
                ผู้ใช้นี้เข้าทดลองฝึกทำข้อสอบในเซสชันผู้เยี่ยมชม โดยยังไม่ได้ผูกบัญชี Google ระบบจะบันทึกสถิติเพื่อรายงานใน Admin Console เท่านั้น
              </p>
            </div>
          ` : (currentUserProfile && currentUserProfile.role === 'admin' && u.role !== 'admin' ? `
            <div class="pt-2 border-t border-slate-200 flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
              <div>
                <span class="text-slate-400 font-medium block text-[10px]">สิทธิ์การดูแลระบบ:</span>
                <span class="font-extrabold ${u.role === 'assistant_admin' ? 'text-indigo-700' : 'text-slate-700'} text-xs">
                  ${u.role === 'assistant_admin' ? '⭐ ผู้ช่วย Admin (โควต้าไม่จำกัด)' : '🎓 สมาชิกทั่วไป'}
                </span>
              </div>
              ${u.role === 'assistant_admin' 
                ? `<button onclick="changeUserRole('${u.id}', '${escapeHtml(u.name)}', 'student')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-all cursor-pointer shadow-2xs">🎓 ปลดเป็นสมาชิกทั่วไป</button>`
                : `<button onclick="changeUserRole('${u.id}', '${escapeHtml(u.name)}', 'assistant_admin')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-all cursor-pointer shadow-2xs">⭐ แต่งตั้งเป็นผู้ช่วย Admin</button>`
              }
            </div>

            <!-- จัดการแพ็กเกจ (Tier) และโควต้า (ซ่อนหากเป็นผู้ช่วย Admin เพราะโควต้าไม่จำกัดอยู่แล้ว) -->
            ${u.role !== 'assistant_admin' ? (() => {
              const sub = u.subscription || {};
              const isPaid = Boolean(sub.isPaidActive);
              const dailyQ = Number(u.dailyUsage?.questionsDone || 0);
              const dailyAi = Number(u.dailyUsage?.aiExplainsDone || 0);
              const baseFiles = isPaid ? Number(sub.maxPdfFiles || 40) : 2;
              const baseQuestions = isPaid ? Number(sub.maxPdfQuestions || 4000) : 100;
              const planNameMap = { '1m': '1 เดือน', '3m': '3 เดือน', '6m': '6 เดือน', 'duo_6m': 'คู่หู 6 เดือน', 'squad5_6m': 'ยกแก๊ง 6 เดือน' };
              const tierLabel = isPaid
                ? `👑 Pro ${planNameMap[sub.planCode] || sub.planCode} (เหลือ ${sub.daysLeft || 0} วัน)`
                : '🎓 สมาชิกฟรี (Free Tier)';
              return `
            <div class="space-y-2 bg-gradient-to-br from-indigo-50/70 to-brand-50/50 p-3 rounded-xl border border-indigo-200/80">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                  <i data-lucide="crown" class="w-3.5 h-3.5 text-amber-500"></i>
                  <span>ให้แพ็กเกจสมาชิก (Tier)</span>
                </span>
                <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full ${isPaid ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-white text-slate-700 border border-slate-200'}">
                  ${tierLabel}
                </span>
              </div>
              <div class="grid grid-cols-3 ${isPaid ? 'sm:grid-cols-4' : ''} gap-1.5 pt-0.5">
                <button onclick="adminSetUserTier('${u.id}', '${escapeHtml(u.name)}', '1m')" class="py-1.5 px-2 bg-white hover:bg-brand-50 text-slate-800 border border-indigo-200 rounded-lg font-bold text-[11px] transition-colors cursor-pointer">
                  ให้ 1 เดือน
                </button>
                <button onclick="adminSetUserTier('${u.id}', '${escapeHtml(u.name)}', '3m')" class="py-1.5 px-2 bg-white hover:bg-brand-50 text-slate-800 border border-indigo-200 rounded-lg font-bold text-[11px] transition-colors cursor-pointer">
                  ให้ 3 เดือน
                </button>
                <button onclick="adminSetUserTier('${u.id}', '${escapeHtml(u.name)}', '6m')" class="py-1.5 px-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-extrabold text-[11px] transition-colors shadow-2xs cursor-pointer">
                  ให้ 6 เดือน
                </button>
                ${isPaid ? `
                  <button onclick="adminSetUserTier('${u.id}', '${escapeHtml(u.name)}', 'free')" class="col-span-3 sm:col-span-1 py-1.5 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold text-[11px] transition-colors cursor-pointer">
                    ปรับเป็น Free
                  </button>
                ` : ''}
              </div>
            </div>

            <div class="space-y-2 bg-gradient-to-br from-amber-50/60 to-orange-50/40 p-3 rounded-xl border border-amber-200/80">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                  <i data-lucide="zap" class="w-3.5 h-3.5 text-amber-600"></i>
                  <span>จัดการโควต้าอัปโหลด &amp; ข้อสอบวันนี้</span>
                </span>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                  โควต้าพิเศษ: +${u.bonusFiles || 0} ไฟล์ (+${u.bonusQuestions || 0} ข้อ)
                </span>
              </div>
              <div class="text-[11px] text-slate-600 space-y-0.5">
                <div>อัปโหลด PDF: ใช้ไปแล้ว <b>${u.uploadBatches}</b> / <b>${baseFiles + (u.bonusFiles || 0)}</b> ไฟล์ (<b>${u.uploadQuestions}</b> / <b>${baseQuestions + (u.bonusQuestions || 0)}</b> ข้อ)</div>
                <div>โควต้าวันนี้: ${isPaid ? '<b class="text-emerald-700">ไม่จำกัด (Pro)</b>' : `ทำข้อสอบ <b>${dailyQ}/50</b> ข้อ • เฉลย AI <b>${dailyAi}/30</b> ข้อ`}</div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1">
                <button onclick="adminAddUserQuota('${u.id}', '${escapeHtml(u.name)}', 5, 200)" class="py-1.5 px-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[11px] transition-colors shadow-2xs flex items-center justify-center gap-1 cursor-pointer">
                  <span>⚡ +5 ไฟล์ (+200 ข้อ)</span>
                </button>
                <button onclick="adminResetUserQuota('${u.id}', '${escapeHtml(u.name)}')" class="py-1.5 px-2 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-300 hover:border-rose-300 rounded-lg font-bold text-[11px] transition-colors shadow-2xs flex items-center justify-center gap-1 cursor-pointer">
                  <span>🔄 ล้างอัปโหลด (0)</span>
                </button>
                <button onclick="adminResetUserDailyQuota('${u.id}', '${escapeHtml(u.name)}')" class="py-1.5 px-2 bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-300 hover:border-indigo-300 rounded-lg font-bold text-[11px] transition-colors shadow-2xs flex items-center justify-center gap-1 cursor-pointer">
                  <span>🔄 ล้างโควต้าข้อสอบ (0)</span>
                </button>
              </div>
            </div>
              `;
            })() : ''}
          ` : '')}
        </div>
      `,
      confirmButtonText: 'ปิดหน้าต่าง',
      confirmButtonColor: '#4f46e5',
      customClass: { popup: 'rounded-3xl' },
      didOpen: () => {
        if (window.lucide) lucide.createIcons();
      }
    });
  }

  window.showAdminUserDetails = showAdminUserDetails;

  // ==========================================
  // Admin Role Management (Super Admin Only)
  // ==========================================
  function changeUserRole(userId, userName, newRole) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถเปลี่ยนบทบาทผู้ใช้ได้', 'warning');
      return;
    }
    const roleLabels = {
      'admin': 'Super Admin 👑',
      'assistant_admin': 'ผู้ช่วย Admin ⭐',
      'student': 'สมาชิกทั่วไป 🎓'
    };
    const targetLabel = roleLabels[newRole] || newRole;
    Swal.fire({
      title: 'ปรับเปลี่ยนบทบาทผู้ใช้?',
      html: `ต้องการเปลี่ยนบทบาทของ <b>"${escapeHtml(userName)}"</b> เป็น <span class="font-extrabold text-indigo-600">${targetLabel}</span> ใช่หรือไม่?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#4f46e5',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ยืนยันเปลี่ยนตำแหน่ง',
      cancelButtonText: 'ยกเลิก'
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังปรับปรุงบทบาท...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            showToast('success', `อัปเดตบทบาทของ "${userName}" เป็น ${targetLabel} เรียบร้อยแล้ว`);
            loadAdminConsoleData(true);
          })
          .withFailureHandler(err => {
            Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error');
          })
          .setUserRole(userId, newRole);
      }
    });
  }

  // ==========================================
  // Admin Quota Management (Super Admin Only)
  // ==========================================
  function adminAddUserQuota(userId, userName, addFiles, addQuestions) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถเพิ่มโควต้าได้', 'warning');
      return;
    }
    Swal.fire({
      title: 'เพิ่มโควต้าพิเศษ?',
      html: `ต้องการมอบโควต้าพิเศษ <b>+${addFiles} ไฟล์ (+${addQuestions} ข้อ)</b><br>ให้แก่คุณ <b>"${escapeHtml(userName)}"</b> ใช่หรือไม่?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#f59e0b',
      confirmButtonText: '⚡ ยืนยันเพิ่มโควต้า',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' }
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              showToast('success', `⚡ เพิ่มโควต้าพิเศษให้คุณ ${userName} เรียบร้อยแล้ว (+${addFiles} ไฟล์)`);
              loadAdminConsoleData(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.error) || 'ไม่สามารถปรับโควต้าได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
          .setUserQuota(userId, 'ADD_QUOTA', addFiles, addQuestions, currentUserProfile);
      }
    });
  }

  function adminResetUserQuota(userId, userName) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถรีเซ็ตโควต้าได้', 'warning');
      return;
    }
    Swal.fire({
      title: 'รีเซ็ตโควต้าอัปโหลด?',
      html: `ต้องการรีเซ็ตโควต้าให้คุณ <b>"${escapeHtml(userName)}"</b><br>เพื่อให้เริ่มต้นเหมือนบัญชีใหม่ (เริ่มนับที่ 0 ไฟล์ / 0 ข้อ) และคืนสิทธิ์เต็มจำนวนตาม Tier ใช่หรือไม่?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#10b981',
      confirmButtonText: '🔄 ยืนยันรีเซ็ตสิทธิ์',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' }
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              showToast('success', `🔄 รีเซ็ตโควต้าให้คุณ ${userName} เริ่มต้นใหม่เต็มจำนวนแล้ว`);
              loadAdminConsoleData(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.error) || 'ไม่สามารถรีเซ็ตโควต้าได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
          .setUserQuota(userId, 'RESET_QUOTA', 0, 0, currentUserProfile);
      }
    });
  }

  async function adminResetUserDailyQuota(userId, userName) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถรีเซ็ตโควต้าได้', 'warning');
      return;
    }
    const res = await Swal.fire({
      title: 'ล้างโควต้าข้อสอบ & AI วันนี้เป็น 0?',
      html: `ต้องการรีเซ็ตยอดทำข้อสอบ (50 ข้อ/วัน) และเฉลย AI (30 ข้อ/วัน) ของคุณ <b>"${escapeHtml(userName)}"</b> กลับเป็น 0 ใช่หรือไม่?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#4f46e5',
      confirmButtonText: 'ยืนยันล้างโควต้าเป็น 0',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' }
    });
    if (!res.isConfirmed) return;

    Swal.fire({ title: 'กำลังล้างโควต้าข้อสอบ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      await _callAdminBillingApi('reset_daily_quota', 'POST', { userId });
      Swal.close();
      showToast('success', `ล้างโควต้าข้อสอบและ AI วันนี้ของ ${userName} เป็น 0 แล้ว`);
      loadAdminConsoleData(true);
    } catch (err) {
      Swal.fire('เกิดข้อผิดพลาด', err?.message || 'ไม่สามารถล้างโควต้าได้', 'error');
    }
  }

  async function adminSetUserTier(userId, userName, planCode) {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถเปลี่ยนแพ็กเกจสมาชิกได้', 'warning');
      return;
    }
    const labels = {
      '1m': 'Pro 1 เดือน (30 วัน • PDF 5 ไฟล์)',
      '3m': 'Pro 3 เดือน (90 วัน • PDF 15 ไฟล์)',
      '6m': 'Pro 6 เดือน (180 วัน • PDF 40 ไฟล์)',
      'free': 'สมาชิกฟรี (Free Tier)'
    };
    const label = labels[planCode] || planCode;
    const res = await Swal.fire({
      title: `ปรับแพ็กเกจเป็น ${label}?`,
      html: `ยืนยันการเปลี่ยนแพ็กเกจของ <b>"${escapeHtml(userName)}"</b> ทันที`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: planCode === 'free' ? '#e11d48' : '#4f46e5',
      confirmButtonText: 'ยืนยันเปลี่ยนแพ็กเกจ',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' }
    });
    if (!res.isConfirmed) return;

    Swal.fire({ title: 'กำลังอัปเดตแพ็กเกจ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      await _callAdminBillingApi('set_user_tier', 'POST', { userId, planCode });
      Swal.close();
      showToast('success', `เปลี่ยนแพ็กเกจของ ${userName} เป็น ${label} เรียบร้อยแล้ว`);
      loadAdminConsoleData(true);
    } catch (err) {
      Swal.fire('เกิดข้อผิดพลาด', err?.message || 'ไม่สามารถเปลี่ยนแพ็กเกจได้', 'error');
    }
  }

  // ==========================================
  // Admin Tabs & Audit Log Navigation
  // ==========================================
  let currentAdminTab = 'stats';
  let allAdminFlags = [];
  let allAutoHiddenBatches = [];

  function toggleAdminNavCard() {
    const body = document.getElementById('admin-nav-card-body');
    const txt = document.getElementById('admin-nav-toggle-text');
    const icon = document.getElementById('admin-nav-toggle-icon');
    if (!body) return;
    const isHidden = body.classList.toggle('hidden');
    if (txt) txt.textContent = isHidden ? 'แสดงเมนู' : 'ซ่อนเมนู';
    if (icon) icon.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
  }

  function switchAdminTab(tab) {
    currentAdminTab = tab;
    const btnStats = document.getElementById('admin-tab-btn-stats');
    const btnBilling = document.getElementById('admin-tab-btn-billing');
    const btnLogs = document.getElementById('admin-tab-btn-logs');
    const btnFlags = document.getElementById('admin-tab-btn-flags');
    const btnAnn = document.getElementById('admin-tab-btn-announcement');
    const btnFooter = document.getElementById('admin-tab-btn-footer');
    const btnPromo = document.getElementById('admin-tab-btn-promo');
    const contentStats = document.getElementById('admin-tab-content-stats');
    const contentBilling = document.getElementById('admin-tab-content-billing');
    const contentLogs = document.getElementById('admin-tab-content-logs');
    const contentFlags = document.getElementById('admin-tab-content-flags');
    const contentAnn = document.getElementById('admin-tab-content-announcement');
    const contentFooter = document.getElementById('admin-tab-content-footer');
    const contentPromo = document.getElementById('admin-tab-content-promo');

    const activeCls = 'p-3 rounded-2xl font-extrabold text-xs bg-brand-600 text-white shadow-md ring-2 ring-brand-500/20 transition-all flex flex-col items-start justify-between gap-2 cursor-pointer text-left';
    const inactiveCls = 'p-3 rounded-2xl font-bold text-xs bg-slate-50 text-slate-700 border border-slate-200/80 hover:bg-slate-100 hover:text-slate-900 transition-all flex flex-col items-start justify-between gap-2 cursor-pointer text-left';

    if (btnStats) btnStats.className = tab === 'stats' ? activeCls : inactiveCls;
    if (btnBilling) btnBilling.className = (tab === 'billing' ? activeCls : inactiveCls) + ' relative';
    if (btnLogs) btnLogs.className = tab === 'logs' ? activeCls : inactiveCls;
    if (btnFlags) btnFlags.className = (tab === 'flags' ? activeCls : inactiveCls) + ' relative';
    if (btnAnn) btnAnn.className = tab === 'announcement' ? activeCls : inactiveCls;
    if (btnFooter) btnFooter.className = tab === 'footer' ? activeCls : inactiveCls;
    if (btnPromo) btnPromo.className = tab === 'promo' ? activeCls : inactiveCls;

    const tabLabels = {
      stats: 'สถิติสมาชิกและภาพรวม',
      billing: 'รายได้ & สมาชิก',
      logs: 'บันทึกความเคลื่อนไหว (Audit Log)',
      flags: 'ศูนย์รับรายงานข้อสอบ',
      announcement: 'จัดการประกาศหน้าแรก',
      footer: 'ตั้งค่าเว็บไซต์ & Footer',
      promo: 'โปรโมทข้อสอบ'
    };
    const activeLabelEl = document.getElementById('admin-nav-active-label');
    if (activeLabelEl) activeLabelEl.textContent = tabLabels[tab] || tab;

    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      const body = document.getElementById('admin-nav-card-body');
      const txt = document.getElementById('admin-nav-toggle-text');
      const icon = document.getElementById('admin-nav-toggle-icon');
      if (body && !body.classList.contains('hidden')) {
        body.classList.add('hidden');
        if (txt) txt.textContent = 'แสดงเมนู';
        if (icon) icon.style.transform = 'rotate(180deg)';
      }
    }

    if (contentStats) contentStats.classList.toggle('hidden', tab !== 'stats');
    if (contentBilling) contentBilling.classList.toggle('hidden', tab !== 'billing');
    if (contentLogs) contentLogs.classList.toggle('hidden', tab !== 'logs');
    if (contentFlags) contentFlags.classList.toggle('hidden', tab !== 'flags');
    if (contentAnn) contentAnn.classList.toggle('hidden', tab !== 'announcement');
    if (contentFooter) contentFooter.classList.toggle('hidden', tab !== 'footer');
    if (contentPromo) contentPromo.classList.toggle('hidden', tab !== 'promo');

    if (tab === 'billing') {
      loadAdminBillingOverview();
    } else if (tab === 'logs') {
      loadAdminAuditLogs();
    } else if (tab === 'flags') {
      loadAdminFlags();
    } else if (tab === 'announcement') {
      loadAdminAnnouncementForm();
    } else if (tab === 'footer') {
      loadAdminFooterForm();
    } else if (tab === 'promo') {
      renderAdminPromoTab();
    }
  }

  function loadAdminFlags(force = false) {
    const icon = document.getElementById('admin-flags-refresh-icon');
    if (force && icon) icon.classList.add('animate-spin');

    const tbody = document.getElementById('admin-flags-table-body');
    if (tbody && force) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="py-12 text-center text-slate-400">
            <div class="flex flex-col items-center justify-center space-y-2">
              <i data-lucide="loader-2" class="w-5 h-5 animate-spin text-brand-500"></i>
              <span>กำลังโหลดรายการรายงานข้อสอบ...</span>
            </div>
          </td>
        </tr>
      `;
      if (window.lucide) lucide.createIcons();
    }

    google.script.run
      .withSuccessHandler(res => {
        document.getElementById('admin-flags-refresh-icon')?.classList.remove('animate-spin');
        allAdminFlags = (res && res.flags) ? res.flags : [];
        allAutoHiddenBatches = (res && res.autoHiddenBatches) ? res.autoHiddenBatches : [];

        // Exclude orphaned flags if batch was deleted
        if (Array.isArray(allBatches) && allBatches.length > 0) {
          allAdminFlags = allAdminFlags.filter(f => allBatches.some(b => b.batchId === f.batchId));
          allAutoHiddenBatches = allAutoHiddenBatches.filter(b => allBatches.some(ab => ab.batchId === b.batchId));
        }

        // Update badge
        const badge = document.getElementById('admin-flags-count-badge');
        const pendingCount = allAdminFlags.filter(f => f.status === 'PENDING').length;
        if (badge) {
          if (pendingCount > 0) {
            badge.textContent = pendingCount;
            badge.classList.remove('hidden');
          } else {
            badge.classList.add('hidden');
          }
        }

        // Update Auto-Hidden Batch Alert
        const alertBox = document.getElementById('admin-auto-hidden-alert');
        const descEl = document.getElementById('admin-auto-hidden-desc');
        if (alertBox && descEl) {
          if (allAutoHiddenBatches.length > 0) {
            alertBox.classList.remove('hidden');
            descEl.innerHTML = allAutoHiddenBatches.map(b => `
              <div class="mt-1 flex flex-wrap items-center justify-between gap-2 p-2 bg-white/80 rounded-xl border border-rose-200">
                <div>
                  <b class="text-rose-900">${escapeHtml(b.batchName)}</b>
                  <span class="text-[10px] text-rose-600 ml-1.5">(ถูกรายงานสะสม ${b.flagCount} ครั้ง)</span>
                </div>
                <button onclick="adminUnhideBatch('${b.batchId}')" class="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-[11px] shadow-2xs transition-all cursor-pointer">
                  <span>👁️ ปลดบล็อกและเปิดแสดงในคลัง</span>
                </button>
              </div>
            `).join('');
          } else {
            alertBox.classList.add('hidden');
          }
        }

        renderAdminFlagsTable();
      })
      .withFailureHandler(err => {
        if (icon) icon.classList.remove('animate-spin');
        console.error('loadAdminFlags error:', err);
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="7" class="py-8 text-center text-rose-500 text-xs">โหลดรายงานไม่สำเร็จ: ${err.message || err}</td></tr>`;
        }
      })
      .getFlaggedQuestions();
  }

  function renderAdminFlagsTable() {
    const tbody = document.getElementById('admin-flags-table-body');
    if (!tbody) return;

    const filterVal = document.getElementById('admin-flags-filter-status')?.value || 'PENDING';

    // 1. Group flags by batchId
    const groupsByBatch = {};
    (allAdminFlags || []).forEach(flag => {
      const bId = flag.batchId;
      if (!groupsByBatch[bId]) {
        groupsByBatch[bId] = {
          batchId: bId,
          batchName: flag.batchName || 'ชุดข้อสอบ',
          category: 'ทั่วไป',
          uploader: { name: 'ผู้ใช้', avatar: '👤' },
          totalQuestions: 0,
          isAutoHidden: false,
          flagCount: 0,
          flags: []
        };
      }
      groupsByBatch[bId].flags.push(flag);
    });

    // 2. Merge information from allBatches & allAutoHiddenBatches
    (allAutoHiddenBatches || []).forEach(ab => {
      if (!groupsByBatch[ab.batchId]) {
        groupsByBatch[ab.batchId] = {
          batchId: ab.batchId,
          batchName: ab.batchName || 'ชุดข้อสอบ',
          category: ab.category || 'ทั่วไป',
          uploader: { name: 'ผู้ใช้', avatar: '👤' },
          totalQuestions: ab.totalQuestions || 0,
          isAutoHidden: true,
          flagCount: ab.flagCount || 0,
          flags: []
        };
      } else {
        groupsByBatch[ab.batchId].isAutoHidden = true;
        groupsByBatch[ab.batchId].flagCount = Math.max(groupsByBatch[ab.batchId].flagCount, ab.flagCount || 0);
      }
    });

    // Enrich with allBatches data (uploader, category, etc.)
    Object.values(groupsByBatch).forEach(group => {
      const matchBatch = (allBatches || []).find(b => b.batchId === group.batchId);
      if (matchBatch) {
        group.batchName = matchBatch.batchName || group.batchName;
        group.category = (matchBatch.batchCategory ? matchBatch.batchCategory.split('|')[0].trim() : group.category);
        group.uploader = matchBatch.uploader || group.uploader;
        group.totalQuestions = matchBatch.totalQuestions || group.totalQuestions;
        if (matchBatch.autoHidden || Number(matchBatch.flagCount) >= 10) {
          group.isAutoHidden = true;
          group.flagCount = Math.max(group.flagCount, Number(matchBatch.flagCount) || 0);
        }
      }
      if (!group.flagCount) {
        group.flagCount = group.flags.length;
      }
    });

    let groupList = Object.values(groupsByBatch);

    // Exclude orphaned groups if the batch no longer exists in allBatches (deleted)
    if (Array.isArray(allBatches) && allBatches.length > 0) {
      groupList = groupList.filter(g => allBatches.some(b => b.batchId === g.batchId));
    }

    // 3. Filter groups
    if (filterVal === 'AUTO_HIDDEN') {
      groupList = groupList.filter(g => g.isAutoHidden);
    } else if (filterVal === 'PENDING') {
      groupList = groupList.filter(g => g.flags.some(f => f.status === 'PENDING') || g.isAutoHidden);
    } else if (filterVal === 'RESOLVED') {
      groupList = groupList.filter(g => g.flags.length > 0 && g.flags.every(f => f.status === 'RESOLVED') && !g.isAutoHidden);
    }

    if (groupList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-12 text-center text-slate-400">ไม่พบชุดข้อสอบตามเงื่อนไขที่เลือก</td></tr>';
      return;
    }

    // Sort: Auto-hidden first, then pending flags count desc, then total flags count desc
    groupList.sort((a, b) => {
      if (a.isAutoHidden && !b.isAutoHidden) return -1;
      if (!a.isAutoHidden && b.isAutoHidden) return 1;
      const aPending = a.flags.filter(f => f.status === 'PENDING').length;
      const bPending = b.flags.filter(f => f.status === 'PENDING').length;
      if (aPending !== bPending) return bPending - aPending;
      return b.flags.length - a.flags.length;
    });

    const issueTypeLabels = {
      'ANSWER_WRONG': '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">❌ เฉลยผิด</span>',
      'QUESTION_UNCLEAR': '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">❓ โจทย์ไม่ชัด</span>',
      'TYPO_ERROR': '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">🔤 พิมพ์ผิด</span>',
      'CHOICE_DUPLICATE': '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">🔄 ชอยส์ซ้ำ</span>',
      'OTHER': '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">📝 อื่นๆ</span>'
    };

    tbody.innerHTML = groupList.map((g, gIdx) => {
      const pendingCount = g.flags.filter(f => f.status === 'PENDING').length;
      const resolvedCount = g.flags.filter(f => f.status === 'RESOLVED').length;
      const uploaderAvatar = (g.uploader && g.uploader.avatar && g.uploader.avatar.startsWith('http'))
        ? `<img src="${g.uploader.avatar}" class="w-6 h-6 rounded-full border border-slate-200 object-cover" alt="avatar">`
        : `<div class="w-6 h-6 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-[10px]">👤</div>`;
      const uploaderName = (g.uploader && g.uploader.name) ? g.uploader.name : 'ผู้ใช้';

      let statusBadge = '';
      if (g.isAutoHidden) {
        statusBadge = '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">🚨 ถูกระงับ (ครบ 10 ครั้ง)</span>';
      } else if (pendingCount > 0) {
        statusBadge = `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">⏳ รอตรวจ (${pendingCount} ข้อ)</span>`;
      } else {
        statusBadge = '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">✓ แก้ไขแล้ว</span>';
      }

      // Sub-rows HTML
      const subRowsHtml = g.flags.map(f => {
        const timeStr = f.createdAt ? new Date(f.createdAt).toLocaleString('th-TH') : '-';
        const typeBadge = issueTypeLabels[f.issueType] || `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">${escapeHtml(f.issueType)}</span>`;
        const isResolved = f.status === 'RESOLVED';
        const rAvatar = (f.reporterAvatar && f.reporterAvatar.startsWith('http'))
          ? `<img src="${f.reporterAvatar}" class="w-5 h-5 rounded-full border border-slate-200 object-cover" alt="avatar">`
          : `<div class="w-5 h-5 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-[9px]">👤</div>`;

        return `
          <tr class="hover:bg-rose-50/40 transition-colors border-b border-slate-100">
            <td class="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap text-center">
              <span class="px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-700">ข้อที่ ${(f.questionIndex || 0) + 1}</span>
            </td>
            <td class="py-2.5 px-3 whitespace-nowrap">${typeBadge}</td>
            <td class="py-2.5 px-3">
              <div class="text-slate-700 font-medium text-xs leading-relaxed max-w-md">
                ${escapeHtml(f.userNote || '-')}
              </div>
              ${f.questionText ? `
                <div class="text-[10px] text-slate-400 mt-0.5 line-clamp-1 italic" title="${escapeHtml(f.questionText)}">
                  โจทย์: "${escapeHtml(f.questionText)}"
                </div>
              ` : ''}
            </td>
            <td class="py-2.5 px-3">
              <div class="flex items-center gap-1.5">
                ${rAvatar}
                <div class="min-w-0">
                  <div class="text-[11px] font-bold text-slate-700 truncate max-w-[120px]">${escapeHtml(f.reporterName)}</div>
                  <div class="text-[9px] text-slate-400 font-mono">${timeStr}</div>
                </div>
              </div>
            </td>
            <td class="py-2.5 px-3 text-center whitespace-nowrap">
              ${isResolved
                ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">✓ ปิดเคสแล้ว</span>'
                : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200">⏳ รอตรวจสอบ</span>'
              }
            </td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <div class="flex items-center justify-end gap-1.5">
                <button onclick="goToEditFlaggedQuestion('${g.batchId}', ${f.questionIndex})" class="px-2 py-1 bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 rounded-lg text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs" title="เปิดหน้าแก้ไขชุดข้อสอบนี้">
                  <i data-lucide="pen-line" class="w-3 h-3"></i>
                  <span>แก้ข้อนี้</span>
                </button>
                ${!isResolved ? `
                  <button onclick="resolveAdminFlag('${f.ledgerId}', '${g.batchId}', ${f.questionIndex})" class="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs" title="ทำเครื่องหมายว่าตรวจสอบ/แก้ไขแล้ว">
                    <i data-lucide="check" class="w-3 h-3"></i>
                    <span>ปิดเคส</span>
                  </button>
                ` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('');

      return `
        <!-- Main Batch Summary Row -->
        <tr class="hover:bg-slate-50/80 transition-colors ${g.isAutoHidden ? 'bg-rose-50/30' : ''}">
          <td class="py-3 px-4 whitespace-nowrap">${statusBadge}</td>
          <td class="py-3 px-3">
            <div class="font-extrabold text-slate-800 text-xs truncate max-w-xs" title="${escapeHtml(g.batchName)}">
              ${escapeHtml(g.batchName)}
            </div>
            <div class="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5">
              <span class="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-medium">${escapeHtml(g.category)}</span>
              <span>•</span>
              <span>${g.totalQuestions || 0} ข้อ</span>
            </div>
          </td>
          <td class="py-3 px-3">
            <div class="flex items-center gap-2">
              ${uploaderAvatar}
              <span class="font-bold text-slate-700 text-xs truncate max-w-[120px]">${escapeHtml(uploaderName)}</span>
            </div>
          </td>
          <td class="py-3 px-3 text-center whitespace-nowrap">
            <div class="font-extrabold text-xs ${g.isAutoHidden ? 'text-rose-600' : 'text-slate-700'}">
              🚩 ถูกรายงาน ${g.flagCount} ครั้ง
            </div>
            <div class="text-[10px] text-slate-400">
              (${g.flags.length} ข้อที่มีรายงาน)
            </div>
          </td>
          <td class="py-3 px-4 text-center whitespace-nowrap">
            <div class="flex items-center justify-center gap-1.5 flex-wrap">
              <button onclick="toggleBatchFlagsAccordion('${g.batchId}')" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs">
                <i data-lucide="chevron-down" id="admin-flags-chevron-${g.batchId}" class="w-3.5 h-3.5 transition-transform duration-200"></i>
                <span>ดูข้อที่ถูกรายงาน (${g.flags.length})</span>
              </button>
              <button onclick="openReviewMode('${g.batchId}')" class="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs" title="เปิดหน้า Review & Edit เพื่อตรวจสอบเฉลยทั้งชุด">
                <i data-lucide="pen-line" class="w-3.5 h-3.5"></i>
                <span>ตรวจทาน & แก้ไขทั้งชุด</span>
              </button>
              ${g.isAutoHidden ? `
                <button onclick="adminUnhideBatch('${g.batchId}')" class="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs" title="ปลดบล็อกและเปิดแสดงในคลังทันที">
                  <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                  <span>ปลดบล็อก</span>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>

        <!-- Accordion Sub-Table Row -->
        <tr id="admin-flags-sub-${g.batchId}" class="hidden bg-slate-50/80">
          <td colspan="5" class="p-3 sm:p-4">
            <div class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div class="p-2.5 bg-slate-100/70 border-b border-slate-200 text-[11px] font-extrabold text-slate-700 flex items-center justify-between">
                <span>📋 รายการข้อสอบที่ได้รับรายงานในชุดนี้ (${g.flags.length} ข้อ)</span>
                <span class="text-[10px] text-slate-400 font-normal">คลิก "แก้ข้อนี้" เพื่อกระโดดไปโฟกัสข้อนั้นในหน้า Review หรือ "ปิดเคส" หากแก้ไขแล้ว</span>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr class="bg-slate-50 text-[10px] font-bold text-slate-400 uppercase border-b border-slate-100">
                      <th class="py-2 px-3 text-center w-20">ข้อที่</th>
                      <th class="py-2 px-3 w-28">ประเภท</th>
                      <th class="py-2 px-3 min-w-[200px]">ข้อความจากผู้เรียน</th>
                      <th class="py-2 px-3 w-40">ผู้รายงาน</th>
                      <th class="py-2 px-3 text-center w-24">สถานะ</th>
                      <th class="py-2 px-3 text-right w-36">การกระทำ</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${subRowsHtml || '<tr><td colspan="6" class="py-4 text-center text-slate-400 text-xs">ไม่มีรายละเอียดรายข้อ</td></tr>'}
                  </tbody>
                </table>
              </div>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  }

  function toggleBatchFlagsAccordion(batchId) {
    const row = document.getElementById('admin-flags-sub-' + batchId);
    const chevron = document.getElementById('admin-flags-chevron-' + batchId);
    if (!row) return;
    const isHidden = row.classList.contains('hidden');
    row.classList.toggle('hidden', !isHidden);
    if (chevron) {
      chevron.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
    }
  }

  function goToEditFlaggedQuestion(batchId, questionIndex) {
    const batch = allBatches.find(b => b.batchId === batchId);
    if (!batch) {
      showToast('error', 'ไม่พบชุดข้อสอบนี้ในคลังข้อมูล');
      return;
    }
    openReviewMode(batchId);
    setTimeout(() => {
      const qSelector = `[data-row="${questionIndex + 1}"]`;
      const qItem = document.querySelector(qSelector) || document.querySelectorAll('.review-question-item')[questionIndex];
      if (qItem) {
        qItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        qItem.classList.add('ring-4', 'ring-rose-400');
        setTimeout(() => qItem.classList.remove('ring-4', 'ring-rose-400'), 3500);
      }
    }, 800);
  }

  function resolveAdminFlag(ledgerId, batchId, questionIndex) {
    if (!currentUserProfile || (currentUserProfile.role !== 'admin' && currentUserProfile.role !== 'assistant_admin')) {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถปิดเคสรายงานได้', 'warning');
      return;
    }

    Swal.fire({
      title: 'ปิดเคสรายงานข้อสอบ?',
      html: `ยืนยันว่าได้ตรวจสอบและแก้ไข <b>ข้อที่ ${questionIndex + 1}</b> เรียบร้อยแล้ว?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#10b981',
      confirmButtonText: '✓ ยืนยันปิดเคส',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' }
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              showToast('success', '✓ บันทึกการตรวจสอบเรียบร้อยแล้ว');
              loadAdminFlags(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.error) || 'ไม่สามารถปิดเคสได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
          .resolveFlaggedQuestion(ledgerId, '', currentUserProfile);
      }
    });
  }

  function adminUnhideBatch(batchId) {
    if (!currentUserProfile || (currentUserProfile.role !== 'admin' && currentUserProfile.role !== 'assistant_admin')) {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถปลดบล็อกชุดข้อสอบได้', 'warning');
      return;
    }

    Swal.fire({
      title: 'ปลดบล็อกชุดข้อสอบ?',
      html: 'ต้องการเปิดให้ชุดข้อสอบนี้กลับมาแสดงในคลังสาธารณะอีกครั้งใช่หรือไม่?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#4f46e5',
      confirmButtonText: '👁️ ยืนยันเปิดแสดง',
      cancelButtonText: 'ยกเลิก',
      customClass: { popup: 'rounded-3xl' }
    }).then(res => {
      if (res.isConfirmed) {
        Swal.fire({ title: 'กำลังปลดบล็อก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        google.script.run
          .withSuccessHandler(r => {
            if (r && r.success) {
              showToast('success', '👁️ ปลดบล็อกและเปิดแสดงชุดข้อสอบในคลังเรียบร้อยแล้ว');
              loadAdminFlags(true);
              loadBatches(true);
            } else {
              Swal.fire('เกิดข้อผิดพลาด', (r && r.error) || 'ไม่สามารถปลดบล็อกได้', 'error');
            }
          })
          .withFailureHandler(err => Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error'))
          .unhideBatch(batchId, currentUserProfile);
      }
    });
  }

  // ==========================================
  // Global Announcement Banner Functions
  // ==========================================
  let currentGlobalAnnouncement = null;

  function loadGlobalAnnouncement() {
    google.script.run
      .withSuccessHandler(res => {
        currentGlobalAnnouncement = (res && res.announcement) ? res.announcement : null;
        renderGlobalAnnouncement(currentGlobalAnnouncement);
      })
      .withFailureHandler(err => {
        console.warn('loadGlobalAnnouncement error:', err);
      })
      .getGlobalAnnouncement();
  }

  function handleAnnouncementAction(url, event) {
    if (event) event.preventDefault();
    if (!url) return;
    const cleanUrl = url.trim();
    if (cleanUrl === 'page:about' || cleanUrl === '#about' || cleanUrl === 'about') {
      switchPage('about');
    } else if (cleanUrl === 'action:random_quiz' || cleanUrl === 'modal:random_quiz' || cleanUrl === 'random_quiz') {
      openCustomQuizModal();
    } else if (cleanUrl === 'page:upload' || cleanUrl === '#upload' || cleanUrl === 'upload') {
      switchPage('upload');
    } else if (cleanUrl === 'page:library' || cleanUrl === '#library' || cleanUrl === 'library') {
      switchPage('library');
    } else if (cleanUrl === 'page:dashboard' || cleanUrl === '#dashboard' || cleanUrl === 'dashboard') {
      switchPage('dashboard');
    } else if (cleanUrl.startsWith('#')) {
      switchPage(cleanUrl.substring(1));
    } else {
      window.open(cleanUrl, '_blank');
    }
  }

  function renderGlobalAnnouncement(ann) {
    const annBanner = document.getElementById('hero-announcement-banner');
    if (!annBanner) return;

    const welcomeBanner = document.getElementById('hero-welcome-banner');

    if (ann && ann.enabled && (ann.title || ann.description)) {
      if (welcomeBanner) welcomeBanner.classList.add('hidden');
      annBanner.classList.remove('hidden');

      const titleEl = document.getElementById('announcement-title-el');
      const descEl = document.getElementById('announcement-desc-el');
      const iconEl = document.getElementById('announcement-icon-el');
      const imgEl = document.getElementById('announcement-img-el');
      const dateEl = document.getElementById('announcement-date-el');
      const ctaBox = document.getElementById('announcement-cta-box');
      const ctaBtn = document.getElementById('announcement-cta-btn');
      const ctaText = document.getElementById('announcement-cta-text');

      if (titleEl) titleEl.textContent = ann.title || 'ประกาศจากแอดมิน';
      if (descEl) descEl.textContent = ann.description || '';
      if (dateEl && ann.updatedAt) {
        dateEl.textContent = new Date(ann.updatedAt).toLocaleDateString('th-TH');
      }

      if (ann.imageUrl && ann.imageUrl.trim().startsWith('http')) {
        if (imgEl) {
          imgEl.src = ann.imageUrl.trim();
          imgEl.classList.remove('hidden');
        }
        if (iconEl) iconEl.classList.add('hidden');
      } else {
        if (imgEl) imgEl.classList.add('hidden');
        if (iconEl) {
          iconEl.textContent = ann.icon || '📢';
          iconEl.classList.remove('hidden');
        }
      }

      if (ann.buttonText && ann.buttonUrl) {
        if (ctaBox) ctaBox.classList.remove('hidden');
        if (ctaText) ctaText.textContent = ann.buttonText;
        if (ctaBtn) {
          ctaBtn.href = ann.buttonUrl;
          ctaBtn.onclick = function(e) {
            handleAnnouncementAction(ann.buttonUrl, e);
          };
        }
      } else {
        if (ctaBox) ctaBox.classList.add('hidden');
      }
    } else {
      annBanner.classList.add('hidden');
      if (welcomeBanner) welcomeBanner.classList.remove('hidden');
    }

    if (window.lucide) lucide.createIcons();
  }

  function openAnnouncementImageModal() {
    if (currentGlobalAnnouncement && currentGlobalAnnouncement.imageUrl) {
      Swal.fire({
        imageUrl: currentGlobalAnnouncement.imageUrl,
        imageAlt: currentGlobalAnnouncement.title || 'ประกาศ',
        title: currentGlobalAnnouncement.title || '',
        text: currentGlobalAnnouncement.description || '',
        confirmButtonColor: '#7c3aed',
        confirmButtonText: 'ปิดรูปภาพ',
        customClass: { popup: 'rounded-3xl' }
      });
    }
  }

  function selectAdminAnnPreset(type) {
    const btnUrlInput = document.getElementById('admin-ann-btn-url');
    const btnTextInput = document.getElementById('admin-ann-btn-text');
    if (!btnUrlInput || !btnTextInput) return;

    if (type === 'about') {
      btnUrlInput.value = 'page:about';
      if (!btnTextInput.value || btnTextInput.value === 'คลิกดูรายละเอียด') btnTextInput.value = 'เกี่ยวกับเรา';
    } else if (type === 'random_quiz') {
      btnUrlInput.value = 'action:random_quiz';
      if (!btnTextInput.value || btnTextInput.value === 'คลิกดูรายละเอียด') btnTextInput.value = '🎲 สุ่มชุดข้อสอบ';
    } else if (type === 'upload') {
      btnUrlInput.value = 'page:upload';
      if (!btnTextInput.value || btnTextInput.value === 'คลิกดูรายละเอียด') btnTextInput.value = '📤 นำเข้าไฟล์';
    } else if (type === 'library') {
      btnUrlInput.value = 'page:library';
      if (!btnTextInput.value || btnTextInput.value === 'คลิกดูรายละเอียด') btnTextInput.value = '📚 คลังข้อสอบ';
    } else if (type === 'dashboard') {
      btnUrlInput.value = 'page:dashboard';
      if (!btnTextInput.value || btnTextInput.value === 'คลิกดูรายละเอียด') btnTextInput.value = '📊 หน้าแดชบอร์ด';
    } else if (type === 'custom') {
      btnUrlInput.value = 'https://';
      btnUrlInput.focus();
    }
    updateAdminAnnouncementLivePreview();
  }

  function loadAdminAnnouncementForm(force = false) {
    const icon = document.getElementById('admin-ann-refresh-icon');
    if (icon) icon.classList.add('animate-spin');

    google.script.run
      .withSuccessHandler(res => {
        document.getElementById('admin-ann-refresh-icon')?.classList.remove('animate-spin');
        const ann = (res && res.announcement) ? res.announcement : null;
        currentGlobalAnnouncement = ann;

        const enabledInput = document.getElementById('admin-ann-enabled');
        const titleInput = document.getElementById('admin-ann-title');
        const descInput = document.getElementById('admin-ann-desc');
        const iconSelect = document.getElementById('admin-ann-icon');
        const imgInput = document.getElementById('admin-ann-image-url');
        const btnTextInput = document.getElementById('admin-ann-btn-text');
        const btnUrlInput = document.getElementById('admin-ann-btn-url');

        if (enabledInput) enabledInput.checked = Boolean(ann?.enabled);
        if (titleInput) titleInput.value = ann?.title || '';
        if (descInput) descInput.value = ann?.description || '';
        if (iconSelect) iconSelect.value = ann?.icon || '📢';
        if (imgInput) imgInput.value = ann?.imageUrl || '';
        if (btnTextInput) btnTextInput.value = ann?.buttonText || '';
        if (btnUrlInput) btnUrlInput.value = ann?.buttonUrl || '';

        updateAdminAnnouncementLivePreview();
      })
      .withFailureHandler(err => {
        document.getElementById('admin-ann-refresh-icon')?.classList.remove('animate-spin');
        console.error('loadAdminAnnouncementForm error:', err);
        showToast('error', 'โหลดข้อมูลประกาศไม่สำเร็จ');
      })
      .getGlobalAnnouncement();
  }

  function updateAdminAnnouncementLivePreview() {
    const enabled = document.getElementById('admin-ann-enabled')?.checked;
    const title = document.getElementById('admin-ann-title')?.value.trim() || 'หัวข้อประกาศ...';
    const desc = document.getElementById('admin-ann-desc')?.value.trim() || 'รายละเอียดของประกาศจะปรากฏที่นี่...';
    const icon = document.getElementById('admin-ann-icon')?.value || '📢';
    const imgUrl = document.getElementById('admin-ann-image-url')?.value.trim();
    const btnText = document.getElementById('admin-ann-btn-text')?.value.trim();

    const statusPill = document.getElementById('admin-ann-status-pill');
    if (statusPill) {
      if (enabled) {
        statusPill.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 animate-pulse';
        statusPill.textContent = '🟢 เปิดใช้งานอยู่';
      } else {
        statusPill.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-500';
        statusPill.textContent = '⚪ ปิดการแสดงผล';
      }
    }

    const prevTitle = document.getElementById('prev-ann-title-el');
    const prevDesc = document.getElementById('prev-ann-desc-el');
    const prevIcon = document.getElementById('prev-ann-icon-el');
    const prevImg = document.getElementById('prev-ann-img-el');
    const prevCtaBox = document.getElementById('prev-ann-cta-box');
    const prevBtnText = document.getElementById('prev-ann-btn-text');

    if (prevTitle) prevTitle.textContent = title;
    if (prevDesc) prevDesc.textContent = desc;

    if (imgUrl && imgUrl.startsWith('http')) {
      if (prevImg) {
        prevImg.src = imgUrl;
        prevImg.classList.remove('hidden');
      }
      if (prevIcon) prevIcon.classList.add('hidden');
    } else {
      if (prevImg) prevImg.classList.add('hidden');
      if (prevIcon) {
        prevIcon.textContent = icon;
        prevIcon.classList.remove('hidden');
      }
    }

    if (btnText) {
      if (prevCtaBox) prevCtaBox.classList.remove('hidden');
      if (prevBtnText) prevBtnText.textContent = btnText;
    } else {
      if (prevCtaBox) prevCtaBox.classList.add('hidden');
    }

    if (window.lucide) lucide.createIcons();
  }

  function saveAdminAnnouncement() {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถจัดการประกาศหน้าแรกได้', 'warning');
      return;
    }

    const enabled = document.getElementById('admin-ann-enabled')?.checked;
    const title = document.getElementById('admin-ann-title')?.value.trim();
    const desc = document.getElementById('admin-ann-desc')?.value.trim();
    const icon = document.getElementById('admin-ann-icon')?.value || '📢';
    const imageUrl = document.getElementById('admin-ann-image-url')?.value.trim();
    const buttonText = document.getElementById('admin-ann-btn-text')?.value.trim();
    const buttonUrl = document.getElementById('admin-ann-btn-url')?.value.trim();

    if (enabled && (!title || !desc)) {
      Swal.fire('ข้อมูลไม่ครบถ้วน', 'กรุณาระบุหัวข้อและรายละเอียดประกาศให้ครบถ้วนก่อนเปิดใช้งาน', 'warning');
      return;
    }

    Swal.fire({
      title: 'กำลังบันทึกประกาศ...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    const payload = {
      enabled,
      title,
      description: desc,
      icon,
      imageUrl,
      buttonText,
      buttonUrl
    };

    google.script.run
      .withSuccessHandler(res => {
        if (res && res.success) {
          showToast('success', '📢 บันทึกประกาศหน้าแรกเรียบร้อยแล้ว');
          currentGlobalAnnouncement = { ...payload, updatedAt: new Date().toISOString() };
          renderGlobalAnnouncement(currentGlobalAnnouncement);
          loadAdminAnnouncementForm();
        } else {
          Swal.fire('เกิดข้อผิดพลาด', (res && res.error) || 'ไม่สามารถบันทึกประกาศได้', 'error');
        }
      })
      .withFailureHandler(err => {
        Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error');
      })
      .saveGlobalAnnouncement(payload, currentUserProfile);
  }

  function loadAdminAuditLogs(force = false) {
    const icon = document.getElementById('admin-logs-refresh-icon');
    if (icon) icon.classList.add('animate-spin');

    const tbody = document.getElementById('admin-logs-table-body');
    if (tbody && force) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-slate-400">
            <div class="flex flex-col items-center justify-center space-y-2">
              <i data-lucide="loader-2" class="w-5 h-5 animate-spin text-brand-500"></i>
              <span>กำลังโหลดบันทึกความเคลื่อนไหว...</span>
            </div>
          </td>
        </tr>
      `;
      if (window.lucide) lucide.createIcons();
    }

    google.script.run
      .withSuccessHandler(res => {
        document.getElementById('admin-logs-refresh-icon')?.classList.remove('animate-spin');
        renderAdminAuditLogs(res && res.logs ? res.logs : []);
      })
      .withFailureHandler(err => {
        document.getElementById('admin-logs-refresh-icon')?.classList.remove('animate-spin');
        console.error('loadAdminAuditLogs error:', err);
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-rose-500 text-xs">โหลดบันทึกไม่สำเร็จ: ${err.message || err}</td></tr>`;
        }
      })
      .getActivityLogs();
  }

  function renderAdminAuditLogs(logs) {
    const tbody = document.getElementById('admin-logs-table-body');
    if (!tbody) return;

    if (!logs || logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="py-12 text-center text-slate-400">ยังไม่มีบันทึกความเคลื่อนไหวข้อสอบในระบบ</td></tr>';
      return;
    }

    const actionBadgeMap = {
      'UPLOAD_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">➕ เพิ่มข้อสอบ</span>',
      'DELETE_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">🗑️ ลบข้อสอบ</span>',
      'RESET_STATS': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">🧹 ล้างสถิติ</span>',
      'SET_ROLE': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">👑 ปรับสิทธิ์</span>',
      'VERIFY_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-sky-50 text-sky-700 border border-sky-200">🔍 ตรวจเฉลย</span>',
      'HIDE_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">👁️‍🗨️ ซ่อนชุดข้อสอบ</span>',
      'SHOW_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">👁️ แสดงชุดข้อสอบ</span>',
      'PIN_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">📌 ปักหมุดเด่น</span>',
      'UNPIN_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-slate-50 text-slate-700 border border-slate-200">📌 ปลดหมุด</span>',
      'RATE_BATCH': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">⭐ รีวิวข้อสอบ</span>',
      'SET_QUOTA': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">⚡ ปรับโควต้า</span>',
      'EXAM_ATTEMPT': '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-purple-50 text-purple-700 border border-purple-200">📝 ฝึกทำข้อสอบ</span>'
    };

    tbody.innerHTML = logs.map(item => {
      const rawTime = item.created_at || item.timestamp;
      const timeStr = rawTime ? new Date(rawTime).toLocaleString('th-TH') : '-';
      const uName = item.user_name || item.userName || 'ผู้ใช้';
      const uAvatar = item.user_avatar || item.userAvatar;
      const uRole = item.user_role || item.userRole || 'member';
      const bName = item.batch_name || item.batchName || '-';
      const bCat = item.batch_category || item.category || item.batchCategory || 'ทั่วไป';
      const qCount = (item.question_count != null ? item.question_count : item.questionCount) || 0;
      const details = item.details || '-';

      const badge = actionBadgeMap[item.action] || `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">${escapeHtml(item.action || 'ACTIVITY')}</span>`;
      const avatarHtml = uAvatar && uAvatar.startsWith('http')
        ? `<img src="${uAvatar}" class="w-6 h-6 rounded-full border border-slate-200 object-cover" alt="avatar">`
        : `<div class="w-6 h-6 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-[10px]">👤</div>`;

      return `
        <tr class="hover:bg-slate-50/70 transition-colors">
          <td class="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">${timeStr}</td>
          <td class="py-3 px-3">
            <div class="flex items-center gap-2">
              ${avatarHtml}
              <div class="min-w-0">
                <div class="font-bold text-slate-900 truncate">${escapeHtml(uName)}</div>
                <div class="text-[10px] text-slate-400 capitalize">${escapeHtml(uRole)}</div>
              </div>
            </div>
          </td>
          <td class="py-3 px-3 text-center whitespace-nowrap">${badge}</td>
          <td class="py-3 px-3">
            <div class="font-bold text-slate-800 truncate max-w-xs" title="${escapeHtml(bName)}">${escapeHtml(bName)}</div>
            <div class="text-[10px] text-slate-400">${escapeHtml(bCat)}</div>
          </td>
          <td class="py-3 px-3 text-center font-bold text-slate-700 whitespace-nowrap">${qCount > 0 ? qCount.toLocaleString() + ' ข้อ' : '-'}</td>
          <td class="py-3 px-4 text-slate-600 text-[11px]">${escapeHtml(details)}</td>
        </tr>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  }

  // ==========================================
  // FOOTER & SITE SETTINGS (Dynamic & Admin Editable)
  // ==========================================
  const DEFAULT_FOOTER_CONFIG = {
    brandTagline: 'เพื่อนคู่คิดคนเตรียมสอบ • AI Companion',
    brandBio: 'เปลี่ยนเอกสารและภาพถ่ายข้อสอบ ให้กลายเป็นระบบฝึกฝนเสมือนจริง พร้อมระบบเฉลยและสถิติจุดอ่อนเฉพาะบุคคล พัฒนาด้วยใจเพื่อคนเตรียมสอบทุกคน',
    copyrightText: '© 2026 QuizSilo. สงวนลิขสิทธิ์ทุกประการ • พัฒนาด้วยความตั้งใจเพื่อการศึกษาไทย',
    facebookUrl: 'https://facebook.com',
    facebookEnabled: true,
    lineUrl: 'https://line.me',
    lineEnabled: true,
    tiktokUrl: 'https://tiktok.com',
    tiktokEnabled: true,
    email: 'contact@quizsilo.com',
    emailEnabled: true,
    youtubeUrl: '',
    youtubeEnabled: false,
    discordUrl: '',
    discordEnabled: false
  };
  let currentFooterConfig = null;

  function loadFooterConfig() {
    google.script.run
      .withSuccessHandler(res => {
        currentFooterConfig = (res && res.footerConfig) ? res.footerConfig : DEFAULT_FOOTER_CONFIG;
        renderFooter(currentFooterConfig);
      })
      .withFailureHandler(err => {
        console.warn('loadFooterConfig error:', err);
        currentFooterConfig = DEFAULT_FOOTER_CONFIG;
        renderFooter(currentFooterConfig);
      })
      .getFooterConfig();
  }

  function renderFooter(cfg) {
    if (!cfg) cfg = DEFAULT_FOOTER_CONFIG;
    const taglineEl = document.getElementById('footer-tagline-el');
    const bioEl = document.getElementById('footer-bio-el');
    const copyrightEl = document.getElementById('footer-copyright-el');

    if (taglineEl) taglineEl.textContent = cfg.brandTagline || DEFAULT_FOOTER_CONFIG.brandTagline;
    if (bioEl) bioEl.textContent = cfg.brandBio || DEFAULT_FOOTER_CONFIG.brandBio;
    if (copyrightEl) copyrightEl.textContent = cfg.copyrightText || DEFAULT_FOOTER_CONFIG.copyrightText;

    // Helper bind link
    const bindLink = (id, url, enabled, isMailto = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (enabled && url) {
        el.href = isMailto ? `mailto:${url.replace(/^mailto:/, '')}` : url;
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    };

    bindLink('footer-link-facebook', cfg.facebookUrl, cfg.facebookEnabled);
    bindLink('footer-link-line', cfg.lineUrl, cfg.lineEnabled);
    bindLink('footer-link-tiktok', cfg.tiktokUrl, cfg.tiktokEnabled);
    bindLink('footer-link-email', cfg.email, cfg.emailEnabled, true);
    bindLink('footer-link-youtube', cfg.youtubeUrl, cfg.youtubeEnabled);
    bindLink('footer-link-discord', cfg.discordUrl, cfg.discordEnabled);

    if (window.lucide) lucide.createIcons();
  }

  function loadAdminFooterForm() {
    const cfg = currentFooterConfig || DEFAULT_FOOTER_CONFIG;

    const taglineInput = document.getElementById('admin-footer-tagline');
    const bioInput = document.getElementById('admin-footer-bio');
    const copyrightInput = document.getElementById('admin-footer-copyright');

    const fbUrl = document.getElementById('admin-footer-fb-url');
    const fbEnabled = document.getElementById('admin-footer-fb-enabled');
    const lineUrl = document.getElementById('admin-footer-line-url');
    const lineEnabled = document.getElementById('admin-footer-line-enabled');
    const tiktokUrl = document.getElementById('admin-footer-tiktok-url');
    const tiktokEnabled = document.getElementById('admin-footer-tiktok-enabled');
    const emailInput = document.getElementById('admin-footer-email');
    const emailEnabled = document.getElementById('admin-footer-email-enabled');
    const ytUrl = document.getElementById('admin-footer-yt-url');
    const ytEnabled = document.getElementById('admin-footer-yt-enabled');
    const discordUrl = document.getElementById('admin-footer-discord-url');
    const discordEnabled = document.getElementById('admin-footer-discord-enabled');

    if (taglineInput) taglineInput.value = cfg.brandTagline || DEFAULT_FOOTER_CONFIG.brandTagline;
    if (bioInput) bioInput.value = cfg.brandBio || DEFAULT_FOOTER_CONFIG.brandBio;
    if (copyrightInput) copyrightInput.value = cfg.copyrightText || DEFAULT_FOOTER_CONFIG.copyrightText;

    if (fbUrl) fbUrl.value = cfg.facebookUrl || '';
    if (fbEnabled) fbEnabled.checked = cfg.facebookEnabled !== undefined ? Boolean(cfg.facebookEnabled) : true;

    if (lineUrl) lineUrl.value = cfg.lineUrl || '';
    if (lineEnabled) lineEnabled.checked = cfg.lineEnabled !== undefined ? Boolean(cfg.lineEnabled) : true;

    if (tiktokUrl) tiktokUrl.value = cfg.tiktokUrl || '';
    if (tiktokEnabled) tiktokEnabled.checked = cfg.tiktokEnabled !== undefined ? Boolean(cfg.tiktokEnabled) : true;

    if (emailInput) emailInput.value = cfg.email || '';
    if (emailEnabled) emailEnabled.checked = cfg.emailEnabled !== undefined ? Boolean(cfg.emailEnabled) : true;

    if (ytUrl) ytUrl.value = cfg.youtubeUrl || '';
    if (ytEnabled) ytEnabled.checked = Boolean(cfg.youtubeEnabled);

    if (discordUrl) discordUrl.value = cfg.discordUrl || '';
    if (discordEnabled) discordEnabled.checked = Boolean(cfg.discordEnabled);

    updateAdminFooterLivePreview();
  }

  function updateAdminFooterLivePreview() {
    const tagline = document.getElementById('admin-footer-tagline')?.value.trim() || DEFAULT_FOOTER_CONFIG.brandTagline;
    const bio = document.getElementById('admin-footer-bio')?.value.trim() || DEFAULT_FOOTER_CONFIG.brandBio;
    const copyright = document.getElementById('admin-footer-copyright')?.value.trim() || DEFAULT_FOOTER_CONFIG.copyrightText;

    const prevTagline = document.getElementById('prev-footer-tagline');
    const prevBio = document.getElementById('prev-footer-bio');
    const prevCopyright = document.getElementById('prev-footer-copyright');

    if (prevTagline) prevTagline.textContent = tagline;
    if (prevBio) prevBio.textContent = bio;
    if (prevCopyright) prevCopyright.textContent = copyright;

    const iconsContainer = document.getElementById('prev-footer-icons');
    if (iconsContainer) {
      const activeIcons = [];
      if (document.getElementById('admin-footer-fb-enabled')?.checked) activeIcons.push('<span class="px-2 py-0.5 rounded-lg bg-[#1877F2]/20 text-[#1877F2] font-bold text-[10px] border border-[#1877F2]/40">Facebook</span>');
      if (document.getElementById('admin-footer-line-enabled')?.checked) activeIcons.push('<span class="px-2 py-0.5 rounded-lg bg-[#06C755]/20 text-[#06C755] font-bold text-[10px] border border-[#06C755]/40">LINE</span>');
      if (document.getElementById('admin-footer-tiktok-enabled')?.checked) activeIcons.push('<span class="px-2 py-0.5 rounded-lg bg-slate-800 text-white font-bold text-[10px] border border-slate-700">TikTok</span>');
      if (document.getElementById('admin-footer-email-enabled')?.checked) activeIcons.push('<span class="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-300 font-bold text-[10px] border border-rose-500/40">Email</span>');
      if (document.getElementById('admin-footer-yt-enabled')?.checked) activeIcons.push('<span class="px-2 py-0.5 rounded-lg bg-red-600/20 text-red-400 font-bold text-[10px] border border-red-600/40">YouTube</span>');
      if (document.getElementById('admin-footer-discord-enabled')?.checked) activeIcons.push('<span class="px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 font-bold text-[10px] border border-indigo-500/40">Discord</span>');

      iconsContainer.innerHTML = activeIcons.length > 0 ? activeIcons.join('') : '<span class="text-[10px] text-slate-500 italic">ไม่ได้เปิดแสดงไอคอนใดๆ</span>';
    }
  }

  function saveAdminFooterConfig() {
    if (!currentUserProfile || currentUserProfile.role !== 'admin') {
      Swal.fire('ไม่มีสิทธิ์เข้าถึง', 'เฉพาะ Super Admin เท่านั้นที่สามารถแก้ไขข้อมูลเว็บไซต์และ Footer ได้', 'warning');
      return;
    }

    const payload = {
      brandTagline: document.getElementById('admin-footer-tagline')?.value.trim(),
      brandBio: document.getElementById('admin-footer-bio')?.value.trim(),
      copyrightText: document.getElementById('admin-footer-copyright')?.value.trim(),
      facebookUrl: document.getElementById('admin-footer-fb-url')?.value.trim(),
      facebookEnabled: document.getElementById('admin-footer-fb-enabled')?.checked,
      lineUrl: document.getElementById('admin-footer-line-url')?.value.trim(),
      lineEnabled: document.getElementById('admin-footer-line-enabled')?.checked,
      tiktokUrl: document.getElementById('admin-footer-tiktok-url')?.value.trim(),
      tiktokEnabled: document.getElementById('admin-footer-tiktok-enabled')?.checked,
      email: document.getElementById('admin-footer-email')?.value.trim(),
      emailEnabled: document.getElementById('admin-footer-email-enabled')?.checked,
      youtubeUrl: document.getElementById('admin-footer-yt-url')?.value.trim(),
      youtubeEnabled: document.getElementById('admin-footer-yt-enabled')?.checked,
      discordUrl: document.getElementById('admin-footer-discord-url')?.value.trim(),
      discordEnabled: document.getElementById('admin-footer-discord-enabled')?.checked
    };

    Swal.fire({
      title: 'กำลังบันทึกการตั้งค่า...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    google.script.run
      .withSuccessHandler(res => {
        if (res && res.success) {
          showToast('success', '⚙️ บันทึกการตั้งค่า Footer และเว็บไซต์เรียบร้อยแล้ว');
          currentFooterConfig = payload;
          renderFooter(currentFooterConfig);
          loadAdminFooterForm();
        } else {
          Swal.fire('เกิดข้อผิดพลาด', (res && res.error) || 'ไม่สามารถบันทึกการตั้งค่าได้', 'error');
        }
      })
      .withFailureHandler(err => {
        Swal.fire('เกิดข้อผิดพลาด', err.message || err, 'error');
      })
      .saveFooterConfig(payload, currentUserProfile);
  }

  function openAboutUsModal() {
    switchPage('about');
  }

  // ==========================================
  // Social Promo Queue & Full-Screen Studio (Admin Only 👑)
  // ==========================================
  const PROMO_QUEUE_KEY = 'quizsilo_promo_queue';
  const PROMO_WEBHOOK_KEY = 'quizsilo_make_webhook_url';
  let currentPromoFilter = 'all';
  let activeStudioItem = null;
  let hasSyncedPromoCloud = false;

  function getMakeWebhookUrl() {
    return (localStorage.getItem(PROMO_WEBHOOK_KEY) || '').trim();
  }

  function saveMakeWebhookUrl(silent = false) {
    const input = document.getElementById('admin-promo-webhook-url');
    const url = (input?.value || '').trim();
    if (url && !/^https?:\/\//i.test(url)) {
      if (!silent) showToast('error', 'กรุณากรอก URL ที่ขึ้นต้นด้วย https://');
      return;
    }
    if (url) localStorage.setItem(PROMO_WEBHOOK_KEY, url);
    else localStorage.removeItem(PROMO_WEBHOOK_KEY);
    if (!silent) showToast('success', url ? '🔗 บันทึก Make.com Webhook URL เรียบร้อยแล้ว' : 'ลบ Webhook URL แล้ว');
  }

  function renderOffscreenPromoCanvas(item) {
    const offCanvas = document.createElement('canvas');
    offCanvas.width = 1080;
    offCanvas.height = 1350;
    drawPromoCanvas(offCanvas, {
      tag: item.tag || 'ข้อใดถูกต้อง',
      questionText: item.questionText || '',
      choiceA: item.a || '',
      choiceB: item.b || '',
      choiceC: item.c || '',
      choiceD: item.d || '',
      mode: item.mode || 4,
      theme: item.theme || 'watercolor-sky'
    });
    return offCanvas;
  }

  async function uploadPromoCanvasToSupabase(canvas, itemId) {
    const client = window.sbClient;
    if (!client || !canvas) return null;
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return null;
      const safeName = String(itemId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_') + '.png';
      const { error: upErr } = await client.storage
        .from('promo-images')
        .upload(safeName, blob, { upsert: true, contentType: 'image/png' });
      if (upErr) {
        console.warn('promo-images upload error:', upErr.message);
        return null;
      }
      const { data: pubData } = client.storage.from('promo-images').getPublicUrl(safeName);
      if (!pubData?.publicUrl) return null;
      return `${pubData.publicUrl}?t=${Date.now()}`;
    } catch (e) {
      console.warn('uploadPromoCanvasToSupabase failed:', e);
      return null;
    }
  }

  async function upsertPromoItemToSupabase(item, canvasElement = null) {
    const client = window.sbClient;
    if (!client || !item) return { ok: false, error: 'Supabase not ready' };
    try {
      const targetCanvas = canvasElement || renderOffscreenPromoCanvas(item);
      const uploadedUrl = await uploadPromoCanvasToSupabase(targetCanvas, item.id);
      if (uploadedUrl) {
        item.imageUrl = uploadedUrl;
      }
      const row = {
        id: item.id,
        batch_id: item.batchId || '',
        batch_name: item.batchName || 'ชุดข้อสอบ',
        batch_category: item.batchCategory || 'ทั่วไป',
        q_id: String(item.qId ?? ''),
        disp_no: String(item.dispNo ?? '1'),
        question_text: item.questionText || '',
        choice_a: item.a || '',
        choice_b: item.b || '',
        choice_c: item.c || '',
        choice_d: item.d || '',
        answer: item.answer || 'A',
        explanation: item.explanation || '',
        tag: item.tag || '',
        mode: Number(item.mode || 4),
        theme: item.theme || 'watercolor-sky',
        custom_caption: item.customCaption || '',
        custom_comment: item.customComment || '',
        image_url: item.imageUrl || null,
        status: item.isPromoted ? 'promoted' : (item.status || 'draft'),
        fb_post_id: item.fbPostId || null,
        queued_at: item.queuedAt || new Date().toISOString(),
        promoted_at: item.promotedAt || null
      };
      const { error } = await client.from('promo_queue').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('promo_queue upsert error:', error.message);
        return { ok: false, error: error.message };
      }
      // Update localStorage copy with latest imageUrl
      const queue = getPromoQueue();
      const idx = queue.findIndex(x => x.id === item.id || (x.batchId === item.batchId && String(x.qId) === String(item.qId)));
      if (idx >= 0) {
        queue[idx] = item;
        savePromoQueue(queue);
      }
      return { ok: true, imageUrl: item.imageUrl };
    } catch (e) {
      console.warn('upsertPromoItemToSupabase error:', e);
      return { ok: false, error: e.message || String(e) };
    }
  }

  async function deletePromoItemFromSupabase(id) {
    const client = window.sbClient;
    if (!client || !id) return;
    try {
      await client.from('promo_queue').delete().eq('id', id);
      const safeName = String(id).replace(/[^a-zA-Z0-9_-]/g, '_') + '.png';
      await client.storage.from('promo-images').remove([safeName]);
    } catch (e) {
      console.warn('deletePromoItemFromSupabase failed:', e);
    }
  }

  async function syncPromoQueueFromSupabase(showFeedback = false) {
    const client = window.sbClient;
    const icon = document.getElementById('admin-promo-refresh-icon');
    const statusBadge = document.getElementById('admin-promo-cloud-status');
    if (!client) return;
    if (icon) icon.classList.add('animate-spin');
    try {
      const { data, error } = await client
        .from('promo_queue')
        .select('*')
        .order('queued_at', { ascending: false });

      if (error) throw error;
      hasSyncedPromoCloud = true;

      if (Array.isArray(data)) {
        const mapped = data.map(r => ({
          id: r.id,
          batchId: r.batch_id || '',
          batchName: r.batch_name || 'ชุดข้อสอบ',
          batchCategory: r.batch_category || 'ทั่วไป',
          qId: r.q_id,
          dispNo: r.disp_no || '1',
          questionText: r.question_text || '',
          a: r.choice_a || '',
          b: r.choice_b || '',
          c: r.choice_c || '',
          d: r.choice_d || '',
          answer: r.answer || 'A',
          explanation: r.explanation || '',
          tag: r.tag || '',
          mode: r.mode || 4,
          theme: r.theme || 'watercolor-sky',
          customCaption: r.custom_caption || '',
          customComment: r.custom_comment || '',
          imageUrl: r.image_url || null,
          fbPostId: r.fb_post_id || null,
          queuedAt: r.queued_at,
          status: r.status || 'pending',
          isPromoted: r.status === 'promoted',
          promotedAt: r.promoted_at
        }));
        savePromoQueue(mapped);
        renderAdminPromoTab(true);
        if (statusBadge) statusBadge.textContent = `● ซิงก์ Cloud แล้ว (${mapped.length})`;
        if (showFeedback) showToast('success', `☁️ ซิงก์คิวจาก Cloud สำเร็จ (${mapped.length} ข้อ)`);
      }
    } catch (e) {
      console.warn('syncPromoQueueFromSupabase error:', e);
      if (statusBadge) statusBadge.textContent = '● โหมดออฟไลน์ (Local)';
      if (showFeedback) showToast('error', 'ซิงก์ Cloud ไม่สำเร็จ: ' + (e.message || e));
    } finally {
      const curIcon = document.getElementById('admin-promo-refresh-icon');
      if (curIcon) curIcon.classList.remove('animate-spin');
    }
  }

  function getPromoQueue() {
    try {
      return JSON.parse(localStorage.getItem(PROMO_QUEUE_KEY) || '[]');
    } catch(e) {
      return [];
    }
  }

  function savePromoQueue(queue) {
    try {
      localStorage.setItem(PROMO_QUEUE_KEY, JSON.stringify(queue));
      updatePromoBadgesCount();
    } catch(e) {}
  }

  function findPromoQueueItem(batchId, qId) {
    const queue = getPromoQueue();
    return queue.find(item => item.batchId === batchId && String(item.qId) === String(qId)) || null;
  }

  function updatePromoBadgesCount() {
    const queue = getPromoQueue();
    const pendingCount = queue.filter(x => !x.isPromoted).length;
    const badge = document.getElementById('admin-promo-count-badge');
    if (badge) {
      badge.textContent = queue.length;
      badge.className = queue.length > 0
        ? 'px-2 py-0.5 rounded-full text-[10px] bg-brand-600 text-white font-black'
        : 'px-2 py-0.5 rounded-full text-[10px] bg-slate-300 text-slate-700 font-bold';
    }
  }

  function getQuestionPromoStatus(batchId, qId) {
    if (!batchId || qId === undefined || qId === null) {
      return { isQueued: false, isPromoted: false, dateStr: '', item: null };
    }
    const item = findPromoQueueItem(batchId, qId);
    if (!item) {
      return { isQueued: false, isPromoted: false, dateStr: '', item: null };
    }
    const dStr = item.promotedAt 
      ? new Date(item.promotedAt).toLocaleDateString('th-TH') + ' ' + new Date(item.promotedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
      : (item.queuedAt ? new Date(item.queuedAt).toLocaleDateString('th-TH') : '');
    return {
      isQueued: true,
      isPromoted: !!item.isPromoted,
      dateStr: dStr,
      item: item
    };
  }

  function getThaiChoiceLetter(ans) {
    const clean = String(ans || '').trim().toUpperCase();
    if (['A', '1', 'ก'].includes(clean)) return 'ก';
    if (['B', '2', 'ข'].includes(clean)) return 'ข';
    if (['C', '3', 'ค'].includes(clean)) return 'ค';
    if (['D', '4', 'ง'].includes(clean)) return 'ง';
    return clean || 'ก';
  }

  function normalizeAnswerLetter(ans) {
    const clean = String(ans || '').trim().toUpperCase();
    if (['A', '1', 'ก'].includes(clean)) return 'A';
    if (['B', '2', 'ข'].includes(clean)) return 'B';
    if (['C', '3', 'ค'].includes(clean)) return 'C';
    if (['D', '4', 'ง'].includes(clean)) return 'D';
    return 'A';
  }

  function getChoiceTextByAnswer(item) {
    if (!item) return '';
    const letter = getThaiChoiceLetter(item.answer);
    if (letter === 'ก') return item.a || '';
    if (letter === 'ข') return item.b || '';
    if (letter === 'ค') return item.c || '';
    if (letter === 'ง') return item.d || '';
    return '';
  }

  function generatePromoCaption(item) {
    const tag = item.tag || 'ข้อใดถูกต้อง';
    const mode = item.mode || 4;
    const choicePrompt = mode === 2 ? 'ก หรือ ข' : 'ก ข ค หรือ ง';
    const qText = item.questionText || '';

    return `${qText}\n\n📚 หมวด: ${tag}\n👉 ${choicePrompt} คอมเมนต์คำตอบทิ้งไว้ด้านล่างได้เลยครับ 👇\n(เดี๋ยวมาเฉลยในอีก 15 นาทีนะครับ)\n\n#QuizSilo #เตรียมสอบ #แนวข้อสอบ`;
  }

  function generatePromoComment(item) {
    const ansThai = getThaiChoiceLetter(item.answer);
    const choiceText = getChoiceTextByAnswer(item);
    const directLink = `https://quizsilo-web.vercel.app/?quiz=${encodeURIComponent(item.batchId || '')}`;
    const ansHeading = choiceText ? `เฉลยคือข้อ ${ansThai}. ${choiceText} ครับ! 💡` : `เฉลยคือข้อ ${ansThai} ครับ! 💡`;
    const explText = item.explanation ? `\n📌 คำอธิบายเฉลย: ${item.explanation}\n` : '';
    const batchTitle = item.batchName || 'ชุดข้อสอบ';

    return `${ansHeading}\n${explText}\n👉 ใครอยากลองฝึกจับเวลาเสมือนจริงกับข้อสอบชุดเต็ม "${batchTitle}"\nคลิกเข้าไปทำฟรีบนมือถือได้ที่นี่เลยครับ:\n${directLink}\n\n*หมายเหตุ: แนะนำกด 3 จุดมุมขวาบนเลือก "เปิดใน Chrome / Safari" เพื่อความเสถียรครับ`;
  }

  function togglePromoQueueFromExam() {
    const q = currentQuestions[currentQuestionIndex];
    if (!q) {
      showToast('error', 'ไม่พบข้อมูลข้อสอบข้อนี้');
      return;
    }
    const bId = currentExamBatch?.batchId || '';
    const bName = currentExamBatch?.batchName || 'ชุดข้อสอบ';
    const bCat = currentExamBatch?.batchCategory || q.category || 'ทั่วไป';
    const qId = q.row || currentQuestionIndex;
    const dispNo = q.qNo || q.no || (currentQuestionIndex + 1);

    const pStatus = getQuestionPromoStatus(bId, qId);

    if (!pStatus.isQueued) {
      // Create new queue item
      let defaultTag = 'ข้อใดถูกต้อง';
      if (bName.includes('ครู') || bName.includes('การศึกษา')) defaultTag = 'วิชาการศึกษา';
      else if (bName.includes('กฎหมาย')) defaultTag = 'กฎหมาย ก.พ.';
      else if (q.category) defaultTag = q.category.split('|')[0].trim();

      const ansL = normalizeAnswerLetter(q.answer);

      const newItem = {
        id: `${bId}::${qId}`,
        batchId: bId,
        batchName: bName,
        batchCategory: bCat,
        qId: qId,
        dispNo: dispNo,
        questionText: q.text || '',
        a: String(q.a || '').trim(),
        b: String(q.b || '').trim(),
        c: String(q.c || '').trim(),
        d: String(q.d || '').trim(),
        answer: ansL,
        explanation: q.explanation || '',
        tag: defaultTag,
        mode: 4,
        theme: 'watercolor-sky',
        customCaption: '',
        customComment: '',
        queuedAt: new Date().toISOString(),
        status: 'draft',
        isPromoted: false,
        promotedAt: null
      };

      newItem.customCaption = generatePromoCaption(newItem);
      newItem.customComment = generatePromoComment(newItem);

      const queue = getPromoQueue();
      queue.unshift(newItem);
      savePromoQueue(queue);
      upsertPromoItemToSupabase(newItem);

      if (typeof renderCurrentQuestion === 'function') renderCurrentQuestion();

      Swal.fire({
        icon: 'success',
        title: 'เพิ่มเข้าคิวเตรียมโปรโมทแล้ว! 📌',
        html: `ข้อที่ <b>${dispNo}</b> ถูกบันทึกลงในหน้า "โปรโมทข้อสอบ" ของ Admin เรียบร้อยแล้ว`,
        showCancelButton: true,
        confirmButtonText: '🚀 เปิดสตูดิโอโปรโมท (Admin)',
        cancelButtonText: 'ทำข้อสอบต่อ',
        confirmButtonColor: '#4f46e5'
      }).then(res => {
        if (res.isConfirmed) {
          switchPage('admin');
          switchAdminTab('promo');
          openAdminPromoStudio(bId, qId);
        }
      });
    } else {
      // Already in queue
      const isDone = pStatus.isPromoted;
      Swal.fire({
        icon: 'info',
        title: isDone ? 'ข้อนี้โปรโมทแล้ว ✅' : 'ข้อนี้อยู่ในคิวเตรียมโปรโมท ⏳',
        html: isDone 
          ? `เคยโปรโมทไปแล้วเมื่อ <b>${pStatus.dateStr}</b>`
          : `ข้อนี้ถูกเตรียมไว้ในคิวโปรโมทแล้ว (เพิ่มเมื่อ <b>${pStatus.dateStr}</b>)`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: '🎨 เปิดสตูดิโอโปรโมท',
        denyButtonText: '🗑️ ลบออกจากคิว',
        cancelButtonText: 'ปิด',
        confirmButtonColor: '#4f46e5',
        denyButtonColor: '#ef4444'
      }).then(res => {
        if (res.isConfirmed) {
          switchPage('admin');
          switchAdminTab('promo');
          openAdminPromoStudio(bId, qId);
        } else if (res.isDenied) {
          let queue = getPromoQueue();
          queue = queue.filter(x => !(x.batchId === bId && String(x.qId) === String(qId)));
          savePromoQueue(queue);
          deletePromoItemFromSupabase(`${bId}::${qId}`);
          showToast('info', 'นำข้อนี้ออกจากคิวโปรโมทเรียบร้อยแล้ว');
          if (typeof renderCurrentQuestion === 'function') renderCurrentQuestion();
        }
      });
    }
  }

  function togglePromoQueueFromReview(idx) {
    const questions = window.currentReviewedQuestions || window.currentQuestions || [];
    const q = questions[idx];
    if (!q) {
      showToast('error', 'ไม่พบข้อมูลข้อสอบข้อนี้');
      return;
    }
    const bId = currentExamBatch?.batchId || '';
    const bName = currentExamBatch?.batchName || 'ชุดข้อสอบ';
    const bCat = currentExamBatch?.batchCategory || q.category || 'ทั่วไป';
    const qId = q.row || idx;
    const dispNo = q.qNo || q.no || (idx + 1);

    const pStatus = getQuestionPromoStatus(bId, qId);

    if (!pStatus.isQueued) {
      let defaultTag = 'ข้อใดเขียนผิด';
      if (q.category) defaultTag = q.category.split('|')[0].trim();
      else if (bName.includes('ครู') || bName.includes('การศึกษา')) defaultTag = 'วิชาการศึกษา';
      else if (bName.includes('กฎหมาย')) defaultTag = 'กฎหมาย ก.พ.';

      const ansL = normalizeAnswerLetter(q.answer);

      const newItem = {
        id: `${bId}::${qId}`,
        batchId: bId,
        batchName: bName,
        batchCategory: bCat,
        qId: qId,
        dispNo: dispNo,
        questionText: q.text || '',
        a: String(q.a || '').trim(),
        b: String(q.b || '').trim(),
        c: String(q.c || '').trim(),
        d: String(q.d || '').trim(),
        answer: ansL,
        explanation: q.explanation || '',
        tag: defaultTag,
        mode: 4,
        theme: 'watercolor-sky',
        customCaption: '',
        customComment: '',
        queuedAt: new Date().toISOString(),
        status: 'draft',
        isPromoted: false,
        promotedAt: null
      };

      newItem.customCaption = generatePromoCaption(newItem);
      newItem.customComment = generatePromoComment(newItem);

      const queue = getPromoQueue();
      queue.unshift(newItem);
      savePromoQueue(queue);
      upsertPromoItemToSupabase(newItem);

      if (typeof renderReviewForm === 'function') renderReviewForm(questions);

      Swal.fire({
        icon: 'success',
        title: 'เพิ่มเข้าคิวเตรียมโปรโมทแล้ว! 📌',
        html: `ข้อที่ <b>${dispNo}</b> ถูกบันทึกลงในหน้า "โปรโมทข้อสอบ" ของ Admin เรียบร้อยแล้ว`,
        showCancelButton: true,
        confirmButtonText: '🚀 เปิดสตูดิโอโปรโมท (Admin)',
        cancelButtonText: 'ตรวจข้อสอบต่อ',
        confirmButtonColor: '#4f46e5'
      }).then(res => {
        if (res.isConfirmed) {
          switchPage('admin');
          switchAdminTab('promo');
          openAdminPromoStudio(bId, qId);
        }
      });
    } else {
      const isDone = pStatus.isPromoted;
      Swal.fire({
        icon: 'info',
        title: isDone ? 'ข้อนี้โปรโมทแล้ว ✅' : 'ข้อนี้อยู่ในคิวเตรียมโปรโมท ⏳',
        html: isDone 
          ? `เคยโปรโมทไปแล้วเมื่อ <b>${pStatus.dateStr}</b>`
          : `ข้อนี้ถูกเตรียมไว้ในคิวโปรโมทแล้ว (เพิ่มเมื่อ <b>${pStatus.dateStr}</b>)`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: '🎨 เปิดสตูดิโอโปรโมท',
        denyButtonText: '🗑️ ลบออกจากคิว',
        cancelButtonText: 'ปิด',
        confirmButtonColor: '#4f46e5',
        denyButtonColor: '#ef4444'
      }).then(res => {
        if (res.isConfirmed) {
          switchPage('admin');
          switchAdminTab('promo');
          openAdminPromoStudio(bId, qId);
        } else if (res.isDenied) {
          let queue = getPromoQueue();
          queue = queue.filter(x => !(x.batchId === bId && String(x.qId) === String(qId)));
          savePromoQueue(queue);
          deletePromoItemFromSupabase(`${bId}::${qId}`);
          showToast('info', 'นำข้อนี้ออกจากคิวโปรโมทเรียบร้อยแล้ว');
          if (typeof renderReviewForm === 'function') renderReviewForm(questions);
        }
      });
    }
  }

  // ==========================================
  // Admin Promo Queue Table & Filters
  // ==========================================
  function filterAdminPromoQueue(type) {
    currentPromoFilter = type;
    const btnAll = document.getElementById('admin-promo-filter-all');
    const btnPending = document.getElementById('admin-promo-filter-pending');
    const btnDone = document.getElementById('admin-promo-filter-done');

    const activeCls = 'px-3 py-1.5 rounded-xl bg-white text-indigo-700 shadow-xs transition-all';
    const inactiveCls = 'px-3 py-1.5 rounded-xl text-slate-600 hover:text-slate-900 transition-all';

    if (btnAll) btnAll.className = type === 'all' ? activeCls : inactiveCls;
    if (btnPending) btnPending.className = type === 'pending' ? activeCls : inactiveCls;
    if (btnDone) btnDone.className = type === 'done' ? activeCls : inactiveCls;

    renderAdminPromoTab();
  }

  function deleteFromPromoQueue(batchId, qId) {
    Swal.fire({
      title: 'ลบข้อสอบออกจากคิวโปรโมท?',
      text: 'คุณต้องการนำข้อสอบข้อนี้ออกจากรายการโปรโมทหรือไม่?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ลบออก',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444'
    }).then(res => {
      if (res.isConfirmed) {
        let queue = getPromoQueue();
        queue = queue.filter(x => !(x.batchId === batchId && String(x.qId) === String(qId)));
        savePromoQueue(queue);
        deletePromoItemFromSupabase(`${batchId}::${qId}`);
        showToast('info', 'ลบข้อสอบออกจากคิวโปรโมทแล้ว');
        renderAdminPromoTab(true);
      }
    });
  }

  function renderAdminPromoTab(skipSync = false) {
    updatePromoBadgesCount();
    const webhookInput = document.getElementById('admin-promo-webhook-url');
    if (webhookInput && !webhookInput.value) {
      webhookInput.value = getMakeWebhookUrl();
    }
    if (!skipSync && !hasSyncedPromoCloud && window.sbClient) {
      syncPromoQueueFromSupabase(false);
    }
    const queue = getPromoQueue();
    const pendingCount = queue.filter(x => !x.isPromoted).length;
    const doneCount = queue.filter(x => x.isPromoted).length;

    const cntAll = document.getElementById('promo-cnt-all');
    const cntPending = document.getElementById('promo-cnt-pending');
    const cntDone = document.getElementById('promo-cnt-done');
    if (cntAll) cntAll.textContent = queue.length;
    if (cntPending) cntPending.textContent = pendingCount;
    if (cntDone) cntDone.textContent = doneCount;

    let filtered = queue;
    if (currentPromoFilter === 'pending') {
      filtered = queue.filter(x => !x.isPromoted);
    } else if (currentPromoFilter === 'done') {
      filtered = queue.filter(x => x.isPromoted);
    }

    const tbody = document.getElementById('admin-promo-table-body');
    if (!tbody) return;

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-16 text-center text-slate-400">
            <div class="flex flex-col items-center justify-center space-y-2.5">
              <span class="text-3xl">🎯</span>
              <div class="text-sm font-bold text-slate-600">ไม่มีรายการข้อสอบในคิวนี้</div>
              <p class="text-xs text-slate-400 max-w-sm">
                กดปุ่ม <b>"📌 เตรียมโปรโมท"</b> จากหน้าห้องสอบ หรือหน้า Review & Edit เพื่อเก็บข้อสอบเด็ดๆ เข้ามาสร้างภาพในคิวนี้ครับ
              </p>
            </div>
          </td>
        </tr>
      `;
      if (typeof lucide !== 'undefined') lucide.createIcons();
      return;
    }

    tbody.innerHTML = filtered.map((item, idx) => {
      const qSnippet = (item.questionText || '').length > 90
        ? (item.questionText.substring(0, 90) + '...')
        : item.questionText;

      const dateStr = item.queuedAt
        ? new Date(item.queuedAt).toLocaleDateString('th-TH') + ' ' + new Date(item.queuedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
        : '-';

      const statusBadge = item.isPromoted
        ? `<span class="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">✅ สมบูรณ์</span>`
        : (item.status === 'waiting_comment'
          ? `<span class="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold bg-sky-100 text-sky-900 border border-sky-300 animate-pulse">💬 โพสต์แล้วรอเฉลย</span>`
          : ((item.status === 'pending' || (item.status !== 'draft' && item.imageUrl))
            ? `<span class="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300">☁️ บันทึกลง Cloud แล้ว</span>`
            : `<span class="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">⏳ รอทำโปรโมท</span>`));

      const ansThai = getThaiChoiceLetter(item.answer);
      const isAnsA = ansThai === 'ก';
      const isAnsB = ansThai === 'ข';
      const isAnsC = ansThai === 'ค';
      const isAnsD = ansThai === 'ง';

      const choicesPreviewHtml = `
        <div class="grid grid-cols-2 gap-x-2.5 gap-y-1 text-[11px] pt-1">
          <div class="truncate ${isAnsA ? 'font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200' : 'text-slate-600 px-1 py-0.5'}">
            <span class="${isAnsA ? 'text-emerald-800 font-black' : 'text-slate-400 font-bold'}">ก.</span> ${escapeHtml(item.a || '-')}
          </div>
          <div class="truncate ${isAnsB ? 'font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200' : 'text-slate-600 px-1 py-0.5'}">
            <span class="${isAnsB ? 'text-emerald-800 font-black' : 'text-slate-400 font-bold'}">ข.</span> ${escapeHtml(item.b || '-')}
          </div>
          <div class="truncate ${isAnsC ? 'font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200' : 'text-slate-600 px-1 py-0.5'}">
            <span class="${isAnsC ? 'text-emerald-800 font-black' : 'text-slate-400 font-bold'}">ค.</span> ${escapeHtml(item.c || '-')}
          </div>
          <div class="truncate ${isAnsD ? 'font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200' : 'text-slate-600 px-1 py-0.5'}">
            <span class="${isAnsD ? 'text-emerald-800 font-black' : 'text-slate-400 font-bold'}">ง.</span> ${escapeHtml(item.d || '-')}
          </div>
        </div>
      `;

      return `
        <tr class="hover:bg-slate-50/80 transition-colors">
          <td class="py-3.5 px-4 text-center font-bold text-slate-400">${idx + 1}</td>
          <td class="py-3.5 px-4 space-y-0.5">
            <div class="font-bold text-slate-900 text-xs">${escapeHtml(item.batchName || 'ชุดข้อสอบ')}</div>
            <div class="text-[10px] text-indigo-600 font-semibold">${escapeHtml(item.batchCategory || 'ทั่วไป')} • ข้อที่ ${item.dispNo || 1}</div>
          </td>
          <td class="py-3.5 px-4 space-y-1.5">
            <div class="text-xs font-semibold text-slate-800 leading-snug">${escapeHtml(qSnippet)}</div>
            ${choicesPreviewHtml}
          </td>
          <td class="py-3.5 px-4 text-xs text-slate-500">${dateStr}</td>
          <td class="py-3.5 px-4 text-center">${statusBadge}</td>
          <td class="py-3.5 px-4 text-center space-x-1">
            <button onclick="openAdminPromoStudio('${item.batchId}', '${item.qId}')" class="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1 cursor-pointer" title="เปิดสตูดิโอสร้างโปรโมทข้อนี้">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>สตูดิโอ</span>
            </button>
            <button onclick="deleteFromPromoQueue('${item.batchId}', '${item.qId}')" class="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all inline-flex items-center cursor-pointer" title="ลบออกจากคิว">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    if (typeof lucide !== 'undefined') lucide.createIcons();
    updateMyBulkBar();
  }

  // ==========================================
  // Admin Promo Studio (Full-Screen Studio)
  // ==========================================
  function openAdminPromoStudio(batchId, qId) {
    const queue = getPromoQueue();
    let item = queue.find(x => x.batchId === batchId && String(x.qId) === String(qId));
    if (!item) {
      showToast('error', 'ไม่พบข้อมูลข้อสอบในคิว');
      return;
    }
    activeStudioItem = item;

    // Normalize mode default to 4
    if (activeStudioItem.mode === undefined || activeStudioItem.mode === null) {
      activeStudioItem.mode = 4;
    }

    // Toggle view
    document.getElementById('admin-promo-view-table')?.classList.add('hidden');
    document.getElementById('admin-promo-view-studio')?.classList.remove('hidden');

    // Populate Studio Header
    const bInfo = document.getElementById('admin-studio-batch-info');
    if (bInfo) bInfo.textContent = `ชุดข้อสอบ: ${item.batchName || 'ชุดข้อสอบ'} (${item.batchCategory || 'ทั่วไป'}) • ข้อที่ ${item.dispNo || 1}`;

    updateAdminStudioStatusBadge();

    // Populate Form Inputs
    document.getElementById('admin-studio-theme-select').value = item.theme || 'watercolor-sky';
    document.getElementById('admin-studio-tag-input').value = item.tag || 'ข้อใดเขียนผิด';
    document.getElementById('admin-studio-q-input').value = item.questionText || '';
    document.getElementById('admin-studio-choice-a').value = item.a || '';
    document.getElementById('admin-studio-choice-b').value = item.b || '';
    document.getElementById('admin-studio-choice-c').value = item.c || '';
    document.getElementById('admin-studio-choice-d').value = item.d || '';

    // Caption & Comment auto-fix / sanitize
    let captionVal = item.customCaption;
    let commentVal = item.customComment;

    if (!captionVal || captionVal.includes('วิธีจำแม่นๆ')) {
      captionVal = generatePromoCaption(item);
    }
    if (!commentVal || commentVal.includes('📌 คำอธิบาย/ทริคช่วยจำ:')) {
      commentVal = generatePromoComment(item);
    } else {
      const ansThai = getThaiChoiceLetter(item.answer);
      if (commentVal.startsWith('เฉลยคือข้อ ') && !commentVal.startsWith(`เฉลยคือข้อ ${ansThai}`)) {
        commentVal = generatePromoComment(item);
      }
    }

    document.getElementById('admin-studio-caption-input').value = captionVal;
    document.getElementById('admin-studio-comment-input').value = commentVal;
    item.customCaption = captionVal;
    item.customComment = commentVal;

    setAdminStudioChoiceMode(item.mode || 4);
    setAdminStudioAnswer(item.answer || 'A');

    renderAdminStudioCanvas();
    if (typeof lucide !== 'undefined') lucide.createIcons();

    // Scroll to top of admin console
    window.scrollTo({ top: 120, behavior: 'smooth' });
  }

  function closeAdminPromoStudio() {
    saveAdminStudioEditsToQueue(true);
    document.getElementById('admin-promo-view-studio')?.classList.add('hidden');
    document.getElementById('admin-promo-view-table')?.classList.remove('hidden');
    renderAdminPromoTab();
  }

  function updateAdminStudioStatusBadge() {
    if (!activeStudioItem) return;
    const badge = document.getElementById('admin-studio-status-badge');
    const label = document.getElementById('btn-admin-studio-status-label');
    if (activeStudioItem.isPromoted) {
      if (badge) {
        badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-400 text-slate-950';
        badge.textContent = `✅ สมบูรณ์ (${new Date(activeStudioItem.promotedAt).toLocaleDateString('th-TH')})`;
      }
      if (label) label.textContent = 'เปลี่ยนเป็น: รอทำโปรโมท';
    } else if (activeStudioItem.status === 'waiting_comment') {
      if (badge) {
        badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-400 text-slate-950';
        badge.textContent = '💬 โพสต์แล้วรอเฉลย';
      }
      if (label) label.textContent = 'มาร์กเป็นสมบูรณ์ ✅';
    } else if (activeStudioItem.status === 'pending') {
      if (badge) {
        badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-400 text-slate-950';
        badge.textContent = '☁️ บันทึกลง Cloud แล้ว';
      }
      if (label) label.textContent = 'มาร์กเป็นสมบูรณ์ ✅';
    } else {
      if (badge) {
        badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400 text-slate-950';
        badge.textContent = '⏳ รอทำโปรโมท';
      }
      if (label) label.textContent = 'มาร์กเป็นสมบูรณ์ ✅';
    }
  }

  function toggleCurrentStudioPromotedStatus() {
    if (!activeStudioItem) return;
    activeStudioItem.isPromoted = !activeStudioItem.isPromoted;
    activeStudioItem.promotedAt = activeStudioItem.isPromoted ? new Date().toISOString() : null;

    let queue = getPromoQueue();
    const idx = queue.findIndex(x => x.batchId === activeStudioItem.batchId && String(x.qId) === String(activeStudioItem.qId));
    if (idx >= 0) {
      queue[idx] = activeStudioItem;
      savePromoQueue(queue);
    }
    upsertPromoItemToSupabase(activeStudioItem, document.getElementById('admin-promo-canvas'));
    updateAdminStudioStatusBadge();
    showToast('info', activeStudioItem.isPromoted ? 'มาร์กข้อนี้ว่าโปรโมทแล้ว ✅' : 'เปลี่ยนสถานะเป็น: รอทำโปรโมท ⏳');
  }

  function handleAdminStudioThemeChange() {
    if (!activeStudioItem) return;
    activeStudioItem.theme = document.getElementById('admin-studio-theme-select').value;
    renderAdminStudioCanvas();
  }

  function setAdminStudioChoiceMode(mode) {
    if (!activeStudioItem) return;
    activeStudioItem.mode = mode;
    const btn2 = document.getElementById('btn-admin-studio-mode-2');
    const btn4 = document.getElementById('btn-admin-studio-mode-4');
    const rowC = document.getElementById('admin-studio-row-c');
    const rowD = document.getElementById('admin-studio-row-d');

    if (mode === 2) {
      if (btn2) btn2.className = 'px-2.5 py-1 rounded-lg border border-brand-600 bg-brand-50 text-brand-700 transition-all';
      if (btn4) btn4.className = 'px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 transition-all';
      if (rowC) rowC.classList.add('hidden');
      if (rowD) rowD.classList.add('hidden');
    } else {
      if (btn2) btn2.className = 'px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 transition-all';
      if (btn4) btn4.className = 'px-2.5 py-1 rounded-lg border border-brand-600 bg-brand-50 text-brand-700 transition-all';
      if (rowC) rowC.classList.remove('hidden');
      if (rowD) rowD.classList.remove('hidden');
    }

    // Update caption prompt if standard
    const capInput = document.getElementById('admin-studio-caption-input');
    if (capInput) {
      if (mode === 2) {
        capInput.value = capInput.value.replace('👉 ก ข ค หรือ ง', '👉 ก หรือ ข');
      } else {
        capInput.value = capInput.value.replace('👉 ก หรือ ข', '👉 ก ข ค หรือ ง');
      }
      activeStudioItem.customCaption = capInput.value;
    }

    renderAdminStudioCanvas();
  }

  function setAdminStudioAnswer(letter) {
    if (!activeStudioItem) return;
    activeStudioItem.answer = normalizeAnswerLetter(letter);
    ['A', 'B', 'C', 'D'].forEach(l => {
      const btn = document.getElementById(`admin-studio-ans-${l}`);
      if (!btn) return;
      if (l === activeStudioItem.answer) {
        btn.className = 'w-8 h-8 rounded-xl font-black text-xs shrink-0 border transition-all bg-emerald-600 text-white border-emerald-700 shadow-xs';
      } else {
        btn.className = 'w-8 h-8 rounded-xl font-black text-xs shrink-0 border transition-all bg-slate-100 text-slate-700 border-slate-300';
      }
    });

    // Update comment textarea first line
    const commentInput = document.getElementById('admin-studio-comment-input');
    if (commentInput) {
      const lines = commentInput.value.split('\n');
      if (lines[0] && lines[0].startsWith('เฉลยคือข้อ')) {
        const ansThai = getThaiChoiceLetter(activeStudioItem.answer);
        const choiceText = getChoiceTextByAnswer(activeStudioItem);
        lines[0] = choiceText ? `เฉลยคือข้อ ${ansThai}. ${choiceText} ครับ! 💡` : `เฉลยคือข้อ ${ansThai} ครับ! 💡`;
        commentInput.value = lines.join('\n');
        activeStudioItem.customComment = commentInput.value;
      }
    }
  }

  function updateAdminStudioAutoCaptions() {
    if (!activeStudioItem) return;
    activeStudioItem.a = document.getElementById('admin-studio-choice-a')?.value || '';
    activeStudioItem.b = document.getElementById('admin-studio-choice-b')?.value || '';
    activeStudioItem.c = document.getElementById('admin-studio-choice-c')?.value || '';
    activeStudioItem.d = document.getElementById('admin-studio-choice-d')?.value || '';
    activeStudioItem.questionText = document.getElementById('admin-studio-q-input')?.value || '';
    activeStudioItem.tag = document.getElementById('admin-studio-tag-input')?.value || '';

    const commentInput = document.getElementById('admin-studio-comment-input');
    if (commentInput) {
      const lines = commentInput.value.split('\n');
      if (lines[0] && lines[0].startsWith('เฉลยคือข้อ')) {
        const ansThai = getThaiChoiceLetter(activeStudioItem.answer);
        const choiceText = getChoiceTextByAnswer(activeStudioItem);
        lines[0] = choiceText ? `เฉลยคือข้อ ${ansThai}. ${choiceText} ครับ! 💡` : `เฉลยคือข้อ ${ansThai} ครับ! 💡`;
        commentInput.value = lines.join('\n');
        activeStudioItem.customComment = commentInput.value;
      }
    }
  }

  function regenerateAdminStudioCaptions() {
    if (!activeStudioItem) return;
    activeStudioItem.tag = document.getElementById('admin-studio-tag-input')?.value || activeStudioItem.tag;
    activeStudioItem.questionText = document.getElementById('admin-studio-q-input')?.value || activeStudioItem.questionText;
    activeStudioItem.a = document.getElementById('admin-studio-choice-a')?.value || activeStudioItem.a;
    activeStudioItem.b = document.getElementById('admin-studio-choice-b')?.value || activeStudioItem.b;
    activeStudioItem.c = document.getElementById('admin-studio-choice-c')?.value || activeStudioItem.c;
    activeStudioItem.d = document.getElementById('admin-studio-choice-d')?.value || activeStudioItem.d;

    const newCap = generatePromoCaption(activeStudioItem);
    const newCom = generatePromoComment(activeStudioItem);

    const capInput = document.getElementById('admin-studio-caption-input');
    const comInput = document.getElementById('admin-studio-comment-input');
    if (capInput) capInput.value = newCap;
    if (comInput) comInput.value = newCom;
    activeStudioItem.customCaption = newCap;
    activeStudioItem.customComment = newCom;

    showToast('info', 'สร้างข้อความโพสต์และคอมเมนต์ใหม่เรียบร้อยแล้ว');
  }

  function renderAdminStudioCanvas() {
    const canvas = document.getElementById('admin-promo-canvas');
    if (!canvas) return;

    const tag = document.getElementById('admin-studio-tag-input')?.value || activeStudioItem?.tag || 'ข้อใดเขียนผิด';
    const qText = document.getElementById('admin-studio-q-input')?.value || activeStudioItem?.questionText || '';
    const cA = document.getElementById('admin-studio-choice-a')?.value || activeStudioItem?.a || '';
    const cB = document.getElementById('admin-studio-choice-b')?.value || activeStudioItem?.b || '';
    const cC = document.getElementById('admin-studio-choice-c')?.value || activeStudioItem?.c || '';
    const cD = document.getElementById('admin-studio-choice-d')?.value || activeStudioItem?.d || '';
    const themeKey = document.getElementById('admin-studio-theme-select')?.value || activeStudioItem?.theme || 'watercolor-sky';

    const data = {
      tag: tag,
      questionText: qText,
      choiceA: cA,
      choiceB: cB,
      choiceC: cC,
      choiceD: cD,
      mode: activeStudioItem?.mode || 4,
      theme: themeKey
    };

    drawPromoCanvas(canvas, data);
  }

  async function saveAdminStudioEditsToQueue(silent = false) {
    if (!activeStudioItem) return;
    activeStudioItem.tag = document.getElementById('admin-studio-tag-input')?.value || activeStudioItem.tag;
    activeStudioItem.questionText = document.getElementById('admin-studio-q-input')?.value || activeStudioItem.questionText;
    activeStudioItem.a = document.getElementById('admin-studio-choice-a')?.value || activeStudioItem.a;
    activeStudioItem.b = document.getElementById('admin-studio-choice-b')?.value || activeStudioItem.b;
    activeStudioItem.c = document.getElementById('admin-studio-choice-c')?.value || activeStudioItem.c;
    activeStudioItem.d = document.getElementById('admin-studio-choice-d')?.value || activeStudioItem.d;
    activeStudioItem.theme = document.getElementById('admin-studio-theme-select')?.value || activeStudioItem.theme;
    activeStudioItem.customCaption = document.getElementById('admin-studio-caption-input')?.value || activeStudioItem.customCaption;
    activeStudioItem.customComment = document.getElementById('admin-studio-comment-input')?.value || activeStudioItem.customComment;
    if (!silent && !activeStudioItem.isPromoted && activeStudioItem.status !== 'waiting_comment') {
      activeStudioItem.status = 'pending';
    }

    let queue = getPromoQueue();
    const idx = queue.findIndex(x => x.batchId === activeStudioItem.batchId && String(x.qId) === String(activeStudioItem.qId));
    if (idx >= 0) {
      queue[idx] = activeStudioItem;
      savePromoQueue(queue);
    }
    const canvas = document.getElementById('admin-promo-canvas');
    if (!silent) showToast('info', '☁️ กำลังอัปโหลดรูปและบันทึกลงคิว Cloud...');
    const res = await upsertPromoItemToSupabase(activeStudioItem, canvas);
    updateAdminStudioStatusBadge();
    if (!silent) {
      if (res.ok) {
        showToast('success', '💾 บันทึก & อัปโหลดรูปขึ้นคิว Cloud เรียบร้อยแล้ว!');
      } else {
        showToast('warning', 'บันทึกในเครื่องแล้ว แต่ซิงก์ Cloud ไม่สำเร็จ: ' + (res.error || ''));
      }
    }
  }

  async function publishPromoItemNow() {
    if (!activeStudioItem) return;
    let webhookUrl = getMakeWebhookUrl();

    if (!webhookUrl) {
      const promptRes = await Swal.fire({
        title: 'เชื่อมต่อ Make.com Instant Webhook',
        html: '<p class="text-xs text-slate-600 mb-2">วางลิงก์ Webhook จาก Make.com เพื่อใช้ปุ่มโพสต์ลงเพจ Facebook ทันที</p>',
        input: 'url',
        inputPlaceholder: 'https://hook.eu2.make.com/...',
        showCancelButton: true,
        confirmButtonText: 'บันทึกและโพสต์ทันที',
        cancelButtonText: 'ยกเลิก',
        confirmButtonColor: '#1877F2',
        inputValidator: (val) => {
          if (!val || !/^https?:\/\//i.test(val.trim())) {
            return 'กรุณากรอก URL ที่ถูกต้อง (ขึ้นต้นด้วย https://)';
          }
        }
      });
      if (!promptRes.isConfirmed) return;
      webhookUrl = promptRes.value.trim();
      localStorage.setItem(PROMO_WEBHOOK_KEY, webhookUrl);
      const urlInput = document.getElementById('admin-promo-webhook-url');
      if (urlInput) urlInput.value = webhookUrl;
    }

    Swal.fire({
      title: '🚀 กำลังอัปโหลดรูปและส่งโพสต์ขึ้น Facebook...',
      html: '<p class="text-xs text-slate-500">ระบบกำลังเรนเดอร์รูป 1080x1350 -> ส่งเข้า Make.com -> โพสต์รูป + แคปชัน + คอมเมนต์เฉลย</p>',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    try {
      await saveAdminStudioEditsToQueue(true);
      const canvas = document.getElementById('admin-promo-canvas');
      const syncRes = await upsertPromoItemToSupabase(activeStudioItem, canvas);
      if (!syncRes.ok || !activeStudioItem.imageUrl) {
        throw new Error(syncRes.error || 'ไม่สามารถอัปโหลดรูปภาพขึ้น Supabase Storage ได้');
      }

      const payload = {
        id: activeStudioItem.id,
        batch_id: activeStudioItem.batchId,
        batch_name: activeStudioItem.batchName,
        q_id: activeStudioItem.qId,
        image_url: activeStudioItem.imageUrl,
        caption: activeStudioItem.customCaption || '',
        first_comment: activeStudioItem.customComment || ''
      };

      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Make.com ตอบกลับ HTTP ${resp.status} ${errText}`);
      }

      activeStudioItem.isPromoted = true;
      activeStudioItem.promotedAt = new Date().toISOString();

      let queue = getPromoQueue();
      const idx = queue.findIndex(x => x.batchId === activeStudioItem.batchId && String(x.qId) === String(activeStudioItem.qId));
      if (idx >= 0) {
        queue[idx] = activeStudioItem;
        savePromoQueue(queue);
      }
      await upsertPromoItemToSupabase(activeStudioItem, canvas);
      updateAdminStudioStatusBadge();

      Swal.fire({
        icon: 'success',
        title: 'ส่งโพสต์ขึ้น Facebook สำเร็จ! 🎉',
        html: '<p class="text-xs text-slate-600">Make.com กำลังโพสต์รูป + แคปชัน + คอมเมนต์เฉลยลงเพจ <b>"แจกข้อสอบจนกว่าจะครบแสนข้อ"</b> ให้ทันทีครับ</p>',
        confirmButtonColor: '#4f46e5'
      });
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'โพสต์ไม่สำเร็จ',
        text: err.message || String(err),
        confirmButtonColor: '#ef4444'
      });
    }
  }

  function downloadAdminStudioPng() {
    const canvas = document.getElementById('admin-promo-canvas');
    if (!canvas || !activeStudioItem) return;

    saveAdminStudioEditsToQueue(true);

    activeStudioItem.isPromoted = true;
    activeStudioItem.promotedAt = new Date().toISOString();

    let queue = getPromoQueue();
    const idx = queue.findIndex(x => x.batchId === activeStudioItem.batchId && String(x.qId) === String(activeStudioItem.qId));
    if (idx >= 0) {
      queue[idx] = activeStudioItem;
      savePromoQueue(queue);
    }
    upsertPromoItemToSupabase(activeStudioItem, document.getElementById('admin-promo-canvas'));
    updateAdminStudioStatusBadge();

    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `QuizSilo_Promo_${activeStudioItem.batchId || 'Batch'}_Q${activeStudioItem.qId || '1'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    Swal.fire({
      icon: 'success',
      title: 'ดาวน์โหลดภาพสำเร็จ! 🎨',
      html: 'บันทึกภาพขนาด 1080x1350 เรียบร้อยแล้ว พร้อมนำไปโพสต์ได้ทันที<br><br><span class="text-xs text-slate-500">ระบบได้บันทึกว่าข้อนี้ "โปรโมทแล้ว ✅" เรียบร้อยครับ</span>',
      confirmButtonColor: '#4f46e5'
    });
  }

  function copyAdminStudioCaption() {
    saveAdminStudioEditsToQueue(true);
    const text = document.getElementById('admin-studio-caption-input')?.value || '';
    navigator.clipboard.writeText(text).then(() => {
      showToast('success', '📋 คัดลอกแคปชั่นสำหรับโพสต์หลักเรียบร้อยแล้ว!');
    }).catch(() => {
      showToast('info', 'กรุณาก๊อปปี้ข้อความด้วยตนเอง');
    });
  }

  function copyAdminStudioComment() {
    saveAdminStudioEditsToQueue(true);
    const text = document.getElementById('admin-studio-comment-input')?.value || '';
    if (activeStudioItem) {
      activeStudioItem.isPromoted = true;
      activeStudioItem.promotedAt = new Date().toISOString();
      let queue = getPromoQueue();
      const idx = queue.findIndex(x => x.batchId === activeStudioItem.batchId && String(x.qId) === String(activeStudioItem.qId));
      if (idx >= 0) {
        queue[idx] = activeStudioItem;
        savePromoQueue(queue);
      }
      updateAdminStudioStatusBadge();
    }
    navigator.clipboard.writeText(text).then(() => {
      showToast('success', '📋 คัดลอกคอมเมนต์เฉลย + ลิงก์ตรงเรียบร้อยแล้ว!');
    }).catch(() => {
      showToast('info', 'กรุณาก๊อปปี้ข้อความด้วยตนเอง');
    });
  }

  // ==========================================
  // Core Themes & Canvas Renderer
  // ==========================================
  const PROMO_THEMES = {
    'watercolor-sky': {
      name: '1. ☁️ Watercolor Sky (สีน้ำฟ้าพาสเทล)',
      bgType: 'gradient',
      bgColors: ['#e0f2fe', '#bae6fd', '#f0f9ff'],
      cardBg: '#ffffff',
      cardBorder: '#7dd3fc',
      textColor: '#0f172a',
      headerBadgeBg: '#0284c7',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#0369a1',
      choiceBg: 'rgba(255, 255, 255, 0.95)',
      choiceBorder: '#bae6fd',
      fontFamily: "'Mali', 'Prompt', sans-serif"
    },
    'chalkboard': {
      name: '2. 🏫 Vintage Chalkboard (กระดานดำวินเทจ / ชอล์ก)',
      bgType: 'solid',
      bgColor: '#1e293b',
      cardBg: '#0f172a',
      cardBorder: '#475569',
      textColor: '#f8fafc',
      headerBadgeBg: '#eab308',
      headerBadgeText: '#0f172a',
      choiceBadgeBg: '#facc15',
      choiceBg: 'rgba(30, 41, 59, 0.9)',
      choiceBorder: '#64748b',
      fontFamily: "'Mali', 'Prompt', sans-serif"
    },
    'kraft-paper': {
      name: '3. 📜 Warm Kraft Paper (กระดาษคราฟต์ถนอมสายตา)',
      bgType: 'gradient',
      bgColors: ['#fef3c7', '#fde68a'],
      cardBg: '#fffbeb',
      cardBorder: '#d97706',
      textColor: '#451a03',
      headerBadgeBg: '#b45309',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#92400e',
      choiceBg: 'rgba(255, 255, 255, 0.9)',
      choiceBorder: '#fcd34d',
      fontFamily: "'Mali', 'Prompt', sans-serif"
    },
    'minimal-clean': {
      name: '4. 🕊️ Minimal Clean (ขาว-เทา มินิมอลเรียบหรู)',
      bgType: 'solid',
      bgColor: '#f8fafc',
      cardBg: '#ffffff',
      cardBorder: '#e2e8f0',
      textColor: '#0f172a',
      headerBadgeBg: '#4f46e5',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#4338ca',
      choiceBg: '#ffffff',
      choiceBorder: '#cbd5e1',
      fontFamily: "'Prompt', sans-serif"
    },
    'navy-grid': {
      name: '5. 📐 Navy Grid (สีกรมท่าลายตารางสถาปัตย์)',
      bgType: 'grid',
      bgColor: '#0f172a',
      gridColor: 'rgba(56, 189, 248, 0.15)',
      cardBg: 'rgba(15, 23, 42, 0.9)',
      cardBorder: '#38bdf8',
      textColor: '#f8fafc',
      headerBadgeBg: '#0284c7',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#38bdf8',
      choiceBg: 'rgba(30, 41, 59, 0.9)',
      choiceBorder: '#0ea5e9',
      fontFamily: "'Prompt', sans-serif"
    },
    'pastel-sunset': {
      name: '6. 🌅 Pastel Sunset (ส้มพีช-ชมพูพาสเทล สดใส)',
      bgType: 'gradient',
      bgColors: ['#ffedd5', '#fed7aa', '#fbcfe8'],
      cardBg: 'rgba(255, 255, 255, 0.96)',
      cardBorder: '#f472b6',
      textColor: '#431407',
      headerBadgeBg: '#e11d48',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#be185d',
      choiceBg: '#ffffff',
      choiceBorder: '#f9a8d4',
      fontFamily: "'Mali', 'Prompt', sans-serif"
    },
    'yellow-postit': {
      name: '7. 📌 Yellow Post-it (กระดาษโน้ตโพสต์อิทสีเหลือง)',
      bgType: 'gradient',
      bgColors: ['#f1f5f9', '#e2e8f0'],
      cardBg: '#fef08a',
      cardBorder: '#eab308',
      textColor: '#1c1917',
      headerBadgeBg: '#ca8a04',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#854d0e',
      choiceBg: 'rgba(254, 240, 138, 0.95)',
      choiceBorder: '#facc15',
      fontFamily: "'Mali', 'Prompt', sans-serif"
    },
    'royal-law': {
      name: '8. ⚖️ Royal Law & Justice (กรมท่าเข้มตัดทอง ข้อสอบกฎหมาย)',
      bgType: 'gradient',
      bgColors: ['#020617', '#0f172a', '#1e1b4b'],
      cardBg: 'rgba(15, 23, 42, 0.96)',
      cardBorder: '#eab308',
      textColor: '#f8fafc',
      headerBadgeBg: '#ca8a04',
      headerBadgeText: '#020617',
      choiceBadgeBg: '#eab308',
      choiceBg: 'rgba(30, 41, 59, 0.95)',
      choiceBorder: '#ca8a04',
      fontFamily: "'Prompt', sans-serif"
    },
    'mint-study': {
      name: '9. 🌿 Mint Study (เขียวมิ้นต์พาสเทล สบายตา)',
      bgType: 'gradient',
      bgColors: ['#ecfdf5', '#d1fae5', '#a7f3d0'],
      cardBg: '#ffffff',
      cardBorder: '#34d399',
      textColor: '#064e3b',
      headerBadgeBg: '#059669',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#047857',
      choiceBg: 'rgba(255, 255, 255, 0.95)',
      choiceBorder: '#6ee7b7',
      fontFamily: "'Mali', 'Prompt', sans-serif"
    },
    'red-alert': {
      name: '10. 🚨 Red Alert Trap (แดง-ขาว ดุดัน จุดลวงยอดฮิต)',
      bgType: 'gradient',
      bgColors: ['#fef2f2', '#fee2e2'],
      cardBg: '#ffffff',
      cardBorder: '#ef4444',
      textColor: '#0f172a',
      headerBadgeBg: '#dc2626',
      headerBadgeText: '#ffffff',
      choiceBadgeBg: '#b91c1c',
      choiceBg: '#ffffff',
      choiceBorder: '#fca5a5',
      fontFamily: "'Prompt', sans-serif"
    }
  };

  function drawRoundRectFallback(ctx, x, y, width, height, radius) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, radius);
    } else {
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + width - radius, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
      ctx.lineTo(x + width, y + height - radius);
      ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
      ctx.lineTo(x + radius, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    }
  }

  function wrapCanvasTextSmart(ctx, text, x, y, maxWidth, lineHeight, align = 'center') {
    const lines = [];
    const paras = (text || '').split('\n');
    const wordSeg = (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function')
      ? new Intl.Segmenter('th', { granularity: 'word' })
      : null;
    const graphemeSeg = (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function')
      ? new Intl.Segmenter('th', { granularity: 'grapheme' })
      : null;

    for (const para of paras) {
      if (!para.trim()) {
        lines.push('');
        continue;
      }
      const tokens = wordSeg
        ? Array.from(wordSeg.segment(para), s => s.segment)
        : para.split(/(\s+)/);

      let currentLine = '';

      for (const tok of tokens) {
        if (!currentLine && !tok.trim()) continue;
        const testLine = currentLine + tok;
        if (ctx.measureText(testLine.trimEnd()).width <= maxWidth) {
          currentLine = testLine;
        } else {
          if (currentLine.trimEnd()) {
            lines.push(currentLine.trimEnd());
            currentLine = '';
          }
          if (!tok.trim()) continue;
          if (ctx.measureText(tok).width > maxWidth) {
            const units = graphemeSeg ? Array.from(graphemeSeg.segment(tok), s => s.segment) : Array.from(tok);
            for (const u of units) {
              if (ctx.measureText(currentLine + u).width > maxWidth && currentLine) {
                lines.push(currentLine);
                currentLine = u;
              } else {
                currentLine += u;
              }
            }
          } else {
            currentLine = tok;
          }
        }
      }
      if (currentLine.trimEnd()) lines.push(currentLine.trimEnd());
    }

    let curY = y;
    ctx.textAlign = align;
    for (const l of lines) {
      ctx.fillText(l, x, curY);
      curY += lineHeight;
    }
    return curY;
  }

  function drawPromoCanvas(canvas, data) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    const theme = PROMO_THEMES[data.theme] || PROMO_THEMES['watercolor-sky'];
    const fontMain = theme.fontFamily || "'Prompt', sans-serif";

    // 1. Draw Background
    if (theme.bgType === 'gradient') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      if (theme.bgColors.length === 2) {
        grad.addColorStop(0, theme.bgColors[0]);
        grad.addColorStop(1, theme.bgColors[1]);
      } else if (theme.bgColors.length >= 3) {
        grad.addColorStop(0, theme.bgColors[0]);
        grad.addColorStop(0.5, theme.bgColors[1]);
        grad.addColorStop(1, theme.bgColors[2]);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else if (theme.bgType === 'grid') {
      ctx.fillStyle = theme.bgColor;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = theme.gridColor || 'rgba(56, 189, 248, 0.15)';
      ctx.lineWidth = 2;
      const step = 45;
      ctx.beginPath();
      for (let x = 0; x <= W; x += step) {
        ctx.moveTo(x, 0); ctx.lineTo(x, H);
      }
      for (let y = 0; y <= H; y += step) {
        ctx.moveTo(0, y); ctx.lineTo(W, y);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = theme.bgColor;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Center Card Frame
    const cardX = 64;
    const cardY = 64;
    const cardW = W - 128;
    const cardH = H - 128;
    const cardRadius = 48;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = theme.cardBg;
    drawRoundRectFallback(ctx, cardX, cardY, cardW, cardH, cardRadius);
    ctx.fill();
    ctx.restore();

    if (theme.cardBorder) {
      ctx.strokeStyle = theme.cardBorder;
      ctx.lineWidth = 4;
      drawRoundRectFallback(ctx, cardX, cardY, cardW, cardH, cardRadius);
      ctx.stroke();
    }

    // Yellow post-it tape decoration
    if (data.theme === 'yellow-postit') {
      ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.4)';
      ctx.lineWidth = 2;
      drawRoundRectFallback(ctx, W / 2 - 90, 44, 180, 48, 8);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Category Header Badge
    const tagText = (data.tag || 'ข้อใดเขียนผิด').trim();
    ctx.font = 'bold 36px ' + fontMain;
    const tagMetrics = ctx.measureText(tagText);
    const tagPadX = 36;
    const tagW = Math.max(260, tagMetrics.width + tagPadX * 2);
    const tagH = 68;
    const tagX = (W - tagW) / 2;
    const tagY = 120;

    ctx.fillStyle = theme.headerBadgeBg;
    drawRoundRectFallback(ctx, tagX, tagY, tagW, tagH, 34);
    ctx.fill();

    ctx.fillStyle = theme.headerBadgeText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, W / 2, tagY + tagH / 2);

    // 4. Question Text
    const cleanQ = (data.questionText || '').trim();
    const maxQWidth = 840;
    let qFontSize = 52;
    let qLineHeight = 74;
    if (cleanQ.length > 140) {
      qFontSize = 38;
      qLineHeight = 56;
    } else if (cleanQ.length > 80) {
      qFontSize = 46;
      qLineHeight = 66;
    }

    ctx.font = `bold ${qFontSize}px ` + fontMain;
    ctx.fillStyle = theme.textColor;
    ctx.textBaseline = 'alphabetic';
    const startQY = 280;
    const afterQY = wrapCanvasTextSmart(ctx, cleanQ, W / 2, startQY, maxQWidth, qLineHeight, 'center');

    // 5. Choices
    const mode = data.mode || 2;
    const choices = mode === 2 ? [
      { label: 'ก', text: data.choiceA || '' },
      { label: 'ข', text: data.choiceB || '' }
    ] : [
      { label: 'ก', text: data.choiceA || '' },
      { label: 'ข', text: data.choiceB || '' },
      { label: 'ค', text: data.choiceC || '' },
      { label: 'ง', text: data.choiceD || '' }
    ];

    const choiceW = 840;
    const choiceX = (W - choiceW) / 2;
    const choiceH = mode === 2 ? 144 : 108;
    const choiceGap = mode === 2 ? 28 : 20;

    let startChoiceY = Math.max(afterQY + 44, mode === 2 ? 660 : 560);
    if (startChoiceY + (choiceH + choiceGap) * choices.length > 1180) {
      startChoiceY = 1180 - (choiceH + choiceGap) * choices.length;
    }

    choices.forEach((c, i) => {
      const curY = startChoiceY + i * (choiceH + choiceGap);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.05)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = theme.choiceBg || '#ffffff';
      drawRoundRectFallback(ctx, choiceX, curY, choiceW, choiceH, 24);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = theme.choiceBorder || '#e2e8f0';
      ctx.lineWidth = 3;
      drawRoundRectFallback(ctx, choiceX, curY, choiceW, choiceH, 24);
      ctx.stroke();

      const badgeW = mode === 2 ? 64 : 52;
      const badgeX = choiceX + 24;
      const badgeY = curY + (choiceH - badgeW) / 2;
      ctx.fillStyle = theme.choiceBadgeBg;
      drawRoundRectFallback(ctx, badgeX, badgeY, badgeW, badgeW, mode === 2 ? 20 : 16);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${mode === 2 ? 36 : 28}px ` + fontMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.label, badgeX + badgeW / 2, badgeY + badgeW / 2);

      ctx.fillStyle = theme.textColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      let cFontSize = mode === 2 ? 46 : 36;
      if (c.text.length > 40) cFontSize = mode === 2 ? 34 : 26;
      else if (c.text.length > 25) cFontSize = mode === 2 ? 40 : 30;

      ctx.font = `bold ${cFontSize}px ` + fontMain;
      const textX = badgeX + badgeW + 28;
      const textY = curY + choiceH / 2;

      let dispChoice = c.text;
      const maxTextW = choiceW - (textX - choiceX) - 30;
      while (ctx.measureText(dispChoice).width > maxTextW && dispChoice.length > 0) {
        dispChoice = dispChoice.slice(0, -1);
      }
      if (dispChoice.length < c.text.length) dispChoice += '...';
      ctx.fillText(dispChoice, textX, textY);
    });

    // 6. Watermark Footer
    const footerY = H - 110;
    ctx.fillStyle = theme.textColor;
    ctx.globalAlpha = 0.55;
    ctx.font = 'bold 24px ' + fontMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('QuizSilo • คลังข้อสอบอัจฉริยะ (ฝึกทำข้อสอบฟรีที่ quizsilo-web.vercel.app)', W / 2, footerY);
    ctx.globalAlpha = 1.0;
  }

  // Global Window Expose
  window.changeUserRole = changeUserRole;
  window.toggleAdminNavCard = toggleAdminNavCard;
  window.switchAdminTab = switchAdminTab;
  window.loadAdminAuditLogs = loadAdminAuditLogs;
  window.renderAdminAuditLogs = renderAdminAuditLogs;
  window.confirmDeleteMyBatch = confirmDeleteMyBatch;
  window.confirmResetStats = confirmResetStats;
  window.toggleBatchFeatured = toggleBatchFeatured;
  window.toggleBatchVisibility = toggleBatchVisibility;
  window.openRatingModalAndExit = openRatingModalAndExit;
  window.adminAddUserQuota = adminAddUserQuota;
  window.adminResetUserQuota = adminResetUserQuota;
  window.updateUserTierAndQuotaUI = updateUserTierAndQuotaUI;
  window.openFlagQuestionModal = openFlagQuestionModal;
  window.loadAdminFlags = loadAdminFlags;
  window.renderAdminFlagsTable = renderAdminFlagsTable;
  window.goToEditFlaggedQuestion = goToEditFlaggedQuestion;
  window.resolveAdminFlag = resolveAdminFlag;
  window.adminUnhideBatch = adminUnhideBatch;
  window.toggleBatchFlagsAccordion = toggleBatchFlagsAccordion;
  window.loadGlobalAnnouncement = loadGlobalAnnouncement;
  window.renderGlobalAnnouncement = renderGlobalAnnouncement;
  window.openAnnouncementImageModal = openAnnouncementImageModal;
  window.handleAnnouncementAction = handleAnnouncementAction;
  window.selectAdminAnnPreset = selectAdminAnnPreset;
  window.loadAdminAnnouncementForm = loadAdminAnnouncementForm;
  window.updateAdminAnnouncementLivePreview = updateAdminAnnouncementLivePreview;
  window.saveAdminAnnouncement = saveAdminAnnouncement;
  window.toggleUploadGuide = toggleUploadGuide;
  window.loadFooterConfig = loadFooterConfig;
  window.renderFooter = renderFooter;
  window.loadAdminFooterForm = loadAdminFooterForm;
  window.updateAdminFooterLivePreview = updateAdminFooterLivePreview;
  window.saveAdminFooterConfig = saveAdminFooterConfig;
  window.openAboutUsModal = openAboutUsModal;
  window.copyBatchDeepLink = copyBatchDeepLink;
  window.handleGuestSaveAttemptAndRegister = handleGuestSaveAttemptAndRegister;
  window.exitExamWithoutSave = exitExamWithoutSave;
  window.togglePromoQueueFromExam = togglePromoQueueFromExam;
  window.togglePromoQueueFromReview = togglePromoQueueFromReview;
  window.renderAdminPromoTab = renderAdminPromoTab;
  window.filterAdminPromoQueue = filterAdminPromoQueue;
  window.deleteFromPromoQueue = deleteFromPromoQueue;
  window.openAdminPromoStudio = openAdminPromoStudio;
  window.closeAdminPromoStudio = closeAdminPromoStudio;
  window.handleAdminStudioThemeChange = handleAdminStudioThemeChange;
  window.setAdminStudioChoiceMode = setAdminStudioChoiceMode;
  window.setAdminStudioAnswer = setAdminStudioAnswer;
  window.renderAdminStudioCanvas = renderAdminStudioCanvas;
  window.updateAdminStudioAutoCaptions = updateAdminStudioAutoCaptions;
  window.regenerateAdminStudioCaptions = regenerateAdminStudioCaptions;
  window.getThaiChoiceLetter = getThaiChoiceLetter;
  window.downloadAdminStudioPng = downloadAdminStudioPng;
  window.copyAdminStudioCaption = copyAdminStudioCaption;
  window.copyAdminStudioComment = copyAdminStudioComment;
  window.toggleCurrentStudioPromotedStatus = toggleCurrentStudioPromotedStatus;
  window.saveAdminStudioEditsToQueue = saveAdminStudioEditsToQueue;
  window.syncPromoQueueFromSupabase = syncPromoQueueFromSupabase;
  window.saveMakeWebhookUrl = saveMakeWebhookUrl;
  window.publishPromoItemNow = publishPromoItemNow;
  window.getQuestionPromoStatus = getQuestionPromoStatus;
  window.setLibraryViewMode = setLibraryViewMode;
  window.refreshCurrentLibraryView = refreshCurrentLibraryView;
  window.loadPublicPoolView = loadPublicPoolView;
  window.togglePublicPoolSubList = togglePublicPoolSubList;
  window.openPublicFolder = openPublicFolder;
  window.closePublicFolder = closePublicFolder;
  window.toggleLibBatchSelect = toggleLibBatchSelect;
  window.toggleLibSelectAll = toggleLibSelectAll;
  window.clearLibSelection = clearLibSelection;
  window.createPublicFolderModal = createPublicFolderModal;
  window.renamePublicFolderModal = renamePublicFolderModal;
  window.deletePublicFolderModal = deletePublicFolderModal;
  window.openMoveFolderModal = openMoveFolderModal;
  window.bulkMoveLibBatches = bulkMoveLibBatches;
  window.bulkVerifyLibBatches = bulkVerifyLibBatches;
  window.bulkDeleteLibBatches = bulkDeleteLibBatches;
  window.setMyLibraryViewMode = setMyLibraryViewMode;
  window.openMyFolder = openMyFolder;
  window.closeMyFolder = closeMyFolder;
  window.toggleMyBatchSelect = toggleMyBatchSelect;
  window.toggleMySelectAll = toggleMySelectAll;
  window.clearMySelection = clearMySelection;
  window.createMyFolderModal = createMyFolderModal;
  window.renameMyFolderModal = renameMyFolderModal;
  window.deleteMyFolderModal = deleteMyFolderModal;
  window.bulkMoveMyBatches = bulkMoveMyBatches;
  window.bulkDeleteMyBatches = bulkDeleteMyBatches;
  window.toggleAttemptSelect = toggleAttemptSelect;
  window.toggleAttemptsSelectAll = toggleAttemptsSelectAll;
  window.clearAttemptSelection = clearAttemptSelection;
  window.bulkDeleteDashboardAttempts = bulkDeleteDashboardAttempts;
  window.setAdminUploadChartDays = setAdminUploadChartDays;
  window.setAdminUploadChartMode = setAdminUploadChartMode;
  window.setAdminUploadChartStack = setAdminUploadChartStack;
  window.toggleAdminUploadCat = toggleAdminUploadCat;
  window.showAdminUploadTooltip = showAdminUploadTooltip;
  window.hideAdminUploadTooltip = hideAdminUploadTooltip;
  window.openMasteryRadarFullscreen = openMasteryRadarFullscreen;
  window.setUserPracticeChartDays = setUserPracticeChartDays;
  window.setUserPracticeChartMode = setUserPracticeChartMode;
  window.setUserPracticeChartStack = setUserPracticeChartStack;
  window.toggleUserPracticeCat = toggleUserPracticeCat;
  window.showUserPracticeTooltip = showUserPracticeTooltip;
  window.hideUserPracticeTooltip = hideUserPracticeTooltip;
  window.openExamQuickEditDrawer = openExamQuickEditDrawer;
  window.closeExamQuickEditDrawer = closeExamQuickEditDrawer;
  window.handleQuickEditCatChange = handleQuickEditCatChange;
  window.predictQuickEditSubCatNow = predictQuickEditSubCatNow;
  window.stageCurrentExamQuickEdit = stageCurrentExamQuickEdit;
  window.confirmAndFlushQuickEdits = confirmAndFlushQuickEdits;
  window.toggleExamMoreMenu = toggleExamMoreMenu;
  window.closeExamMoreMenu = closeExamMoreMenu;

  // ==========================================
  // Admin Billing & Subscriptions Dashboard (Phase 4)
  // ==========================================
  let _adminBillingCache = null;

  async function _callAdminBillingApi(op, method = 'GET', body = null, queryExtra = '') {
    let token = '';
    if (typeof getSupabaseAccessToken === 'function') {
      token = await getSupabaseAccessToken();
    } else if (typeof sbClient !== 'undefined' && sbClient?.auth?.getSession) {
      const { data } = await sbClient.auth.getSession();
      token = data?.session?.access_token || '';
    }
    if (!token) throw new Error('กรุณาล็อกอินใหม่เพื่อใช้งานสิทธิ์ผู้ดูแลระบบ');

    const opts = {
      method,
      headers: { Authorization: 'Bearer ' + token }
    };
    if (method !== 'GET' && body !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const url = `/api/admin?op=${encodeURIComponent(op)}${queryExtra ? '&' + queryExtra : ''}`;
    const resp = await fetch(url, opts);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data?.success === false) {
      throw new Error(data?.error || `Admin Billing HTTP ${resp.status}`);
    }
    return data;
  }

  async function loadAdminBillingOverview(force = false) {
    const icon = document.getElementById('admin-billing-refresh-icon');
    if (force && icon) icon.classList.add('animate-spin');

    try {
      const data = await _callAdminBillingApi('billing_overview', 'GET');
      _adminBillingCache = data;

      const toggleEl = document.getElementById('admin-billing-auto-approve-toggle');
      if (toggleEl) toggleEl.checked = Boolean(data.autoApprove);

      const kpi = data.kpi || {};
      const fmtBaht = (n) => `฿${Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

      const revTotalEl = document.getElementById('admin-bill-rev-total');
      const paidCountEl = document.getElementById('admin-bill-paid-count');
      const revMonthEl = document.getElementById('admin-bill-rev-month');
      const revTodayEl = document.getElementById('admin-bill-rev-today');
      const activePaidEl = document.getElementById('admin-bill-active-paid');
      const planPillsEl = document.getElementById('admin-bill-plan-pills');
      const pendingCountEl = document.getElementById('admin-bill-pending-count');
      const pendingBadge = document.getElementById('admin-billing-pending-badge');

      if (revTotalEl) revTotalEl.textContent = fmtBaht(kpi.revenueTotal);
      if (paidCountEl) paidCountEl.textContent = `${Number(kpi.paidOrdersCount || 0)} บิลที่ชำระแล้ว`;
      if (revMonthEl) revMonthEl.textContent = fmtBaht(kpi.revenueThisMonth);
      if (revTodayEl) revTodayEl.textContent = `วันนี้: ${fmtBaht(kpi.revenueToday)}`;
      if (activePaidEl) activePaidEl.textContent = `${Number(kpi.activePaidUsersCount || 0)} คน`;
      if (pendingCountEl) pendingCountEl.textContent = `${Number(kpi.pendingReviewCount || 0)} รายการ`;

      if (pendingBadge) {
        if (Number(kpi.pendingReviewCount || 0) > 0) {
          pendingBadge.textContent = String(kpi.pendingReviewCount);
          pendingBadge.classList.remove('hidden');
        } else {
          pendingBadge.classList.add('hidden');
        }
      }

      const pb = data.planBreakdown || {};
      if (planPillsEl) {
        const pillSpecs = [
          ['1m', '1ด.'], ['3m', '3ด.'], ['6m', '6ด.'], ['duo_6m', '2คน'], ['squad5_6m', '5คน']
        ];
        planPillsEl.innerHTML = pillSpecs
          .map(([k, lbl]) => `<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200">${lbl}: ${Number(pb[k] || 0)}</span>`)
          .join('');
      }

      renderAdminBillingOrders();
      renderAdminBillingSubs();
      renderAdminBillingTeams();
    } catch (err) {
      const tbody = document.getElementById('admin-bill-orders-tbody');
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-rose-600 font-bold">${escapeHtml(err?.message || 'โหลดข้อมูลไม่สำเร็จ')}</td></tr>`;
      }
    } finally {
      if (icon) icon.classList.remove('animate-spin');
      if (window.lucide) lucide.createIcons();
    }
  }

  function renderAdminBillingOrders() {
    const tbody = document.getElementById('admin-bill-orders-tbody');
    if (!tbody || !_adminBillingCache) return;

    const search = (document.getElementById('admin-bill-order-search')?.value || '').trim().toLowerCase();
    const filter = document.getElementById('admin-bill-order-filter')?.value || 'all';
    const orders = (_adminBillingCache.orders || []).filter(o => {
      if (filter !== 'all' && o.status !== filter) return false;
      if (search) {
        const hay = `${o.order_no || ''} ${o.userEmail || ''} ${o.userName || ''} ${o.payer_name || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="py-10 text-center text-slate-400">ไม่พบรายการโอนเงินตามเงื่อนไขที่เลือก</td></tr>';
      return;
    }

    tbody.innerHTML = orders.map(o => {
      const dt = o.paid_at || o.created_at;
      const dtStr = dt ? new Date(dt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-';
      const stMap = {
        paid: '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold">ชำระแล้ว</span>',
        pending_review: '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold">รอตรวจสลิป</span>',
        pending: '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">รอโอน</span>',
        rejected: '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">ไม่ผ่าน</span>',
        revoked: '<span class="px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 font-extrabold">ระงับสิทธิ์แล้ว</span>'
      };
      const chk = o.slip_ai_result?._checks;
      const aiNote = chk
        ? `ยอด:${chk.amountOk ? '✓' : '✗'} รับ:${chk.receiverOk ? '✓' : '✗'} โอน:${chk.senderOk ? '✓' : '?'}`
        : (o.verified_by ? `โดย ${o.verified_by}` : '');

      const slipBtn = o.slip_image_path
        ? `<button type="button" onclick="viewAdminSlipImage('${escapeHtml(o.slip_image_path)}', '${escapeHtml(o.order_no)}')" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer">ดูสลิป</button>`
        : '';
      const approveBtn = o.status !== 'paid'
        ? `<button type="button" onclick="adminApproveOrder('${escapeHtml(o.id)}', '${escapeHtml(o.order_no)}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer">อนุมัติ</button>`
        : '';
      const rejectBtn = (o.status === 'pending_review' || o.status === 'pending')
        ? `<button type="button" onclick="adminRejectOrder('${escapeHtml(o.id)}', '${escapeHtml(o.order_no)}')" class="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold cursor-pointer">ปฏิเสธ</button>`
        : '';
      const revokeBtn = o.status === 'paid'
        ? `<button type="button" onclick="adminRevokeOrder('${escapeHtml(o.id)}', '${escapeHtml(o.order_no)}')" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer">ระงับสิทธิ์</button>`
        : '';
      const deleteBtn = `<button type="button" onclick="adminDeleteOrder('${escapeHtml(o.id)}', '${escapeHtml(o.order_no)}', '${escapeHtml(o.status)}', ${Number(o.amount_thb || 0)})" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 font-bold cursor-pointer" title="ลบรายการนี้ออกจากระบบถาวร">ลบ</button>`;

      return `
        <tr class="hover:bg-slate-50/70">
          <td class="py-3 px-4">
            <div class="font-mono font-bold text-slate-900">${escapeHtml(o.order_no)}</div>
            <div class="text-[10px] text-slate-400">${escapeHtml(dtStr)}</div>
          </td>
          <td class="py-3 px-3">
            <div class="font-bold text-slate-900">${escapeHtml(o.userName)}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(o.userEmail)}</div>
            ${o.payer_name ? `<div class="text-[10px] text-indigo-700 font-semibold">ชื่อผู้โอน: ${escapeHtml(o.payer_name)}</div>` : ''}
          </td>
          <td class="py-3 px-3 font-bold text-slate-800">${escapeHtml(o.plan_code)}</td>
          <td class="py-3 px-3 text-right font-black text-slate-900">฿${Number(o.amount_thb || 0).toFixed(2)}</td>
          <td class="py-3 px-3 space-y-1">
            <div>${stMap[o.status] || escapeHtml(o.status)}</div>
            ${aiNote ? `<div class="text-[10px] text-slate-500 font-mono">${escapeHtml(aiNote)}</div>` : ''}
            ${o.reject_reason ? `<div class="text-[10px] text-rose-600">${escapeHtml(o.reject_reason)}</div>` : ''}
          </td>
          <td class="py-3 px-4 text-right">
            <div class="inline-flex items-center gap-1.5 flex-wrap justify-end">${slipBtn}${approveBtn}${rejectBtn}${revokeBtn}${deleteBtn}</div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderAdminBillingSubs() {
    const tbody = document.getElementById('admin-bill-subs-tbody');
    if (!tbody || !_adminBillingCache) return;

    const filter = document.getElementById('admin-bill-sub-filter')?.value || 'all';
    const subs = (_adminBillingCache.subscriptions || []).filter(s => {
      if (filter === 'active') return s.isPaidActive;
      if (filter === 'expired') return !s.isPaidActive;
      return true;
    });

    if (subs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-10 text-center text-slate-400">ยังไม่มีข้อมูลสมาชิกแบบแพ็กเกจ</td></tr>';
      return;
    }

    tbody.innerHTML = subs.map(s => {
      const expStr = s.expires_at ? new Date(s.expires_at).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }) : '-';
      const stBadge = s.isPaidActive
        ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold">Active (${s.daysLeft} วัน)</span>`
        : `<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">${s.status === 'revoked' ? 'ถูกระงับ' : 'หมดอายุ'}</span>`;
      return `
        <tr class="hover:bg-slate-50/70">
          <td class="py-3 px-4">
            <div class="font-bold text-slate-900">${escapeHtml(s.userName)}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(s.userEmail)}</div>
          </td>
          <td class="py-3 px-3 font-extrabold text-brand-700">${escapeHtml(s.plan_code)}</td>
          <td class="py-3 px-3">${stBadge}</td>
          <td class="py-3 px-3 text-slate-700 font-semibold">${escapeHtml(expStr)}</td>
          <td class="py-3 px-3 text-right font-bold text-slate-700">${Number(s.max_pdf_files || 0)} ไฟล์ (${Number(s.max_pdf_questions || 0)} ข้อ)</td>
        </tr>
      `;
    }).join('');
  }

  function renderAdminBillingTeams() {
    const tbody = document.getElementById('admin-bill-teams-tbody');
    if (!tbody || !_adminBillingCache) return;

    const teams = _adminBillingCache.teamCodes || [];
    if (teams.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-10 text-center text-slate-400">ยังไม่มีโค้ดทีมหรือโค้ดแจกสิทธิ์</td></tr>';
      return;
    }

    tbody.innerHTML = teams.map(tc => {
      const expStr = tc.team_expires_at ? new Date(tc.team_expires_at).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }) : '-';
      const membersText = (tc.memberEmails || []).length > 0 ? tc.memberEmails.join(', ') : 'ยังไม่มีเพื่อนกรอกเข้าร่วม';
      return `
        <tr class="hover:bg-slate-50/70">
          <td class="py-3 px-4">
            <span class="font-mono font-black text-indigo-800 select-all">${escapeHtml(tc.code)}</span>
            <div class="text-[10px] text-slate-400">${escapeHtml(tc.plan_code)} • ${escapeHtml(tc.status)}</div>
          </td>
          <td class="py-3 px-3">
            <div class="font-bold text-slate-900">${escapeHtml(tc.ownerName)}</div>
            <div class="text-[11px] text-slate-500">${escapeHtml(tc.ownerEmail)}</div>
          </td>
          <td class="py-3 px-3 font-black text-slate-900">${Number(tc.used_seats || 0)} / ${Number(tc.max_seats || 0)}</td>
          <td class="py-3 px-3 text-[11px] text-slate-600 max-w-xs break-words">${escapeHtml(membersText)}</td>
          <td class="py-3 px-3 text-slate-700 font-semibold">${escapeHtml(expStr)}</td>
        </tr>
      `;
    }).join('');
  }

  async function viewAdminSlipImage(slipPath, orderNo) {
    Swal.fire({ title: 'กำลังโหลดรูปสลิป...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const data = await _callAdminBillingApi('slip_signed_url', 'GET', null, `path=${encodeURIComponent(slipPath)}`);
      if (!data?.signedUrl) throw new Error('ไม่พบไฟล์รูปสลิป');
      Swal.fire({
        title: `สลิปของบิล ${orderNo}`,
        imageUrl: data.signedUrl,
        imageAlt: `Slip ${orderNo}`,
        confirmButtonText: 'ปิดหน้าต่าง',
        confirmButtonColor: '#0f172a'
      });
    } catch (err) {
      Swal.fire('เปิดรูปสลิปไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  async function adminApproveOrder(orderId, orderNo) {
    const confirm = await Swal.fire({
      title: `อนุมัติบิล ${orderNo}?`,
      text: 'ระบบจะเปิดสิทธิ์แพ็กเกจ (และสร้างโค้ดทีมอัตโนมัติถ้าเป็นแพ็กทีม)',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'อนุมัติทันที',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669'
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await _callAdminBillingApi('approve_order', 'POST', { orderId });
      showToast('success', res.teamCode ? `อนุมัติแล้ว! โค้ดทีม: ${res.teamCode}` : `อนุมัติบิล ${orderNo} เรียบร้อย`);
      loadAdminBillingOverview(true);
    } catch (err) {
      Swal.fire('อนุมัติไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  async function adminRejectOrder(orderId, orderNo) {
    const res = await Swal.fire({
      title: `ปฏิเสธบิล ${orderNo}?`,
      input: 'text',
      inputLabel: 'เหตุผล (แสดงให้ผู้ใช้เห็น)',
      inputValue: 'สลิปไม่ถูกต้องหรือยอดโอนไม่ตรง',
      showCancelButton: true,
      confirmButtonText: 'ยืนยันปฏิเสธ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#e11d48'
    });
    if (!res.isConfirmed) return;

    try {
      await _callAdminBillingApi('reject_order', 'POST', { orderId, reason: res.value });
      showToast('info', `ปฏิเสธบิล ${orderNo} แล้ว`);
      loadAdminBillingOverview(true);
    } catch (err) {
      Swal.fire('ดำเนินการไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  async function adminRevokeOrder(orderId, orderNo) {
    const res = await Swal.fire({
      title: `ระงับสิทธิ์ของบิล ${orderNo}?`,
      text: 'สิทธิ์ Pro ของเจ้าของบิล (และเพื่อนในทีมทั้งหมดของบิลนี้) จะถูกยกเลิกทันที',
      input: 'text',
      inputLabel: 'เหตุผลในการระงับ',
      inputValue: 'ตรวจพบสลิปไม่ถูกต้องจากการตรวจสอบย้อนหลัง',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ยืนยันระงับสิทธิ์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#e11d48'
    });
    if (!res.isConfirmed) return;

    try {
      await _callAdminBillingApi('revoke_order', 'POST', { orderId, reason: res.value });
      showToast('warning', `ระงับสิทธิ์บิล ${orderNo} เรียบร้อยแล้ว`);
      loadAdminBillingOverview(true);
    } catch (err) {
      Swal.fire('ระงับสิทธิ์ไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  async function adminDeleteOrder(orderId, orderNo, status, amountThb) {
    const isPaid = status === 'paid';
    const res = await Swal.fire({
      title: `ลบรายการชำระเงิน ${orderNo}?`,
      icon: 'warning',
      html: `
        <div class="text-left space-y-2.5 text-xs text-slate-600">
          <p>ยอดเงิน <b class="text-slate-900">฿${Number(amountThb || 0).toFixed(2)}</b> จะถูกลบออกจากฐานข้อมูลถาวร และระบบจะคำนวณ <b>ยอดรายได้รวม, ยอดเดือนนี้ และจำนวนผู้สมัครแพ็กเกจ</b> ใหม่ทันที</p>
          ${isPaid ? `
            <label class="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 cursor-pointer select-none">
              <input id="swal-del-order-revert-sub" type="checkbox" checked class="mt-0.5 w-4 h-4 accent-rose-600 cursor-pointer">
              <span><b>ยกเลิกสิทธิ์แพ็กเกจของบิลนี้ด้วย</b> (ถ้าผู้ใช้ไม่มีบิลอื่นที่จ่ายแล้ว จะกลับเป็น Free และหักออกจากจำนวนสมาชิก PRO)</span>
            </label>
          ` : ''}
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'ยืนยันลบถาวร',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#e11d48',
      preConfirm: () => {
        const cb = document.getElementById('swal-del-order-revert-sub');
        return { revertSubscription: isPaid ? Boolean(cb && cb.checked) : false };
      }
    });
    if (!res.isConfirmed) return;

    try {
      await _callAdminBillingApi('delete_order', 'POST', {
        orderId,
        revertSubscription: Boolean(res.value?.revertSubscription)
      });
      showToast('success', `ลบบิล ${orderNo} และคำนวณยอดใหม่เรียบร้อยแล้ว`);
      loadAdminBillingOverview(true);
    } catch (err) {
      Swal.fire('ลบบิลไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  async function adminToggleAutoApprove(checkboxEl) {
    const enabled = Boolean(checkboxEl?.checked);
    try {
      await _callAdminBillingApi('toggle_auto_approve', 'POST', { enabled });
      showToast('success', enabled ? 'เปิด Auto-Approve สลิปอัตโนมัติแล้ว' : 'ปิด Auto-Approve แล้ว (เข้าคิวแอดมินตรวจทั้งหมด)');
    } catch (err) {
      if (checkboxEl) checkboxEl.checked = !enabled;
      Swal.fire('เปลี่ยนการตั้งค่าไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  async function openAdminGrantPackageModal() {
    const res = await Swal.fire({
      title: 'ให้สิทธิ์แพ็กเกจ / สร้างโค้ดแจกฟรี',
      html: `
        <div class="text-left text-xs space-y-3 pt-1">
          <div>
            <label class="block font-bold text-slate-700 mb-1">รูปแบบ</label>
            <select id="admin-grant-mode" onchange="document.getElementById('admin-grant-email-wrap').classList.toggle('hidden', this.value === 'gift'); document.getElementById('admin-grant-seats-wrap').classList.toggle('hidden', this.value !== 'gift');" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-800">
              <option value="direct">เพิ่มสิทธิ์เข้าอีเมลผู้ใช้โดยตรง</option>
              <option value="gift">สร้างโค้ดแจกฟรี (GIFT-XXXXXX)</option>
            </select>
          </div>
          <div id="admin-grant-email-wrap">
            <label class="block font-bold text-slate-700 mb-1">อีเมล Google ของผู้ใช้</label>
            <input id="admin-grant-email" type="email" placeholder="example@gmail.com" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold text-slate-800">
          </div>
          <div id="admin-grant-seats-wrap" class="hidden">
            <label class="block font-bold text-slate-700 mb-1">จำนวนที่นั่งของโค้ดแจก</label>
            <input id="admin-grant-seats" type="number" min="1" max="50" value="1" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-800">
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block font-bold text-slate-700 mb-1">ระดับแพ็กเกจ</label>
              <select id="admin-grant-plan" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-800">
                <optgroup label="── สมาชิกทั่วไป (PRO) ──">
                  <option value="6m">PRO 6 เดือน (PDF 40 ไฟล์)</option>
                  <option value="3m">PRO 3 เดือน (PDF 15 ไฟล์)</option>
                  <option value="1m">PRO 1 เดือน (PDF 5 ไฟล์)</option>
                </optgroup>
                <optgroup label="── 📚 Tutor Basic (เด็กใช้ Free) ──">
                  <option value="tutor_basic_s">Tutor Basic ห้องเล็ก ≤30 คน (฿790)</option>
                  <option value="tutor_basic_m">Tutor Basic ห้องกลาง ≤80 คน (฿1,490)</option>
                  <option value="tutor_basic_l">Tutor Basic ห้องใหญ่ ≤200 คน (฿2,490)</option>
                </optgroup>
                <optgroup label="── 🏫 Tutor Premium (เด็กได้ PRO) ──">
                  <option value="tutor_pro_s">Tutor Premium ห้องเล็ก ≤30 คน (฿3,990)</option>
                  <option value="tutor_pro_m">Tutor Premium ห้องกลาง ≤80 คน (฿8,990)</option>
                  <option value="tutor_pro_l">Tutor Premium ห้องใหญ่ ≤200 คน (฿17,900)</option>
                </optgroup>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">จำนวนวัน</label>
              <input id="admin-grant-days" type="number" min="1" max="730" value="180" class="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-800">
            </div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'ยืนยันดำเนินการ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      preConfirm: () => {
        const mode = document.getElementById('admin-grant-mode')?.value || 'direct';
        const email = document.getElementById('admin-grant-email')?.value.trim() || '';
        const seats = Number(document.getElementById('admin-grant-seats')?.value || 1);
        const planCode = document.getElementById('admin-grant-plan')?.value || '6m';
        const days = Number(document.getElementById('admin-grant-days')?.value || 180);
        if (mode === 'direct' && !email) {
          Swal.showValidationMessage('กรุณากรอกอีเมลผู้ใช้');
          return false;
        }
        return { createGiftCode: mode === 'gift', email, seats, planCode, days };
      }
    });
    if (!res.isConfirmed || !res.value) return;

    try {
      const out = await _callAdminBillingApi('grant_package', 'POST', res.value);
      loadAdminBillingOverview(true);
      if (out.mode === 'gift_code') {
        Swal.fire('สร้างโค้ดแจกสำเร็จ!', `โค้ด: ${out.code} (ใช้ได้ ${out.seats} ที่นั่ง • ${out.days} วัน)`, 'success');
      } else {
        Swal.fire('เพิ่มสิทธิ์เรียบร้อย!', `เปิดสิทธิ์ให้ ${out.email} (${out.days} วัน) แล้วครับ`, 'success');
      }
    } catch (err) {
      Swal.fire('ดำเนินการไม่สำเร็จ', err?.message || '', 'error');
    }
  }

  window.loadAdminBillingOverview = loadAdminBillingOverview;
  window.renderAdminBillingOrders = renderAdminBillingOrders;
  window.renderAdminBillingSubs = renderAdminBillingSubs;
  window.renderAdminBillingTeams = renderAdminBillingTeams;
  window.viewAdminSlipImage = viewAdminSlipImage;
  window.adminApproveOrder = adminApproveOrder;
  window.adminRejectOrder = adminRejectOrder;
  window.adminRevokeOrder = adminRevokeOrder;
  window.adminDeleteOrder = adminDeleteOrder;
  window.adminToggleAutoApprove = adminToggleAutoApprove;
  window.openAdminGrantPackageModal = openAdminGrantPackageModal;
  window.adminResetUserDailyQuota = adminResetUserDailyQuota;
  window.adminSetUserTier = adminSetUserTier;

  // ==========================================
  // PWA Install (Add to Home Screen)
  // ==========================================
  let deferredPwaPrompt = null;

  (function initPwaSupport() {
    if (typeof window === 'undefined') return;
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
    const btnInstall = document.getElementById('btn-pwa-install');

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    if (isStandalone) {
      if (btnInstall) {
        btnInstall.classList.add('hidden');
        btnInstall.classList.remove('inline-flex');
      }
      return;
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPwaPrompt = e;
      const btn = document.getElementById('btn-pwa-install');
      if (btn) {
        btn.classList.remove('hidden');
        btn.classList.add('inline-flex');
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredPwaPrompt = null;
      const btn = document.getElementById('btn-pwa-install');
      if (btn) {
        btn.classList.add('hidden');
        btn.classList.remove('inline-flex');
      }
      showToast('success', '🎉 ติดตั้งแอป QuizSilo ลงหน้าจอโฮมเรียบร้อยแล้ว!');
    });
  })();

  async function triggerPwaInstall() {
    if (deferredPwaPrompt) {
      try {
        await deferredPwaPrompt.prompt();
        const { outcome } = await deferredPwaPrompt.userChoice;
        deferredPwaPrompt = null;
        if (outcome === 'accepted') {
          const btn = document.getElementById('btn-pwa-install');
          if (btn) {
            btn.classList.add('hidden');
            btn.classList.remove('inline-flex');
          }
        }
        return;
      } catch (err) {
        console.warn('PWA native prompt fallback:', err);
        deferredPwaPrompt = null;
      }
    }

    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
    if (isIos) {
      Swal.fire({
        title: '📲 ติดตั้ง QuizSilo บน iPhone / iPad',
        html: `
          <div class="text-left text-xs sm:text-sm text-slate-600 space-y-2.5 leading-relaxed">
            <p>1. แตะปุ่ม <b>แชร์ (Share ⬆️)</b> ที่แถบเมนูด้านล่างของ Safari</p>
            <p>2. เลื่อนลงแล้วเลือก <b>"เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)</b></p>
            <p>3. กด <b>เพิ่ม (Add)</b> มุมขวาบน ก็จะได้ไอคอนแอป QuizSilo เต็มจอเลยครับ!</p>
          </div>
        `,
        confirmButtonText: 'เข้าใจแล้ว',
        confirmButtonColor: '#4f46e5'
      });
    } else {
      Swal.fire({
        title: '📲 ติดตั้ง QuizSilo เป็นแอป',
        html: '<p class="text-xs sm:text-sm text-slate-600">กดเมนู <b>⋮</b> (มุมขวาบนของเบราว์เซอร์) แล้วเลือก <b>"ติดตั้งแอป"</b> หรือ <b>"เพิ่มลงในหน้าจอหลัก (Add to Home screen)"</b> ได้เลยครับ</p>',
        confirmButtonText: 'รับทราบ',
        confirmButtonColor: '#4f46e5'
      });
    }
  }

  function setExamGridMobileOpen(isOpen) {
    const drawer = document.getElementById('exam-grid-drawer');
    const footer = document.getElementById('exam-sidebar-footer');
    const label = document.getElementById('btn-toggle-exam-grid-label');
    const chevron = document.getElementById('btn-toggle-exam-grid-chevron');
    if (drawer) drawer.classList.toggle('hidden', !isOpen);
    if (footer && !isExamSubmitted) footer.classList.toggle('hidden', !isOpen);
    if (label) label.textContent = isOpen ? 'ซ่อน' : 'ผัง';
    if (chevron) chevron.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
  }

  function toggleExamGridMobile() {
    const drawer = document.getElementById('exam-grid-drawer');
    if (!drawer) return;
    const willOpen = drawer.classList.contains('hidden');
    setExamGridMobileOpen(willOpen);
  }

  function toggleLibAnalyticsMobile() {
    const wrap = document.getElementById('lib-analytics-chart-wrap');
    const txt = document.getElementById('lib-analytics-toggle-text');
    const icon = document.getElementById('lib-analytics-toggle-icon');
    if (!wrap) return;
    const isHidden = wrap.classList.toggle('hidden');
    if (txt) txt.textContent = isHidden ? 'ดูกราฟ' : 'ซ่อนกราฟ';
    if (icon) icon.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
  }

  function syncReviewQuestionImagePreview(idx, textVal) {
    const parsed = parseQuestionRichContent(textVal);
    const hasImg = parsed.imageUrls.length > 0;
    const needsImg = String(textVal || '').includes('[🖼️') && !hasImg;
    const prevBox = document.getElementById(`review-q-img-preview-${idx}`);
    const remBtn = document.getElementById(`btn-remove-review-img-${idx}`);
    const applyBtn = document.getElementById(`btn-apply-review-img-${idx}`);
    const cardNeedBadge = document.getElementById(`review-q-need-img-badge-${idx}`);
    const gridNeedBadge = document.getElementById(`review-grid-img-badge-${idx}`);
    if (prevBox) {
      if (hasImg) {
        prevBox.innerHTML = parsed.imageUrls.map(u => `<img src="${escapeHtml(u)}" class="h-20 w-auto rounded-lg border border-slate-200 object-contain bg-white p-0.5 cursor-zoom-in" onclick="previewQuestionImage('${escapeHtml(u)}')">`).join('');
        prevBox.classList.remove('hidden');
      } else {
        prevBox.innerHTML = '';
        prevBox.classList.add('hidden');
      }
    }
    if (remBtn) remBtn.classList.toggle('hidden', !hasImg);
    if (applyBtn) applyBtn.classList.toggle('hidden', !hasImg);
    if (cardNeedBadge) cardNeedBadge.classList.toggle('hidden', !needsImg);
    if (gridNeedBadge) gridNeedBadge.classList.toggle('hidden', !needsImg);
  }

  function getReviewQuestionTextAt(idx) {
    const wrap = document.querySelector(`[data-review-q-wrap="${idx}"]`);
    const ta = wrap ? wrap.querySelector('.review-q-text') : null;
    if (ta) return ta.value;
    return (typeof currentQuestions !== 'undefined' && currentQuestions && currentQuestions[idx]) ? (currentQuestions[idx].text || '') : '';
  }

  function getReviewDispNo(idx) {
    const q = (typeof currentQuestions !== 'undefined' && currentQuestions) ? currentQuestions[idx] : null;
    return Number((q && (q.qNo || q.no)) || (idx + 1));
  }

  function detectContiguousNeedImageRange(anchorIdx) {
    const total = (typeof currentQuestions !== 'undefined' && Array.isArray(currentQuestions)) ? currentQuestions.length : 0;
    if (total === 0) return { indices: [anchorIdx], rangeStr: String(anchorIdx + 1) };

    const needsImgAt = (i) => {
      const txt = getReviewQuestionTextAt(i);
      return String(txt || '').includes('[🖼️') && parseQuestionRichContent(txt).imageUrls.length === 0;
    };

    let start = anchorIdx;
    let end = anchorIdx;
    while (start > 0 && needsImgAt(start - 1)) start--;
    while (end < total - 1 && needsImgAt(end + 1)) end++;

    const indices = [];
    for (let i = start; i <= end; i++) indices.push(i);
    const startNo = getReviewDispNo(start);
    const endNo = getReviewDispNo(end);
    const rangeStr = start === end ? String(startNo) : `${startNo}-${endNo}`;
    return { indices, rangeStr };
  }

  function parseQuestionRangeToIndices(rangeStr) {
    const total = (typeof currentQuestions !== 'undefined' && Array.isArray(currentQuestions)) ? currentQuestions.length : 0;
    const dispToIdx = new Map();
    for (let i = 0; i < total; i++) {
      dispToIdx.set(getReviewDispNo(i), i);
    }
    const result = new Set();
    String(rangeStr || '').split(/[,;\s]+/).forEach(part => {
      const p = part.trim();
      if (!p) return;
      const m = p.match(/^(\d+)\s*[-–ถึง]+\s*(\d+)$/);
      if (m) {
        const a = Math.min(parseInt(m[1], 10), parseInt(m[2], 10));
        const b = Math.max(parseInt(m[1], 10), parseInt(m[2], 10));
        for (let n = a; n <= b; n++) {
          if (dispToIdx.has(n)) result.add(dispToIdx.get(n));
        }
      } else if (/^\d+$/.test(p)) {
        const n = parseInt(p, 10);
        if (dispToIdx.has(n)) result.add(dispToIdx.get(n));
      }
    });
    return [...result].sort((a, b) => a - b);
  }

  function applyImageUrlToReviewIndices(url, indices) {
    if (!url || !Array.isArray(indices)) return 0;
    let applied = 0;
    indices.forEach(i => {
      const wrap = document.querySelector(`[data-review-q-wrap="${i}"]`);
      const ta = wrap ? wrap.querySelector('.review-q-text') : null;
      if (ta) {
        let val = ta.value.replace(/\[IMG:https?:\/\/[^\]\s]+\]\s*/g, '').replace(/\[🖼️[^\]]*\]\s*/g, '');
        ta.value = `[IMG:${url}]\n` + val;
        if (typeof currentQuestions !== 'undefined' && currentQuestions && currentQuestions[i]) {
          currentQuestions[i].text = ta.value;
        }
        syncReviewQuestionImagePreview(i, ta.value);
        applied++;
      }
    });
    return applied;
  }

  async function openApplyReviewImageModal(idx, isAutoPrompt = false) {
    const txt = getReviewQuestionTextAt(idx);
    const parsed = parseQuestionRichContent(txt);
    const url = parsed.imageUrls[0];
    if (!url || typeof Swal === 'undefined') return;

    const suggested = detectContiguousNeedImageRange(idx);
    const dispNo = getReviewDispNo(idx);
    const defaultVal = suggested.indices.length > 1 ? suggested.rangeStr : String(dispNo);

    const res = await Swal.fire({
      title: isAutoPrompt ? `แนบรูปข้อ ${dispNo} สำเร็จ!` : `ใช้รูปข้อ ${dispNo} กับข้ออื่น`,
      html: `
        <div class="text-left space-y-2.5 text-xs sm:text-sm">
          <div class="flex justify-center bg-slate-50 border border-slate-200 rounded-xl p-2">
            <img src="${escapeHtml(url)}" class="max-h-36 w-auto rounded-lg object-contain">
          </div>
          ${isAutoPrompt && suggested.indices.length > 1
            ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">💡 ระบบพบข้อที่ติดกัน (<b>ข้อ ${escapeHtml(suggested.rangeStr)}</b>) ต้องการรูปภาพประกอบเหมือนกัน กดยืนยันเพื่อนำรูปนี้ไปใช้ร่วมกันได้เลย</div>`
            : `<div class="text-xs text-slate-600">ระบุเลขข้อหรือช่วงข้อที่ต้องการใช้รูปนี้ร่วมกัน (เช่น <code class="px-1 py-0.5 bg-slate-100 rounded">16-20</code> หรือ <code class="px-1 py-0.5 bg-slate-100 rounded">16,18,19</code>)</div>`
          }
          <div>
            <label class="block text-xs font-bold text-slate-700 mb-1">ช่วงข้อที่จะใช้รูปนี้:</label>
            <input id="swal-img-range-input" type="text" value="${escapeHtml(defaultVal)}" class="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="เช่น 16-20">
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: `นำไปใช้กับข้อที่ระบุ`,
      cancelButtonText: isAutoPrompt ? 'ใช้เฉพาะข้อนี้' : 'ยกเลิก',
      confirmButtonColor: '#059669',
      preConfirm: () => {
        const v = document.getElementById('swal-img-range-input')?.value?.trim();
        const targetIndices = parseQuestionRangeToIndices(v);
        if (targetIndices.length === 0) {
          Swal.showValidationMessage('ไม่พบเลขข้อที่ตรงกับรูปแบบ กรุณาระบุเช่น 16-20');
          return false;
        }
        return targetIndices;
      }
    });

    if (res.isConfirmed && Array.isArray(res.value)) {
      const count = applyImageUrlToReviewIndices(url, res.value);
      showToast('success', `นำรูปไปใช้กับข้อสอบ ${count} ข้อเรียบร้อย (อย่าลืมกดบันทึก)`);
    }
  }

  async function uploadQuestionImageBlob(blobOrFile, idx, ext = 'jpg') {
    const client = window.sbClient;
    if (!client) throw new Error('Supabase client not ready (window.sbClient)');
    const bId = (typeof currentReviewBatch !== 'undefined' && currentReviewBatch?.batchId) || 'manual';
    const path = `question-crops/${bId}/q_${idx + 1}_${Date.now()}.${ext}`;
    const { error: upErr } = await client.storage
      .from('promo-images')
      .upload(path, blobOrFile, { contentType: blobOrFile.type || 'image/jpeg', upsert: true });
    if (upErr) throw upErr;
    const { data: pubData } = client.storage.from('promo-images').getPublicUrl(path);
    const url = pubData?.publicUrl;
    if (!url) throw new Error('ไม่ได้รับ URL รูปภาพ');

    const wrap = document.querySelector(`[data-review-q-wrap="${idx}"]`);
    const ta = wrap ? wrap.querySelector('.review-q-text') : null;
    if (ta) {
      let val = ta.value.replace(/\[IMG:https?:\/\/[^\]\s]+\]\s*/g, '').replace(/\[🖼️[^\]]*\]\s*/g, '');
      ta.value = `[IMG:${url}]\n` + val;
      if (typeof currentQuestions !== 'undefined' && currentQuestions && currentQuestions[idx]) {
        currentQuestions[idx].text = ta.value;
      }
      syncReviewQuestionImagePreview(idx, ta.value);
      const contiguous = detectContiguousNeedImageRange(idx);
      if (contiguous.indices.length > 1) {
        setTimeout(() => openApplyReviewImageModal(idx, true), 150);
      }
    }
    return url;
  }

  function removeImageFromReviewQuestion(idx) {
    const wrap = document.querySelector(`[data-review-q-wrap="${idx}"]`);
    const ta = wrap ? wrap.querySelector('.review-q-text') : null;
    if (ta) {
      ta.value = ta.value.replace(/\[IMG:https?:\/\/[^\]\s]+\]\s*/g, '').replace(/\[🖼️[^\]]*\]\s*/g, '');
      if (typeof currentQuestions !== 'undefined' && currentQuestions && currentQuestions[idx]) {
        currentQuestions[idx].text = ta.value;
      }
      syncReviewQuestionImagePreview(idx, ta.value);
      showToast('info', 'ลบรูปภาพออกจากข้อนี้แล้ว (อย่าลืมกดบันทึก)');
    }
  }

  function attachImageToReviewQuestion(idx) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        showToast('info', 'กำลังอัปโหลดรูปภาพประกอบข้อสอบ...');
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
        await uploadQuestionImageBlob(file, idx, ext);
        showToast('success', 'แนบรูปภาพเรียบร้อยแล้ว (อย่าลืมกดบันทึก)');
      } catch (err) {
        Swal.fire('อัปโหลดรูปไม่สำเร็จ', err?.message || String(err), 'error');
      }
    };
    input.click();
  }

  function startCropFromReviewSource(idx) {
    const container = document.getElementById('review-file-preview-container');
    const zoomTarget = document.getElementById('review-zoom-target') || container;
    if (!container || !zoomTarget) {
      Swal.fire('ไม่พบไฟล์ต้นฉบับ', 'กรุณาเปิดหน้าต่าง Review ที่มีไฟล์ต้นฉบับด้านซ้าย', 'info');
      return;
    }
    const mediaEls = [...zoomTarget.querySelectorAll('canvas, img')].filter(el => el.offsetWidth > 0 && el.offsetHeight > 0);
    if (mediaEls.length === 0) {
      Swal.fire('ยังไม่มีภาพให้ครอป', 'กรุณารอให้ไฟล์ต้นฉบับโหลดเสร็จ หรือใช้ปุ่ม "🖼️ อัปโหลดรูป" แทน', 'info');
      return;
    }

    container.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const oldOverlay = document.getElementById('review-crop-overlay');
    if (oldOverlay) oldOverlay.remove();

    const rect = container.getBoundingClientRect();
    const overlay = document.createElement('div');
    overlay.id = 'review-crop-overlay';
    overlay.style.cssText = `position:fixed; left:${rect.left}px; top:${rect.top}px; width:${rect.width}px; height:${rect.height}px; z-index:9999; cursor:crosshair; background:rgba(15,23,42,0.18); border:2px dashed #6366f1; border-radius:12px; touch-action:none; user-select:none;`;

    const banner = document.createElement('div');
    banner.style.cssText = 'position:absolute; top:8px; left:50%; transform:translateX(-50%); background:#1e1b4b; color:#fff; padding:6px 12px; border-radius:999px; font-size:12px; font-weight:700; display:flex; align-items:center; gap:8px; box-shadow:0 4px 12px rgba(0,0,0,0.3); white-space:nowrap; z-index:2;';
    banner.innerHTML = `<span>✂️ ลากกรอบครอบรูปสำหรับข้อที่ ${idx + 1}</span><button type="button" id="btn-cancel-review-crop" style="background:#ef4444; color:#fff; border:none; border-radius:999px; padding:2px 8px; font-size:11px; cursor:pointer;">ยกเลิก</button>`;
    overlay.appendChild(banner);

    const selBox = document.createElement('div');
    selBox.style.cssText = 'position:absolute; border:2px solid #22c55e; background:rgba(34,197,94,0.18); display:none; pointer-events:none;';
    overlay.appendChild(selBox);

    document.body.appendChild(overlay);

    let startX = 0, startY = 0, dragging = false;
    const cleanup = () => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
    };
    const onKey = (e) => { if (e.key === 'Escape') cleanup(); };
    document.addEventListener('keydown', onKey);
    banner.querySelector('#btn-cancel-review-crop').onclick = (e) => { e.stopPropagation(); cleanup(); };

    const getPt = (e) => {
      const t = e.touches && e.touches[0] ? e.touches[0] : (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e);
      return { x: t.clientX, y: t.clientY };
    };

    const onDown = (e) => {
      if (e.target.id === 'btn-cancel-review-crop') return;
      e.preventDefault();
      const pt = getPt(e);
      startX = pt.x;
      startY = pt.y;
      dragging = true;
      selBox.style.display = 'block';
      selBox.style.left = (startX - rect.left) + 'px';
      selBox.style.top = (startY - rect.top) + 'px';
      selBox.style.width = '0px';
      selBox.style.height = '0px';
    };

    const onMove = (e) => {
      if (!dragging) return;
      e.preventDefault();
      const pt = getPt(e);
      const x1 = Math.max(rect.left, Math.min(startX, pt.x));
      const y1 = Math.max(rect.top, Math.min(startY, pt.y));
      const x2 = Math.min(rect.right, Math.max(startX, pt.x));
      const y2 = Math.min(rect.bottom, Math.max(startY, pt.y));
      selBox.style.left = (x1 - rect.left) + 'px';
      selBox.style.top = (y1 - rect.top) + 'px';
      selBox.style.width = (x2 - x1) + 'px';
      selBox.style.height = (y2 - y1) + 'px';
    };

    const onUp = async (e) => {
      if (!dragging) return;
      dragging = false;
      const pt = getPt(e);
      const x1 = Math.max(rect.left, Math.min(startX, pt.x));
      const y1 = Math.max(rect.top, Math.min(startY, pt.y));
      const x2 = Math.min(rect.right, Math.max(startX, pt.x));
      const y2 = Math.min(rect.bottom, Math.max(startY, pt.y));
      cleanup();

      if ((x2 - x1) < 12 || (y2 - y1) < 12) return;

      // Find media element (canvas or img) with largest overlap
      let bestEl = null, bestArea = 0, bestIx = null;
      mediaEls.forEach(el => {
        const mr = el.getBoundingClientRect();
        const ix1 = Math.max(x1, mr.left);
        const iy1 = Math.max(y1, mr.top);
        const ix2 = Math.min(x2, mr.right);
        const iy2 = Math.min(y2, mr.bottom);
        const area = Math.max(0, ix2 - ix1) * Math.max(0, iy2 - iy1);
        if (area > bestArea) {
          bestArea = area;
          bestEl = el;
          bestIx = { mr, ix1, iy1, ix2, iy2 };
        }
      });

      if (!bestEl || !bestIx || bestArea <= 0) {
        showToast('warning', 'กรุณาลากกรอบทับบนภาพหรือหน้า PDF ต้นฉบับ');
        return;
      }

      try {
        showToast('info', 'กำลังครอปและอัปโหลดรูปภาพ...');
        const { mr, ix1, iy1, ix2, iy2 } = bestIx;
        const natW = bestEl.tagName === 'CANVAS' ? bestEl.width : (bestEl.naturalWidth || mr.width);
        const natH = bestEl.tagName === 'CANVAS' ? bestEl.height : (bestEl.naturalHeight || mr.height);
        const sx = Math.floor(((ix1 - mr.left) / mr.width) * natW);
        const sy = Math.floor(((iy1 - mr.top) / mr.height) * natH);
        const sw = Math.max(12, Math.floor(((ix2 - ix1) / mr.width) * natW));
        const sh = Math.max(12, Math.floor(((iy2 - iy1) / mr.height) * natH));

        const out = document.createElement('canvas');
        out.width = sw;
        out.height = sh;
        out.getContext('2d').drawImage(bestEl, sx, sy, sw, sh, 0, 0, sw, sh);
        const blob = await new Promise(resolve => out.toBlob(resolve, 'image/jpeg', 0.9));
        if (!blob) throw new Error('สร้างไฟล์ภาพไม่สำเร็จ');
        await uploadQuestionImageBlob(blob, idx, 'jpg');
        showToast('success', 'ครอปและแนบรูปภาพเรียบร้อย (อย่าลืมกดบันทึก)');
      } catch (err) {
        Swal.fire('ครอป/อัปโหลดไม่สำเร็จ', err?.message || String(err), 'error');
      }
    };

    overlay.addEventListener('mousedown', onDown);
    overlay.addEventListener('mousemove', onMove);
    overlay.addEventListener('mouseup', onUp);
    overlay.addEventListener('touchstart', onDown, { passive: false });
    overlay.addEventListener('touchmove', onMove, { passive: false });
    overlay.addEventListener('touchend', onUp, { passive: false });
  }

  window.previewQuestionImage = previewQuestionImage;
  window.toggleExamPassageCard = toggleExamPassageCard;
  window.attachImageToReviewQuestion = attachImageToReviewQuestion;
  window.removeImageFromReviewQuestion = removeImageFromReviewQuestion;
  window.toggleDashStatsPanel = toggleDashStatsPanel;
  window.toggleExamShuffleQuestions = toggleExamShuffleQuestions;
  window.openApplyReviewImageModal = openApplyReviewImageModal;
  window.startCropFromReviewSource = startCropFromReviewSource;
  window.toggleExamGridMobile = toggleExamGridMobile;
  window.handleNextOrSubmitExam = handleNextOrSubmitExam;
  window.toggleLibAnalyticsMobile = toggleLibAnalyticsMobile;
  window.triggerPwaInstall = triggerPwaInstall;
  window.loadUserMasteryAnalytics = loadUserMasteryAnalytics;
  window.toggleMasterySubList = toggleMasterySubList;
  window.startSmartRandomDrill = startSmartRandomDrill;
  window.setCustomQuizPoolMode = setCustomQuizPoolMode;


  // ============================================================================
  // Phase 2 & 3: Smart Classroom Controller (Tutor Home, Folders, Pinning)
  // ============================================================================
  let _classroomTutorTab = 'home';
  let _classroomActiveFolder = 'ALL';
  let _studentActiveFolder = 'ALL';
  let _classroomAnalyticsState = {
    selectedBatchId: '',
    loading: false,
    data: null,
    error: ''
  };

  function isTutorCapableProfile(prof) {
    if (!prof || prof.isGuest) return false;
    if (prof.role === 'admin' || prof.role === 'assistant_admin' || prof.role === 'tutor') return true;
    const tier = typeof getUserTierInfo === 'function' ? getUserTierInfo(prof) : null;
    return Boolean(tier && tier.isTutor);
  }

  function getMyTutorHomeConfig() {
    const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
    const state = typeof _privateTutorState !== 'undefined' ? _privateTutorState : {};
    const raw = (prof?.uuid && state?.tutorHomeMap?.[prof.uuid]) ? state.tutorHomeMap[prof.uuid] : {};
    return {
      tutorTitle: raw.tutorTitle || '',
      welcomeNote: raw.welcomeNote || '',
      announcement: raw.announcement || '',
      pinnedBatchIds: Array.isArray(raw.pinnedBatchIds) ? raw.pinnedBatchIds : []
    };
  }

  function setClassroomTutorTab(tab) {
    const valid = ['home', 'batches', 'upload', 'analytics'];
    _classroomTutorTab = valid.includes(tab) ? tab : 'home';

    valid.forEach(t => {
      const btn = document.getElementById('cr-tab-' + t);
      if (!btn) return;
      if (t === _classroomTutorTab) {
        btn.className = 'px-3 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer bg-indigo-600 text-white shadow-xs';
      } else {
        btn.className = 'px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
      }
    });

    renderClassroomPage();
  }

  function loadClassroomPage() {
    if (typeof loadPrivateAndTutorBatches === 'function') {
      loadPrivateAndTutorBatches();
    }
    renderClassroomPage();
  }

  function submitClassroomShareCode() {
    const crInput = document.getElementById('classroom-share-code-input');
    const libInput = document.getElementById('tutor-share-code-input');
    const code = (crInput ? crInput.value : '').trim().toUpperCase();
    if (!code) {
      if (typeof showToast === 'function') showToast('warning', 'กรุณากรอกรหัสชุดข้อสอบก่อนครับ');
      return;
    }
    if (libInput) libInput.value = code;
    if (typeof submitTutorShareCode === 'function') {
      submitTutorShareCode();
      if (crInput) crInput.value = '';
    }
  }

  function launchTutorUploadShortcut() {
    if (typeof switchPage === 'function') switchPage('upload');
    setTimeout(() => {
      const vis = document.getElementById('upload-visibility');
      if (vis) {
        vis.value = 'tutor_code';
        vis.dataset.userTouched = '1';
      }
      const cat = document.getElementById('upload-category');
      if (cat && cat.value === 'AUTO_AI') {
        cat.value = 'OTHER';
        cat.dispatchEvent(new Event('change'));
      }
    }, 60);
  }

  function saveClassroomTutorHome() {
    const titleEl = document.getElementById('cr-home-title-input');
    const welcomeEl = document.getElementById('cr-home-welcome-input');
    const annEl = document.getElementById('cr-home-announcement-input');
    const btn = document.getElementById('btn-save-tutor-home');
    const cur = getMyTutorHomeConfig();

    const nextConfig = {
      tutorTitle: titleEl ? titleEl.value.trim() : '',
      welcomeNote: welcomeEl ? welcomeEl.value.trim() : '',
      announcement: annEl ? annEl.value.trim() : '',
      pinnedBatchIds: cur.pinnedBatchIds || []
    };

    if (btn) btn.disabled = true;
    google.script.run
      .withSuccessHandler((res) => {
        if (btn) btn.disabled = false;
        const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
        if (prof?.uuid && typeof _privateTutorState !== 'undefined') {
          _privateTutorState.tutorHomeMap = _privateTutorState.tutorHomeMap || {};
          _privateTutorState.tutorHomeMap[prof.uuid] = res?.config || nextConfig;
        }
        if (typeof showToast === 'function') showToast('success', 'บันทึกหน้าแรกห้องเรียนแล้ว!');
        renderClassroomPage();
      })
      .withFailureHandler((err) => {
        if (btn) btn.disabled = false;
        Swal.fire('บันทึกไม่สำเร็จ', err?.message || 'เกิดข้อผิดพลาด', 'error');
      })
      .saveTutorHomeConfig(nextConfig, currentUserProfile);
  }

  function togglePinTutorBatch(batchId) {
    if (!batchId) return;
    const cur = getMyTutorHomeConfig();
    const set = new Set(cur.pinnedBatchIds || []);
    if (set.has(batchId)) set.delete(batchId);
    else set.add(batchId);

    const nextConfig = { ...cur, pinnedBatchIds: [...set] };
    google.script.run
      .withSuccessHandler((res) => {
        const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
        if (prof?.uuid && typeof _privateTutorState !== 'undefined') {
          _privateTutorState.tutorHomeMap = _privateTutorState.tutorHomeMap || {};
          _privateTutorState.tutorHomeMap[prof.uuid] = res?.config || nextConfig;
        }
        if (typeof showToast === 'function') {
          showToast('success', set.has(batchId) ? 'ปักหมุดชุดข้อสอบไว้บนสุดแล้ว' : 'เลิกปักหมุดแล้ว');
        }
        renderClassroomPage();
      })
      .withFailureHandler((err) => {
        Swal.fire('ปักหมุดไม่สำเร็จ', err?.message || 'เกิดข้อผิดพลาด', 'error');
      })
      .saveTutorHomeConfig(nextConfig, currentUserProfile);
  }

  async function promptSetPrivateBatchFolder(batchId, currentFolder = '') {
    const owned = (typeof _privateTutorState !== 'undefined' ? _privateTutorState.ownedBatches : []) || [];
    const existingFolders = [...new Set(owned.map(b => b.personalFolder).filter(Boolean))];
    const chipsHtml = existingFolders.length > 0
      ? `<div class="flex flex-wrap gap-1.5 mt-2">${existingFolders.map(f =>
          `<button type="button" onclick="document.getElementById('swal-folder-input').value='${escapeHtml(f)}'" class="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold cursor-pointer">${escapeHtml(f)}</button>`
        ).join('')}</div>`
      : '';

    const res = await Swal.fire({
      title: '📁 จัดโฟลเดอร์คอร์สเรียน',
      html: `
        <div class="text-left text-xs space-y-2">
          <label class="block font-bold text-slate-700">ชื่อโฟลเดอร์ (เว้นว่างเพื่อเอาออกจากโฟลเดอร์)</label>
          <input id="swal-folder-input" type="text" value="${escapeHtml(currentFolder || '')}" placeholder="เช่น คอร์ส ก.พ. 69, ตะลุยโจทย์แยกบท..." class="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold text-slate-800">
          ${chipsHtml}
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'บันทึกโฟลเดอร์',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#4f46e5',
      preConfirm: () => document.getElementById('swal-folder-input')?.value.trim() || ''
    });
    if (!res.isConfirmed) return;

    const folderName = res.value;
    google.script.run
      .withSuccessHandler(() => {
        if (typeof _privateTutorState !== 'undefined' && Array.isArray(_privateTutorState.ownedBatches)) {
          const item = _privateTutorState.ownedBatches.find(b => b.batchId === batchId);
          if (item) item.personalFolder = folderName;
        }
        if (typeof showToast === 'function') {
          showToast('success', folderName ? `ย้ายเข้าโฟลเดอร์ "${folderName}" แล้ว` : 'นำออกจากโฟลเดอร์แล้ว');
        }
        renderClassroomPage();
      })
      .withFailureHandler((err) => {
        Swal.fire('จัดโฟลเดอร์ไม่สำเร็จ', err?.message || 'เกิดข้อผิดพลาด', 'error');
      })
      .setPrivateBatchFolder(batchId, folderName, currentUserProfile);
  }

  function setClassroomActiveFolder(folder) {
    _classroomActiveFolder = folder || 'ALL';
    renderClassroomPage();
  }

  function setStudentActiveFolder(folder) {
    _studentActiveFolder = folder || 'ALL';
    renderClassroomPage();
  }

  function renderClassroomPage() {
    const root = document.getElementById('classroom-content-root');
    const rolePill = document.getElementById('classroom-role-pill');
    const seatsPill = document.getElementById('classroom-seats-pill');
    const titleEl = document.getElementById('classroom-hero-title');
    const subEl = document.getElementById('classroom-hero-subtitle');
    const tutorTabsEl = document.getElementById('classroom-tutor-tabs');
    if (!root) return;

    const prof = typeof currentUserProfile !== 'undefined' ? currentUserProfile : null;
    const tier = typeof getUserTierInfo === 'function' ? getUserTierInfo(prof) : null;
    const state = (typeof _privateTutorState !== 'undefined' && _privateTutorState)
      ? _privateTutorState
      : { ownedBatches: [], unlockedBatches: [], totalDistinctStudents: 0, tutorHomeMap: {} };

    const isTutor = isTutorCapableProfile(prof);
    const owned = state.ownedBatches || [];
    const unlocked = state.unlockedBatches || [];

    if (tutorTabsEl) tutorTabsEl.classList.toggle('hidden', !isTutor);

    if (isTutor) {
      const maxSeats = Number(tier?.tutorMaxStudents || 0);
      const myHome = getMyTutorHomeConfig();
      if (rolePill) rolePill.textContent = tier?.tutorGrantsPro ? '🏫 Tutor Studio (Premium)' : '📚 Tutor Studio';
      if (seatsPill) {
        if (maxSeats > 0) {
          seatsPill.textContent = `👥 นักเรียน ${state.totalDistinctStudents || 0} / ${maxSeats} คน`;
          seatsPill.classList.remove('hidden');
        } else {
          seatsPill.classList.add('hidden');
        }
      }
      if (titleEl) titleEl.textContent = myHome.tutorTitle || `Tutor Studio — ${prof?.name || 'ห้องเรียนของฉัน'}`;
      if (subEl) subEl.textContent = myHome.welcomeNote || 'จัดการหน้าแรกห้องเรียน ชุดข้อสอบแยกจากคลังกลาง และดูจุดอ่อนนักเรียนรายข้อ';

      if (_classroomTutorTab === 'home') {
        root.innerHTML = renderTutorHomeView(owned, state, myHome);
      } else if (_classroomTutorTab === 'batches') {
        root.innerHTML = renderTutorBatchesView(owned, myHome);
      } else if (_classroomTutorTab === 'upload') {
        root.innerHTML = renderTutorUploadHistoryView(owned);
      } else {
        if (!_classroomAnalyticsState.selectedBatchId && owned.length > 0) {
          _classroomAnalyticsState.selectedBatchId = owned[0].batchId;
          setTimeout(() => loadTutorBatchAnalytics(owned[0].batchId), 0);
        }
        root.innerHTML = renderTutorAnalyticsView(owned);
      }
    } else {
      if (seatsPill) seatsPill.classList.add('hidden');
      const isProStudent = Boolean(tier && (tier.tutorAccessMode === 'pro' || tier.isPaidActive));
      if (rolePill) {
        rolePill.textContent = unlocked.length > 0
          ? (isProStudent ? '🌟 นักเรียน Tutor Premium' : '🎒 นักเรียนห้องติวเตอร์')
          : '🔑 เข้าสู่ห้องเรียนติวเตอร์';
      }
      if (titleEl) titleEl.textContent = unlocked.length > 0 ? 'ห้องเรียนของฉัน' : 'เข้าร่วมห้องเรียนติวเตอร์';
      if (subEl) {
        subEl.textContent = unlocked.length > 0
          ? 'รวมชุดข้อสอบจากติวเตอร์ของคุณ พร้อมสรุปจุดอ่อนรายบทและรายข้อ'
          : 'กรอกรหัสชุดข้อสอบ (Share Code) ที่ได้รับจากติวเตอร์เพื่อปลดล็อกข้อสอบ';
      }
      root.innerHTML = renderStudentClassroomView(prof, unlocked, owned, state.tutorHomeMap || {});
    }

    if (window.lucide) lucide.createIcons();
  }

  function renderTutorHomeView(owned, state, myHome) {
    const totalQ = owned.reduce((sum, b) => sum + Number(b.totalQuestions || 0), 0);
    const sharedCount = owned.filter(b => b.visibility === 'tutor_code').length;
    const pinnedSet = new Set(myHome.pinnedBatchIds || []);
    const pinnedBatches = owned.filter(b => pinnedSet.has(b.batchId));

    return `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">ชุดข้อสอบในห้อง</div>
          <div class="text-2xl font-black text-slate-800 dark:text-white mt-0.5">${owned.length}</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">เปิดแชร์ด้วยรหัส</div>
          <div class="text-2xl font-black text-emerald-600 mt-0.5">${sharedCount}</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">ข้อสอบทั้งหมด</div>
          <div class="text-2xl font-black text-indigo-600 mt-0.5">${totalQ}</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">นักเรียนในห้อง</div>
          <div class="text-2xl font-black text-amber-600 mt-0.5">${state.totalDistinctStudents || 0}</div>
        </div>
      </div>

      <!-- Tutor Home Page Editor -->
      <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3.5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-extrabold text-slate-800 dark:text-slate-100">🏠 ตั้งค่าหน้าแรกห้องเรียน (สิ่งที่นักเรียนเห็น)</h3>
            <p class="text-xs text-slate-500 mt-0.5">นักเรียนที่กรอกรหัสเข้าห้องเรียนของคุณจะเห็นชื่อห้อง คำแนะนำ และประกาศนี้ทันที</p>
          </div>
          <button type="button" id="btn-save-tutor-home" onclick="saveClassroomTutorHome()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-extrabold cursor-pointer shrink-0">
            บันทึกหน้าแรก
          </button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">ชื่อห้องเรียน / สถาบันติว</label>
            <input type="text" id="cr-home-title-input" value="${escapeHtml(myHome.tutorTitle)}" placeholder="เช่น ห้องติว ก.พ. ครูพี่..." class="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100">
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">📢 ประกาศด่วนถึงนักเรียน (เว้นว่างได้)</label>
            <input type="text" id="cr-home-announcement-input" value="${escapeHtml(myHome.announcement)}" placeholder="เช่น สัปดาห์นี้ทำชุด Pre-test ก่อนวันอาทิตย์นะครับ" class="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100">
          </div>
        </div>
        <div>
          <label class="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">คำแนะนำ / แนวทางการฝึกซ้อม</label>
          <textarea id="cr-home-welcome-input" rows="2" placeholder="อธิบายลำดับการทำข้อสอบ หรือคำแนะนำสำหรับนักเรียนในคอร์ส..." class="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100">${escapeHtml(myHome.welcomeNote)}</textarea>
        </div>
      </div>

      <!-- Pinned Batches -->
      <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-slate-800 dark:text-slate-100">📌 ชุดข้อสอบปักหมุด (${pinnedBatches.length})</h3>
          <button type="button" onclick="setClassroomTutorTab('batches')" class="text-xs font-bold text-indigo-600 hover:underline cursor-pointer">จัดการโฟลเดอร์ &amp; ปักหมุด →</button>
        </div>
        ${pinnedBatches.length === 0
          ? '<p class="text-xs text-slate-400">ยังไม่ได้ปักหมุดชุดข้อสอบ — ไปที่แท็บ "ชุดข้อสอบ & โฟลเดอร์" แล้วกดปุ่ม 📌 เพื่อปักหมุดชุดสำคัญไว้บนสุด</p>'
          : `<div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              ${pinnedBatches.map(b => `
                <div class="p-3 rounded-xl border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">📌 ${escapeHtml(b.batchName)}</div>
                    <div class="text-[11px] text-slate-500">${escapeHtml(b.batchCategory)} • ${b.totalQuestions} ข้อ</div>
                  </div>
                  <button type="button" onclick="togglePinTutorBatch('${b.batchId}')" class="px-2 py-1 bg-white border border-amber-200 text-amber-800 rounded-lg text-[10px] font-bold cursor-pointer shrink-0">เลิกปักหมุด</button>
                </div>
              `).join('')}
            </div>`
        }
      </div>
    `;
  }

  function renderTutorBatchesView(owned, myHome) {
    if (!owned.length) {
      return `
        <div class="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2.5">
          <div class="text-sm font-bold text-slate-700 dark:text-slate-200">ยังไม่มีชุดข้อสอบส่วนตัวในห้องเรียน</div>
          <p class="text-xs text-slate-500">อัปโหลดไฟล์ PDF / ข้อความ เพื่อสร้างชุดข้อสอบเฉพาะห้องเรียนของคุณ (ไม่ปนคลังกลาง)</p>
          <button type="button" onclick="launchTutorUploadShortcut()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer">+ นำเข้าไฟล์ข้อสอบ</button>
        </div>`;
    }

    const folders = [...new Set(owned.map(b => b.personalFolder).filter(Boolean))];
    const pinnedSet = new Set((myHome?.pinnedBatchIds) || []);
    const filtered = owned.filter(b => {
      if (_classroomActiveFolder === 'ALL') return true;
      if (_classroomActiveFolder === '__NONE__') return !b.personalFolder;
      return b.personalFolder === _classroomActiveFolder;
    });

    const folderPills = `
      <div class="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
        <span class="text-[11px] font-extrabold text-slate-400 mr-1">📁 โฟลเดอร์:</span>
        <button type="button" onclick="setClassroomActiveFolder('ALL')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${_classroomActiveFolder === 'ALL' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">ทั้งหมด (${owned.length})</button>
        ${folders.map(f => {
          const cnt = owned.filter(b => b.personalFolder === f).length;
          return `<button type="button" onclick="setClassroomActiveFolder('${escapeHtml(f)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${_classroomActiveFolder === f ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">📁 ${escapeHtml(f)} (${cnt})</button>`;
        }).join('')}
        <button type="button" onclick="setClassroomActiveFolder('__NONE__')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${_classroomActiveFolder === '__NONE__' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">ยังไม่จัดโฟลเดอร์</button>
      </div>
    `;

    return folderPills + `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${filtered.map(b => {
          const isShared = b.visibility === 'tutor_code';
          const isPinned = pinnedSet.has(b.batchId);
          const safeName = escapeHtml(b.batchName || 'ชุดข้อสอบ');
          const safeCat = escapeHtml(b.batchCategory || 'ทั่วไป');
          const safeCode = escapeHtml(b.shareCode || '');
          const safeFolder = escapeHtml(b.personalFolder || '');
          return `
            <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border ${isPinned ? 'border-amber-300 ring-1 ring-amber-200/70' : 'border-slate-200 dark:border-slate-700'} flex flex-col justify-between gap-3 shadow-2xs">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div class="font-extrabold text-sm text-slate-800 dark:text-slate-100">${isPinned ? '📌 ' : ''}${safeName}</div>
                  ${isShared
                    ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">🔗 แชร์ด้วยรหัส</span>'
                    : '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">🔒 ส่วนตัว</span>'
                  }
                </div>
                <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span>${safeCat}</span>
                  <span>• ${b.totalQuestions} ข้อ</span>
                  <span>• นักเรียน ${b.studentCount || 0} คน</span>
                  ${safeFolder ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">📁 ${safeFolder}</span>` : ''}
                </div>
                ${isShared && safeCode ? `
                  <div class="mt-2.5 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800">
                    <code class="text-xs font-mono font-black text-indigo-900 dark:text-indigo-100">${safeCode}</code>
                    <div class="flex items-center gap-1.5">
                      <button type="button" onclick="copyTutorShareCode('${safeCode}')" class="px-2 py-0.5 bg-white text-indigo-700 border border-indigo-200 rounded-md text-[10px] font-bold cursor-pointer">คัดลอก</button>
                      <button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'tutor_code', true)" class="text-[11px] font-bold text-slate-500 hover:text-indigo-700 cursor-pointer" title="สุ่มรหัสใหม่">↻</button>
                    </div>
                  </div>` : ''
                }
              </div>
              <div class="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                <button type="button" onclick="startExam('${b.batchId}')" class="px-2.5 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-[11px] font-bold cursor-pointer">ลองทำ</button>
                <button type="button" onclick="openReviewMode('${b.batchId}')" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer">แก้เฉลย</button>
                <button type="button" onclick="promptSetPrivateBatchFolder('${b.batchId}', '${safeFolder}')" class="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold cursor-pointer">📁 โฟลเดอร์</button>
                <button type="button" onclick="togglePinTutorBatch('${b.batchId}')" class="px-2.5 py-1.5 ${isPinned ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'} hover:bg-amber-200 rounded-lg text-[11px] font-bold cursor-pointer">${isPinned ? '📌 ปักอยู่' : '📌 ปักหมุด'}</button>
                ${isShared
                  ? `<button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'private', false)" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer">ปิดแชร์</button>`
                  : `<button type="button" onclick="togglePrivateBatchVisibility('${b.batchId}', 'tutor_code', false)" class="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer">สร้างรหัส</button>`
                }
                <button type="button" onclick="confirmDeleteMyBatch('${b.batchId}', '${safeName}')" class="ml-auto px-2 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-[11px] font-bold cursor-pointer">ลบ</button>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  function renderTutorUploadHistoryView(owned) {
    return `
      <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-extrabold text-slate-800 dark:text-slate-100">📤 ประวัติการอัปโหลดเฉพาะห้องติวเตอร์ (ไม่รวมคลังกลางของ Admin)</h3>
            <p class="text-xs text-slate-500 mt-0.5">แสดงเฉพาะไฟล์ที่คุณอัปโหลดเข้าห้องเรียนส่วนตัวเท่านั้น (${owned.length} ชุด)</p>
          </div>
          <button type="button" onclick="launchTutorUploadShortcut()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0">+ อัปโหลดข้อสอบใหม่</button>
        </div>
        ${owned.length === 0
          ? '<div class="text-xs text-slate-400 py-4 text-center">ยังไม่มีประวัติการอัปโหลดในห้องเรียน</div>'
          : `<div class="divide-y divide-slate-100 dark:divide-slate-800">
              ${owned.map(b => `
                <div class="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div class="min-w-0">
                    <div class="font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(b.batchName)}</div>
                    <div class="text-[11px] text-slate-500">${escapeHtml(b.batchCategory)} ${b.personalFolder ? '• 📁 ' + escapeHtml(b.personalFolder) : ''} • ${b.totalQuestions} ข้อ • ${b.createdAt}</div>
                  </div>
                  <button type="button" onclick="openReviewMode('${b.batchId}')" class="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold shrink-0 cursor-pointer">ตรวจ/แก้ไข</button>
                </div>
              `).join('')}
            </div>`
        }
      </div>`;
  }

  function loadTutorBatchAnalytics(batchId) {
    if (!batchId) return;
    _classroomAnalyticsState = {
      selectedBatchId: batchId,
      loading: true,
      data: null,
      error: ''
    };
    renderClassroomPage();

    google.script.run
      .withSuccessHandler((res) => {
        _classroomAnalyticsState = {
          selectedBatchId: batchId,
          loading: false,
          data: res || null,
          error: ''
        };
        renderClassroomPage();
      })
      .withFailureHandler((err) => {
        _classroomAnalyticsState = {
          selectedBatchId: batchId,
          loading: false,
          data: null,
          error: err?.message || 'ไม่สามารถโหลดข้อมูลวิเคราะห์ได้'
        };
        renderClassroomPage();
      })
      .getBatchAnalytics(batchId, currentUserProfile);
  }

  function renderTutorAnalyticsView(owned) {
    if (!owned.length) {
      return `
        <div class="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 text-center space-y-2">
          <div class="text-sm font-extrabold text-slate-700 dark:text-slate-200">ยังไม่มีชุดข้อสอบสำหรับวิเคราะห์</div>
          <p class="text-xs text-slate-500">อัปโหลดชุดข้อสอบและแชร์รหัสให้นักเรียนทำก่อน แล้วจุดอ่อนทั้งห้องและรายคนจะแสดงที่นี่</p>
        </div>`;
    }

    const selId = _classroomAnalyticsState.selectedBatchId || owned[0].batchId;
    const selectorBar = `
      <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 class="text-sm font-extrabold text-slate-800 dark:text-slate-100">📊 วิเคราะห์จุดอ่อนนักเรียนรายชุด &amp; รายข้อ</h3>
          <p class="text-xs text-slate-500">ดูแนวโน้มข้อที่ผิดมากสุด จุดอ่อนแยกตามบท (sub_category) และรายละเอียดรายคน</p>
        </div>
        <div class="flex items-center gap-2 w-full sm:w-auto">
          <select onchange="loadTutorBatchAnalytics(this.value)" class="flex-1 sm:w-64 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
            ${owned.map(b => `<option value="${b.batchId}" ${b.batchId === selId ? 'selected' : ''}>${escapeHtml(b.batchName)} (${b.totalQuestions} ข้อ)</option>`).join('')}
          </select>
          <button type="button" onclick="loadTutorBatchAnalytics('${selId}')" class="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold cursor-pointer shrink-0">รีเฟรช</button>
        </div>
      </div>
    `;

    if (_classroomAnalyticsState.loading) {
      return selectorBar + `<div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">กำลังประมวลผลสถิติและจุดอ่อนรายข้อ...</div>`;
    }
    if (_classroomAnalyticsState.error) {
      return selectorBar + `<div class="bg-rose-50 p-4 rounded-2xl border border-rose-200 text-xs text-rose-700 font-bold">${escapeHtml(_classroomAnalyticsState.error)}</div>`;
    }

    const data = _classroomAnalyticsState.data;
    if (!data || !data.summary || data.summary.uniqueStudents === 0) {
      return selectorBar + `
        <div class="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-dashed border-slate-300 text-center space-y-1.5">
          <div class="text-sm font-bold text-slate-700">ยังไม่มีนักเรียนส่งคำตอบในชุดข้อสอบนี้</div>
          <p class="text-xs text-slate-500">แชร์รหัส QS-XXXXXX ให้นักเรียนเข้าทำ แล้วระบบจะสรุปจุดอ่อนให้ทันที</p>
        </div>`;
    }

    const sm = data.summary;
    const subStats = data.subCategoryStats || [];
    const topWrong = data.topWrongQuestions || [];
    const students = data.students || [];

    return selectorBar + `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">นักเรียนที่ทำแล้ว</div>
          <div class="text-2xl font-black text-indigo-600 mt-0.5">${sm.uniqueStudents} คน</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">คะแนนเฉลี่ย</div>
          <div class="text-2xl font-black text-slate-800 dark:text-white mt-0.5">${sm.avgPercent}%</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">สูงสุด</div>
          <div class="text-2xl font-black text-emerald-600 mt-0.5">${sm.maxPercent}%</div>
        </div>
        <div class="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div class="text-[11px] font-bold text-slate-400">ต่ำสุด</div>
          <div class="text-2xl font-black text-rose-600 mt-0.5">${sm.minPercent}%</div>
        </div>
      </div>

      <!-- Sub-category Weakness Overview -->
      <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <h4 class="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">📉 ภาพรวมจุดอ่อนแยกตามหัวข้อย่อย (เรียงจากอ่อนสุด → แม่นสุด)</h4>
        <div class="space-y-2.5">
          ${subStats.map(s => {
            const barCls = s.accuracyPct < 50 ? 'bg-rose-500' : (s.accuracyPct < 75 ? 'bg-amber-500' : 'bg-emerald-500');
            return `
              <div class="space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-bold text-slate-700 dark:text-slate-200 truncate pr-2">${escapeHtml(s.subCategory)}</span>
                  <span class="font-extrabold shrink-0 ${s.accuracyPct < 50 ? 'text-rose-600' : 'text-slate-600'}">${s.accuracyPct}% (ผิด ${s.wrong}/${s.total} ครั้ง)</span>
                </div>
                <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full ${barCls} rounded-full" style="width:${s.accuracyPct}%"></div>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>

      <!-- Top Wrong Questions -->
      <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <h4 class="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">🔥 ข้อสอบที่นักเรียนผิดมากที่สุด (Top ${topWrong.length})</h4>
        ${topWrong.length === 0
          ? '<p class="text-xs text-emerald-600 font-bold">นักเรียนตอบถูกทุกข้อ!</p>'
          : `<div class="space-y-2">
              ${topWrong.map(q => `
                <div class="p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900 space-y-1">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-black text-rose-800 dark:text-rose-200">ข้อ ${q.questionNo} • ${escapeHtml(q.subCategory)}</span>
                    <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-extrabold">ผิด ${q.wrongRatePct}% (${q.wrongCount}/${q.totalAttempts} คน) • ตัวลวงยอดฮิต: ${escapeHtml(q.topDistractor)} • เฉลย: ${escapeHtml(q.answer)}</span>
                  </div>
                  <p class="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">${escapeHtml(q.questionText)}</p>
                </div>
              `).join('')}
            </div>`
        }
      </div>

      <!-- Per-Student Breakdown -->
      <div class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
        <h4 class="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">👥 รายละเอียดจุดอ่อนนักเรียนรายบุคคล (${students.length} คน)</h4>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="text-[11px] text-slate-400 uppercase border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th class="py-2 pr-3">นักเรียน</th>
                <th class="py-2 pr-3">คะแนน</th>
                <th class="py-2 pr-3">หัวข้อที่อ่อนสุด</th>
                <th class="py-2">ข้อที่ตอบผิด</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              ${students.map(st => `
                <tr>
                  <td class="py-2.5 pr-3 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">${escapeHtml(st.name)}</td>
                  <td class="py-2.5 pr-3 font-extrabold whitespace-nowrap ${st.percent < 50 ? 'text-rose-600' : 'text-emerald-600'}">${st.score}/${st.totalQuestions} (${st.percent}%)</td>
                  <td class="py-2.5 pr-3 text-slate-600 dark:text-slate-300">${escapeHtml(st.weakestSubCategory)}</td>
                  <td class="py-2.5 text-rose-700 dark:text-rose-300 font-mono text-[11px]">${st.wrongRows.length > 0 ? 'ข้อ ' + st.wrongRows.join(', ') : 'ถูกหมด ✓'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function openStudentBatchWeaknessModal(batchId) {
    if (!batchId) return;
    Swal.fire({ title: 'กำลังวิเคราะห์จุดอ่อนรายข้อ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    google.script.run
      .withSuccessHandler((res) => {
        if (!res?.hasAttempt) {
          Swal.fire({
            icon: 'info',
            title: escapeHtml(res?.batch?.batchName || 'ชุดข้อสอบ'),
            text: 'คุณยังไม่ได้ทำชุดข้อสอบนี้ — กด "เริ่มทำข้อสอบ" เพื่อเก็บสถิติและวิเคราะห์จุดอ่อนรายข้อได้เลยครับ',
            confirmButtonColor: '#4f46e5'
          });
          return;
        }
        const att = res.myLatestAttempt || {};
        const subs = res.mySubCategoryStats || [];
        const wrongs = res.myWrongQuestions || [];

        const subHtml = subs.map(s => `
          <div class="flex items-center justify-between text-xs py-1 border-b border-slate-100">
            <span class="font-semibold text-slate-700">${escapeHtml(s.subCategory)}</span>
            <span class="font-extrabold ${s.accuracyPct < 50 ? 'text-rose-600' : 'text-emerald-600'}">${s.accuracyPct}% (ผิด ${s.wrong}/${s.total})</span>
          </div>
        `).join('');

        const wrongHtml = wrongs.length === 0
          ? '<div class="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold">ยอดเยี่ยม! คุณตอบถูกครบทุกข้อในครั้งล่าสุด 🎉</div>'
          : wrongs.map(w => `
              <div class="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 text-left space-y-1">
                <div class="flex items-center justify-between gap-2 text-[11px]">
                  <span class="font-black text-rose-800">ข้อ ${w.questionNo} (${escapeHtml(w.subCategory)})</span>
                  <span class="font-bold text-slate-700">ตอบ: <b class="text-rose-600">${escapeHtml(w.userChoice)}</b> | เฉลย: <b class="text-emerald-700">${escapeHtml(w.correctAnswer)}</b></span>
                </div>
                <p class="text-[11px] text-slate-700">${escapeHtml(w.questionText)}</p>
              </div>
            `).join('');

        Swal.fire({
          title: `📊 จุดอ่อนรายข้อ: ${escapeHtml(res.batch?.batchName || '')}`,
          width: 680,
          html: `
            <div class="text-left space-y-3 max-h-[65vh] overflow-y-auto pr-1">
              <div class="p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between text-xs">
                <span class="font-bold text-indigo-900">ผลสอบล่าสุดของคุณ</span>
                <span class="font-black text-indigo-700">${att.score}/${att.totalQuestions} (${Number(att.percent || 0).toFixed(1)}%)</span>
              </div>
              <div>
                <div class="text-xs font-extrabold text-slate-800 mb-1">ความแม่นยำแยกตามบท</div>
                ${subHtml || '<div class="text-xs text-slate-400">ไม่มีข้อมูลหมวดย่อย</div>'}
              </div>
              <div class="space-y-1.5">
                <div class="text-xs font-extrabold text-rose-700">ข้อที่ต้องทบทวน (${wrongs.length} ข้อ)</div>
                ${wrongHtml}
              </div>
            </div>
          `,
          confirmButtonText: 'ปิด',
          confirmButtonColor: '#4f46e5'
        });
      })
      .withFailureHandler((err) => {
        Swal.fire('ไม่สามารถโหลดจุดอ่อนได้', err?.message || 'เกิดข้อผิดพลาด', 'error');
      })
      .getBatchAnalytics(batchId, currentUserProfile);
  }

  function renderStudentClassroomView(prof, unlocked, owned, tutorHomeMap) {
    if (!prof || prof.isGuest) {
      return `
        <div class="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 text-center space-y-3">
          <div class="text-sm font-extrabold text-slate-800 dark:text-slate-100">เข้าสู่ระบบด้วย Google เพื่อเข้าห้องเรียนติวเตอร์</div>
          <p class="text-xs text-slate-500">เมื่อเข้าสู่ระบบแล้ว สามารถกรอกรหัส Share Code (QS-XXXXXX) ด้านบนเพื่อปลดล็อกข้อสอบของติวเตอร์ได้ทันที</p>
          <button type="button" onclick="openAuthModal('signin')" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer">เข้าสู่ระบบด้วย Google</button>
        </div>`;
    }
    if (unlocked.length === 0 && owned.length === 0) {
      return `
        <div class="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-dashed border-indigo-200 dark:border-indigo-800 text-center space-y-3">
          <div class="text-sm font-extrabold text-slate-800 dark:text-slate-100">คุณยังไม่ได้เข้าร่วมห้องเรียนติวเตอร์</div>
          <p class="text-xs text-slate-500">นำรหัส <b>QS-XXXXXX</b> จากติวเตอร์มากรอกที่ช่องด้านบนขวา หรือหากคุณเป็นติวเตอร์สามารถดูแพ็กเกจเปิดห้องเรียนได้</p>
          <button type="button" onclick="switchPage('pricing')" class="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold cursor-pointer">ดูแพ็กเกจติวเตอร์</button>
        </div>`;
    }

    // Tutor Home announcements & pinned IDs across joined tutors
    const tutorIds = [...new Set(unlocked.map(b => b.userId).filter(Boolean))];
    const pinnedIds = new Set();
    let homeBannersHtml = '';
    tutorIds.forEach(tId => {
      const h = tutorHomeMap?.[tId];
      if (!h) return;
      if (Array.isArray(h.pinnedBatchIds)) h.pinnedBatchIds.forEach(id => pinnedIds.add(id));
      if (h.tutorTitle || h.announcement || h.welcomeNote) {
        homeBannersHtml += `
          <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-indigo-200 dark:border-indigo-800 space-y-1.5">
            ${h.tutorTitle ? `<div class="text-sm font-black text-indigo-900 dark:text-indigo-100">🏫 ${escapeHtml(h.tutorTitle)}</div>` : ''}
            ${h.welcomeNote ? `<p class="text-xs text-slate-600 dark:text-slate-300">${escapeHtml(h.welcomeNote)}</p>` : ''}
            ${h.announcement ? `<div class="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">📢 ${escapeHtml(h.announcement)}</div>` : ''}
          </div>`;
      }
    });

    const folders = [...new Set(unlocked.map(b => b.personalFolder).filter(Boolean))];
    const filtered = unlocked
      .filter(b => _studentActiveFolder === 'ALL' || b.personalFolder === _studentActiveFolder)
      .sort((a, b) => Number(pinnedIds.has(b.batchId)) - Number(pinnedIds.has(a.batchId)));

    const folderBar = folders.length > 0
      ? `<div class="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-700">
          <span class="text-[11px] font-extrabold text-slate-400 mr-1">📁 คอร์สเรียน:</span>
          <button type="button" onclick="setStudentActiveFolder('ALL')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${_studentActiveFolder === 'ALL' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}">ทั้งหมด (${unlocked.length})</button>
          ${folders.map(f => `<button type="button" onclick="setStudentActiveFolder('${escapeHtml(f)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${_studentActiveFolder === f ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}">📁 ${escapeHtml(f)}</button>`).join('')}
        </div>`
      : '';

    return homeBannersHtml + folderBar + `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${filtered.map(b => {
          const isPinned = pinnedIds.has(b.batchId);
          return `
            <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border ${isPinned ? 'border-amber-300 ring-1 ring-amber-200/70' : 'border-indigo-200 dark:border-indigo-800'} flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div class="font-extrabold text-sm text-slate-800 dark:text-slate-100">${isPinned ? '📌 ' : ''}${escapeHtml(b.batchName)}</div>
                  ${b.grantedPro
                    ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">🌟 PRO</span>'
                    : '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-800 shrink-0">🎓 คลาสติวเตอร์</span>'
                  }
                </div>
                <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span>โดย ${escapeHtml(b.uploader?.name || 'ติวเตอร์')}</span>
                  <span>• ${escapeHtml(b.batchCategory)}</span>
                  <span>• ${b.totalQuestions} ข้อ</span>
                  ${b.personalFolder ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">📁 ${escapeHtml(b.personalFolder)}</span>` : ''}
                </div>
              </div>
              <div class="flex items-center gap-2 pt-1">
                <button type="button" onclick="startExam('${b.batchId}')" class="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer">เริ่มทำข้อสอบ →</button>
                <button type="button" onclick="openStudentBatchWeaknessModal('${b.batchId}')" class="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold cursor-pointer shrink-0">📊 จุดอ่อนของฉัน</button>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  window.setClassroomTutorTab = setClassroomTutorTab;
  window.loadClassroomPage = loadClassroomPage;
  window.renderClassroomPage = renderClassroomPage;
  window.submitClassroomShareCode = submitClassroomShareCode;
  window.launchTutorUploadShortcut = launchTutorUploadShortcut;
  window.saveClassroomTutorHome = saveClassroomTutorHome;
  window.togglePinTutorBatch = togglePinTutorBatch;
  window.promptSetPrivateBatchFolder = promptSetPrivateBatchFolder;
  window.setClassroomActiveFolder = setClassroomActiveFolder;
  window.setStudentActiveFolder = setStudentActiveFolder;
  window.loadTutorBatchAnalytics = loadTutorBatchAnalytics;
  window.openStudentBatchWeaknessModal = openStudentBatchWeaknessModal;
