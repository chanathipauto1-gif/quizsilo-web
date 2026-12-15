// ==============================================================================
// QuizSilo — Supabase Adapter, Auth Service & Client AI Extraction Engine
// Architecture: Pure Standalone Vercel + Supabase
// Compatibility: 100% Legacy google.script.run Proxy Wrapper Preserved
// ==============================================================================

// ==============================================================================
// 1. CONFIGURATION & CONSTANTS
// ==============================================================================
const CONFIG = Object.freeze({
  SUPABASE_URL: 'https://vtwlqtvyxtekuydlvpnb.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_VXGHW32uZja6ppejX9-PaQ_R4XenjAD',
  MODEL_EXTRACTION: 'google/gemini-3.8-flash',
  MODEL_EXTRACTION_DOC: 'anthropic/claude-haiku-5.5',
  MODEL_EXTRACTION_IMAGE: 'google/gemini-3.8-flash',
  MODEL_SOLVER: 'anthropic/claude-haiku-5.5',
  MODEL_VISION_PRO: 'google/gemini-3.1-pro-preview',
  MODEL_FALLBACK: 'google/gemini-3-flash-preview',
  MODEL_FREE_TUTOR: 'google/gemini-2.5-flash-lite',
  MODEL_PERPLEXITY: 'perplexity/sonar',
  ADMIN_EMAIL: 'chanathipauto1@gmail.com',
  DEFAULT_CATEGORY: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
  GUEST_MAX_FILES: 3,
  GUEST_MAX_QUESTIONS: 100,
  HEARTBEAT_INTERVAL_MS: 90_000,
  ONLINE_THRESHOLD_MS: 5 * 60 * 1000,
  DB_INSERT_CHUNK_SIZE: 50,
  STORAGE_KEYS: Object.freeze({
    GUEST_DEVICE_ID: 'quizsilo_guest_device_id',
    GUEST_BATCH_IDS: 'quizsilo_guest_batch_ids',
    ACTIVE_PROFILE: 'quizsilo_active_profile',
    OPENROUTER_KEY: 'QUIZSILO_OPENROUTER_KEY'
  })
});

const MAIN_CATEGORIES_LIST = Object.freeze([
  'ความสามารถในการคิดวิเคราะห์',
  'ทักษะภาษาอังกฤษ',
  'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
  'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
  'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
  'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา',
  'ข้อสอบรวมหลายหมวด'
]);

const MAJOR_SUB_CATEGORIES_MAP = Object.freeze({
  'ประถมศึกษา': [
    'ประถมศึกษา : ภาษาไทยระดับประถมศึกษา',
    'ประถมศึกษา : คณิตศาสตร์ระดับประถมศึกษา',
    'ประถมศึกษา : วิทยาศาสตร์และเทคโนโลยีระดับประถมศึกษา',
    'ประถมศึกษา : สังคมศึกษา ศาสนา และวัฒนธรรมระดับประถมศึกษา',
    'ประถมศึกษา : ภาษาอังกฤษระดับประถมศึกษา',
    'ประถมศึกษา : สุขศึกษาพลศึกษา ศิลปะ และการงานอาชีพระดับประถมศึกษา',
    'ประถมศึกษา : หลักสูตรและการจัดการเรียนรู้ระดับประถมศึกษา'
  ],
  'ภาษาไทย': [
    'ภาษาไทย : หลักการใช้ภาษาไทย',
    'ภาษาไทย : วรรณคดีและวรรณกรรม',
    'ภาษาไทย : การอ่าน การเขียน การฟัง การดู และการพูด',
    'ภาษาไทย : หลักสูตรและการจัดการเรียนรู้ภาษาไทย'
  ],
  'คณิตศาสตร์': [
    'คณิตศาสตร์ : จำนวนและพีชคณิต',
    'คณิตศาสตร์ : การวัดและเรขาคณิต',
    'คณิตศาสตร์ : สถิติและความน่าจะเป็น',
    'คณิตศาสตร์ : แคลคูลัสเบื้องต้น',
    'คณิตศาสตร์ : หลักสูตรและการจัดการเรียนรู้คณิตศาสตร์'
  ],
  'ภาษาอังกฤษ': [
    'ภาษาอังกฤษ : ไวยากรณ์และโครงสร้างประโยค',
    'ภาษาอังกฤษ : คำศัพท์และสำนวน',
    'ภาษาอังกฤษ : การอ่านจับใจความ',
    'ภาษาอังกฤษ : ภาษาศาสตร์และสัทศาสตร์',
    'ภาษาอังกฤษ : การสอนภาษาอังกฤษ',
    'ภาษาอังกฤษ : ภาษาและวัฒนธรรม'
  ],
  'วิทยาศาสตร์': [
    'วิทยาศาสตร์ : วิทยาศาสตร์ชีวภาพ',
    'วิทยาศาสตร์ : วิทยาศาสตร์กายภาพ (เคมีและฟิสิกส์)',
    'วิทยาศาสตร์ : วิทยาศาสตร์โลกและอวกาศ',
    'วิทยาศาสตร์ : หลักสูตรและการจัดการเรียนรู้วิทยาศาสตร์'
  ],
  'สังคมศึกษา': [
    'สังคมศึกษา : ศาสนา ศีลธรรม จริยธรรม',
    'สังคมศึกษา : หน้าที่พลเมือง วัฒนธรรม และการดำเนินชีวิตในสังคม',
    'สังคมศึกษา : เศรษฐศาสตร์',
    'สังคมศึกษา : ภูมิศาสตร์',
    'สังคมศึกษา : ประวัติศาสตร์',
    'สังคมศึกษา : หลักสูตรและการจัดการเรียนรู้สังคมศึกษา'
  ],
  'ปฐมวัย': [
    'ปฐมวัย : พัฒนาการและจิตวิทยาเด็กปฐมวัย',
    'ปฐมวัย : หลักสูตรการศึกษาปฐมวัย พ.ศ. 2560',
    'ปฐมวัย : การจัดประสบการณ์และกิจกรรม 6 หลัก',
    'ปฐมวัย : การประเมินพัฒนาการ สื่อ และการจัดสภาพแวดล้อม',
    'ปฐมวัย : สุขภาพ โภชนาการ และการเชื่อมต่อผู้ปกครอง'
  ],
  'อื่นๆ': [
    'อื่นๆ : วิชาเอกอื่นๆ'
  ]
});

function extractMajorFromSubCategory(subCat) {
  const s = String(subCat || '').trim();
  if (!s) return '';
  if (s.includes(' : ')) {
    const prefix = s.split(' : ')[0].trim();
    if (MAJOR_SUB_CATEGORIES_MAP[prefix]) return prefix;
  }
  if (MAJOR_SUB_CATEGORIES_MAP[s]) return s;
  return '';
}

const MAJOR_SHORT_LABELS = Object.freeze({
  'สังคมศึกษา': 'สังคม',
  'ภาษาไทย': 'ไทย',
  'คณิตศาสตร์': 'คณิต',
  'วิทยาศาสตร์': 'วิทย์',
  'ภาษาอังกฤษ': 'อังกฤษ',
  'ประถมศึกษา': 'ประถมฯ',
  'ปฐมวัย': 'ปฐมวัย',
  'อื่นๆ': 'อื่นๆ'
});

function parseTargetExamAndMajor(rawTargetExams, explicitMajor = '') {
  const raw = String(rawTargetExams || '').trim();
  const explicit = String(explicitMajor || '').trim();
  const m = raw.match(/(?:^|\s*\|\s*)เอก\s*:\s*([^|]+)$/);
  const majorFromStr = m && m[1] ? m[1].trim() : '';
  const examGoal = m ? raw.slice(0, m.index).trim() : raw;
  const resolvedMajor = MAJOR_SUB_CATEGORIES_MAP[explicit]
    ? explicit
    : (MAJOR_SUB_CATEGORIES_MAP[majorFromStr] ? majorFromStr : '');
  return { examGoal, major: resolvedMajor };
}

function formatTargetExamWithMajor(examGoal, major) {
  const g = String(examGoal || '').trim();
  const mj = String(major || '').trim();
  if (g && mj) return `${g} | เอก:${mj}`;
  if (mj) return `เอก:${mj}`;
  return g;
}

function getShortMajorLabel(major) {
  const m = String(major || '').trim();
  return MAJOR_SHORT_LABELS[m] || m || 'สังคม';
}

function getUserSelectedMajor() {
  try {
    const active = typeof getActiveProfile === 'function' ? getActiveProfile() : null;
    if (active?.preferred_major && MAJOR_SUB_CATEGORIES_MAP[active.preferred_major]) {
      return active.preferred_major;
    }
    const parsed = active?.target_exams ? parseTargetExamAndMajor(active.target_exams).major : '';
    if (parsed && MAJOR_SUB_CATEGORIES_MAP[parsed]) return parsed;
  } catch {}
  try {
    const lsMajor = localStorage.getItem('quizsilo_preferred_major');
    if (lsMajor && MAJOR_SUB_CATEGORIES_MAP[lsMajor]) return lsMajor;
  } catch {}
  return 'สังคมศึกษา';
}

function filterAnalyticsResByUserMajor(rawRes) {
  if (!rawRes || !Array.isArray(rawRes.categories)) return rawRes;
  const selectedMajor = getUserSelectedMajor();
  const MAJOR_CAT = 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)';

  const filteredCategories = rawRes.categories.map((cat) => {
    if (cat.name !== MAJOR_CAT) return cat;
    const filteredSubs = (cat.subCategories || []).filter(
      (sc) => extractMajorFromSubCategory(sc.name) === selectedMajor
    );
    const total = filteredSubs.reduce((sum, sc) => sum + Number(sc.total || 0), 0);
    const seen = filteredSubs.reduce((sum, sc) => sum + Number(sc.seen || 0), 0);
    const wrong = filteredSubs.reduce((sum, sc) => sum + Number(sc.wrong || 0), 0);
    const unseen = Math.max(0, total - seen);
    const correct = filteredSubs.reduce(
      (sum, sc) => sum + (typeof sc.correct === 'number' ? sc.correct : Math.max(0, Number(sc.seen || 0) - Number(sc.wrong || 0))),
      0
    );
    return {
      ...cat,
      selectedMajor,
      isMajorFiltered: true,
      total,
      seen,
      unseen,
      correct,
      wrong,
      coveragePct: total > 0 ? Math.round((seen / total) * 100) : 0,
      accuracyPct: seen > 0 ? Number(((correct / seen) * 100).toFixed(1)) : null,
      subCategories: filteredSubs
    };
  });

  const totalPool = filteredCategories.reduce((sum, c) => sum + Number(c.total || 0), 0);
  const uniqueSeen = filteredCategories.reduce((sum, c) => sum + Number(c.seen || 0), 0);
  const wrongCount = filteredCategories.reduce((sum, c) => sum + Number(c.wrong || 0), 0);
  const correctTotal = filteredCategories.reduce(
    (sum, c) => sum + (typeof c.correct === 'number' ? c.correct : Math.max(0, Number(c.seen || 0) - Number(c.wrong || 0))),
    0
  );
  const unseenCount = Math.max(0, totalPool - uniqueSeen);
  const coveragePct = totalPool > 0 ? Number(((uniqueSeen / totalPool) * 100).toFixed(1)) : 0;
  const latestAccuracyPct = uniqueSeen > 0 ? Number(((correctTotal / uniqueSeen) * 100).toFixed(1)) : 0;

  return {
    ...rawRes,
    selectedMajor,
    summary: {
      ...(rawRes.summary || {}),
      totalPool,
      uniqueSeen,
      unseenCount,
      wrongCount,
      coveragePct,
      latestAccuracyPct
    },
    categories: filteredCategories
  };
}

function parseAiExplanationPayload(rawText) {
  let body = String(rawText || '').trim();
  let provider = '';
  let label = '';
  let status = '';
  let dbAnswer = '';
  let aiAnswer = '';
  let disputeMode = '';
  let disputeSummary = '';
  const sources = [];

  const metaMatch = body.match(/^\[\[AI_META:([^\]]+)\]\]\s*\n?/);
  if (metaMatch) {
    const parts = String(metaMatch[1] || '').split('|');
    provider = String(parts[0] || '').trim().toLowerCase();
    label = String(parts[1] || '').trim();
    const maybeStatus = String(parts[2] || '').trim().toLowerCase();
    if (maybeStatus === 'verified' || maybeStatus === 'disputed') {
      status = maybeStatus;
    }
    for (let i = 3; i < parts.length; i++) {
      const seg = parts[i];
      const eqIdx = seg.indexOf('=');
      if (eqIdx === -1) continue;
      const k = seg.slice(0, eqIdx).trim();
      const v = seg.slice(eqIdx + 1).trim();
      if (k === 'db') dbAnswer = v;
      else if (k === 'ai') aiAnswer = v;
      else if (k === 'mode') disputeMode = v;
      else if (k === 'note') {
        try { disputeSummary = decodeURIComponent(v); } catch { disputeSummary = v; }
      }
    }
    body = body.slice(metaMatch[0].length).trim();
  }

  const srcMarkerIdx = body.indexOf('\n[[AI_SOURCES]]\n');
  if (srcMarkerIdx !== -1) {
    const srcBlock = body.slice(srcMarkerIdx + '\n[[AI_SOURCES]]\n'.length);
    body = body.slice(0, srcMarkerIdx).trim();
    srcBlock.split('\n').forEach((line) => {
      const u = line.trim();
      if (/^https?:\/\//i.test(u) && !sources.includes(u)) sources.push(u);
    });
  } else if (body.startsWith('[[AI_SOURCES]]\n')) {
    const srcBlock = body.slice('[[AI_SOURCES]]\n'.length);
    body = '';
    srcBlock.split('\n').forEach((line) => {
      const u = line.trim();
      if (/^https?:\/\//i.test(u) && !sources.includes(u)) sources.push(u);
    });
  }

  return { provider, label, status, dbAnswer, aiAnswer, disputeMode, disputeSummary, body, sources };
}

function formatAiExplanationPayload(provider, label, bodyText, sources = [], verifyMeta = null) {
  const cleanBody = String(bodyText || '').trim();
  const validUrls = (Array.isArray(sources) ? sources : [])
    .map((u) => String(u || '').trim())
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 4);

  const metaParts = [provider, label];
  if (verifyMeta?.status === 'verified') {
    metaParts.push('verified');
  } else if (verifyMeta?.status === 'disputed') {
    metaParts.push(
      'disputed',
      `db=${verifyMeta.dbAnswer || ''}`,
      `ai=${verifyMeta.aiAnswer || ''}`,
      `mode=${verifyMeta.disputeMode || 'both_agree'}`,
      `note=${encodeURIComponent(String(verifyMeta.disputeSummary || ''))}`
    );
  }

  let out = `[[AI_META:${metaParts.join('|')}]]\n${cleanBody}`;
  if (validUrls.length > 0) {
    out += `\n\n[[AI_SOURCES]]\n${validUrls.join('\n')}`;
  }
  return out;
}

function shouldUsePerplexityForQuestion(qData) {
  const cat = String(qData?.category || '').split('|')[0].trim();
  const sub = String(qData?.subCategory || qData?.sub_category || '').trim();
  if (
    cat === 'ความรู้และลักษณะการเป็นข้าราชการที่ดี' ||
    cat === 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา' ||
    cat === 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน'
  ) {
    return true;
  }
  if (cat === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' && sub.startsWith('สังคมศึกษา')) {
    return true;
  }
  return false;
}

const SUB_CATEGORIES_MAP = Object.freeze({
  'ความสามารถในการคิดวิเคราะห์': [
    'การคิดวิเคราะห์เชิงภาษา',
    'การคิดวิเคราะห์เชิงนามธรรม',
    'การคิดวิเคราะห์เชิงปริมาณ'
  ],
  'ทักษะภาษาอังกฤษ': [
    'Conversation',
    'Grammar and Structure',
    'Vocabulary',
    'Reading'
  ],
  'ความรู้และลักษณะการเป็นข้าราชการที่ดี': [
    'พ.ร.บ.ระเบียบบริหารราชการแผ่นดิน',
    'พ.ร.ฎ.ว่าด้วยหลักเกณฑ์และวิธีการการบริหารกิจการบ้านเมืองที่ดี',
    'พ.ร.บ.วิธีปฏิบัติราชการทางปกครอง',
    'พ.ร.บ.มาตรฐานทางจริยธรรม',
    'พ.ร.บ.ความรับผิดละเมิดของเจ้าหน้าที่',
    'ป.อาญา พ.ศ. 2499 ในส่วนของความผิดต่อตำแหน่งหน้าที่ราชการ'
  ],
  'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน': [
    'การเปลี่ยนแปลงบริบทของโลก สังคม และเศรษฐกิจพอเพียง',
    'จิตวิทยาพัฒนาการ จิตวิทยาการศึกษา และจิตวิทยาให้คำปรึกษา',
    'หลักสูตร ศาสตร์การสอน และเทคโนโลยีดิจิทัล',
    'การวัดและประเมินผล และการวิจัยในชั้นเรียน',
    'งานประกันคุณภาพการศึกษา'
  ],
  'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)': Object.freeze(Object.values(MAJOR_SUB_CATEGORIES_MAP).flat()),
  'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา': [
    'กฎหมายที่เกี่ยวข้องกับการการศึกษาและบุคลากร',
    'แนวทางการปฏิรูปการศึกษา',
    'ยุทธศาสตร์ชาติ แผนการศึกษาแห่งชาติ นโยบายและจุดเน้นกระทรวงศึกษาธิการ'
  ],
  'ข้อสอบรวมหลายหมวด': [
    'ข้อสอบรวม ภาค ก',
    'ข้อสอบรวม ภาค ข',
    'ข้อสอบรวม ภาค ก และ ภาค ข'
  ]
});

const CATEGORIES_LIST = MAIN_CATEGORIES_LIST;

const ANSWER_NORMALIZE_MAP = Object.freeze({
  A: 'ก', B: 'ข', C: 'ค', D: 'ง', E: 'จ', F: 'ฉ', G: 'ช', H: 'ซ',
  '1': 'ก', '2': 'ข', '3': 'ค', '4': 'ง', '5': 'จ', '6': 'ฉ', '7': 'ช', '8': 'ซ',
  '๑': 'ก', '๒': 'ข', '๓': 'ค', '๔': 'ง', '๕': 'จ', '๖': 'ฉ', '๗': 'ช', '๘': 'ซ'
});

// Shared In-Memory State
const localFilesCache = Object.create(null);
const activeQueueJobs = [];
const pendingExtractionTasks = [];
let isProcessingUploadQueue = false;
let currentSupabaseUser = null;

// Initialize Supabase Client (exposed globally for frontend compatibility)
const sbClient = (() => {
  if (typeof supabase !== 'undefined' && typeof supabase.createClient === 'function') {
    return supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  }
  if (typeof window !== 'undefined' && typeof window.supabase?.createClient === 'function') {
    return window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  }
  return null;
})();

if (typeof window !== 'undefined') {
  window.sbClient = sbClient;
  window.QUIZSILO_MAIN_CATEGORIES = MAIN_CATEGORIES_LIST;
  window.QUIZSILO_SUB_CATEGORIES_MAP = SUB_CATEGORIES_MAP;
  window.QUIZSILO_MAJOR_SUB_CATEGORIES_MAP = MAJOR_SUB_CATEGORIES_MAP;
  window.extractMajorFromSubCategory = extractMajorFromSubCategory;
  window.parseTargetExamAndMajor = parseTargetExamAndMajor;
  window.formatTargetExamWithMajor = formatTargetExamWithMajor;
  window.getShortMajorLabel = getShortMajorLabel;
  window.getUserSelectedMajor = getUserSelectedMajor;
  window.filterAnalyticsResByUserMajor = filterAnalyticsResByUserMajor;
  window.parseAiExplanationPayload = parseAiExplanationPayload;
}

// ==============================================================================
// 2. CORE UTILITIES & HTTP HELPERS
// ==============================================================================
const isHttpEnvironment = () =>
  typeof window !== 'undefined' && Boolean(window.location?.protocol?.startsWith('http'));

const requireSupabaseClient = () => {
  if (!sbClient) throw new Error('sbClient is not initialized');
  return sbClient;
};

const getActiveProfile = (explicitProfile = null) => {
  if (explicitProfile) return explicitProfile;
  if (typeof currentUserProfile !== 'undefined' && currentUserProfile) return currentUserProfile;
  return (typeof window !== 'undefined' && window.currentUserProfile) || null;
};

const setActiveProfile = (profile) => {
  if (typeof window !== 'undefined') {
    window.currentUserProfile = profile;
  }
  if (typeof currentUserProfile !== 'undefined') {
    currentUserProfile = profile;
  }
};

const safeCallGlobal = (fnName, ...args) => {
  try {
    const fn = typeof window !== 'undefined' ? window[fnName] : null;
    if (typeof fn === 'function') return fn(...args);
  } catch (err) {
    console.warn(`Global callback "${fnName}" warning:`, err);
  }
  return undefined;
};

const notifySuccess = (ctx, data) => {
  if (typeof ctx?._successHandler === 'function') ctx._successHandler(data);
  return data;
};

const notifyFailure = (ctx, err, fallbackReturn) => {
  if (typeof ctx?._failureHandler === 'function') ctx._failureHandler(err);
  return fallbackReturn;
};

const resolveUserId = (profile) =>
  profile && !profile.isGuest && profile.uuid ? profile.uuid : null;

function extractApiErrorText(errData, fallback) {
  if (!errData) return fallback;
  if (typeof errData === 'string') return errData;
  const raw = errData.error ?? errData.message ?? errData.details ?? errData;
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object') {
    if (typeof raw.message === 'string') return raw.message;
    if (typeof raw.error === 'string') return raw.error;
    try {
      return JSON.stringify(raw);
    } catch (_) {
      return fallback;
    }
  }
  return fallback;
}

async function fetchJsonApi(url, { method = 'GET', body = null, headers = {} } = {}) {
  if (!isHttpEnvironment()) return null;

  const init = { method, headers: { ...headers } };
  if (body !== null) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  const resp = await fetch(url, init);
  if (!resp.ok) {
    const errData = await resp.json().catch(() => ({}));
    throw new Error(extractApiErrorText(errData, `HTTP ${resp.status}`));
  }
  return resp.json();
}

async function getSupabaseAccessToken() {
  try {
    if (!sbClient || !sbClient.auth || typeof sbClient.auth.getSession !== 'function') return '';
    const { data } = await sbClient.auth.getSession();
    return data?.session?.access_token || '';
  } catch {
    return '';
  }
}

async function callOpenRouterApi(payload, title = 'QuizSilo', extraOptions = {}) {
  let lastErr = null;
  const reqPayload = { ...payload };
  if (typeof reqPayload.model === 'string' && reqPayload.model.startsWith('anthropic/') && reqPayload.response_format) {
    delete reqPayload.response_format;
  }

  // 1. Primary: Vercel Serverless Function (/api/openrouter)
  if (isHttpEnvironment()) {
    try {
      const accessToken = await getSupabaseAccessToken();
      const headers = {
        'Content-Type': 'application/json',
        'X-Title': title,
        'X-QS-Purpose': extraOptions?.purpose || 'general'
      };
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }

      const resp = await fetch('/api/openrouter', {
        method: 'POST',
        headers,
        body: JSON.stringify(reqPayload)
      });
      if (resp.ok) {
        try {
          const usedHeader = resp.headers?.get('X-QS-AI-Used');
          const limitHeader = resp.headers?.get('X-QS-AI-Limit');
          if (usedHeader !== null && typeof getActiveProfile === 'function') {
            const prof = getActiveProfile();
            if (prof && !prof.isGuest) {
              prof.dailyUsage = {
                ...(prof.dailyUsage || {}),
                aiExplainsDone: Number(usedHeader) || 0,
                aiLimit: limitHeader === 'unlimited' ? Infinity : Number(limitHeader || 30)
              };
            }
          }
        } catch {}
        return await resp.json();
      }

      const errData = await resp.json().catch(() => ({}));
      const errMsg = extractApiErrorText(errData, `Vercel API error HTTP ${resp.status}`);

      if (resp.status === 429) {
        const limitErr = new Error(errMsg);
        limitErr.status = 429;
        limitErr.code = errData?.code || 'RATE_LIMITED';
        limitErr.used = errData?.used;
        limitErr.limit = errData?.limit;
        throw limitErr;
      }

      if (
        (resp.status === 404 || /no longer available|not a valid model|does not exist/i.test(errMsg)) &&
        reqPayload?.model &&
        reqPayload.model !== CONFIG.MODEL_FALLBACK
      ) {
        const retryResp = await fetch('/api/openrouter', {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...reqPayload, model: CONFIG.MODEL_FALLBACK })
        });
        if (retryResp.ok) return await retryResp.json();
      }
      lastErr = new Error(errMsg);
    } catch (apiErr) {
      if (apiErr?.status === 429) throw apiErr;
      lastErr = apiErr;
    }
  }

  // 2. Fallback: Direct OpenRouter call if custom key exists in localStorage
  let localKey = '';
  try {
    localKey = typeof localStorage !== 'undefined'
      ? localStorage.getItem(CONFIG.STORAGE_KEYS.OPENROUTER_KEY) || ''
      : '';
  } catch {
    localKey = '';
  }

  if (localKey) {
    const directResp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${localKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': (typeof window !== 'undefined' && window.location?.origin) || '',
        'X-Title': title
      },
      body: JSON.stringify(payload)
    });
    if (directResp.ok) return await directResp.json();

    const directErr = await directResp.text();
    throw new Error(`OpenRouter API Direct Error: ${directErr}`);
  }

  if (lastErr) throw lastErr;
  throw new Error(
    'ยังไม่ได้ตั้งค่า OPENROUTER_API_KEY ใน Vercel Environment Variables กรุณาไปที่ Project Settings > Environment Variables บน Vercel'
  );
}

function normalizeAnswerText(raw) {
  const cleaned = String(raw || '')
    .replace(/[\s.)([\]{}]/g, '')
    .replace(/^ข้อ/, '')
    .trim();
  const upper = cleaned.toUpperCase();
  if (upper === 'FREE' || cleaned === 'ฟรี' || cleaned === 'ข้อฟรี') return 'FREE';
  return ANSWER_NORMALIZE_MAP[upper] || cleaned;
}

function getQuestionFingerprint(q) {
  if (!q) return 'id:unknown';
  const rawQuestionText = String(q.question_text ?? q.text ?? '');
  const hasImg = /\[IMG:[^\]]*\]/i.test(rawQuestionText);
  const cleanedQ = rawQuestionText
    .replace(/\[IMG:[^\]]*\]/gi, '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '')
    .trim()
    .replace(/^(?:ข้อ(?:ที่)?\s*[\d๐-๙]+(?:\s*[.):](?!\d))?\s*|(?:\(\s*[\d๐-๙]+\s*\)|(?:q\.?\s*)?[\d๐-๙]+\s*[.):](?!\d))\s*)/i, '');
  const normQ = cleanedQ.replace(/\s+/g, '').toLowerCase();
  const normA = String(q.choice_a ?? q.a ?? '')
    .replace(/\[IMG:[^\]]*\]/gi, '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
  const normB = String(q.choice_b ?? q.b ?? '')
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

function deduplicateQuestionsPool(questions, statusMap) {
  const list = Array.isArray(questions) ? questions : [];
  const groups = new Map();

  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (!q) continue;
    const fp = getQuestionFingerprint(q);
    let group = groups.get(fp);
    if (!group) {
      group = [];
      groups.set(fp, group);
    }
    group.push(q);
  }

  const canonicalQuestions = [];
  const mergedStatusMap = new Map();
  const hasStatusMap = statusMap instanceof Map;

  const toTimestamp = (iso) => {
    if (!iso) return 0;
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  groups.forEach((group) => {
    let canonical = group[0];
    let bestExplLen = String(canonical.explanation || '').trim().length;

    for (let i = 1; i < group.length; i++) {
      const candidate = group[i];
      const explLen = String(candidate.explanation || '').trim().length;
      if (explLen > 0 && (bestExplLen === 0 || explLen > bestExplLen)) {
        canonical = candidate;
        bestExplLen = explLen;
      }
    }

    canonicalQuestions.push(canonical);

    if (hasStatusMap) {
      let latestStatus = null;
      let latestTs = -1;
      for (let i = 0; i < group.length; i++) {
        const st = statusMap.get(group[i].id);
        if (!st) continue;
        const ts = toTimestamp(st.updatedAt);
        if (
          !latestStatus ||
          ts > latestTs ||
          (ts === latestTs && String(st.updatedAt || '') > String(latestStatus.updatedAt || ''))
        ) {
          latestStatus = st;
          latestTs = ts;
        }
      }
      if (latestStatus) {
        mergedStatusMap.set(canonical.id, latestStatus);
      }
    }
  });

  const duplicateCount = Math.max(0, list.length - canonicalQuestions.length);
  return { canonicalQuestions, mergedStatusMap, duplicateCount };
}

function safeParseJsonString(raw) {
  const cleaned = String(raw || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // fall through to throw
      }
    }
    throw new Error('ไม่สามารถแปลงข้อมูล JSON จาก AI ได้ (ปัญหาโครงสร้าง)');
  }
}

function decodeBase64ToUtf8(base64Str) {
  try {
    const binary = atob(base64Str);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    try {
      return atob(base64Str);
    } catch {
      return '';
    }
  }
}

async function fetchProfilesMap(userIds, seedMap = {}) {
  const map = { ...seedMap };
  const missingIds = [...new Set((userIds || []).filter((id) => id && !map[id]))];
  if (missingIds.length === 0 || !sbClient) return map;

  try {
    const { data: profiles } = await sbClient
      .from('profiles')
      .select('id, nickname, display_name, avatar')
      .in('id', missingIds);
    (profiles || []).forEach((p) => {
      map[p.id] = p;
    });
  } catch (err) {
    console.warn('fetchProfilesMap warning:', err?.message || err);
  }
  return map;
}

async function chunkInsert(table, rows, chunkSize = CONFIG.DB_INSERT_CHUNK_SIZE) {
  const client = requireSupabaseClient();
  for (let i = 0; i < rows.length; i += chunkSize) {
    const { error } = await client.from(table).insert(rows.slice(i, i + chunkSize));
    if (error) throw error;
  }
}

function formatThaiDateTimeShort(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.toLocaleDateString('th-TH')} ${d.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit'
  })}`;
}

// ==============================================================================
// 3. AUTH SERVICE & GUEST DEVICE ID
// ==============================================================================
function getOrCreateGuestDeviceId() {
  const generateId = () => `GUEST-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
  try {
    let deviceId = localStorage.getItem(CONFIG.STORAGE_KEYS.GUEST_DEVICE_ID) || '';
    if (!deviceId) {
      deviceId = generateId();
      localStorage.setItem(CONFIG.STORAGE_KEYS.GUEST_DEVICE_ID, deviceId);
    }
    return deviceId;
  } catch {
    return generateId();
  }
}

function _buildDefaultSubscriptionState() {
  return {
    planCode: 'free',
    status: 'active',
    isPaidActive: false,
    startsAt: null,
    expiresAt: null,
    daysLeft: 0,
    maxPdfFiles: 2,
    maxPdfQuestions: 100
  };
}

function _buildDefaultDailyUsage() {
  return {
    questionsDone: 0,
    aiExplainsDone: 0
  };
}

function buildGuestProfile() {
  return {
    uuid: getOrCreateGuestDeviceId(),
    name: 'ผู้ใช้ทั่วไป (Guest)',
    email: '',
    avatar: '',
    avatarUrl: null,
    role: 'guest',
    scanCredits: 10,
    isGuest: true,
    nickname: '',
    age_group: '',
    occupation: '',
    target_exams: '',
    preferred_major: '',
    referral_source: '',
    is_onboarded: false,
    subscription: _buildDefaultSubscriptionState(),
    dailyUsage: _buildDefaultDailyUsage()
  };
}

const AuthService = {
  async signInWithGoogle() {
    try {
      if (!sbClient) {
        if (typeof Swal !== 'undefined') {
          Swal.fire('ข้อผิดพลาด', 'ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณารีเฟรชหน้าเว็บ', 'error');
        }
        return;
      }
      try {
        localStorage.removeItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE);
        localStorage.setItem('quizsilo_auth_switching', 'true');
      } catch (e) {}
      const { error } = await sbClient.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: { prompt: 'select_account' }
        }
      });
      if (error) throw error;
    } catch (err) {
      console.error('Google Sign In Error:', err);
      if (typeof Swal !== 'undefined') {
        Swal.fire('เข้าสู่ระบบไม่สำเร็จ', err?.message || String(err), 'error');
      }
    }
  },

  async signUpWithEmail(email, password, displayName) {
    try {
      if (!sbClient) throw new Error('ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณารีเฟรชหน้าเว็บ');
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanName = (displayName || '').trim();
      const cleanPass = (password || '').trim();

      if (!cleanEmail || !cleanPass) throw new Error('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน');
      if (cleanPass.length < 6) throw new Error('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');

      try {
        localStorage.removeItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE);
        localStorage.setItem('quizsilo_auth_switching', 'true');
      } catch (e) {}

      const { data, error } = await sbClient.auth.signUp({
        email: cleanEmail,
        password: cleanPass,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            full_name: cleanName || cleanEmail.split('@')[0],
            name: cleanName || cleanEmail.split('@')[0]
          }
        }
      });
      if (error) throw error;

      if (data?.session?.user) {
        await this.syncAuthWithProfile(data.session.user);
      } else {
        try {
          localStorage.removeItem('quizsilo_auth_switching');
        } catch (e) {}
      }
      return { success: true, user: data?.user, session: data?.session };
    } catch (err) {
      console.error('Email Sign Up Error:', err);
      try {
        localStorage.removeItem('quizsilo_auth_switching');
      } catch (e) {}
      throw err;
    }
  },

  async signInWithEmail(email, password) {
    try {
      if (!sbClient) throw new Error('ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณารีเฟรชหน้าเว็บ');
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanPass = (password || '').trim();

      if (!cleanEmail || !cleanPass) throw new Error('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน');

      try {
        localStorage.removeItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE);
        localStorage.setItem('quizsilo_auth_switching', 'true');
      } catch (e) {}

      const { data, error } = await sbClient.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPass
      });
      if (error) throw error;

      if (data?.session?.user) {
        await this.syncAuthWithProfile(data.session.user);
      }
      return { success: true, user: data?.user, session: data?.session };
    } catch (err) {
      console.error('Email Sign In Error:', err);
      try {
        localStorage.removeItem('quizsilo_auth_switching');
      } catch (e) {}
      throw err;
    }
  },

  async resendVerificationEmail(email) {
    if (!sbClient) throw new Error('ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณารีเฟรชหน้าเว็บ');
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('กรุณากรอกอีเมล');
    const { error } = await sbClient.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: { emailRedirectTo: window.location.origin }
    });
    if (error) throw error;
    return { success: true };
  },

  async requestPasswordReset(email) {
    if (!sbClient) throw new Error('ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณารีเฟรชหน้าเว็บ');
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('กรุณากรอกอีเมลที่ต้องการรีเซ็ตรหัสผ่าน');
    const { error } = await sbClient.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin
    });
    if (error) throw error;
    return { success: true };
  },

  async updateUserPassword(newPassword) {
    if (!sbClient) throw new Error('ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณารีเฟรชหน้าเว็บ');
    const cleanPass = (newPassword || '').trim();
    if (cleanPass.length < 6) throw new Error('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
    const { data, error } = await sbClient.auth.updateUser({ password: cleanPass });
    if (error) throw error;
    return { success: true, user: data?.user };
  },

  async signOutUser() {
    try {
      if (sbClient) await sbClient.auth.signOut();
      localStorage.removeItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE);
      localStorage.removeItem('quizsilo_auth_switching');
      try { sessionStorage.removeItem('quizsilo_admin_view_as'); } catch {}
      window.__realAdminProfileSnapshot = null;
    } catch (err) {
      console.error('Sign Out Error:', err);
    } finally {
      window.location.reload();
    }
  },

  async touchHeartbeat(userId) {
    if (!sbClient || !userId) return;
    try {
      await sbClient
        .from('profiles')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', userId);
    } catch {
      // Non-critical presence update
    }
  },

  async resolveEffectiveRole(profile) {
    let role = profile?.role || 'student';
    if (!profile?.id) return role;

    if (window._cachedRoleMap && window._cachedRoleMap[profile.id]) {
      return window._cachedRoleMap[profile.id];
    }

    try {
      if (sbClient) {
        const { data: roleRecords } = await sbClient
          .from('scan_ledger')
          .select('status')
          .eq('user_id', profile.id)
          .like('status', 'SYSTEM_ROLE:%')
          .order('created_at', { ascending: false })
          .limit(1);

        if (roleRecords?.length > 0) {
          role = roleRecords[0].status.replace('SYSTEM_ROLE:', '');
        }
      }
    } catch {
      // Ignore fallback lookup failure
    }
    return role;
  },

  async resolveEffectiveQuota(profile) {
    let bonusFiles = 0;
    let bonusQuestions = 0;
    let resetAt = null;
    if (!profile?.id) return { bonusFiles, bonusQuestions, resetAt };

    if (window._cachedQuotaMap && window._cachedQuotaMap[profile.id]) {
      const p = window._cachedQuotaMap[profile.id];
      return {
        bonusFiles: Number(p.bonusFiles || 0),
        bonusQuestions: Number(p.bonusQuestions || 0),
        resetAt: p.resetAt || null
      };
    }

    // Direct fast query to scan_ledger for this specific user (<50ms)
    try {
      if (sbClient) {
        const { data: quotaRecords } = await sbClient
          .from('scan_ledger')
          .select('status')
          .eq('user_id', profile.id)
          .like('status', 'SYSTEM_QUOTA:%')
          .order('created_at', { ascending: false })
          .limit(1);

        if (quotaRecords?.length > 0) {
          const raw = quotaRecords[0].status.replace('SYSTEM_QUOTA:', '');
          const p = JSON.parse(raw);
          bonusFiles = Number(p.bonusFiles || 0);
          bonusQuestions = Number(p.bonusQuestions || 0);
          resetAt = p.resetAt || null;
          return { bonusFiles, bonusQuestions, resetAt };
        }
      }
    } catch {
      // Ignore fallback lookup failure
    }

    return { bonusFiles, bonusQuestions, resetAt };
  },

  async resolveSubscriptionAndUsage(userId) {
    const defSub = _buildDefaultSubscriptionState();
    const defUsage = _buildDefaultDailyUsage();
    if (!userId || !sbClient) return { subscription: defSub, dailyUsage: defUsage };

    try {
      const bangkokDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      const [subRes, usageRes] = await Promise.all([
        sbClient.from('user_subscriptions').select('*').eq('user_id', userId).maybeSingle(),
        sbClient.from('daily_usage').select('questions_done, ai_explains_done').eq('user_id', userId).eq('usage_date', bangkokDate).maybeSingle()
      ]);

      let subscription = { ...defSub };
      const subRow = !subRes?.error ? subRes?.data : null;
      if (subRow && subRow.plan_code && subRow.plan_code !== 'free') {
        const expMs = subRow.expires_at ? new Date(subRow.expires_at).getTime() : 0;
        const isUnexpired = !subRow.expires_at || (Number.isFinite(expMs) && expMs > Date.now());
        const isActive = subRow.status === 'active' && isUnexpired;
        const daysLeft = isActive && expMs > Date.now()
          ? Math.max(1, Math.ceil((expMs - Date.now()) / 86400000))
          : 0;
        subscription = {
          planCode: isActive ? subRow.plan_code : 'free',
          status: isActive ? 'active' : 'expired',
          isPaidActive: isActive,
          startsAt: subRow.starts_at || null,
          expiresAt: subRow.expires_at || null,
          daysLeft,
          maxPdfFiles: isActive ? Number(subRow.max_pdf_files || 5) : 2,
          maxPdfQuestions: isActive ? Number(subRow.max_pdf_questions || 500) : 100,
          previousPlanCode: subRow.plan_code
        };
      }

      const usageRow = !usageRes?.error ? usageRes?.data : null;
      const dailyUsage = {
        questionsDone: Number(usageRow?.questions_done || 0),
        aiExplainsDone: Number(usageRow?.ai_explains_done || 0)
      };

      return { subscription, dailyUsage };
    } catch {
      return { subscription: defSub, dailyUsage: defUsage };
    }
  },

  async syncAuthWithProfile(authUser) {
    currentSupabaseUser = authUser;

    if (!authUser) {
      setActiveProfile(buildGuestProfile());
      try {
        localStorage.removeItem('quizsilo_auth_switching');
      } catch (e) {}
      if (typeof window !== 'undefined') window._isAuthSyncing = false;
      safeCallGlobal('showAuthSyncLoading', false);
      safeCallGlobal('updateNavbarProfile');
      return;
    }

    const isExplicitSwitch = (typeof localStorage !== 'undefined' && localStorage.getItem('quizsilo_auth_switching') === 'true') || 
                             (typeof window !== 'undefined' && window.location.hash.includes('access_token='));
    const currentProf = getActiveProfile();
    const isSameUser = currentProf && !currentProf.isGuest && currentProf.uuid === authUser.id;

    // Only show the blocking sync overlay if this is a fresh/explicit login or switching accounts!
    if (!isSameUser || isExplicitSwitch) {
      safeCallGlobal('showAuthSyncLoading', true);
      if (typeof window !== 'undefined') window._isAuthSyncing = true;
    }

    // Throttle silent background sync for the same user (maximum once every 3 minutes)
    const now = Date.now();
    if (isSameUser && !isExplicitSwitch) {
      if (now - (window._lastAuthSyncTime || 0) < 180000) {
        return; // Already synced recently, skip!
      }
    }
    if (typeof window !== 'undefined') window._lastAuthSyncTime = now;

    const googlePhotoUrl = authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null;
    const isAdminEmail = authUser.email === CONFIG.ADMIN_EMAIL;
    let optPendingRole = '';
    try { optPendingRole = localStorage.getItem('quizsilo_pending_account_role') || ''; } catch {}

    if (!isSameUser) {
      const optimisticProfile = {
        uuid: authUser.id,
        name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'ผู้ฝึกซ้อม',
        email: authUser.email || '',
        avatar: googlePhotoUrl || '',
        avatarUrl: googlePhotoUrl && googlePhotoUrl.startsWith('http') ? googlePhotoUrl : null,
        role: isAdminEmail ? 'admin' : (optPendingRole === 'tutor' ? 'tutor' : 'student'), // CRITICAL: NEVER inherit admin from previous profile!
        scanCredits: 500,
        bonusFiles: 0,
        bonusQuestions: 0,
        resetAt: null,
        isGuest: false,
        is_onboarded: true,
        subscription: _buildDefaultSubscriptionState(),
        dailyUsage: _buildDefaultDailyUsage()
      };
      setActiveProfile(optimisticProfile);
      try {
        localStorage.setItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE, JSON.stringify(optimisticProfile));
      } catch (e) {}
      safeCallGlobal('updateNavbarProfile');
    }

    try {
      const client = requireSupabaseClient();

      // Parallelize profile query, role resolution, quota lookup, and subscription/daily usage for lightning-fast loading
      const [profileRes, effectiveRole, effectiveQuota, subAndUsage] = await Promise.all([
        client.from('profiles').select('*').eq('id', authUser.id).single(),
        this.resolveEffectiveRole({ id: authUser.id, role: isAdminEmail ? 'admin' : 'student' }),
        this.resolveEffectiveQuota({ id: authUser.id }),
        this.resolveSubscriptionAndUsage(authUser.id)
      ]);

      let profile = profileRes?.data;
      const error = profileRes?.error;

      let pendingRole = '';
      try { pendingRole = localStorage.getItem('quizsilo_pending_account_role') || ''; } catch {}
      const initialNonAdminRole = pendingRole === 'tutor' ? 'tutor' : 'student';

      if (error && error.code === 'PGRST116') {
        const { data: created, error: insertErr } = await client
          .from('profiles')
          .insert({
            id: authUser.id,
            email: authUser.email,
            display_name:
              authUser.user_metadata?.full_name ||
              authUser.user_metadata?.name ||
              authUser.email.split('@')[0],
            avatar: googlePhotoUrl || '',
            role: isAdminEmail ? 'admin' : initialNonAdminRole,
            scan_credits: 500,
            is_onboarded: false,
            last_seen_at: new Date().toISOString()
          })
          .select()
          .single();

        if (!insertErr && created) profile = created;
      } else if (profile && !isAdminEmail && pendingRole === 'tutor' && profile.role === 'student') {
        try {
          await client.from('profiles').update({ role: 'tutor' }).eq('id', profile.id);
          profile.role = 'tutor';
        } catch {}
      }
      try { localStorage.removeItem('quizsilo_pending_account_role'); } catch {}

      if (profile) {
        if (googlePhotoUrl && (!profile.avatar || !profile.avatar.startsWith('http'))) {
          client.from('profiles').update({ avatar: googlePhotoUrl }).eq('id', profile.id).catch(() => {});
          profile.avatar = googlePhotoUrl;
        }

        // Fire heartbeat asynchronously in background without blocking UI
        this.touchHeartbeat(profile.id).catch(() => {});

        const effectiveAvatar =
          profile.avatar?.startsWith('http') ? profile.avatar : googlePhotoUrl || '';
        const parsedTarget = parseTargetExamAndMajor(profile.target_exams, profile.major_subject || '');
        if (parsedTarget.major) {
          try {
            localStorage.setItem('quizsilo_preferred_major', parsedTarget.major);
          } catch {}
        }

        const finalRole = (effectiveRole === 'admin' || effectiveRole === 'assistant_admin')
          ? effectiveRole
          : (profile.role || effectiveRole || 'student');

        const mappedProfile = {
          uuid: profile.id,
          name: profile.nickname || profile.display_name || profile.email.split('@')[0],
          email: profile.email,
          avatar: effectiveAvatar,
          avatarUrl: effectiveAvatar.startsWith('http') ? effectiveAvatar : null,
          role: finalRole,
          bonusFiles: effectiveQuota.bonusFiles,
          bonusQuestions: effectiveQuota.bonusQuestions,
          resetAt: effectiveQuota.resetAt,
          scanCredits: profile.scan_credits ?? 500,
          isGuest: false,
          nickname: profile.nickname || '',
          age_group: profile.age_group || '',
          occupation: profile.occupation || '',
          target_exams: parsedTarget.examGoal,
          preferred_major: parsedTarget.major || '',
          referral_source: profile.referral_source || '',
          is_onboarded: Boolean(profile.is_onboarded),
          subscription: subAndUsage?.subscription || _buildDefaultSubscriptionState(),
          dailyUsage: subAndUsage?.dailyUsage || _buildDefaultDailyUsage()
        };

        setActiveProfile(mappedProfile);
        try {
          localStorage.setItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE, JSON.stringify(mappedProfile));
          localStorage.removeItem('quizsilo_auth_switching');
        } catch {
          // Ignore storage quota errors
        }

        if (typeof window !== 'undefined') window._isAuthSyncing = false;
        safeCallGlobal('showAuthSyncLoading', false);
        safeCallGlobal('updateNavbarProfile');
        safeCallGlobal('checkOnboardingStatus');
        safeCallGlobal('renderBatches'); // Re-renders batches to accurately hide/show admin actions

        // Register device for 3-device concurrent session limit (non-blocking)
        AuthService.registerDeviceSession(mappedProfile.uuid, mappedProfile.role);
      }
    } catch (err) {
      console.error('syncAuthWithProfile error:', err);
      if (typeof window !== 'undefined') window._isAuthSyncing = false;
      safeCallGlobal('showAuthSyncLoading', false);
    }

    const pageDash = typeof document !== 'undefined' ? document.getElementById('page-dashboard') : null;
      if (pageDash && !pageDash.classList.contains('hidden') && (!isSameUser || isExplicitSwitch)) {
        safeCallGlobal('loadUserDashboard', true);
      }
    },

    _getOrCreateDeviceId() {
      const KEY = 'quizsilo_device_id_v1';
      try {
        let id = localStorage.getItem(KEY);
        if (id && id.length >= 8) return id;
        id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(KEY, id);
        return id;
      } catch (_) {
        return 'dev_mem_' + Math.random().toString(36).slice(2, 10);
      }
    },

    _getDeviceLabel() {
      try {
        const ua = navigator.userAgent || '';
        const os = /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
          : /Android/i.test(ua) ? 'Android'
            : /Windows/i.test(ua) ? 'Windows'
              : /Mac OS X/i.test(ua) ? 'macOS'
                : 'Other';
        const br = /Edg\//i.test(ua) ? 'Edge'
          : /Chrome\//i.test(ua) ? 'Chrome'
            : /Safari\//i.test(ua) ? 'Safari'
              : /Firefox\//i.test(ua) ? 'Firefox'
                : 'Browser';
        return `${br} • ${os}`;
      } catch (_) {
        return 'Web Browser';
      }
    },

    async registerDeviceSession(userId, role) {
      if (!sbClient || !userId) return;
      const isStaff = role === 'admin' || role === 'assistant_admin';
      const maxDevices = isStaff ? 10 : 3;
      const deviceId = AuthService._getOrCreateDeviceId();
      const deviceLabel = AuthService._getDeviceLabel();
      try {
        await sbClient.rpc('register_user_device', {
          p_user_id: userId,
          p_device_id: deviceId,
          p_device_label: deviceLabel,
          p_max_devices: maxDevices
        });
        window._lastDeviceHeartbeatAt = Date.now();
      } catch (_) {
        // Silently ignore if SQL migration not yet executed
      }
    },

    async verifyDeviceHeartbeat(userId, role) {
      if (!sbClient || !userId || window._isDeviceEvicting) return;
      if (role === 'admin' || role === 'assistant_admin') return;
      const now = Date.now();
      if (window._lastDeviceHeartbeatAt && (now - window._lastDeviceHeartbeatAt) < 120000) return;
      window._lastDeviceHeartbeatAt = now;

      const deviceId = AuthService._getOrCreateDeviceId();
      try {
        const { data, error } = await sbClient.rpc('heartbeat_user_device', {
          p_user_id: userId,
          p_device_id: deviceId
        });
        if (error) return;
        if (data && data.active === false) {
          window._isDeviceEvicting = true;
          if (typeof Swal !== 'undefined') {
            await Swal.fire({
              icon: 'warning',
              title: 'ออกจากระบบอัตโนมัติ',
              html: '<p class="text-sm text-slate-600">บัญชีนี้มีการเข้าสู่ระบบครบ <b>3 อุปกรณ์</b> แล้ว เครื่องนี้ซึ่งเป็นอุปกรณ์เก่าที่สุดจึงถูกออกจากระบบอัตโนมัติครับ</p><p class="text-xs text-slate-400 mt-2">สามารถเข้าสู่ระบบใหม่ได้ทุกเมื่อ</p>',
              confirmButtonText: 'รับทราบ',
              confirmButtonColor: '#4f46e5',
              allowOutsideClick: false
            });
          }
          await AuthService.signOutUser();
        }
      } catch (_) {
        // Silently ignore network or unmigrated RPC errors
      }
    }
};

// Expose Global Auth Hooks & Presence Monitors
if (typeof window !== 'undefined') {
  window.signInWithGoogle = () => AuthService.signInWithGoogle();
  window.signOutUser = () => AuthService.signOutUser();
  window.signUpWithEmail = (email, pass, name) => AuthService.signUpWithEmail(email, pass, name);
  window.signInWithEmail = (email, pass) => AuthService.signInWithEmail(email, pass);
  window.resendVerificationEmail = (email) => AuthService.resendVerificationEmail(email);
  window.requestPasswordReset = (email) => AuthService.requestPasswordReset(email);
  window.updateUserPassword = (newPass) => AuthService.updateUserPassword(newPass);
  if (typeof window.handleGoogleLogin !== 'function') {
    window.handleGoogleLogin = window.signInWithGoogle;
  }

  setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const prof = getActiveProfile();
    if (prof && !prof.isGuest && prof.uuid) {
      AuthService.touchHeartbeat(prof.uuid);
      AuthService.verifyDeviceHeartbeat(prof.uuid, prof.role);
    }
  }, CONFIG.HEARTBEAT_INTERVAL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const prof = getActiveProfile();
      if (prof && !prof.isGuest && prof.uuid) {
        AuthService.verifyDeviceHeartbeat(prof.uuid, prof.role);
      }
    }
  });

  const initAuthSync = async () => {
    if (!sbClient) return;
    try {
      const { data: { session } } = await sbClient.auth.getSession();
      await AuthService.syncAuthWithProfile(session?.user || null);

      sbClient.auth.onAuthStateChange(async (event, nextSession) => {
        if (event === 'TOKEN_REFRESHED') {
          currentSupabaseUser = nextSession?.user || null;
          return;
        }
        await AuthService.syncAuthWithProfile(nextSession?.user || null);
        if (event === 'PASSWORD_RECOVERY') {
          setTimeout(() => {
            if (typeof window.openSetNewPasswordDialog === 'function') {
              window.openSetNewPasswordDialog();
            }
          }, 350);
        }
      });
    } catch (err) {
      console.warn('Auth check error:', err);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAuthSync);
  } else {
    initAuthSync();
  }
}

// ==============================================================================
// 4. BATCHES & QUESTIONS SERVICE
// ==============================================================================
const BatchesQuestionsService = {
  async getExamBatches() {
    try {
      let batches = null;
      let profileMap = {};

      // 1. Prefer Serverless API
      try {
        const apiData = await fetchJsonApi('/api/batches?op=list');
        if (apiData?.success && Array.isArray(apiData.batches)) {
          batches = apiData.batches;
          profileMap = apiData.profileMap || {};
          if (apiData.quotaMap) window._cachedQuotaMap = apiData.quotaMap;
          if (apiData.roleMap) window._cachedRoleMap = apiData.roleMap;

          // Sync current active profile quota and role immediately (skip when Admin is in View-As simulation)
          const activeProf = getActiveProfile();
          if (activeProf && activeProf.uuid && !activeProf._isSimulated) {
            let changed = false;
            if (apiData.quotaMap && apiData.quotaMap[activeProf.uuid]) {
              const q = apiData.quotaMap[activeProf.uuid];
              activeProf.bonusFiles = q.bonusFiles || 0;
              activeProf.bonusQuestions = q.bonusQuestions || 0;
              activeProf.resetAt = q.resetAt || null;
              changed = true;
            }
            if (apiData.roleMap && apiData.roleMap[activeProf.uuid]) {
              activeProf.role = apiData.roleMap[activeProf.uuid];
              changed = true;
            }
            if (changed) {
              setActiveProfile(activeProf);
              try {
                localStorage.setItem(CONFIG.STORAGE_KEYS.ACTIVE_PROFILE, JSON.stringify(activeProf));
              } catch (e) {}
              if (typeof currentUserProfile !== 'undefined' && currentUserProfile && currentUserProfile.uuid === activeProf.uuid) {
                currentUserProfile.bonusFiles = activeProf.bonusFiles;
                currentUserProfile.bonusQuestions = activeProf.bonusQuestions;
                currentUserProfile.resetAt = activeProf.resetAt;
                currentUserProfile.role = activeProf.role;
              }
              if (typeof updateUserTierAndQuotaUI === 'function') {
                updateUserTierAndQuotaUI();
              }
            }
          }
        }
      } catch (apiErr) {
        console.warn('/api/batches?op=list failed, falling back to direct client query:', apiErr);
      }

      // 2. Fallback to direct Supabase query (exclude heavy source_files blob)
      if (!batches) {
        const client = requireSupabaseClient();
        let { data, error } = await client
          .from('batches')
          .select('id,user_id,batch_name,batch_category,total_questions,is_verified,file_type,created_at,updated_at,public_folder,personal_folder,visibility,share_code,room_ids,batch_meta')
          .order('created_at', { ascending: false });
        if (error) {
          const leg = await client
            .from('batches')
            .select('id,user_id,batch_name,batch_category,total_questions,is_verified,file_type,created_at,updated_at,public_folder,personal_folder,visibility,share_code,room_ids')
            .order('created_at', { ascending: false });
          data = leg.data;
          error = leg.error;
        }
        if (error) throw error;
        batches = data || [];
        profileMap = await fetchProfilesMap(batches.map((b) => b.user_id));
      }

      // Cache source_files in memory for instant Review preview
      batches.forEach((b) => {
        if (Array.isArray(b.source_files)) {
          b.source_files.forEach((f) => {
            if (f?.id) localFilesCache[f.id] = f;
          });
        }
      });

      // Fetch attempted profiles per batch (Admin-only: regular users use Pool view and do not display batch attempt avatars)
      let batchAttemptsMap = {};
      const _curProfForAttempts = getActiveProfile();
      const _needsBatchAttempts = Boolean(
        _curProfForAttempts &&
        (_curProfForAttempts.role === 'admin' || _curProfForAttempts.role === 'assistant_admin')
      );
      if (_needsBatchAttempts) {
        try {
          const atData = await fetchJsonApi('/api/batches?op=attempts');
          if (atData?.batchAttempts) {
            batchAttemptsMap = atData.batchAttempts;
          }
        } catch (atErr) {
          console.warn('Could not fetch /api/batches?op=attempts:', atErr);
        }
      }

      if (_needsBatchAttempts && Object.keys(batchAttemptsMap).length === 0 && sbClient) {
        try {
          const { data: attempts } = await sbClient
            .from('exam_attempts')
            .select('batch_id, user_id, score, total_questions, percent');

          if (attempts?.length > 0) {
            const attProfMap = await fetchProfilesMap(
              attempts.map((a) => a.user_id),
              profileMap
            );
            attempts.forEach((a) => {
              if (!a.batch_id || !a.user_id) return;
              if (!batchAttemptsMap[a.batch_id]) batchAttemptsMap[a.batch_id] = [];
              if (batchAttemptsMap[a.batch_id].some((x) => x.userId === a.user_id)) return;

              const prof = attProfMap[a.user_id];
              batchAttemptsMap[a.batch_id].push({
                userId: a.user_id,
                name: prof?.nickname || prof?.display_name || 'ผู้ใช้',
                avatar: prof?.avatar || '',
                percent: `${Number(a.percent || 0).toFixed(0)}%`,
                scoreText: `${a.score || 0}/${a.total_questions || 0}`
              });
            });
          }
        } catch (directErr) {
          console.warn('Direct attempt query fallback info:', directErr?.message || directErr);
        }
      }

      const activeProf = getActiveProfile();
      const currentUserId = activeProf?.uuid || null;
      const myAttemptsMap = {};

      if (currentUserId && sbClient) {
        try {
          const { data: myAttempts } = await sbClient
            .from('exam_attempts')
            .select('batch_id, score, total_questions, percent, time_spent_str, created_at')
            .eq('user_id', currentUserId)
            .order('created_at', { ascending: false });

          if (myAttempts && myAttempts.length > 0) {
            myAttempts.forEach((att) => {
              if (att.batch_id && !myAttemptsMap[att.batch_id]) {
                myAttemptsMap[att.batch_id] = att;
              }
            });
          }
        } catch (myAttErr) {
          console.warn('Could not load user attempts for batches:', myAttErr);
        }
      }

      const mapped = batches.map((b, idx) => {
        const uploader = profileMap[b.user_id];
        const bm = (b.batch_meta && typeof b.batch_meta === 'object') ? b.batch_meta : null;
        const sourceFileIds = Array.isArray(bm?.file_ids)
          ? bm.file_ids
          : (Array.isArray(b.source_files) ? b.source_files.filter(f => f && f.id).map((f) => f.id) : []);
        const metaObj = bm || (Array.isArray(b.source_files) ? (b.source_files.find(f => f && f._meta) || {}) : {});
        const isHidden = Boolean(metaObj.is_hidden);
        const isFeatured = Boolean(metaObj.is_featured);
        const autoHidden = Boolean(metaObj.auto_hidden || Number(metaObj.flag_count) >= 10);
        const flagCount = Number(metaObj.flag_count || 0);
        const ratingAvg = Number(metaObj.rating_avg || 0);
        const ratingCount = Number(metaObj.rating_count || 0);
        const totalQ = b.total_questions || 0;
        const isAllVerified = Boolean(b.is_verified);

        const myAttempt = b.id ? myAttemptsMap[b.id] : null;
        const myAttemptDate = myAttempt
          ? `${formatThaiDateTimeShort(myAttempt.created_at)}|${myAttempt.time_spent_str || ''}`
          : '-';
        const myCorrect = myAttempt ? myAttempt.score : '-';
        const myWrong = myAttempt ? Math.max(0, (myAttempt.total_questions || totalQ) - (myAttempt.score || 0)) : '-';
        const myScorePercent = myAttempt ? `${Number(myAttempt.percent || 0).toFixed(1)}%` : '-';

        return {
          rowIndex: idx + 1,
          batchId: b.id,
          userId: b.user_id,
          batchName: b.batch_name,
          createdAt: new Date(b.created_at).toLocaleDateString('th-TH'),
          rawCreatedAt: b.created_at,
          totalQuestions: totalQ,
          lastAttemptDate: myAttemptDate,
          correctCount: myCorrect,
          wrongCount: myWrong,
          scorePercent: myScorePercent,
          batchCategory: b.batch_category,
          publicFolder: b.public_folder || null,
          personalFolder: b.personal_folder || null,
          sourceSummary: 'Supabase Cloud',
          fileType: b.file_type || 'DOCUMENT',
          savedState: '',
          sourceFiles: JSON.stringify(sourceFileIds),
          isVerified: isAllVerified,
          verifiedSummary: isAllVerified ? `${totalQ}/${totalQ}` : `0/${totalQ}`,
          isCustomQuiz: b.file_type === 'CUSTOM_QUIZ',
          isHidden: isHidden,
          isFeatured: isFeatured,
          autoHidden: autoHidden,
          flagCount: flagCount,
          ratingAvg: ratingAvg,
          ratingCount: ratingCount,
          visibility: b.visibility || 'public',
          shareCode: b.share_code || null,
          uploader: {
            avatar: uploader?.avatar?.startsWith('http') ? uploader.avatar : uploader?.avatar || '',
            name: uploader?.nickname || uploader?.display_name || 'ระบบส่วนกลาง'
          },
          attemptedProfiles: batchAttemptsMap[b.id] || []
        };
      });

      return notifySuccess(this, mapped);
    } catch (err) {
      console.error('getExamBatches error:', err);
      return notifyFailure(this, err);
    }
  },

  async getQuestionsByIds(questionIds) {
    try {
      const ids = Array.isArray(questionIds) ? questionIds.filter(Boolean) : [];
      if (ids.length === 0) return notifySuccess(this, []);
      const client = requireSupabaseClient();

      // Fetch questions in chunks of 100 to avoid URL length limits
      const fetched = [];
      for (let i = 0; i < ids.length; i += 100) {
        const slice = ids.slice(i, i + 100);
        const { data, error } = await client
          .from('questions')
          .select('*')
          .in('id', slice);
        if (error) throw error;
        if (Array.isArray(data)) fetched.push(...data);
      }

      const byId = Object.create(null);
      const batchIdSet = new Set();
      fetched.forEach((q) => {
        byId[q.id] = q;
        if (q.batch_id) batchIdSet.add(q.batch_id);
      });

      const batchNameMap = Object.create(null);
      if (batchIdSet.size > 0) {
        const { data: bRows } = await client
          .from('batches')
          .select('id, batch_name, batch_category')
          .in('id', [...batchIdSet]);
        (bRows || []).forEach((b) => {
          batchNameMap[b.id] = {
            batch_name: b.batch_name || 'ชุดข้อสอบ',
            cleanCat: (b.batch_category || 'ทั่วไป').split('|')[0].trim() || 'ทั่วไป'
          };
        });
      }

      const ordered = ids
        .map((id) => byId[id])
        .filter(Boolean)
        .map((q, idx) => {
          const bInfo = batchNameMap[q.batch_id] || {};
          return {
            row: idx + 1,
            id: q.id,
            qNo: String(idx + 1),
            origQNo: String(q.question_no || idx + 1),
            batchId: q.batch_id,
            originBatchId: q.batch_id,
            originBatchName: bInfo.batch_name || 'ชุดข้อสอบ',
            category: q.category || bInfo.cleanCat || 'ทั่วไป',
            subCategory: q.sub_category || '',
            text: q.question_text,
            a: q.choice_a || '',
            b: q.choice_b || '',
            c: q.choice_c || '',
            d: q.choice_d || '',
            e: q.choice_e || '',
            f: q.choice_f || '',
            g: q.choice_g || '',
            h: q.choice_h || '',
            answer: q.answer || 'ก',
            sourceType: q.source_type || 'เฉลยไฟล์',
            explanation: q.explanation || '',
            explanation_pro: q.explanation_pro || '',
            verifyLevel: Number(q.verify_level || (q.source_type === 'ยืนยันแล้ว (2 ชั้น)' ? 2 : 1)),
            isVerified: true,
            isFreeQuestion: Boolean(q.is_free_question)
          };
        });

      return notifySuccess(this, ordered);
    } catch (err) {
      console.error('getQuestionsByIds error:', err);
      return notifyFailure(this, err, []);
    }
  },

  async getQuestionsByBatch(batchId) {
    try {
      const client = requireSupabaseClient();

      let isBatchVerified = false;
      try {
        const { data: batchData } = await client
          .from('batches')
          .select('id, is_verified')
          .eq('id', batchId)
          .single();
        isBatchVerified = Boolean(batchData?.is_verified);
      } catch (be) {
        console.warn('Could not read batch verification state:', be?.message || be);
      }

      const { data, error } = await client
        .from('questions')
        .select('*')
        .eq('batch_id', batchId)
        .order('question_no', { ascending: true });
      if (error) throw error;

      const mapped = (data || []).map((q, idx) => ({
        row: idx + 1,
        id: q.id,
        qNo: String(q.question_no || idx + 1),
        batchId: q.batch_id,
        category: q.category || '',
        subCategory: q.sub_category || '',
        text: q.question_text,
        a: q.choice_a || '',
        b: q.choice_b || '',
        c: q.choice_c || '',
        d: q.choice_d || '',
        e: q.choice_e || '',
        f: q.choice_f || '',
        g: q.choice_g || '',
        h: q.choice_h || '',
        answer: q.answer || 'ก',
        sourceType: q.source_type || 'เฉลยไฟล์',
        explanation: q.explanation || '',
        explanation_pro: q.explanation_pro || '',
        verifyLevel: Number(q.verify_level || (q.source_type === 'ยืนยันแล้ว (2 ชั้น)' ? 2 : (isBatchVerified || q.source_type === 'ยืนยันแล้ว' ? 1 : 0))),
        lastResult: '',
        userChoice: '',
        isVerified: isBatchVerified ? true : q.source_type === 'ยืนยันแล้ว',
        isFreeQuestion: Boolean(q.is_free_question)
      }));

      return notifySuccess(this, mapped);
    } catch (err) {
      console.error('getQuestionsByBatch error:', err);
      return notifyFailure(this, err);
    }
  },

  async deleteExamBatch(batchId, userProfile) {
    try {
      try {
        const data = await fetchJsonApi('/api/batches?op=delete', {
          method: 'POST',
          body: { batchId, userProfile }
        });
        if (data) {
          window.__quizsiloPoolMetaCache = null;
          return notifySuccess(this, data);
        }
      } catch (apiErr) {
        console.warn('/api/batches?op=delete error, falling back to direct delete:', apiErr);
      }

      if (sbClient) {
        await sbClient.from('questions').delete().eq('batch_id', batchId);
        await sbClient.from('exam_attempts').delete().eq('batch_id', batchId);
        await sbClient.from('batches').delete().eq('id', batchId);
      }

      return notifySuccess(this, { success: true });
    } catch (err) {
      console.error('deleteExamBatch error:', err);
      return notifyFailure(this, err);
    }
  },

  deleteMyBatch(batchId, userProfile) {
    return BatchesQuestionsService.deleteExamBatch.call(this, batchId, userProfile);
  },

  async saveVirtualBatchToLibrary(customName, batchCategory, sourceSummary, questions, examResult, userProfile) {
    try {
      const client = requireSupabaseClient();
      const batchId = `BATCH-${Date.now()}`;
      const userId = resolveUserId(userProfile);
      const safeQuestions = Array.isArray(questions) ? questions : [];

      const { error: batchErr } = await client.from('batches').insert({
        id: batchId,
        user_id: userId,
        batch_name: customName || 'ชุดข้อสอบคัดสรรพิเศษ',
        batch_category: batchCategory || 'ทั่วไป',
        total_questions: safeQuestions.length,
        file_type: 'CUSTOM_QUIZ',
        source_files: [],
        is_verified: true
      });
      if (batchErr) throw batchErr;

      const questionRows = safeQuestions.map((q, idx) => ({
        id: `${batchId}-Q${idx + 1}`,
        batch_id: batchId,
        question_no: idx + 1,
        question_text: q.text || q.question_text || '',
        choice_a: q.a || q.choice_a || '',
        choice_b: q.b || q.choice_b || '',
        choice_c: q.c || q.choice_c || '',
        choice_d: q.d || q.choice_d || '',
        choice_e: q.e || q.choice_e || '',
        choice_f: q.f || q.choice_f || '',
        choice_g: q.g || q.choice_g || '',
        choice_h: q.h || q.choice_h || '',
        answer: q.answer || 'ก',
        source_type: 'เฉลยไฟล์',
        explanation: q.explanation || '',
        is_free_question: Boolean(q.isFreeQuestion)
      }));

      await chunkInsert('questions', questionRows);
      return notifySuccess(this, { success: true, batchId, batchName: customName });
    } catch (err) {
      console.error('saveVirtualBatchToLibrary error:', err);
      return notifyFailure(this, err);
    }
  },

  async getFileBase64ForReview(fileId) {
    const buildFileResult = (fileObj) => ({
      success: true,
      dataUri: fileObj.dataUri || fileObj.data || '',
      mimeType: fileObj.mimeType || 'text/plain',
      fileName: fileObj.name || 'ไฟล์ต้นฉบับ'
    });

    try {
      if (localFilesCache[fileId]) {
        return notifySuccess(this, buildFileResult(localFilesCache[fileId]));
      }

      if (sbClient) {
        let batchId = String(fileId).split('-FILE-')[0];
        if (batchId === fileId) batchId = String(fileId).split('-f')[0];

        let matchedFile = null;
        if (batchId && batchId !== fileId) {
          const { data: batch } = await sbClient
            .from('batches')
            .select('source_files')
            .eq('id', batchId)
            .single();
          if (Array.isArray(batch?.source_files)) {
            matchedFile = batch.source_files.find((f) => f.id === fileId) || null;
          }
        }

        if (!matchedFile) {
          const { data: batches } = await sbClient
            .from('batches')
            .select('source_files')
            .not('source_files', 'is', null)
            .limit(20);

          for (const b of batches || []) {
            if (Array.isArray(b.source_files)) {
              const found = b.source_files.find((f) => f.id === fileId);
              if (found) {
                matchedFile = found;
                break;
              }
            }
          }
        }

        if (matchedFile) {
          localFilesCache[fileId] = matchedFile;
          return notifySuccess(this, buildFileResult(matchedFile));
        }
      }

      return notifySuccess(this, { success: false, message: 'ไม่พบไฟล์ต้นฉบับในระบบ' });
    } catch (err) {
      console.error('getFileBase64ForReview error:', err);
      const errRes = { success: false, message: err?.message || 'ไม่สามารถดึงไฟล์ได้' };
      return notifyFailure(this, errRes, errRes);
    }
  },

  getFilePreview(fileId) {
    return BatchesQuestionsService.getFileBase64ForReview.call(this, fileId);
  },

  async saveReviewedQuestions(batchId, updatedData, verifiedRows, extraMeta) {
    try {
      try {
        const apiRes = await fetchJsonApi('/api/batches?op=review_save', {
          method: 'POST',
          body: {
            batchId,
            updatedData,
            verifiedRows,
            extraMeta,
            userProfile: getActiveProfile()
          }
        });
        if (apiRes?.success) {
          window.__quizsiloPoolMetaCache = null;
          return notifySuccess(this, apiRes);
        }
      } catch (apiErr) {
        console.warn('/api/batches?op=review_save failed, falling back to direct client update:', apiErr);
      }

      const client = requireSupabaseClient();
      const safeData = Array.isArray(updatedData) ? updatedData : [];
      const verifiedSet = new Set((verifiedRows || []).map((r) => String(r)));
      const verifiedCount = verifiedSet.size;
      const totalQ = safeData.length;
      const isBatchAllVerified = totalQ > 0 && verifiedCount === totalQ;

      const batchUpdatePayload = {
        is_verified: isBatchAllVerified,
        total_questions: totalQ,
        updated_at: new Date().toISOString(),
        ...(extraMeta?.batchName ? { batch_name: extraMeta.batchName } : {}),
        ...(extraMeta?.batchCategory ? { batch_category: extraMeta.batchCategory } : {})
      };

      const { error: batchErr } = await client
        .from('batches')
        .update(batchUpdatePayload)
        .eq('id', batchId);
      if (batchErr) console.warn('Update batch error:', batchErr);

      for (const q of safeData) {
        const isVerified = verifiedSet.has(String(q.row));
        const updatePayload = {
          ...(q.category ? { category: q.category } : {}),
          ...(q.subCategory !== undefined && q.subCategory !== '' ? { sub_category: q.subCategory } : {}),
          question_text: q.text,
          choice_a: q.a || '',
          choice_b: q.b || '',
          choice_c: q.c || '',
          choice_d: q.d || '',
          choice_e: q.e || '',
          choice_f: q.f || '',
          choice_g: q.g || '',
          choice_h: q.h || '',
          answer: q.answer,
          source_type: isVerified ? 'ยืนยันแล้ว' : q.sourceType || 'รอตรวจ',
          is_free_question: Boolean(q.isFreeQuestion || q.isFree || q.answer === 'FREE')
        };

        if (q.id) {
          await client.from('questions').update(updatePayload).eq('id', q.id);
        } else {
          await client
            .from('questions')
            .update(updatePayload)
            .match({ batch_id: batchId, question_no: parseInt(q.row, 10) });
        }
      }

      return notifySuccess(this, {
        success: true,
        message: 'บันทึกการตรวจสอบและแก้ไขเรียบร้อยแล้ว',
        updatedBatchName: extraMeta?.batchName,
        updatedBatchCategory: extraMeta?.batchCategory,
        verifiedSummary: `${verifiedCount}/${totalQ}`
      });
    } catch (err) {
      console.error('saveReviewedQuestions error:', err);
      const fail = { success: false, message: err?.message || String(err) };
      return notifyFailure(this, fail, fail);
    }
  },

  async predictSubCategoryWithAi(mainCategory, questionText, choicesObj = null, majorHint = '') {
    try {
      const effectiveMajor =
        mainCategory === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' && majorHint && MAJOR_SUB_CATEGORIES_MAP[majorHint]
          ? majorHint
          : '';
      const allowed = effectiveMajor
        ? MAJOR_SUB_CATEGORIES_MAP[effectiveMajor]
        : (SUB_CATEGORIES_MAP[mainCategory] || []);
      if (allowed.length === 0) {
        return notifySuccess(this, { success: true, subCategory: 'ทั่วไป' });
      }
      const choicesStr = choicesObj
        ? ['a', 'b', 'c', 'd'].map((k, idx) => choicesObj[k] ? `${['ก', 'ข', 'ค', 'ง'][idx]}. ${choicesObj[k]}` : '').filter(Boolean).join('\n')
        : '';
      const prompt = [
        `เลือก "หมวดย่อย" ที่ตรงกับข้อสอบนี้มากที่สุด 1 ชื่อ จากรายการต่อไปนี้เท่านั้น (ตอบเฉพาะชื่อหมวดย่อยตรงตัวอักษรทุกตัว ห้ามมีคำอธิบายเพิ่ม):`,
        `หมวดหลัก: ${mainCategory}${effectiveMajor ? ` (วิชาเอก: ${effectiveMajor})` : ''}`,
        `รายการหมวดย่อยที่อนุญาต: ${JSON.stringify(allowed)}`,
        '',
        `โจทย์: ${String(questionText || '').slice(0, 800)}`,
        choicesStr
      ].join('\n');

      const resJson = await callOpenRouterApi(
        {
          model: CONFIG.MODEL_SOLVER,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0,
          max_tokens: 120,
          reasoning: { enabled: false }
        },
        'QuizSilo Auto SubCategory'
      );
      const rawReply = String(resJson?.choices?.[0]?.message?.content || '').trim().replace(/^["'`]+|["'`]+$/g, '');
      const exact = allowed.find((s) => s === rawReply || rawReply.includes(s));
      const fallback = normalizeQuestionCategoryAndSub(mainCategory, rawReply, questionText || '', effectiveMajor).subCategory;
      return notifySuccess(this, { success: true, subCategory: exact || fallback || allowed[0] });
    } catch (err) {
      console.warn('predictSubCategoryWithAi fallback:', err);
      const fallback = normalizeQuestionCategoryAndSub(mainCategory, '', questionText || '', majorHint).subCategory;
      return notifySuccess(this, { success: true, subCategory: fallback });
    }
  },

  async saveQuickEditedQuestions(items, userProfile = null) {
    try {
      const list = Array.isArray(items) ? items.map((x) => ({ ...x })) : [];
      if (list.length === 0) {
        return notifySuccess(this, { success: true, updatedCount: 0, resolvedItems: [] });
      }

      const resolveAllowedForItem = (it) => {
        if (it.category === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)') {
          const hint = (it.majorHint && MAJOR_SUB_CATEGORIES_MAP[it.majorHint])
            ? it.majorHint
            : extractMajorFromSubCategory(it.subCategory);
          if (hint && MAJOR_SUB_CATEGORIES_MAP[hint]) {
            return { allowed: MAJOR_SUB_CATEGORIES_MAP[hint], majorHint: hint };
          }
        }
        return { allowed: SUB_CATEGORIES_MAP[it.category] || [], majorHint: '' };
      };

      // 1. Batch AI classification for any items marked autoAiSubCategory === true (1 single API call!)
      const autoItems = list
        .map((it, idx) => ({ it, idx }))
        .filter(({ it }) => it.autoAiSubCategory && Array.isArray(SUB_CATEGORIES_MAP[it.category]) && SUB_CATEGORIES_MAP[it.category].length > 0);

      if (autoItems.length > 0) {
        try {
          const lines = autoItems.map(({ it }, i) => {
            const { allowed } = resolveAllowedForItem(it);
            const qSnippet = String(it.text || '').replace(/\s+/g, ' ').slice(0, 350);
            return `[${i}] หมวดหลัก: ${it.category} | ตัวเลือกหมวดย่อย: ${JSON.stringify(allowed)} | โจทย์: ${qSnippet}`;
          }).join('\n');

          const prompt = [
            'จัดหมวดย่อย (sub_category) ให้ข้อสอบแต่ละข้อด้านล่าง โดยเลือกชื่อที่ตรงตัวอักษร 100% จาก "ตัวเลือกหมวดย่อย" ของข้อนั้นเท่านั้น',
            'ตอบกลับเป็น JSON Array ของสตริงเรียงตามลำดับดัชนี [0..N-1] เท่านั้น ห้ามมีข้อความอื่น:',
            '',
            lines
          ].join('\n');

          const resJson = await callOpenRouterApi(
            {
              model: CONFIG.MODEL_SOLVER,
              messages: [{ role: 'user', content: prompt }],
              temperature: 0,
              max_tokens: 1024,
              reasoning: { enabled: false }
            },
            'QuizSilo Batch Auto SubCategory'
          );
          const rawTxt = String(resJson?.choices?.[0]?.message?.content || '').trim();
          const m = rawTxt.match(/\[[\s\S]*\]/);
          const parsed = m ? JSON.parse(m[0]) : null;
          if (Array.isArray(parsed)) {
            autoItems.forEach(({ it }, i) => {
              const { allowed, majorHint } = resolveAllowedForItem(it);
              const aiVal = String(parsed[i] || '').trim();
              const exact = allowed.find((s) => s === aiVal || aiVal.includes(s));
              it.subCategory = exact || normalizeQuestionCategoryAndSub(it.category, aiVal, it.text || '', majorHint).subCategory;
            });
          }
        } catch (aiErr) {
          console.warn('Batch AI subCategory fallback to keyword rules:', aiErr);
        }

        // Guarantee every auto item has a valid canonical subCategory
        autoItems.forEach(({ it }) => {
          const { allowed, majorHint } = resolveAllowedForItem(it);
          if (!allowed.includes(it.subCategory)) {
            it.subCategory = normalizeQuestionCategoryAndSub(it.category, it.subCategory || '', it.text || '', majorHint).subCategory;
          }
        });
      }

      // 2. Single batch PATCH request via /api/batch-flag -> bulk_update_questions
      const activeProfile = getActiveProfile(userProfile);
      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'bulk_update_questions',
          items: list,
          userProfile: activeProfile
        }
      });

      if (apiRes && apiRes.success) {
        return notifySuccess(this, { ...apiRes, resolvedItems: list });
      }
      throw new Error(apiRes?.error || 'บันทึกการแก้ไขไม่สำเร็จ');
    } catch (err) {
      console.error('saveQuickEditedQuestions error:', err);
      return notifyFailure(this, err);
    }
  },

  async deleteSingleQuestion(batchId, row, questionId = null, questionIndex = null, userProfile = null) {
    return BatchesQuestionsService.deleteMultipleQuestions.call(
      this,
      batchId,
      [{ id: questionId || null, row, index: questionIndex }],
      userProfile
    );
  },

  async deleteMultipleQuestions(batchId, items, userProfile = null) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const list = Array.isArray(items) ? items : [];
      if (!batchId || list.length === 0) {
        return notifySuccess(this, { success: false, message: 'ไม่พบรายการข้อสอบที่ต้องการลบ' });
      }

      // 1. Primary: Serverless API (/api/batch-flag -> delete_questions) so flags & batch metadata stay in sync
      try {
        const apiRes = await fetchJsonApi('/api/batch-flag', {
          method: 'POST',
          body: {
            batchId,
            flag: 'delete_questions',
            items: list,
            userProfile: activeProfile
          }
        });
        if (apiRes && apiRes.success) {
          return notifySuccess(this, apiRes);
        }
      } catch (apiErr) {
        console.warn('/api/batch-flag delete_questions fallback to direct delete:', apiErr);
      }

      // 2. Fallback: Direct Supabase client delete
      const client = requireSupabaseClient();
      for (const it of list) {
        if (it.id) {
          await client.from('questions').delete().eq('id', it.id).eq('batch_id', batchId);
        } else if (it.row !== undefined && it.row !== null) {
          await client.from('questions').delete().match({ batch_id: batchId, question_no: parseInt(it.row, 10) });
        }
      }

      const { data: remaining } = await client
        .from('questions')
        .select('source_type')
        .eq('batch_id', batchId);

      const newTotal = (remaining || []).length;
      const verifiedCount = (remaining || []).filter((q) => q.source_type === 'ยืนยันแล้ว').length;

      await client.from('batches').update({ total_questions: newTotal }).eq('id', batchId);

      return notifySuccess(this, {
        success: true,
        deletedCount: list.length,
        newTotal,
        newSummary: `${verifiedCount}/${newTotal}`
      });
    } catch (err) {
      console.error('deleteMultipleQuestions error:', err);
      return notifyFailure(this, err);
    }
  },

  async toggleBatchFlag(batchId, flag, value, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          batchId,
          flag,
          value,
          adminProfile: activeProfile
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'Failed to toggle flag');
    } catch (err) {
      console.error('toggleBatchFlag error:', err);
      return notifyFailure(this, err);
    }
  },

  async submitBatchRating(batchId, rating, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userIdentifier = activeProfile?.uuid || activeProfile?.email || (typeof localStorage !== 'undefined' ? localStorage.getItem(CONFIG.STORAGE_KEYS.GUEST_DEVICE_ID) : 'guest');
      const raterName = activeProfile?.nickname || activeProfile?.name || 'ผู้เรียน';

      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          batchId,
          flag: 'rate',
          rating,
          userIdentifier,
          raterName
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'Failed to submit rating');
    } catch (err) {
      console.error('submitBatchRating error:', err);
      return notifyFailure(this, err);
    }
  },

  async bulkSetBatchFolder(batchIds, scope, folderName, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'bulk_set_folder',
          batchIds,
          scope,
          folderName,
          userProfile: activeProfile
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'Failed to set folder');
    } catch (err) {
      console.error('bulkSetBatchFolder error:', err);
      return notifyFailure(this, err);
    }
  },

  async bulkVerifyBatches(batchIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'bulk_verify_batches',
          batchIds,
          userProfile: activeProfile
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'Failed to bulk verify batches');
    } catch (err) {
      console.error('bulkVerifyBatches error:', err);
      return notifyFailure(this, err);
    }
  },

  async bulkDeleteBatches(batchIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'bulk_delete_batches',
          batchIds,
          userProfile: activeProfile
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'Failed to bulk delete batches');
    } catch (err) {
      console.error('bulkDeleteBatches error:', err);
      return notifyFailure(this, err);
    }
  },

  async bulkDeleteUserAttempts(attemptIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'bulk_delete_attempts',
          attemptIds,
          userId
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'Failed to bulk delete attempts');
    } catch (err) {
      console.error('bulkDeleteUserAttempts error:', err);
      return notifyFailure(this, err);
    }
  },

  async getPrivateAndTutorBatches(userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || String(userId).startsWith('guest_')) {
        return notifySuccess(this, {
          success: true,
          ownedBatches: [],
          unlockedBatches: [],
          studentCounts: {},
          totalDistinctStudents: 0,
          profileMap: {}
        });
      }
      const apiRes = await fetchJsonApi(`/api/batches?op=private_list&userId=${encodeURIComponent(userId)}`);
      if (!apiRes?.success) throw new Error(apiRes?.error || 'Failed to load private batches');

      const mapRow = (b, isUnlocked = false) => {
        const uploader = apiRes.profileMap?.[b.user_id];
        const sourceFileIds = Array.isArray(b.source_files) ? b.source_files.filter(f => f && f.id).map(f => f.id) : [];
        if (Array.isArray(b.source_files)) {
          b.source_files.forEach(f => {
            if (f?.id && !localFilesCache[f.id]) localFilesCache[f.id] = f;
          });
        }
        return {
          batchId: b.id,
          userId: b.user_id,
          batchName: b.batch_name,
          createdAt: b.created_at ? new Date(b.created_at).toLocaleDateString('th-TH') : '-',
          rawCreatedAt: b.created_at,
          totalQuestions: Number(b.total_questions || 0),
          batchCategory: b.batch_category || 'ทั่วไป',
          personalFolder: b.personal_folder || '',
          roomIds: Array.isArray(b.room_ids) ? b.room_ids : [],
          fileType: b.file_type || 'DOCUMENT',
          sourceFiles: JSON.stringify(sourceFileIds),
          isVerified: Boolean(b.is_verified),
          visibility: b.visibility || 'private',
          shareCode: isUnlocked ? null : (b.share_code || null),
          studentCount: Number(b._studentCount || apiRes.studentCounts?.[b.id] || 0),
          unlockedViaTutorCode: isUnlocked,
          grantedPro: Boolean(b._grantedPro),
          uploader: {
            name: uploader?.nickname || uploader?.display_name || 'ผู้สร้างชุดข้อสอบ',
            avatar: uploader?.avatar || '',
            role: uploader?.role || 'student'
          }
        };
      };

      return notifySuccess(this, {
        success: true,
        migrationPending: Boolean(apiRes.migrationPending),
        ownedBatches: (apiRes.ownedBatches || []).map(b => mapRow(b, false)),
        unlockedBatches: (apiRes.unlockedBatches || []).map(b => mapRow(b, true)),
        tutorRooms: Array.isArray(apiRes.tutorRooms) ? apiRes.tutorRooms : [],
        joinedRooms: Array.isArray(apiRes.joinedRooms) ? apiRes.joinedRooms : [],
        roomMembers: Array.isArray(apiRes.roomMembers) ? apiRes.roomMembers : [],
        studentCounts: apiRes.studentCounts || {},
        totalDistinctStudents: Number(apiRes.totalDistinctStudents || 0),
        tutorHomeMap: apiRes.tutorHomeMap || {}
      });
    } catch (err) {
      console.error('getPrivateAndTutorBatches error:', err);
      return notifyFailure(this, err);
    }
  },

  async redeemTutorBatchCode(shareCode, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || String(userId).startsWith('guest_')) {
        throw new Error('กรุณาเข้าสู่ระบบด้วย Google ก่อนกรอกรหัสชุดข้อสอบ');
      }
      const apiRes = await fetchJsonApi('/api/batches?op=redeem_batch_code', {
        method: 'POST',
        body: { userId, shareCode }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถใช้รหัสชุดข้อสอบได้');
    } catch (err) {
      console.error('redeemTutorBatchCode error:', err);
      return notifyFailure(this, err);
    }
  },

  async updateBatchVisibility(batchId, visibility, regenerateCode, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=update_visibility', {
        method: 'POST',
        body: {
          batchId,
          userId,
          visibility,
          regenerateCode: Boolean(regenerateCode)
        }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถอัปเดตสิทธิ์การเข้าถึงได้');
    } catch (err) {
      console.error('updateBatchVisibility error:', err);
      return notifyFailure(this, err);
    }
  },

  async saveTutorHomeConfig(config, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=tutor_home_save', {
        method: 'POST',
        body: { userId, config }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถบันทึกหน้าแรกห้องเรียนได้');
    } catch (err) {
      console.error('saveTutorHomeConfig error:', err);
      return notifyFailure(this, err);
    }
  },

  async setPrivateBatchFolder(batchId, folderName, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=set_batch_folder', {
        method: 'POST',
        body: { batchId, userId, folderName }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถจัดโฟลเดอร์ได้');
    } catch (err) {
      console.error('setPrivateBatchFolder error:', err);
      return notifyFailure(this, err);
    }
  },

  async getBatchAnalytics(batchId, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!batchId || !userId || String(userId).startsWith('guest_')) {
        throw new Error('กรุณาเข้าสู่ระบบก่อนดูข้อมูลวิเคราะห์');
      }
      const apiRes = await fetchJsonApi(
        `/api/batches?op=batch_analytics&batchId=${encodeURIComponent(batchId)}&userId=${encodeURIComponent(userId)}`
      );
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถโหลดข้อมูลวิเคราะห์ได้');
    } catch (err) {
      console.error('getBatchAnalytics error:', err);
      return notifyFailure(this, err);
    }
  },

  async createTutorRoom(roomName, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=tutor_room_create', {
        method: 'POST',
        body: { userId, roomName }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถสร้างห้องเรียนย่อยได้');
    } catch (err) {
      console.error('createTutorRoom error:', err);
      return notifyFailure(this, err);
    }
  },

  async updateTutorRoom(roomId, action, roomName, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=tutor_room_update', {
        method: 'POST',
        body: { userId, roomId, action, roomName }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถแก้ไขห้องเรียนได้');
    } catch (err) {
      console.error('updateTutorRoom error:', err);
      return notifyFailure(this, err);
    }
  },

  async joinRoomByCode(roomCode, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || String(userId).startsWith('guest_')) {
        throw new Error('กรุณาเข้าสู่ระบบด้วย Google ก่อนกรอกคีย์ห้องเรียน');
      }
      const apiRes = await fetchJsonApi('/api/batches?op=join_room_code', {
        method: 'POST',
        body: { userId, roomCode }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถเข้าห้องเรียนได้');
    } catch (err) {
      console.error('joinRoomByCode error:', err);
      return notifyFailure(this, err);
    }
  },

  async approveRoomMembers(roomId, studentIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=approve_room_members', {
        method: 'POST',
        body: { userId, roomId, studentIds }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถอนุมัตินักเรียนได้');
    } catch (err) {
      console.error('approveRoomMembers error:', err);
      return notifyFailure(this, err);
    }
  },

  async updateBatchRooms(batchId, roomIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=update_batch_rooms', {
        method: 'POST',
        body: { userId, batchId, roomIds }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถอัปเดตห้องของชุดข้อสอบได้');
    } catch (err) {
      console.error('updateBatchRooms error:', err);
      return notifyFailure(this, err);
    }
  },

  async getStudentFolderStats(userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || String(userId).startsWith('guest_')) {
        return notifySuccess(this, { success: true, folders: [] });
      }
      const apiRes = await fetchJsonApi(`/api/batches?op=student_folder_stats&userId=${encodeURIComponent(userId)}`);
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถโหลดสถิติโฟลเดอร์ได้');
    } catch (err) {
      console.error('getStudentFolderStats error:', err);
      return notifyFailure(this, err);
    }
  },

  async getTutorRoomAnalytics(roomId, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || !roomId) throw new Error('Missing userId or roomId');
      const apiRes = await fetchJsonApi(`/api/batches?op=tutor_room_analytics&userId=${encodeURIComponent(userId)}&roomId=${encodeURIComponent(roomId)}`);
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถโหลดสถิติห้องเรียนได้');
    } catch (err) {
      console.error('getTutorRoomAnalytics error:', err);
      return notifyFailure(this, err);
    }
  },

  async getTutorPanelMembers(userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi(`/api/batches?op=tutor_panel_members&userId=${encodeURIComponent(userId)}`);
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถโหลดรายชื่อนักเรียนได้');
    } catch (err) {
      console.error('getTutorPanelMembers error:', err);
      return notifyFailure(this, err);
    }
  },

  async setTutorMemberRooms(studentUserId, roomIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=set_tutor_member_rooms', {
        method: 'POST',
        body: { userId, studentUserId, roomIds }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถอัปเดตห้องของนักเรียนได้');
    } catch (err) {
      console.error('setTutorMemberRooms error:', err);
      return notifyFailure(this, err);
    }
  },

  async removeTutorMember(studentUserId, scope, roomId, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=remove_tutor_member', {
        method: 'POST',
        body: { userId, studentUserId, scope: scope || 'all', roomId: roomId || '' }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถเชิญนักเรียนออกจากทีมได้');
    } catch (err) {
      console.error('removeTutorMember error:', err);
      return notifyFailure(this, err);
    }
  },

  async resetTutorBatchStats(batchId, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || !batchId) throw new Error('Missing userId or batchId');
      const apiRes = await fetchJsonApi('/api/batches?op=reset_tutor_batch_stats', {
        method: 'POST',
        body: { userId, batchId }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถรีเซ็ตสถิติชุดข้อสอบได้');
    } catch (err) {
      console.error('resetTutorBatchStats error:', err);
      return notifyFailure(this, err);
    }
  },

  async resetTutorStudentStats(studentUserId, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId || !studentUserId) throw new Error('Missing userId or studentUserId');
      const apiRes = await fetchJsonApi('/api/batches?op=reset_tutor_student_stats', {
        method: 'POST',
        body: { userId, studentUserId }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถรีเซ็ตสถิตินักเรียนได้');
    } catch (err) {
      console.error('resetTutorStudentStats error:', err);
      return notifyFailure(this, err);
    }
  },

  async resetMyClassroomStats(batchId, batchIds, userProfile) {
    try {
      const activeProfile = getActiveProfile(userProfile);
      const userId = resolveUserId(activeProfile) || currentSupabaseUser?.id;
      if (!userId) throw new Error('User not authenticated');
      const apiRes = await fetchJsonApi('/api/batches?op=reset_my_classroom_stats', {
        method: 'POST',
        body: { userId, batchId: batchId || '', batchIds: Array.isArray(batchIds) ? batchIds : [] }
      });
      if (apiRes?.success) return notifySuccess(this, apiRes);
      throw new Error(apiRes?.error || 'ไม่สามารถล้างสถิติของฉันได้');
    } catch (err) {
      console.error('resetMyClassroomStats error:', err);
      return notifyFailure(this, err);
    }
  }
};

// ==============================================================================
// 5. EXAM, CUSTOM QUIZ & STATS SERVICE
// ==============================================================================
const ExamStatsService = {
  async recordExamAttempt(batchIdOrResultData, resultsOrProfile, timeStr, userProfile, batchName) {
    try {
      const client = requireSupabaseClient();
      let batchId = batchIdOrResultData;
      let userId = null;
      let resolvedBatchName = batchName || 'ชุดข้อสอบ';
      let correct = 0;
      let total = 0;
      let percent = 0;
      let timeSpent = timeStr || '-';
      let answersJson = {};

      const fallbackUid = resolveUserId(getActiveProfile()) || currentSupabaseUser?.id || null;
      if (typeof batchIdOrResultData === 'object' && batchIdOrResultData !== null) {
        const rd = batchIdOrResultData;
        userId = resolveUserId(resultsOrProfile) || fallbackUid;
        batchId = rd.batchId;
        resolvedBatchName = rd.batchName || 'ชุดข้อสอบ';
        correct = rd.score || 0;
        total = rd.totalQuestions || 0;
        percent = parseFloat(rd.percentage) || 0;
        timeSpent = rd.timeSpentStr || '-';
        answersJson = rd.userAnswers || {};
      } else {
        userId = resolveUserId(userProfile) || fallbackUid;
        const results = Array.isArray(resultsOrProfile) ? resultsOrProfile : [];
        total = results.length;
        correct = results.filter((r) => r.isCorrect).length;
        percent = total > 0 ? parseFloat(((correct / total) * 100).toFixed(1)) : 0;
        answersJson = results;
      }

      // Virtual/Flagship exam batches use batch_id = null because they do not exist in the 'batches' table (avoids Postgres FK 23503)
      const isVirtualBatch = typeof batchId === 'string' && (batchId.startsWith('VIRTUAL-') || batchId.startsWith('VIRTUAL') || batchId.startsWith('FLAGSHIP-'));
      const candidateBatchId = (!isVirtualBatch && typeof batchId === 'string' && batchId.trim().length > 0) ? batchId.trim() : null;

      // Always record activity log so Super Admin has 100% full visibility of all exam attempts (including Guests)
      const uProfile = typeof resultsOrProfile === 'object' && !Array.isArray(resultsOrProfile) ? resultsOrProfile : (userProfile || getActiveProfile());
      const isGuestAttempt = !userId || uProfile?.isGuest;
      const guestDisplayName = uProfile?.name ? (uProfile.isGuest ? `ผู้เยี่ยมชม (${uProfile.name})` : uProfile.name) : 'ผู้เยี่ยมชม (Guest)';

      AdminAuditService.logActivity({
        action: 'EXAM_ATTEMPT',
        user_id: userId || null,
        user_name: guestDisplayName,
        user_avatar: uProfile?.avatar || '',
        user_role: isGuestAttempt ? 'guest' : (uProfile?.role || 'member'),
        batch_name: resolvedBatchName,
        question_count: total,
        details: `ทำข้อสอบได้ ${correct}/${total} (${percent}%) ใช้เวลา ${timeSpent}`
      }).catch(() => {});

      if (!userId) {
        if (total > 0) {
          try {
            const bangkokDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
            const rawGuestDaily = localStorage.getItem('QUIZSILO_GUEST_DAILY_USAGE_V1');
            let prev = { date: bangkokDate, questionsDone: 0 };
            if (rawGuestDaily) {
              const parsed = JSON.parse(rawGuestDaily);
              if (parsed && parsed.date === bangkokDate) {
                prev.questionsDone = Number(parsed.questionsDone || 0);
              }
            }
            const nextCount = prev.questionsDone + total;
            localStorage.setItem('QUIZSILO_GUEST_DAILY_USAGE_V1', JSON.stringify({ date: bangkokDate, questionsDone: nextCount }));
            const activeProf = getActiveProfile();
            if (activeProf && activeProf.isGuest) {
              activeProf.dailyUsage = { ...(activeProf.dailyUsage || {}), questionsDone: nextCount };
            }
            safeCallGlobal('updateUserTierAndQuotaUI');
          } catch {}
        }
        return notifySuccess(this, { success: true, message: 'Guest attempt recorded to audit logs' });
      }

      let insertPayload = {
        user_id: userId,
        batch_id: candidateBatchId,
        batch_name: resolvedBatchName,
        score: correct,
        total_questions: total,
        percent,
        time_spent_str: timeSpent,
        answers_json: answersJson
      };

      let { data, error } = await client
        .from('exam_attempts')
        .insert(insertPayload)
        .select()
        .single();

      if (error && error.code === '23503' && candidateBatchId) {
        // Fallback: If batch_id foreign key failed, save with batch_id = null
        insertPayload.batch_id = null;
        const retry = await client.from('exam_attempts').insert(insertPayload).select().single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      await ExamStatsService._invalidateMasterySummaryCache(client, userId);
      if (total > 0) {
        try {
          const bangkokDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
          const { data: rpcRows } = await client.rpc('increment_daily_usage', {
            p_user_id: userId,
            p_usage_date: bangkokDate,
            p_questions: total,
            p_ai_explains: 0
          });
          const activeProf = getActiveProfile();
          if (activeProf && !activeProf.isGuest) {
            const prevDone = Number(activeProf.dailyUsage?.questionsDone || 0);
            const nextDone = Array.isArray(rpcRows) && rpcRows[0]?.questions_done != null
              ? Number(rpcRows[0].questions_done)
              : prevDone + total;
            activeProf.dailyUsage = { ...(activeProf.dailyUsage || {}), questionsDone: nextDone };
          }
          safeCallGlobal('updateUserTierAndQuotaUI');
        } catch {}
      }
      if (candidateBatchId) {
        AdminAuditService.clearCloudExamDraft(userId, candidateBatchId).catch(() => {});
      } else if (isVirtualBatch && typeof batchId === 'string' && batchId.trim()) {
        AdminAuditService.clearCloudExamDraft(userId, batchId.trim()).catch(() => {});
      }
      return notifySuccess(this, { success: true, id: data?.id || null });
    } catch (err) {
      console.error('recordExamAttempt error:', err);
      return notifyFailure(this, err);
    }
  },

  async getExamAttemptDetail(attemptId) {
    try {
      const client = requireSupabaseClient();
      if (!attemptId) return notifySuccess(this, { success: false, error: 'Missing attemptId' });
      const { data, error } = await client
        .from('exam_attempts')
        .select('id, user_id, batch_id, batch_name, score, total_questions, percent, time_spent_str, created_at, answers_json')
        .eq('id', attemptId)
        .single();
      if (error) throw error;
      let parsedAnswers = data?.answers_json || [];
      if (typeof parsedAnswers === 'string') {
        try { parsedAnswers = JSON.parse(parsedAnswers); } catch (_) { parsedAnswers = []; }
      }
      return notifySuccess(this, {
        success: true,
        attempt: {
          id: data.id,
          batchId: data.batch_id,
          batchName: data.batch_name,
          correct: Number(data.score || 0),
          totalQuestions: Number(data.total_questions || 0),
          percentNum: Number(data.percent || 0),
          timeSpent: data.time_spent_str || '-',
          rawCreatedAt: data.created_at,
          createdAt: formatThaiDateTimeShort(data.created_at),
          results: Array.isArray(parsedAnswers) ? parsedAnswers : []
        }
      });
    } catch (err) {
      console.error('getExamAttemptDetail error:', err);
      return notifyFailure(this, err, { success: false, error: err?.message || String(err) });
    }
  },

  saveExamAttempt(...args) {
    return ExamStatsService.recordExamAttempt.apply(this, args);
  },

  async getUserDashboardStats(userProfile, scope = 'personal') {
    try {
      const client = requireSupabaseClient();
      const isAllScope = false; // Always personal scope for dashboard
      const userId = resolveUserId(userProfile);

      if (!isAllScope && !userId) {
        return notifySuccess(this, {
          success: true,
          stats: {
            totalAttempts: 0,
            totalQuestionsDone: 0,
            avgAccuracy: '0.0%',
            avgTimeStr: '-',
            streakDays: 0,
            bestPercent: 0,
            recentDelta: 0
          },
          recentAttempts: []
        });
      }

      let query = client
        .from('exam_attempts')
        .select('id, batch_id, batch_name, score, total_questions, percent, time_spent_str, created_at, profiles(display_name, nickname, avatar)')
        .order('created_at', { ascending: false });

      if (!isAllScope) query = query.eq('user_id', userId);

      const { data: attempts, error } = await query;
      if (error) throw error;

      const safeAttempts = attempts || [];
      let totalQuestionsDone = 0;
      let totalCorrect = 0;
      let bestPercent = 0;
      const daySet = new Set();
      const seenSets = new Set();
      let latestQ = 0;
      let latestCorrect = 0;
      let latestTimedSeconds = 0;
      let latestTimedQuestions = 0;

      const recentAttempts = safeAttempts.map((a) => {
        const totalQ = Number(a.total_questions || 0);
        const score = Number(a.score || 0);
        const wrong = Math.max(0, totalQ - score);
        const pctNum = Number(a.percent || 0);
        if (pctNum > bestPercent) bestPercent = pctNum;
        totalQuestionsDone += totalQ;
        totalCorrect += score;

        if (a.created_at) {
          const d = new Date(a.created_at);
          if (!Number.isNaN(d.getTime())) {
            daySet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
          }
        }

        const timeStr = a.time_spent_str || '-';
        const setKey = a.batch_id ? `id:${a.batch_id}` : `name:${a.batch_name || a.id}`;
        if (!seenSets.has(setKey)) {
          seenSets.add(setKey);
          latestQ += totalQ;
          latestCorrect += score;
          if (timeStr !== '-' && totalQ > 0) {
            const [mStr, sStr] = timeStr.split(':');
            if (sStr !== undefined) {
              const secs = (parseInt(mStr, 10) || 0) * 60 + (parseInt(sStr, 10) || 0);
              if (secs > 0) {
                latestTimedSeconds += secs;
                latestTimedQuestions += totalQ;
              }
            }
          }
        }

        const prof = a.profiles;
        return {
          id: a.id,
          batchId: a.batch_id,
          batchName: a.batch_name,
          createdAt: formatThaiDateTimeShort(a.created_at),
          rawCreatedAt: a.created_at,
          correct: score,
          wrong,
          totalQuestions: totalQ,
          percent: `${pctNum.toFixed(1)}%`,
          percentNum: pctNum,
          timeSpent: timeStr,
          userName: prof?.nickname || prof?.display_name || 'ผู้ใช้',
          avatar: prof?.avatar || ''
        };
      });

      let streakDays = 0;
      if (daySet.size > 0) {
        const fmtDay = (dt) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        const cursor = new Date();
        if (!daySet.has(fmtDay(cursor))) {
          cursor.setDate(cursor.getDate() - 1);
        }
        while (daySet.has(fmtDay(cursor))) {
          streakDays++;
          cursor.setDate(cursor.getDate() - 1);
        }
      }

      const overallPct = totalQuestionsDone > 0 ? (totalCorrect / totalQuestionsDone) * 100 : 0;
      const latestPct = latestQ > 0 ? (latestCorrect / latestQ) * 100 : overallPct;
      const avgAccuracy = `${latestPct.toFixed(1)}%`;

      let recentDelta = 0;
      if (safeAttempts.length >= 2) {
        const recentSlice = safeAttempts.slice(0, Math.min(5, safeAttempts.length));
        const recAvg =
          recentSlice.reduce((sum, a) => sum + Number(a.percent || 0), 0) / recentSlice.length;
        recentDelta = Number((recAvg - overallPct).toFixed(1));
      }

      let avgTimeStr = '-';
      if (latestTimedQuestions > 0) {
        const secPerQ = latestTimedSeconds / latestTimedQuestions;
        avgTimeStr = secPerQ < 60 ? `${Math.round(secPerQ)} วิ` : `${(secPerQ / 60).toFixed(1)} นาที`;
      }

      return notifySuccess(this, {
        success: true,
        stats: {
          totalAttempts: safeAttempts.length,
          totalQuestionsDone,
          avgAccuracy,
          avgTimeStr,
          streakDays,
          bestPercent: Number(bestPercent.toFixed(1)),
          recentDelta
        },
        recentAttempts
      });
    } catch (err) {
      console.error('getUserDashboardStats error:', err);
      return notifyFailure(this, err);
    }
  },

  getUserDashboardData(...args) {
    return ExamStatsService.getUserDashboardStats.apply(this, args);
  },

  async deleteUserExamAttempt(attemptId, batchId, userProfile) {
    try {
      const uId = resolveUserId(userProfile);
      if (!uId) throw new Error('ไม่พบข้อมูลบัญชีผู้ใช้');

      // 1. Try serverless endpoint /api/batch-flag
      let apiSuccess = false;
      try {
        const data = await fetchJsonApi('/api/batch-flag', {
          method: 'POST',
          body: {
            flag: 'delete_user_attempt',
            attemptId: attemptId || null,
            batchId: batchId || null,
            userId: uId,
            userProfile
          }
        });
        if (data && data.success) {
          apiSuccess = true;
          return notifySuccess(this, data);
        }
      } catch (apiErr) {
        console.warn('/api/batch-flag delete_user_attempt error, falling back to direct delete:', apiErr);
      }

      // 2. Fallback to direct Supabase client delete
      if (!apiSuccess) {
        const client = requireSupabaseClient();
        let query = client.from('exam_attempts').delete().eq('user_id', uId);
        if (batchId) {
          query = query.eq('batch_id', batchId);
        } else if (attemptId) {
          query = query.eq('id', attemptId);
        }
        const { error } = await query;
        if (error) throw error;
      }

      ExamStatsService._invalidateMasterySummaryCache(requireSupabaseClient(), uId);
      return notifySuccess(this, { success: true, message: 'ลบประวัติการสอบเรียบร้อยแล้ว' });
    } catch (err) {
      console.error('deleteUserExamAttempt error:', err);
      return notifyFailure(this, err);
    }
  },

  async generateExplanation(row, qData, options = {}) {
    try {
      const prof = getActiveProfile();
      const isAdmin = Boolean(prof && (prof.role === 'admin' || prof.role === 'assistant_admin'));
      const isPaidActive = Boolean(!isAdmin && prof?.subscription?.isPaidActive);

      const requested = String(options?.provider || 'auto').trim().toLowerCase();
      const wantsPerplexityLayer2 = (requested === 'perplexity') && (isAdmin || isPaidActive);

      // 0. Check DB Cache First (0 API cost) unless forced regeneration
      if (!options?.forceRegenerate) {
        if (wantsPerplexityLayer2) {
          let proExp = typeof qData?.explanation_pro === 'string' ? qData.explanation_pro.trim() : '';
          if (!proExp && qData?.id && sbClient) {
            try {
              const { data: proRow, error: proErr } = await sbClient
                .from('questions')
                .select('explanation_pro')
                .eq('id', qData.id)
                .maybeSingle();
              if (!proErr && proRow?.explanation_pro) {
                proExp = String(proRow.explanation_pro).trim();
                qData.explanation_pro = proExp;
              }
            } catch {}
          }
          if (proExp && proExp !== 'ไม่มีคำอธิบายเพิ่มเติม') {
            return notifySuccess(this, proExp);
          }
        } else if (!isAdmin) {
          const basicExp = typeof qData?.explanation === 'string' ? qData.explanation.trim() : '';
          if (basicExp && basicExp !== 'ไม่มีคำอธิบายเพิ่มเติม') {
            return notifySuccess(this, basicExp);
          }
        }
      }

      const chosenProvider = isAdmin
        ? (['claude', 'gemini', 'perplexity'].includes(requested)
            ? requested
            : 'gemini')
        : (wantsPerplexityLayer2 ? 'perplexity' : (isPaidActive ? 'gemini' : 'free_lite'));

      const dbAns = normalizeAnswerText(qData?.answer || '');
      const validChoices = ['ก', 'ข', 'ค', 'ง'];
      if (qData?.e) validChoices.push('จ');
      if (qData?.f) validChoices.push('ฉ');
      if (qData?.g) validChoices.push('ช');
      if (qData?.h) validChoices.push('ซ');
      const isFreeQ = Boolean(qData?.isFreeQuestion || dbAns === 'FREE' || !validChoices.includes(dbAns));

      const PROVIDER_META = {
        claude: { provider: 'claude', shortName: 'Claude', model: CONFIG.MODEL_SOLVER, label: 'Claude (เริ่มต้น)', isSearch: false },
        gemini: { provider: 'gemini', shortName: 'Gemini 3.1', model: 'google/gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', isSearch: false },
        perplexity: { provider: 'perplexity', shortName: 'Perplexity', model: CONFIG.MODEL_PERPLEXITY, label: 'Perplexity (มีแหล่งอ้างอิง)', isSearch: true },
        free_lite: { provider: 'gemini', shortName: 'Gemini 3.1', model: 'google/gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', isSearch: false }
      };

      const choicesText = [
        `ก. ${qData?.a || ''}`,
        `ข. ${qData?.b || ''}`,
        `ค. ${qData?.c || ''}`,
        `ง. ${qData?.d || ''}`,
        qData?.e ? `จ. ${qData.e}` : '',
        qData?.f ? `ฉ. ${qData.f}` : '',
        qData?.g ? `ช. ${qData.g}` : '',
        qData?.h ? `ซ. ${qData.h}` : ''
      ].filter(Boolean).join('\n');

      // DB-aligned Exam Room Prompt (prevents AI from arguing with DB answer in front of students)
      const buildDbAlignedPrompt = (isSearch) => {
        if (isFreeQ) {
          const freeLines = [
            'คุณคือครูผู้เชี่ยวชาญการติวสอบ อธิบายคำตอบและสาระสำคัญของข้อนี้แบบกระชับ 2-4 บรรทัด เป็นภาษาไทยล้วน:',
            `โจทย์: ${qData?.text || ''}`,
            choicesText
          ];
          if (isSearch) {
            freeLines.push('หากเป็นข้อสอบกฎหมาย/ระเบียบ/นโยบาย/ข้อเท็จจริง ให้ค้นหาและยืนยันข้อมูลจากแหล่งราชการที่น่าเชื่อถือ');
          }
          return freeLines.join('\n');
        }
        const lines = [
          `คุณคือครูผู้เชี่ยวชาญการติวสอบครูผู้ช่วย สพฐ. ข้อสอบข้อนี้เฉลยที่ถูกต้องคือ "ข้อ ${dbAns}"`,
          `โจทย์: ${qData?.text || ''}`,
          choicesText,
          ''
        ];
        if (isSearch) {
          lines.push(
            `จงค้นหาหลักการ ข้อกฎหมาย ระเบียบราชการ หรือข้อมูลวิชาการที่เกี่ยวข้องจากแหล่งที่เชื่อถือได้ แล้วเขียนคำอธิบายเจาะลึกภาษาไทยอย่างเป็นระบบ 5-8 บรรทัด เพื่ออธิบายว่าทำไม "ข้อ ${dbAns}" จึงเป็นคำตอบที่ถูกต้อง พร้อมอ้างอิงเลขมาตรา/ปี พ.ศ. หรือหลักการสำคัญ และอธิบายสั้น ๆ ว่าทำไมตัวเลือกอื่นจึงเป็นตัวลวง`,
            'ตอบเป็นข้อความคำอธิบายภาษาไทยตรง ๆ ไม่ต้องใส่ JSON หรือคำนำ'
          );
        } else {
          lines.push(
            `จงเขียนคำอธิบายเหตุผลภาษาไทยกระชับ ชัดเจน 2-4 บรรทัด ว่าทำไม "ข้อ ${dbAns}" จึงเป็นคำตอบที่ถูกต้อง`,
            'ตอบเป็นข้อความคำอธิบายภาษาไทยตรง ๆ ไม่ต้องใส่ JSON หรือคำนำ'
          );
        }
        return lines.join('\n');
      };

      const extractResponseText = (resJson) => {
        const msg = resJson?.choices?.[0]?.message;
        if (!msg) return '';
        if (typeof msg.content === 'string') return msg.content.trim();
        if (Array.isArray(msg.content)) {
          return msg.content
            .map((part) => (typeof part === 'string' ? part : part?.text || ''))
            .join('\n')
            .trim();
        }
        return '';
      };

      const extractCitations = (resJson) => {
        const urls = [];
        const addUrl = (u) => {
          const s = String(u || '').trim();
          if (/^https?:\/\//i.test(s) && !urls.includes(s)) urls.push(s);
        };
        if (Array.isArray(resJson?.citations)) resJson.citations.forEach(addUrl);
        const anns = resJson?.choices?.[0]?.message?.annotations;
        if (Array.isArray(anns)) {
          anns.forEach((a) => addUrl(a?.url_citation?.url || a?.url));
        }
        return urls.slice(0, 4);
      };

      const parseBlindReply = (rawReply) => {
        const cleaned = String(rawReply || '').trim();
        if (!cleaned) return { ans: '', text: '' };
        if (isFreeQ) return { ans: 'FREE', text: cleaned };

        try {
          const parsed = safeParseJsonString(cleaned);
          if (parsed && typeof parsed === 'object') {
            const rawAns = normalizeAnswerText(parsed.ai_answer ?? parsed.answer ?? '');
            const ans = validChoices.includes(rawAns) ? rawAns : '';
            const text = String(parsed.explanation || parsed.reason || '').trim();
            if (text) return { ans, text };
          }
        } catch {
          // Fallback regex extraction if model returned plain text
        }

        const ansMatch = cleaned.match(/(?:คำตอบ|เฉลย|ตอบ)\s*(?:ที่ถูกต้อง)?\s*(?:คือ\s*)?(?:ข้อ\s*)?([ก-ซA-Ha-h])/i);
        const fallbackAns = ansMatch ? normalizeAnswerText(ansMatch[1]) : '';
        return {
          ans: validChoices.includes(fallbackAns) ? fallbackAns : '',
          text: cleaned
        };
      };

      const runBlindSolve = async (meta) => {
        const payload = {
          model: meta.model,
          messages: [{ role: 'user', content: buildDbAlignedPrompt(meta.isSearch) }],
          temperature: 0.15,
          max_tokens: meta.isSearch ? 1200 : 600
        };
        if (meta.isSearch) {
          payload.web_search_options = { search_context_size: 'low' };
        } else {
          payload.reasoning = { enabled: false };
        }
        const resJson = await callOpenRouterApi(payload, 'QuizSilo AI Tutor', { purpose: 'ai_tutor' });
        const rawText = extractResponseText(resJson);
        const cleaned = String(rawText || '').replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/i, '').trim();
        return {
          meta,
          ans: dbAns,
          text: cleaned,
          sources: meta.isSearch ? extractCitations(resJson) : []
        };
      };

      const pickCrossCheckMeta = (firstProvider) => {
        if (firstProvider === 'perplexity') return PROVIDER_META.claude;
        if (firstProvider === 'claude') {
          return shouldUsePerplexityForQuestion(qData) ? PROVIDER_META.perplexity : PROVIDER_META.gemini;
        }
        return PROVIDER_META.claude;
      };

      const cacheVerifiedExplanation = async (formattedText, cachePro = false) => {
        if (!qData?.id) return;
        const updatePayload = cachePro
          ? (qData?.explanation ? { explanation_pro: formattedText } : { explanation_pro: formattedText, explanation: formattedText })
          : { explanation: formattedText };
        let savedDirect = false;
        if (sbClient) {
          try {
            const { data: upData, error: upErr } = await sbClient
              .from('questions')
              .update(updatePayload)
              .eq('id', qData.id)
              .select('id');
            if (!upErr && Array.isArray(upData) && upData.length > 0) savedDirect = true;
            else if (upErr && cachePro && !qData?.explanation) {
              // Fallback if explanation_pro column isn't migrated yet
              const { data: fbData, error: fbErr } = await sbClient
                .from('questions')
                .update({ explanation: formattedText })
                .eq('id', qData.id)
                .select('id');
              if (!fbErr && Array.isArray(fbData) && fbData.length > 0) savedDirect = true;
            }
          } catch (cacheErr) {
            console.warn('Could not cache explanation via direct client:', cacheErr);
          }
        }
        if (!savedDirect) {
          if (prof && (prof.role === 'admin' || prof.role === 'assistant_admin')) {
            try {
              await fetchJsonApi('/api/batch-flag', {
                method: 'POST',
                body: {
                  flag: 'bulk_update_questions',
                  items: [{ id: qData.id, explanation: formattedText }],
                  userProfile: prof
                }
              });
            } catch (_) {}
          }
        }
      };

      // Stage 1: Primary Blind Solve
      let primaryMeta = PROVIDER_META[chosenProvider] || PROVIDER_META.free_lite;
      let res1 = { meta: primaryMeta, ans: '', text: '', sources: [] };
      let lastPrimaryErr = null;
      try {
        res1 = await runBlindSolve(primaryMeta);
      } catch (primaryErr) {
        if (primaryErr?.status === 429 || primaryErr?.code === 'AI_DAILY_LIMIT_REACHED') {
          throw primaryErr;
        }
        lastPrimaryErr = primaryErr;
        console.warn(`generateExplanation (${primaryMeta.provider}) failed, trying fallback:`, primaryErr);
      }

      if (!res1.text && primaryMeta.provider !== 'gemini') {
        primaryMeta = isPaidActive ? PROVIDER_META.gemini : PROVIDER_META.free_lite;
        try {
          res1 = await runBlindSolve(primaryMeta);
        } catch (fallbackErr) {
          lastPrimaryErr = lastPrimaryErr || fallbackErr;
        }
      }

      if (!res1.text || res1.text === 'ไม่มีคำอธิบายเพิ่มเติม') {
        throw new Error(lastPrimaryErr?.message || 'AI ไม่สามารถสร้างคำอธิบายได้ในขณะนี้ กรุณาลองกดใหม่อีกครั้ง');
      }

      // DB-Aligned 2-Layer Caching: Perplexity -> explanation_pro, Gemini 3.1 -> explanation
      const isLayer2Pro = res1.meta.provider === 'perplexity';
      const formatted = formatAiExplanationPayload(
        res1.meta.provider,
        res1.meta.label,
        res1.text,
        res1.sources,
        isFreeQ ? null : { status: 'verified' }
      );
      await cacheVerifiedExplanation(formatted, isLayer2Pro);
      return notifySuccess(this, formatted);

      // Stage 2: Disagreement detected -> Lazy Cross-Check with a 2nd AI (Admin & Paid Pro)
      const crossMeta = pickCrossCheckMeta(res1.meta.provider);
      let res2 = null;
      try {
        res2 = await runBlindSolve(crossMeta);
      } catch (crossErr) {
        console.warn(`Cross-check AI (${crossMeta.provider}) warning:`, crossErr);
      }

      // Case 2A: AI #2 independently confirms DB answer -> AI #1 was a false alarm; trust & cache AI #2!
      if (res2 && res2.text && res2.ans === dbAns) {
        const formatted = formatAiExplanationPayload(
          res2.meta.provider,
          res2.meta.label,
          res2.text,
          res2.sources,
          { status: 'verified' }
        );
        await cacheVerifiedExplanation(formatted, isPaidActive || res2.meta.provider === 'perplexity');
        return notifySuccess(this, formatted);
      }

      // Case 2B: Confirmed Disputed (AI #1 and AI #2 both disagree with DB answer) -> DO NOT cache, Warn & Auto-Flag
      const preferredRes = (res2 && res2.text && res2.meta.provider === 'perplexity' && res1.meta.provider !== 'perplexity')
        ? res2
        : res1;
      const mergedSources = [...new Set([...(preferredRes.sources || []), ...(res1.sources || []), ...(res2?.sources || [])])].slice(0, 4);
      const disputeMode = (res2 && res2.ans && res2.ans === res1.ans) ? 'both_agree' : 'split';
      const voteSummary = [
        res1.ans ? `${res1.meta.shortName}: ${res1.ans}` : '',
        res2?.ans ? `${res2.meta.shortName}: ${res2.ans}` : ''
      ].filter(Boolean).join(' • ');

      // Auto-Flag to Admin Queue silently (deduplicated per session & question)
      const targetBatchId = qData?.originBatchId || qData?.batchId || options?.batchId || '';
      const qFlagKey = String(qData?.id || `${targetBatchId}#${qData?.origQNo || qData?.row || row}`);
      let alreadyAutoFlagged = false;
      try {
        const flaggedSet = new Set(JSON.parse(sessionStorage.getItem('quizsilo_ai_autoflagged_v1') || '[]'));
        if (flaggedSet.has(qFlagKey)) alreadyAutoFlagged = true;
        else if (targetBatchId) {
          flaggedSet.add(qFlagKey);
          sessionStorage.setItem('quizsilo_ai_autoflagged_v1', JSON.stringify([...flaggedSet]));
        }
      } catch {}

      if (targetBatchId && !String(targetBatchId).startsWith('FLAGSHIP-') && !alreadyAutoFlagged) {
        const autoNote = `[AI Cross-Check พบเฉลยอาจคลาดเคลื่อน] ระบบเฉลย: ${dbAns} | ${voteSummary || `AI เสนอ: ${res1.ans}`}`;
        const reporter = getActiveProfile() || { name: 'ระบบ AI Cross-Check', avatar: '' };
        AdminAuditService.reportQuestionIssue(
          targetBatchId,
          qData?.origQNo || qData?.row || row || 0,
          qData?.id || null,
          qData?.text || '',
          'ANSWER_WRONG',
          autoNote,
          { ...reporter, name: `${reporter.name || 'ผู้เรียน'} (AI Auto-Flag)` }
        ).catch(() => {});
      }

      const disputedPayload = formatAiExplanationPayload(
        preferredRes.meta.provider,
        preferredRes.meta.label,
        preferredRes.text,
        mergedSources,
        {
          status: 'disputed',
          dbAnswer: dbAns,
          aiAnswer: res1.ans,
          disputeMode,
          disputeSummary: voteSummary
        }
      );

      return notifySuccess(this, disputedPayload);
    } catch (err) {
      console.error('generateExplanation error:', err);
      return notifyFailure(this, err);
    }
  },

  _expandPoolMetaPayload(res) {
    if (!res || !Array.isArray(res.items)) return res;
    if (res.v !== 2 || !Array.isArray(res.cats) || !Array.isArray(res.subs) || !Array.isArray(res.bIds)) {
      return res;
    }
    const cats = res.cats;
    const subs = res.subs;
    const bIds = res.bIds;
    const src = res.items;
    const expanded = new Array(src.length);
    for (let i = 0; i < src.length; i++) {
      const tup = src[i];
      if (!Array.isArray(tup)) {
        expanded[i] = tup;
        continue;
      }
      const obj = {
        i: tup[0],
        b: bIds[tup[1]] || '',
        q: tup[2],
        c: cats[tup[3]] || 'ทั่วไป',
        s: subs[tup[4]] || 'ทั่วไป'
      };
      if (Array.isArray(tup[5]) && tup[5].length > 0) {
        const dups = new Array(tup[5].length);
        for (let j = 0; j < tup[5].length; j++) {
          const d = tup[5][j];
          dups[j] = [d[0], bIds[d[1]] || '', d[2]];
        }
        obj.d = dups;
      }
      expanded[i] = obj;
    }
    return {
      ...res,
      items: expanded
    };
  },

  async _getPublicPoolMeta(forceRefresh = false) {
    const TTL_MS = 30 * 60 * 1000;
    const isExplicitRebuild = forceRefresh === 'rebuild';
    const cached = window.__quizsiloPoolMetaCache;
    if (!forceRefresh && cached && (Date.now() - cached.ts) < TTL_MS && Array.isArray(cached.data?.items)) {
      return cached.data;
    }
    if (!forceRefresh && window.__quizsiloPoolMetaPromise) {
      return window.__quizsiloPoolMetaPromise;
    }
    // Never bust Vercel Edge CDN on normal refresh; DB-backed system_cache handles invalidation on public edits.
    const url = isExplicitRebuild ? `/api/batches?op=pool_meta&rebuild=1&_t=${Date.now()}` : '/api/batches?op=pool_meta';
    const promise = (async () => {
      try {
        const res = await fetchJsonApi(url);
        if (res && res.success && Array.isArray(res.items)) {
          const normalized = ExamStatsService._expandPoolMetaPayload(res);
          window.__quizsiloPoolMetaCache = { ts: Date.now(), data: normalized };
          return normalized;
        }
        return null;
      } catch (err) {
        console.warn('/api/batches?op=pool_meta failed, will fallback to direct query:', err?.message || err);
        return null;
      } finally {
        window.__quizsiloPoolMetaPromise = null;
      }
    })();
    window.__quizsiloPoolMetaPromise = promise;
    return promise;
  },

  _buildPoolMetaLookupMaps(poolMeta) {
    const batchQNoToId = new Map();
    const qIdToCat = new Map();
    const batchIdToCat = Object.create(null);
    const batchesObj = poolMeta?.batches || {};
    Object.keys(batchesObj).forEach((bId) => {
      batchIdToCat[bId] = batchesObj[bId]?.c || 'ทั่วไป';
    });
    const items = Array.isArray(poolMeta?.items) ? poolMeta.items : [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      if (it.b && it.q != null) batchQNoToId.set(`${it.b}#${it.q}`, it.i);
      if (it.i) qIdToCat.set(it.i, it.c || batchIdToCat[it.b] || '');
      if (Array.isArray(it.d)) {
        for (let j = 0; j < it.d.length; j++) {
          const dup = it.d[j];
          if (!dup) continue;
          const [dId, dB, dQ] = dup;
          if (dB && dQ != null) batchQNoToId.set(`${dB}#${dQ}`, dId);
          if (dId) qIdToCat.set(dId, it.c || batchIdToCat[dB] || '');
        }
      }
    }
    return { batchQNoToId, qIdToCat, batchIdToCat };
  },

  _mergePoolMetaStatusMap(items, rawStatusMap) {
    const merged = new Map();
    if (!(rawStatusMap instanceof Map) || !Array.isArray(items)) return merged;
    const toTs = (iso) => {
      if (!iso) return 0;
      const p = Date.parse(iso);
      return Number.isFinite(p) ? p : 0;
    };
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      let latest = rawStatusMap.get(it.i) || null;
      let latestTs = latest ? toTs(latest.updatedAt) : -1;
      if (Array.isArray(it.d)) {
        for (let j = 0; j < it.d.length; j++) {
          const st = rawStatusMap.get(it.d[j][0]);
          if (!st) continue;
          const ts = toTs(st.updatedAt);
          if (!latest || ts > latestTs || (ts === latestTs && String(st.updatedAt || '') > String(latest.updatedAt || ''))) {
            latest = st;
            latestTs = ts;
          }
        }
      }
      if (latest) merged.set(it.i, latest);
    }
    return merged;
  },

  async getAvailableVerifiedCategories(userProfile, sourceScope) {
    try {
      const client = requireSupabaseClient();
      const userId = resolveUserId(userProfile);
      const isMyUploads = sourceScope === 'my_uploads' && Boolean(userProfile);

      // Fast path: use Edge-cached public pool metadata (cuts Supabase Egress ~95%)
      if (!isMyUploads) {
        const poolMeta = await ExamStatsService._getPublicPoolMeta();
        if (poolMeta && Array.isArray(poolMeta.items)) {
          const tree = Object.create(null);
          let totalVerified = 0;
          poolMeta.items.forEach((it) => {
            const cat = (it.c || 'ทั่วไป').trim();
            const subCat = (it.s || 'ทั่วไป').trim();
            if (!tree[cat]) {
              tree[cat] = { name: cat, count: 0, subCategoryMap: Object.create(null) };
            }
            tree[cat].count++;
            tree[cat].subCategoryMap[subCat] = (tree[cat].subCategoryMap[subCat] || 0) + 1;
            totalVerified++;
          });
          const categories = Object.values(tree)
            .map((catObj) => ({
              name: catObj.name,
              count: catObj.count,
              subCategories: Object.entries(catObj.subCategoryMap)
                .map(([subName, subCount]) => ({ name: subName, count: subCount }))
                .sort((a, b) => b.count - a.count)
            }))
            .sort((a, b) => b.count - a.count);
          return notifySuccess(this, { success: true, categories, totalVerified });
        }
      }

      let query = client
        .from('batches')
        .select('id, batch_name, batch_category, total_questions, is_verified, user_id, visibility')
        .eq('is_verified', true);

      if (isMyUploads && userId) {
        query = query.eq('user_id', userId).eq('visibility', 'private');
      }

      const { data: verifiedBatches, error } = await query;
      if (error) throw error;

      if (!verifiedBatches?.length) {
        return notifySuccess(this, { success: true, categories: [], totalVerified: 0 });
      }

      const batchIds = verifiedBatches.map((b) => b.id);
      const batchMap = Object.create(null);
      verifiedBatches.forEach((b) => {
        batchMap[b.id] = (b.batch_category || 'ทั่วไป').split('|')[0].trim() || 'ทั่วไป';
      });

      // Fetch ONLY lightweight category columns (cuts Supabase Egress ~90% vs pulling question_text/explanation!)
      let allQuestions = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data: qChunk, error: qErr } = await client
          .from('questions')
          .select('id, batch_id, category, sub_category')
          .in('batch_id', batchIds)
          .range(from, from + pageSize - 1);

        if (qErr) throw qErr;
        if (!qChunk || !qChunk.length) break;
        allQuestions.push(...qChunk);
        if (qChunk.length < pageSize) break;
        from += pageSize;
      }

      const tree = Object.create(null);
      let totalVerified = 0;

      allQuestions.forEach((q) => {
        const cat = (q.category || batchMap[q.batch_id] || 'ทั่วไป').trim();
        const subCat = (q.sub_category || 'ทั่วไป').trim();

        if (!tree[cat]) {
          tree[cat] = {
            name: cat,
            count: 0,
            subCategoryMap: Object.create(null)
          };
        }
        tree[cat].count++;
        tree[cat].subCategoryMap[subCat] = (tree[cat].subCategoryMap[subCat] || 0) + 1;
        totalVerified++;
      });

      const categories = Object.values(tree)
        .map((catObj) => ({
          name: catObj.name,
          count: catObj.count,
          subCategories: Object.entries(catObj.subCategoryMap)
            .map(([subName, subCount]) => ({ name: subName, count: subCount }))
            .sort((a, b) => b.count - a.count)
        }))
        .sort((a, b) => b.count - a.count);

      return notifySuccess(this, { success: true, categories, totalVerified });
    } catch (err) {
      console.error('getAvailableVerifiedCategories error:', err);
      const fail = { success: false, message: err?.message || String(err), categories: [], totalVerified: 0 };
      return notifyFailure(this, fail, fail);
    }
  },

  getCustomQuizCategories(userProfile, sourceScope) {
    return ExamStatsService.getAvailableVerifiedCategories.call(this, userProfile, sourceScope);
  },

  async _buildUserQuestionStatusMap(client, userId, batchQNoToId, options = null) {
    const statusMap = new Map();
    const collectTrend = Boolean(options && options.collectTrend);
    const SIX_CATS = [
      'ความสามารถในการคิดวิเคราะห์',
      'ทักษะภาษาอังกฤษ',
      'ความรู้และลักษณะการเป็นข้าราชการที่ดี',
      'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน',
      'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)',
      'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา'
    ];
    let days30 = null;
    let dayIdxMap = null;
    let catIdxMap = null;
    let series = null;
    const THAI_OFFSET_MS = 7 * 60 * 60 * 1000;
    const toThaiDateKey = (ms) => new Date(ms + THAI_OFFSET_MS).toISOString().slice(0, 10);

    if (collectTrend) {
      const nowMs = Date.now();
      days30 = [];
      dayIdxMap = Object.create(null);
      catIdxMap = Object.create(null);
      SIX_CATS.forEach((c, i) => { catIdxMap[c] = i; });
      for (let i = 29; i >= 0; i--) {
        const key = toThaiDateKey(nowMs - i * 86400000);
        dayIdxMap[key] = days30.length;
        days30.push(key);
      }
      series = SIX_CATS.map(() => Array(30).fill(0));
      options.practiceTrend = {
        days: days30,
        categories: SIX_CATS,
        series,
        todayCounts: Array(6).fill(0),
        todayTotal: 0
      };
    }

    if (!userId) return statusMap;

    const { data: attempts, error } = await client
      .from('exam_attempts')
      .select('batch_id, created_at, answers_json')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (error || !Array.isArray(attempts)) return statusMap;

    const qIdToCat = options?.qIdToCat || null;
    const batchIdToCat = options?.batchIdToCat || null;

    attempts.forEach((a) => {
      let arr = a.answers_json;
      if (typeof arr === 'string') {
        try { arr = JSON.parse(arr); } catch (_) { arr = []; }
      }
      if (!Array.isArray(arr)) return;

      let dIdx = -1;
      if (collectTrend && a.created_at) {
        const ms = new Date(a.created_at).getTime();
        if (!Number.isNaN(ms)) {
          const dKey = toThaiDateKey(ms);
          if (dayIdxMap[dKey] !== undefined) dIdx = dayIdxMap[dKey];
        }
      }

      arr.forEach((item) => {
        if (!item) return;
        let qId = item.questionId || null;
        if (!qId && a.batch_id && item.row && batchQNoToId) {
          qId = batchQNoToId.get(`${a.batch_id}#${item.row}`) || null;
        }
        if (qId) {
          statusMap.set(qId, {
            isCorrect: Boolean(item.isCorrect),
            updatedAt: a.created_at || ''
          });
        }
        if (collectTrend && dIdx >= 0) {
          const itemBatchId = a.batch_id || item.batchId || null;
          let rawCat = String(item.category || '').split('|')[0].trim();
          if (!rawCat || catIdxMap[rawCat] === undefined) {
            const fromMap = (qId && qIdToCat && qIdToCat.get(qId)) || (itemBatchId && batchIdToCat && batchIdToCat[itemBatchId]) || '';
            rawCat = String(fromMap).split('|')[0].trim();
          }
          let cIdx = catIdxMap[rawCat];
          if (cIdx === undefined && rawCat) {
            if (rawCat.includes('วิชาเอก') || rawCat.includes(':')) {
              cIdx = 4;
            }
          }
          if (cIdx !== undefined) {
            series[cIdx][dIdx] += 1;
          }
        }
      });
    });

    if (collectTrend && options.practiceTrend) {
      const todayCounts = series.map((arr) => arr[29] || 0);
      options.practiceTrend.todayCounts = todayCounts;
      options.practiceTrend.todayTotal = todayCounts.reduce((acc, v) => acc + v, 0);
    }

    return statusMap;
  },

  async _invalidateMasterySummaryCache(client, userId) {
    if (!userId || String(userId).startsWith('guest_')) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('QUIZSILO_MASTERY_SWR_' + userId);
      }
    } catch {}
    if (client) {
      try {
        await client
          .from('profiles')
          .update({ mastery_summary_json: null, mastery_updated_at: null })
          .eq('id', userId);
      } catch {}
    }
  },

  async getUserMasteryAnalytics(userProfile, sourceScope = 'public', forceRefresh = false) {
    try {
      const client = requireSupabaseClient();
      const userId = resolveUserId(userProfile);
      const isMyUploads = sourceScope === 'my_uploads' && Boolean(userProfile);
      const isRealUser = Boolean(userId && !String(userId).startsWith('guest_'));

      // Level 3 Self-Healing DB Summary Cache (1 tiny ~3KB row from profiles -> fast on ALL devices!)
      if (!isMyUploads && isRealUser && !forceRefresh) {
        try {
          const { data: profRow } = await client
            .from('profiles')
            .select('mastery_summary_json, mastery_updated_at')
            .eq('id', userId)
            .maybeSingle();
          const cached = profRow?.mastery_summary_json;
          const updatedMs = profRow?.mastery_updated_at ? new Date(profRow.mastery_updated_at).getTime() : 0;
          const isFresh = updatedMs > 0 && (Date.now() - updatedMs) < 24 * 60 * 60 * 1000;
          if (cached && cached.success && Array.isArray(cached.categories) && isFresh) {
            return notifySuccess(this, cached);
          }
        } catch (cacheErr) {
          console.warn('Level 3 mastery cache read skipped:', cacheErr?.message || cacheErr);
        }
      }

      let canonicalQuestions = null;
      let mergedStatusMap = null;
      let duplicateCount = 0;
      let batchMap = Object.create(null);
      let trendOpts = null;

      // Fast path: use Edge-cached public pool metadata (0 Supabase Egress for 5,300+ questions!)
      if (!isMyUploads) {
        const poolMeta = await ExamStatsService._getPublicPoolMeta();
        if (poolMeta && Array.isArray(poolMeta.items)) {
          if (poolMeta.items.length === 0) {
            return notifySuccess(this, {
              success: true,
              summary: { totalPool: 0, uniqueSeen: 0, unseenCount: 0, wrongCount: 0, coveragePct: 0, latestAccuracyPct: 0, duplicateCount: 0 },
              categories: []
            });
          }
          const { batchQNoToId, qIdToCat, batchIdToCat } = ExamStatsService._buildPoolMetaLookupMaps(poolMeta);
          batchMap = batchIdToCat;
          trendOpts = { collectTrend: true, qIdToCat, batchIdToCat: batchMap };
          const rawStatusMap = await ExamStatsService._buildUserQuestionStatusMap(client, userId, batchQNoToId, trendOpts);
          mergedStatusMap = ExamStatsService._mergePoolMetaStatusMap(poolMeta.items, rawStatusMap);
          duplicateCount = Number(poolMeta.duplicateCount || 0);
          canonicalQuestions = poolMeta.items.map((it) => ({
            id: it.i,
            batch_id: it.b,
            category: it.c,
            sub_category: it.s
          }));
        }
      }

      if (!canonicalQuestions) {
        let bQuery = client
          .from('batches')
          .select('id, batch_category, is_verified, user_id')
          .eq('is_verified', true);
        if (isMyUploads) bQuery = bQuery.eq('user_id', userId);

        const { data: batches, error: bErr } = await bQuery;
        if (bErr) throw bErr;

        if (!batches || batches.length === 0) {
          return notifySuccess(this, {
            success: true,
            summary: { totalPool: 0, uniqueSeen: 0, unseenCount: 0, wrongCount: 0, coveragePct: 0, latestAccuracyPct: 0, duplicateCount: 0 },
            categories: []
          });
        }

        const batchIds = batches.map((b) => {
          batchMap[b.id] = (b.batch_category || 'ทั่วไป').split('|')[0].trim() || 'ทั่วไป';
          return b.id;
        });

        const allQ = [];
        let from = 0;
        const pageSize = 1000;
        while (true) {
          const { data: chunk, error: qErr } = await client
            .from('questions')
            .select('id, batch_id, question_no, category, sub_category, question_text, choice_a, choice_b, explanation')
            .in('batch_id', batchIds)
            .range(from, from + pageSize - 1);
          if (qErr) throw qErr;
          if (!chunk || chunk.length === 0) break;
          allQ.push(...chunk);
          if (chunk.length < pageSize) break;
          from += pageSize;
        }

        const batchQNoToId = new Map();
        const qIdToCat = new Map();
        allQ.forEach((q) => {
          if (q.batch_id && q.question_no != null) {
            batchQNoToId.set(`${q.batch_id}#${q.question_no}`, q.id);
          }
          if (q.id) {
            qIdToCat.set(q.id, (q.category || batchMap[q.batch_id] || '').trim());
          }
        });

        trendOpts = { collectTrend: true, qIdToCat, batchIdToCat: batchMap };
        const rawStatusMap = await ExamStatsService._buildUserQuestionStatusMap(client, userId, batchQNoToId, trendOpts);
        const dedupRes = deduplicateQuestionsPool(allQ, rawStatusMap);
        canonicalQuestions = dedupRes.canonicalQuestions;
        mergedStatusMap = dedupRes.mergedStatusMap;
        duplicateCount = dedupRes.duplicateCount;
      }

      const catTree = Object.create(null);
      let uniqueSeen = 0;
      let latestCorrect = 0;
      let wrongCount = 0;

      canonicalQuestions.forEach((q) => {
        const cat = (q.category || batchMap[q.batch_id] || 'ทั่วไป').trim();
        const sub = (q.sub_category || 'ทั่วไป').trim();
        if (!catTree[cat]) {
          catTree[cat] = { name: cat, total: 0, seen: 0, correct: 0, wrong: 0, subMap: Object.create(null) };
        }
        if (!catTree[cat].subMap[sub]) {
          catTree[cat].subMap[sub] = { name: sub, total: 0, seen: 0, correct: 0, wrong: 0 };
        }
        catTree[cat].total += 1;
        catTree[cat].subMap[sub].total += 1;

        const st = mergedStatusMap.get(q.id);
        if (st) {
          uniqueSeen += 1;
          catTree[cat].seen += 1;
          catTree[cat].subMap[sub].seen += 1;
          if (st.isCorrect) {
            latestCorrect += 1;
            catTree[cat].correct += 1;
            catTree[cat].subMap[sub].correct += 1;
          } else {
            wrongCount += 1;
            catTree[cat].wrong += 1;
            catTree[cat].subMap[sub].wrong += 1;
          }
        }
      });

      const totalPool = canonicalQuestions.length;
      const unseenCount = Math.max(0, totalPool - uniqueSeen);
      const coveragePct = totalPool > 0 ? Number(((uniqueSeen / totalPool) * 100).toFixed(1)) : 0;
      const latestAccuracyPct = uniqueSeen > 0 ? Number(((latestCorrect / uniqueSeen) * 100).toFixed(1)) : 0;

      const categories = Object.values(catTree)
        .map((c) => {
          const subCategories = Object.values(c.subMap)
            .map((s) => ({
              name: s.name,
              total: s.total,
              seen: s.seen,
              unseen: Math.max(0, s.total - s.seen),
              correct: s.correct,
              wrong: s.wrong,
              coveragePct: s.total > 0 ? Math.round((s.seen / s.total) * 100) : 0,
              accuracyPct: s.seen > 0 ? Math.round((s.correct / s.seen) * 100) : null
            }))
            .sort((a, b) => (b.wrong - a.wrong) || (b.total - a.total));
          return {
            name: c.name,
            total: c.total,
            seen: c.seen,
            unseen: Math.max(0, c.total - c.seen),
            correct: c.correct,
            wrong: c.wrong,
            coveragePct: c.total > 0 ? Math.round((c.seen / c.total) * 100) : 0,
            accuracyPct: c.seen > 0 ? Number(((c.correct / c.seen) * 100).toFixed(1)) : null,
            subCategories
          };
        })
        .sort((a, b) => {
          const aWeak = a.accuracyPct === null ? 999 : a.accuracyPct;
          const bWeak = b.accuracyPct === null ? 999 : b.accuracyPct;
          return aWeak - bWeak || b.total - a.total;
        });

      const finalResult = {
        success: true,
        summary: { totalPool, uniqueSeen, unseenCount, wrongCount, coveragePct, latestAccuracyPct, duplicateCount },
        categories,
        practiceTrend: trendOpts.practiceTrend || null
      };

      // Persist compact ~3KB summary back to profiles.mastery_summary_json for instant cross-device loads
      if (!isMyUploads && isRealUser) {
        client
          .from('profiles')
          .update({
            mastery_summary_json: finalResult,
            mastery_updated_at: new Date().toISOString()
          })
          .eq('id', userId)
          .then(() => {})
          .catch(() => {});
      }

      return notifySuccess(this, finalResult);
    } catch (err) {
      console.error('getUserMasteryAnalytics error:', err);
      const fail = { success: false, message: err?.message || String(err), summary: null, categories: [] };
      return notifyFailure(this, fail, fail);
    }
  },

  async generateAdvancedRandomExam(selectedCategories, requestedCount, isQuickRandom, sourceScope, userProfile, poolMode = 'all') {
    try {
      const client = requireSupabaseClient();
      const userId = resolveUserId(userProfile);
      const isMyUploads = sourceScope === 'my_uploads' && Boolean(userProfile);
      const activePoolMode = String(poolMode || 'all').toLowerCase();

      let batchMap = Object.create(null);
      let canonicalQuestions = null;
      let statusMap = null;
      let usedSlimPoolMeta = false;

      // Fast 2-step path for public pool: pick IDs from Edge-cached pool_meta, then fetch ONLY picked rows (~50KB vs ~15MB!)
      if (!isMyUploads) {
        const poolMeta = await ExamStatsService._getPublicPoolMeta();
        if (poolMeta && Array.isArray(poolMeta.items) && poolMeta.items.length > 0) {
          usedSlimPoolMeta = true;
          const batchesObj = poolMeta.batches || {};
          Object.keys(batchesObj).forEach((bId) => {
            batchMap[bId] = {
              id: bId,
              batch_name: batchesObj[bId]?.n || 'ชุดข้อสอบ',
              cleanCat: batchesObj[bId]?.c || 'ทั่วไป'
            };
          });
          if (userId && (activePoolMode === 'unseen' || activePoolMode === 'wrong' || activePoolMode === 'blueprint')) {
            const { batchQNoToId } = ExamStatsService._buildPoolMetaLookupMaps(poolMeta);
            const rawStatusMap = await ExamStatsService._buildUserQuestionStatusMap(client, userId, batchQNoToId);
            statusMap = ExamStatsService._mergePoolMetaStatusMap(poolMeta.items, rawStatusMap);
          }
          canonicalQuestions = poolMeta.items.map((it) => ({
            id: it.i,
            batch_id: it.b,
            question_no: it.q,
            category: it.c,
            sub_category: it.s
          }));
        }
      }

      if (!canonicalQuestions) {
        let query = client
          .from('batches')
          .select('id, batch_name, batch_category, is_verified, user_id')
          .eq('is_verified', true);

        if (isMyUploads && userId) query = query.eq('user_id', userId);

        const { data: verifiedBatches, error: batchErr } = await query;
        if (batchErr) throw batchErr;

        if (!verifiedBatches?.length) {
          const fail = {
            success: false,
            error: 'NO_VERIFIED_QUESTIONS',
            message: isMyUploads
              ? 'ไม่พบข้อสอบที่ผ่านการ Review ในชุดที่คุณอัปโหลด กรุณาตรวจทานข้อสอบอย่างน้อย 1 ชุด'
              : 'ไม่พบข้อสอบที่ผ่านการ Review ในคลัง กรุณาตรวจทานข้อสอบในหน้า Review & Edit อย่างน้อย 1 ชุด'
          };
          return notifyFailure(this, fail, fail);
        }

        const batchIds = verifiedBatches.map((b) => {
          const cleanCat = (b.batch_category || 'ทั่วไป').split('|')[0].trim();
          batchMap[b.id] = { ...b, cleanCat };
          return b.id;
        });

        // Fetch all verified questions with pagination
        let allQuestions = [];
        let from = 0;
        const pageSize = 1000;
        while (true) {
          const { data: chunk, error: qErr } = await client
            .from('questions')
            .select('*')
            .in('batch_id', batchIds)
            .range(from, from + pageSize - 1);

          if (qErr) throw qErr;
          if (!chunk || !chunk.length) break;
          allQuestions.push(...chunk);
          if (chunk.length < pageSize) break;
          from += pageSize;
        }

        if (!allQuestions?.length) {
          const fail = {
            success: false,
            error: 'NO_VERIFIED_QUESTIONS',
            message: 'ไม่พบรายการคำถามในชุดข้อสอบที่เลือก'
          };
          return notifyFailure(this, fail, fail);
        }

        // Build user's question status map before deduplication so attempts on any duplicate copy carry over
        let rawStatusMap = null;
        if (userId && (activePoolMode === 'unseen' || activePoolMode === 'wrong' || activePoolMode === 'blueprint')) {
          const batchQNoToId = new Map();
          allQuestions.forEach((q) => {
            if (q.batch_id && q.question_no != null) {
              batchQNoToId.set(`${q.batch_id}#${q.question_no}`, q.id);
            }
          });
          rawStatusMap = await ExamStatsService._buildUserQuestionStatusMap(client, userId, batchQNoToId);
        }

        const dedupRes = deduplicateQuestionsPool(allQuestions, rawStatusMap);
        canonicalQuestions = dedupRes.canonicalQuestions;
        statusMap = rawStatusMap ? dedupRes.mergedStatusMap : null;
      }

      // Filter canonical questions according to selectedCategories (categories and/or subcategories)
      const selectedCatSet = new Set((selectedCategories || []).map((c) => String(c).trim().toLowerCase()));

      let matchedQuestions = canonicalQuestions.filter((q) => {
        if (isQuickRandom || activePoolMode === 'blueprint' || selectedCatSet.size === 0 || selectedCatSet.has('all')) {
          return true;
        }
        const bInfo = batchMap[q.batch_id] || {};
        const qSub = (q.sub_category || '').trim().toLowerCase();
        const qCat = (q.category || bInfo.cleanCat || '').trim().toLowerCase();
        const bCat = (bInfo.cleanCat || '').trim().toLowerCase();

        return (
          (qSub && selectedCatSet.has(qSub)) ||
          (qCat && selectedCatSet.has(qCat)) ||
          (bCat && selectedCatSet.has(bCat)) ||
          [...selectedCatSet].some((sc) =>
            (qSub && (qSub.includes(sc) || sc.includes(qSub))) ||
            (qCat && (qCat.includes(sc) || sc.includes(qCat)))
          )
        );
      });

      if (matchedQuestions.length === 0) {
        const fail = {
          success: false,
          error: 'NO_VERIFIED_QUESTIONS',
          message: 'ไม่พบข้อสอบในหมวดหมู่หรือหัวข้อย่อยที่เลือกที่ผ่านการตรวจสอบแล้ว'
        };
        return notifyFailure(this, fail, fail);
      }

      // Apply Smart Pool Filtering (unseen / wrong) using merged canonical question status
      if (statusMap) {
        if (activePoolMode === 'unseen') {
          matchedQuestions = matchedQuestions.filter((q) => !statusMap.has(q.id));
          if (matchedQuestions.length === 0) {
            const fail = {
              success: false,
              error: 'NO_UNSEEN_QUESTIONS',
              message: 'คุณเก็บข้อสอบใหม่ในหมวดที่เลือกครบทุกข้อแล้ว! ลองสลับเป็นโหมด "สุ่มทั้งหมด" หรือ "ซ่อมข้อที่ผิด"'
            };
            return notifyFailure(this, fail, fail);
          }
        } else if (activePoolMode === 'wrong') {
          matchedQuestions = matchedQuestions.filter((q) => {
            const st = statusMap.get(q.id);
            return st && !st.isCorrect;
          });
          if (matchedQuestions.length === 0) {
            const fail = {
              success: false,
              error: 'NO_WRONG_QUESTIONS',
              message: 'ยอดเยี่ยม! ไม่มีข้อที่ตอบผิดค้างอยู่ในหมวดที่เลือกแล้ว'
            };
            return notifyFailure(this, fail, fail);
          }
        }
      }

      const mapToCandidate = (q, idx) => {
        const bInfo = batchMap[q.batch_id] || {};
        return {
          row: idx + 1,
          id: q.id,
          origQNo: String(q.question_no || idx + 1),
          batchId: q.batch_id,
          originBatchId: q.batch_id,
          originBatchName: bInfo.batch_name || 'ชุดข้อสอบ',
          category: q.category || bInfo.cleanCat || 'ทั่วไป',
          subCategory: q.sub_category || '',
          text: q.question_text,
          a: q.choice_a || '',
          b: q.choice_b || '',
          c: q.choice_c || '',
          d: q.choice_d || '',
          e: q.choice_e || '',
          f: q.choice_f || '',
          g: q.choice_g || '',
          h: q.choice_h || '',
          answer: q.answer || 'ก',
          sourceType: q.source_type || 'เฉลยไฟล์',
          explanation: q.explanation || '',
          explanation_pro: q.explanation_pro || '',
          verifyLevel: Number(q.verify_level || (q.source_type === 'ยืนยันแล้ว (2 ชั้น)' ? 2 : 1)),
          isVerified: true,
          isFreeQuestion: Boolean(q.is_free_question)
        };
      };

      const shuffleArr = (arr) => {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
      };

      const targetCount = Math.min(Math.max(parseInt(requestedCount, 10) || 20, 1), matchedQuestions.length);
      let selectedRaw = [];

      if (activePoolMode === 'blueprint') {
        const blueprintWeights = [
          { cat: 'ความสามารถในการคิดวิเคราะห์', weight: 0.25 },
          { cat: 'ทักษะภาษาอังกฤษ', weight: 0.125 },
          { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', weight: 0.125 },
          { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', weight: 0.25 },
          { cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', weight: 0.1875 },
          { cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', weight: 0.0625 }
        ];
        const pickedIds = new Set();
        blueprintWeights.forEach(({ cat, weight }) => {
          const quota = Math.max(1, Math.round(targetCount * weight));
          const bucket = matchedQuestions.filter((q) => (q.category || batchMap[q.batch_id]?.cleanCat || '') === cat && !pickedIds.has(q.id));
          const unseenBucket = statusMap ? shuffleArr(bucket.filter((q) => !statusMap.has(q.id))) : shuffleArr([...bucket]);
          const seenBucket = statusMap ? shuffleArr(bucket.filter((q) => statusMap.has(q.id))) : [];
          const ordered = [...unseenBucket, ...seenBucket].slice(0, quota);
          ordered.forEach((q) => {
            if (selectedRaw.length < targetCount) {
              pickedIds.add(q.id);
              selectedRaw.push(q);
            }
          });
        });
        if (selectedRaw.length < targetCount) {
          const remaining = shuffleArr(matchedQuestions.filter((q) => !pickedIds.has(q.id)));
          selectedRaw.push(...remaining.slice(0, targetCount - selectedRaw.length));
        }
        shuffleArr(selectedRaw);
      } else {
        const poolCopy = shuffleArr([...matchedQuestions]);
        selectedRaw = poolCopy.slice(0, targetCount);
      }

      // Step 2 (if slim pool_meta was used): hydrate ONLY the selected 20-80 question rows from Supabase
      if (usedSlimPoolMeta && selectedRaw.length > 0) {
        const pickedIds = selectedRaw.map((q) => q.id).filter(Boolean);
        const hydratedById = Object.create(null);
        for (let i = 0; i < pickedIds.length; i += 100) {
          const slice = pickedIds.slice(i, i + 100);
          const { data: fullRows, error: fullErr } = await client
            .from('questions')
            .select('*')
            .in('id', slice);
          if (fullErr) throw fullErr;
          (fullRows || []).forEach((r) => { hydratedById[r.id] = r; });
        }
        selectedRaw = selectedRaw
          .map((stub) => hydratedById[stub.id])
          .filter(Boolean);
      }

      const chosenQuestions = selectedRaw.map((q, idx) => ({
        ...mapToCandidate(q, idx),
        qNo: String(idx + 1)
      }));

      const compositionMap = Object.create(null);
      chosenQuestions.forEach((q) => {
        const bName = q.originBatchName || `ชุดรหัส #${String(q.originBatchId).slice(-4)}`;
        compositionMap[bName] = (compositionMap[bName] || 0) + 1;
      });

      const sourceSummary = Object.entries(compositionMap)
        .map(([name, count]) => ({
          batchName: name,
          count,
          percent: ((count / chosenQuestions.length) * 100).toFixed(1)
        }))
        .sort((a, b) => b.count - a.count);

      const now = new Date();
      const createdAtFormatted = `${formatThaiDateTimeShort(now)} น.`;
      const virtualBatchId = `VIRTUAL-${now.getTime()}`;

      let catLabel = 'รวมทุกวิชา';
      if (!isQuickRandom && activePoolMode !== 'blueprint' && selectedCategories?.length > 0) {
        catLabel =
          selectedCategories.length <= 2
            ? selectedCategories.join(', ')
            : `${selectedCategories[0]} และอื่นๆ (${selectedCategories.length} หัวข้อ)`;
      }

      const modePrefix =
        activePoolMode === 'unseen'
          ? 'เก็บข้อใหม่'
          : activePoolMode === 'wrong'
            ? 'ซ่อมข้อผิด'
            : activePoolMode === 'blueprint'
              ? 'จำลองสอบจริง (Blueprint)'
              : isQuickRandom
                ? 'ชุดสุ่มด่วนรวมทุกวิชา'
                : 'ชุดสุ่มฝึกซ้อม';

      const batchName =
        activePoolMode === 'blueprint' || isQuickRandom
          ? `${modePrefix} (${chosenQuestions.length} ข้อ)`
          : `${modePrefix}: ${catLabel} (${chosenQuestions.length} ข้อ)`;

      return notifySuccess(this, {
        success: true,
        batchId: virtualBatchId,
        batchName,
        batchCategory: catLabel,
        totalQuestions: chosenQuestions.length,
        createdAtFormatted,
        createdAt: now.toISOString(),
        sourceSummary,
        questions: chosenQuestions,
        isVirtual: true,
        poolMode: activePoolMode,
        availablePoolCount: matchedQuestions.length
      });
    } catch (err) {
      console.error('generateAdvancedRandomExam error:', err);
      const fail = { success: false, message: `เกิดข้อผิดพลาดในการสุ่ม: ${err?.message || err}` };
      return notifyFailure(this, fail, fail);
    }
  }
};

// ==============================================================================
// 6. AI UPLOAD QUEUE SERVICE
// ==============================================================================
function isCustomSubjectCategory(selectedCategory) {
  const clean = String(selectedCategory || '').trim();
  if (!clean || clean === 'AUTO_AI' || clean === 'ข้อสอบรวมหลายหมวด') return false;
  if (typeof MAIN_CATEGORIES_LIST !== 'undefined' && Array.isArray(MAIN_CATEGORIES_LIST) && MAIN_CATEGORIES_LIST.includes(clean)) {
    return false;
  }
  return true;
}

function buildExtractionPrompt(majorHint = '', customSubjectName = '', disableAutoCat = false) {
  const safeCustomSubject = String(customSubjectName || '').trim();
  const safeMajorHint = majorHint && MAJOR_SUB_CATEGORIES_MAP[majorHint] ? majorHint : '';
  const majorSubPromptLine = safeMajorHint
    ? `4: มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก) [ระบุวิชาเอก: ${safeMajorHint}] -> ${JSON.stringify(MAJOR_SUB_CATEGORIES_MAP[safeMajorHint])}`
    : `4: มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก) -> ต้องใช้รูปแบบ "ชื่อวิชาเอก : สาระย่อย" ตรงตัวอักษรจากกลุ่มต่อไปนี้เท่านั้น:\n` +
      Object.entries(MAJOR_SUB_CATEGORIES_MAP)
        .map(([m, subs]) => `        * วิชาเอก${m}: ${JSON.stringify(subs)}`)
        .join('\n');

  const categorySectionPrompt = disableAutoCat
    ? `3. การจำแนกหมวดหมู่วิชา (cat) และหัวข้อย่อย (sub_cat) [โหมดติวเตอร์ตั้งเอง (Manual)]:
   - ปิดการจัดหมวดหมู่และหัวข้อย่อยอัตโนมัติสำหรับชุดนี้
   - ให้กำหนด "cat": 0 และ "sub_cat": "" (ข้อความว่างเปล่า) เหมือนกันทุกข้อ ห้ามตั้งชื่อหัวข้อย่อยขึ้นมาเอง`
    : (safeCustomSubject
      ? `3. การจำแนกหมวดหมู่วิชา (cat) และหัวข้อย่อย (sub_cat) [โหมดวิชาอิสระ: "${safeCustomSubject}"]:
   - ข้อสอบชุดนี้เป็นวิชาอิสระ/คอร์สติว ("${safeCustomSubject}") ไม่ใช่ข้อสอบสายครูผู้ช่วย 6 หมวดมาตรฐาน
   - ให้กำหนด "cat": 0 เสมอ
   - ให้กำหนด "sub_cat" เป็น **ชื่อบทเรียนหรือหัวข้อย่อยสั้นๆ ตามเนื้อหาจริงของข้อสอบข้อนั้น** (เช่น "อนุกรม", "เงื่อนไขสัญลักษณ์", "Grammar: Tense", "พันธุศาสตร์", "กฎหมายปกครอง") เพื่อให้ระบบวิเคราะห์จุดอ่อนรายบทได้อย่างแม่นยำ`
      : `3. การจำแนกหมวดหมู่วิชา (cat) และหัวข้อย่อย (sub_cat):
   - ระบุ "cat" เป็นดัชนีตัวเลข 0 ถึง 5 ตาม 6 หมวดหลัก และเลือก "sub_cat" ให้ **ตรงตัวอักษรทุกตัว** จากรายการในหมวดนั้นเท่านั้น (ห้ามย่อ ห้ามดัดแปลง หรือตั้งชื่อใหม่เอง):
     0: ความสามารถในการคิดวิเคราะห์ -> ["การคิดวิเคราะห์เชิงภาษา", "การคิดวิเคราะห์เชิงนามธรรม", "การคิดวิเคราะห์เชิงปริมาณ"]
     1: ทักษะภาษาอังกฤษ -> ["Conversation", "Grammar and Structure", "Vocabulary", "Reading"]
     2: ความรู้และลักษณะการเป็นข้าราชการที่ดี -> ["พ.ร.บ.ระเบียบบริหารราชการแผ่นดิน", "พ.ร.ฎ.ว่าด้วยหลักเกณฑ์และวิธีการการบริหารกิจการบ้านเมืองที่ดี", "พ.ร.บ.วิธีปฏิบัติราชการทางปกครอง", "พ.ร.บ.มาตรฐานทางจริยธรรม", "พ.ร.บ.ความรับผิดละเมิดของเจ้าหน้าที่", "ป.อาญา พ.ศ. 2499 ในส่วนของความผิดต่อตำแหน่งหน้าที่ราชการ"]
     3: มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน -> ["การเปลี่ยนแปลงบริบทของโลก สังคม และเศรษฐกิจพอเพียง", "จิตวิทยาพัฒนาการ จิตวิทยาการศึกษา และจิตวิทยาให้คำปรึกษา", "หลักสูตร ศาสตร์การสอน และเทคโนโลยีดิจิทัล", "การวัดและประเมินผล และการวิจัยในชั้นเรียน", "งานประกันคุณภาพการศึกษา"]
     ${majorSubPromptLine}
     5: ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา -> ["กฎหมายที่เกี่ยวข้องกับการการศึกษาและบุคลากร", "แนวทางการปฏิรูปการศึกษา", "ยุทธศาสตร์ชาติ แผนการศึกษาแห่งชาติ นโยบายและจุดเน้นกระทรวงศึกษาธิการ"]
   - สำคัญ: ห้ามใส่ "sub_cat" นอกเหนือจากข้อความใน "..." ด้านบนเด็ดขาด และสำหรับหมวด 4 (วิชาเอก) ต้องใส่คำนำหน้าวิชาเอกตามรูปแบบ "วิชาเอก : สาระย่อย" เสมอ (หากเป็นวิชาเอกอื่นที่ไม่อยู่ในรายการให้ใส่ "อื่นๆ : วิชาเอกอื่นๆ")`);

  return `คุณคือผู้เชี่ยวชาญการคัดลอกข้อสอบจากเอกสาร
หน้าที่ของคุณในขั้นตอนนี้: สกัดเฉพาะ "โจทย์ ตัวเลือกทั้งหมด และเฉลยตามที่ตาเห็น" จากเอกสารอย่างเที่ยงตรง 100% ถ่ายทอดตามที่ปรากฏจริง

ข้อกำหนดสำคัญ:
1. สกัดโจทย์ทุกข้อตามลำดับ พร้อมตัวเลือกทั้งหมด:
   - สกัดตัวเลือกทั้งหมดตามจริง หากข้อใดมีตัวเลือกมากกว่า 4 ช้อยส์ (เช่น มี จ, ฉ, ช, ซ) ให้สกัดใส่ฟิลด์ e, f, g, h มาด้วยเสมอ ห้ามตัดทิ้ง
   - เรื่องเลขข้อ (no): จงดึงหมายเลขข้อตามที่พิมพ์จริงในเอกสาร ห้ามเริ่มนับ 1 ใหม่
2. การตรวจจับเฉลยตามตาเห็น (ans):
   - หากในตัวข้อมีเฉลยพิมพ์ระบุไว้ (เช่น "เฉลย: ฉ", "ตอบ ข้อ ข", "[เฉลย ค]")
   - หรือหากในตัวเลือก (ก ถึง ซ) มีตัวเลือกใดที่พิมพ์ด้วย **ตัวหนา (Bold Text)**, ขีดเส้นใต้ (Underline), มีเครื่องหมายวงกลม, ดอกจัน (*), หรือเครื่องหมายถูก ให้ถือว่าตัวเลือกนั้นคือเฉลยที่ระบุในเอกสาร ให้นำตัวอักษรนั้น (เช่น "ข" หรือ "ค") ใส่ในฟิลด์ "ans" ของข้อนั้น
   - หรือหากมีตารางเฉลย/รายการเฉลยท้ายเอกสาร ให้จับคู่เฉลยกับเลขข้อแล้วใส่ใน "ans"
   - สำคัญมาก: หากไม่มีเฉลยระบุไว้ในเอกสารไม่ว่าจะรูปแบบใด ให้กำหนดค่า "ans": "" (เป็นข้อความว่างเปล่า) ห้ามเดาหรือคิดคำตอบขึ้นมาเองเด็ดขาด
${categorySectionPrompt}
4. ข้อสอบที่ใช้บทความ บทสนทนา ตาราง หรือข้อมูลร่วมกันหลายข้อ (Cloze Test / Reading Passage):
   - หากมีบทสนทนา บทความ ตาราง หรือข้อความอ้างอิงที่ใช้ตอบหลายข้อ (เช่น "ใช้บทสนทนาข้างล่างนี้ตอบข้อ 21-26" หรือ "Read the passage and answer questions 1-5")
   - จงคัดลอกบทสนทนา/บทความนั้นแบบเต็ม (คงเลขช่องว่าง เช่น ___21___ ไว้ครบถ้วน) ใส่ลงในฟิลด์ "t" ของ **ทุกข้อในช่วงนั้น** โดยคั่นด้วย "---" ดังนี้:
     "[บริบทอ้างอิง]\\n<เนื้อหาบทสนทนาหรือบทความฉบับเต็ม>\\n---\\n<คำถามเฉพาะข้อนั้น เช่น เติมคำในช่องว่างหมายเลข (21)>"
   - **การแบ่งย่อหน้า (สำคัญมากสำหรับ Reading Passage):** หากบทความต้นฉบับมีหลายย่อหน้า (Paragraph 1, 2, 3...) ต้องคงการแบ่งย่อหน้าตามต้นฉบับ 100% โดยคั่นแต่ละย่อหน้าด้วยบรรทัดว่าง 1 บรรทัด ("\\n\\n") ห้ามนำทุกย่อหน้ามารวมเป็นก้อนเดียวกัน และห้ามตัดบรรทัดกลางประโยค
   - สำคัญ: ห้ามนำตัวเลือกแรก (เช่น "7. a. Where are you going?") มาใส่เป็นโจทย์หลัง "---" เด็ดขาด หากไม่มีประโยคคำถามแยก ให้เขียนว่า "เลือกคำตอบที่เหมาะสมที่สุดเพื่อเติมลงในช่องว่าง (ข้อ <เลขข้อ>)"
5. ข้อสอบที่ต้องดูรูปภาพประกอบ (เช่น นาฬิกา, กราฟ, แผนภูมิ, รูปเรขาคณิต, ภาพประกอบ):
   - หากข้อใดต้องดูรูปภาพจากเอกสารจึงจะตอบได้ ให้กำหนด "needs_img": true (นอกนั้นใส่ false)
   - ห้ามบรรยายลักษณะของภาพหรือเฉลยจากภาพลงในโจทย์/บริบทเด็ดขาด (เช่น ห้ามเขียน "[Image of a clock showing 3:15]" หรือ "เข็มสั้นชี้เลข 4" แทนรูปภาพ ให้คัดลอกเฉพาะคำสั่งโจทย์ที่พิมพ์จริง เช่น "ดูข้อมูลจากภาพ ตอบข้อ 16-20")
6. สูตรคณิตศาสตร์และตาราง:
   - หากมีเศษส่วนซ้อน รากที่สอง (\\sqrt) หรือสมการคณิตศาสตร์ซับซ้อน ให้ครอบด้วย LaTeX แบบ $...$ (เช่น $\\frac{1}{x+1}$) เพื่อให้แสดงผลอ่านง่าย
   - หากมีตารางข้อมูล ให้จัดเรียงคอลัมน์ด้วยเครื่องหมาย | แยกแถวละบรรทัดชัดเจน

ตอบกลับเป็น JSON โครงสร้างนี้เท่านั้น:
{
  "b": "ชื่อชุดข้อสอบ (ถ้ามี)",
  "q": [
    {
      "no": 1,
      "cat": 0,
      "sub_cat": "การคิดวิเคราะห์เชิงปริมาณ",
      "t": "ข้อความโจทย์ปัญหา",
      "a": "ตัวเลือก ก",
      "b": "ตัวเลือก ข",
      "c": "ตัวเลือก ค",
      "d": "ตัวเลือก ง",
      "e": "ตัวเลือก จ (ถ้ามี)",
      "f": "ตัวเลือก ฉ (ถ้ามี)",
      "g": "ตัวเลือก ช (ถ้ามี)",
      "h": "ตัวเลือก ซ (ถ้ามี)",
      "ans": "เฉลยตามเอกสาร (ถ้าไม่มีให้ใส่ว่าง)",
      "needs_img": false
    }
  ]
}`;
}

function buildSolverPrompt(rawQuestions) {
  const header =
    'คุณคือผู้เข้าสอบที่เก่งที่สุด จงอ่านข้อสอบต่อไปนี้และวิเคราะห์หาคำตอบที่ถูกต้องที่สุด (ตอบเป็นตัวอักษร เช่น ก, ข, ค, หรือ ง) ตอบกลับเป็น JSON โครงสร้าง {"answers": ["ก", "ข", "ค", ...]} เรียงลำดับให้ครบทุกข้อ:\n\n';

  const body = rawQuestions
    .map(
      (q, idx) =>
        `ข้อ ${q.no || idx + 1}: ${q.t}\nก. ${q.a}\nข. ${q.b}\nค. ${q.c}\nง. ${q.d}` +
        `${q.e ? `\nจ. ${q.e}` : ''}${q.f ? `\nฉ. ${q.f}` : ''}`
    )
    .join('\n\n');

  return header + body;
}

const SUB_CATEGORY_ALIAS_KEYWORDS = [
  // Cat 0: ความสามารถในการคิดวิเคราะห์
  { cat: 'ความสามารถในการคิดวิเคราะห์', sub: 'การคิดวิเคราะห์เชิงภาษา', kw: ['เชิงภาษา', 'อุปมาอุปไมย', 'เรียงลำดับข้อความ', 'เรียงประโยค', 'สำนวน', 'สุภาษิต', 'บทความสั้น', 'จับใจความ', 'บกพร่องทางภาษา', 'ใช้ภาษาไทย', 'โน้มน้าว'] },
  { cat: 'ความสามารถในการคิดวิเคราะห์', sub: 'การคิดวิเคราะห์เชิงนามธรรม', kw: ['เชิงนามธรรม', 'เงื่อนไขสัญลักษณ์', 'เงื่อนไขภาษา', 'อุปนัย', 'นิรนัย', 'ตรรกะ', 'อนุมาน', 'เชิงเหตุผล', 'สมมูล', 'สอดคล้อง', 'อนุกรมตัวอักษร', 'มิติสัมพันธ์'] },
  { cat: 'ความสามารถในการคิดวิเคราะห์', sub: 'การคิดวิเคราะห์เชิงปริมาณ', kw: ['เชิงปริมาณ', 'อนุกรมตัวเลข', 'อนุกรม', 'ร้อยละ', 'เปอร์เซ็นต์', 'สมการ', 'ความน่าจะเป็น', 'จัดหมู่', 'ตารางข้อมูล', 'กราฟ', 'แผนภูมิ', 'คำนวณ', 'คณิตศาสตร์ทั่วไป'] },
  // Cat 1: ทักษะภาษาอังกฤษ
  { cat: 'ทักษะภาษาอังกฤษ', sub: 'Conversation', kw: ['conversation', 'dialogue', 'expression', 'situation', 'greeting', 'speaking', 'บทสนทนา'] },
  { cat: 'ทักษะภาษาอังกฤษ', sub: 'Grammar and Structure', kw: ['grammar', 'structure', 'tense', 'error', 'cloze', 'sentence completion', 'part of speech', 'writing'] },
  { cat: 'ทักษะภาษาอังกฤษ', sub: 'Vocabulary', kw: ['vocabulary', 'vocab', 'synonym', 'antonym', 'meaning', 'idiom', 'phrasal', 'คำศัพท์'] },
  { cat: 'ทักษะภาษาอังกฤษ', sub: 'Reading', kw: ['reading', 'passage', 'comprehension', 'paraphras', 'main idea', 'inference'] },
  // Cat 2: ความรู้และลักษณะการเป็นข้าราชการที่ดี
  { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', sub: 'พ.ร.บ.ระเบียบบริหารราชการแผ่นดิน', kw: ['ระเบียบบริหารราชการแผ่นดิน', 'บริหารราชการแผ่นดิน', 'นิติบุคคล', 'จัดระเบียบราชการ', 'ผู้ว่าราชการ', 'นายอำเภอ'] },
  { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', sub: 'พ.ร.ฎ.ว่าด้วยหลักเกณฑ์และวิธีการการบริหารกิจการบ้านเมืองที่ดี', kw: ['บริหารกิจการบ้านเมืองที่ดี', 'บริหารบ้านเมืองที่ดี', 'ธรรมาภิบาล', 'สารบรรณ', 'ลดขั้นตอน', 'ต้นทุน', 'อำนวยความสะดวก'] },
  { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', sub: 'พ.ร.บ.วิธีปฏิบัติราชการทางปกครอง', kw: ['วิธีปฏิบัติราชการทางปกครอง', 'คำสั่งทางปกครอง', 'คู่กรณี', 'เพิกถอน', 'ศาลปกครอง'] },
  { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', sub: 'พ.ร.บ.มาตรฐานทางจริยธรรม', kw: ['มาตรฐานทางจริยธรรม', 'จริยธรรม', 'ก.ม.จ.', 'จิตสาธารณะ', 'ค่านิยม', 'เสียสละ', 'คุณธรรม', 'ผลประโยชน์ทับซ้อน', 'ระเบียบข้าราชการพลเรือน', 'วินัยข้าราชการ'] },
  { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', sub: 'พ.ร.บ.ความรับผิดละเมิดของเจ้าหน้าที่', kw: ['ละเมิด', 'ไล่เบี้ย', 'ประมาทเลินเล่อ', 'ค่าสินไหมทดแทน'] },
  { cat: 'ความรู้และลักษณะการเป็นข้าราชการที่ดี', sub: 'ป.อาญา พ.ศ. 2499 ในส่วนของความผิดต่อตำแหน่งหน้าที่ราชการ', kw: ['อาญา', 'สินบน', 'ปฏิบัติหน้าที่โดยมิชอบ', 'ปลอมเอกสาร', 'เปิดเผยความลับ', 'ยักยอก', '157', '149', '161', '164'] },
  // Cat 3: มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน
  { cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', sub: 'การเปลี่ยนแปลงบริบทของโลก สังคม และเศรษฐกิจพอเพียง', kw: ['บริบทโลก', 'บริบทของโลก', 'พอเพียง', 'ศตวรรษที่ 21', 'เศรษฐกิจพอเพียง', 'สังคมโลก'] },
  { cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', sub: 'จิตวิทยาพัฒนาการ จิตวิทยาการศึกษา และจิตวิทยาให้คำปรึกษา', kw: ['จิตวิทยา', 'พัฒนาการ', 'เพียเจต์', 'บลูม', 'สกินเนอร์', 'แนะแนว', 'คำปรึกษา'] },
  { cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', sub: 'หลักสูตร ศาสตร์การสอน และเทคโนโลยีดิจิทัล', kw: ['หลักสูตร', 'ศาสตร์การสอน', 'ดิจิทัล', 'แผนการจัดการเรียนรู้', 'สื่อการสอน', 'active learning', 'stem'] },
  { cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', sub: 'การวัดและประเมินผล และการวิจัยในชั้นเรียน', kw: ['วัดประเมินผล', 'วัดและประเมินผล', 'วิจัยในชั้นเรียน', 'วิจัย', 'แบบทดสอบ', 'ค่าความยาก', 'อำนาจจำแนก', 'ioc', 'รูบริค'] },
  { cat: 'มาตรฐานความรู้ทั่วไปในการจัดการเรียนการสอน', sub: 'งานประกันคุณภาพการศึกษา', kw: ['ประกันคุณภาพ', 'สมศ.', 'ประเมินภายนอก', 'ประเมินภายใน', 'sar'] },
  // Cat 4: มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)
  // สังคมศึกษา
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'สังคมศึกษา', sub: 'สังคมศึกษา : หลักสูตรและการจัดการเรียนรู้สังคมศึกษา', kw: ['จัดการเรียนรู้สังคม', 'การสอนสังคม', 'สาระสังคม', 'ตัวชี้วัดสังคม', 'มาตรฐาน ส ', 'มฐ. ส', 'แบบเรียนสังคม', 'สื่อการสอนสังคม', 'โครงงานสังคม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'สังคมศึกษา', sub: 'สังคมศึกษา : ศาสนา ศีลธรรม จริยธรรม', kw: ['พระพุทธ', 'อริยสัจ', 'ศีล', 'ธรรมะ', 'นิพพาน', 'พุทธประวัติ', 'คริสต์', 'อิสลาม', 'ฮินดู', 'ซิกข์', 'ศาสนา', 'ศาสนพิธี', 'สังคายนา', 'ไตรสิกขา', 'มรรค', 'ขันธ์'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'สังคมศึกษา', sub: 'สังคมศึกษา : เศรษฐศาสตร์', kw: ['เศรษฐศาสตร์', 'อุปสงค์', 'อุปทาน', 'เงินเฟ้อ', 'เงินฝืด', 'gdp', 'gnp', 'ดุลการค้า', 'สหกรณ์', 'ธนาคาร', 'ภาษี', 'นโยบายการเงิน', 'นโยบายการคลัง', 'ค่าเสียโอกาส', 'ดัชนีราคา', 'ระบบเศรษฐกิจ', 'กลไกราคา'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'สังคมศึกษา', sub: 'สังคมศึกษา : ภูมิศาสตร์', kw: ['ภูมิศาสตร์', 'แผนที่', 'มาตราส่วน', 'ละติจูด', 'ลองจิจูด', 'ภูมิอากาศ', 'มรสุม', 'เปลือกโลก', 'แผ่นดินไหว', 'ภูมิประเทศ', 'แม่น้ำ', 'เทือกเขา', 'ทวีป', 'ทรัพยากรธรรมชาติ', 'สิ่งแวดล้อม', 'พิกัดภูมิศาสตร์', 'gis', 'gps'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'สังคมศึกษา', sub: 'สังคมศึกษา : ประวัติศาสตร์', kw: ['ประวัติศาสตร์', 'สุโขทัย', 'อยุธยา', 'ธนบุรี', 'รัตนโกสินทร์', 'ศักราช', 'พงศาวดาร', 'ศิลาจารึก', 'สมัยหิน', 'เมโสโปเตเมีย', 'อียิปต์โบราณ', 'กรีก', 'โรมัน', 'สงครามโลก', 'ปฏิวัติอุตสาหกรรม', 'สงครามเย็น', 'หลักฐานชั้นต้น'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'สังคมศึกษา', sub: 'สังคมศึกษา : หน้าที่พลเมือง วัฒนธรรม และการดำเนินชีวิตในสังคม', kw: ['หน้าที่พลเมือง', 'รัฐธรรมนูญ', 'ประชาธิปไตย', 'รัฐสภา', 'นิติบัญญัติ', 'ตุลาการ', 'กฎหมายแพ่ง', 'กฎหมายอาญา', 'นิติกรรม', 'มรดก', 'สิทธิมนุษยชน', 'วัฒนธรรม', 'บรรทัดฐาน', 'สถาบันทางสังคม', 'การเมืองการปกครอง', 'เลือกตั้ง'] },
  // ภาษาไทย
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาไทย', sub: 'ภาษาไทย : หลักสูตรและการจัดการเรียนรู้ภาษาไทย', kw: ['การสอนภาษาไทย', 'หลักสูตรภาษาไทย', 'สาระภาษาไทย', 'มฐ. ท', 'จัดการเรียนรู้ภาษาไทย'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาไทย', sub: 'ภาษาไทย : วรรณคดีและวรรณกรรม', kw: ['วรรณคดี', 'วรรณกรรม', 'ฉันทลักษณ์', 'โคลง', 'ฉันท์', 'กาพย์', 'กลอน', 'ร่าย', 'โวหารภาพพจน์', 'เสภา', 'นิราศ'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาไทย', sub: 'ภาษาไทย : การอ่าน การเขียน การฟัง การดู และการพูด', kw: ['เรียงความ', 'ย่อความ', 'จดหมายกิจธุระ', 'การฟัง', 'การพูด', 'การอ่านจับใจความ', 'อภิปราย'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาไทย', sub: 'ภาษาไทย : หลักการใช้ภาษาไทย', kw: ['คำไทยแท้', 'คำสมาส', 'คำสนธิ', 'คำประสม', 'บาลี', 'สันสกฤต', 'ไตรยางศ์', 'อักษรนำ', 'พยางค์', 'คำราชาศัพท์', 'ประโยคซ้อน', 'ชนิดของคำ'] },
  // คณิตศาสตร์
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'คณิตศาสตร์', sub: 'คณิตศาสตร์ : หลักสูตรและการจัดการเรียนรู้คณิตศาสตร์', kw: ['การสอนคณิต', 'หลักสูตรคณิต', 'มฐ. ค', 'สาระคณิตศาสตร์'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'คณิตศาสตร์', sub: 'คณิตศาสตร์ : แคลคูลัสเบื้องต้น', kw: ['แคลคูลัส', 'ลิมิต', 'อนุพันธ์', 'ดิฟ', 'อินทิกรัล', 'ปฏิยานุพันธ์'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'คณิตศาสตร์', sub: 'คณิตศาสตร์ : สถิติและความน่าจะเป็น', kw: ['สถิติ', 'ค่าเฉลี่ย', 'มัธยฐาน', 'ฐานนิยม', 'ส่วนเบี่ยงเบน', 'ความแปรปรวน', 'ความน่าจะเป็น', 'เรียงสับเปลี่ยน', 'จัดหมู่'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'คณิตศาสตร์', sub: 'คณิตศาสตร์ : การวัดและเรขาคณิต', kw: ['เรขาคณิต', 'ตรีโกณ', 'เวกเตอร์', 'เส้นขนาน', 'พื้นที่ผิว', 'ปริมาตร', 'วงกลม', 'พาราโบลา', 'ภาคตัดกรวย'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'คณิตศาสตร์', sub: 'คณิตศาสตร์ : จำนวนและพีชคณิต', kw: ['พีชคณิต', 'พหุนาม', 'จำนวนจริง', 'จำนวนเชิงซ้อน', 'เมทริกซ์', 'ลอการิทึม', 'เลขยกกำลัง', 'ฟังก์ชัน', 'อสมการ'] },
  // ภาษาอังกฤษ
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาอังกฤษ', sub: 'ภาษาอังกฤษ : การสอนภาษาอังกฤษ', kw: ['clt', 'tesol', 'elt', 'การสอนภาษาอังกฤษ', 'teaching english', 'cefr', 'tpR'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาอังกฤษ', sub: 'ภาษาอังกฤษ : ภาษาศาสตร์และสัทศาสตร์', kw: ['linguistics', 'phonetics', 'phonology', 'morphology', 'semantics', 'pragmatics', 'สัทศาสตร์', 'หน่วยเสียง'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาอังกฤษ', sub: 'ภาษาอังกฤษ : ภาษาและวัฒนธรรม', kw: ['วัฒนธรรม', 'cross-cultural', 'etiquette', 'western culture'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาอังกฤษ', sub: 'ภาษาอังกฤษ : การอ่านจับใจความ', kw: ['reading', 'passage', 'main idea', 'inference', 'skimming', 'scanning'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาอังกฤษ', sub: 'ภาษาอังกฤษ : คำศัพท์และสำนวน', kw: ['vocabulary', 'synonym', 'antonym', 'idiom', 'collocation'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ภาษาอังกฤษ', sub: 'ภาษาอังกฤษ : ไวยากรณ์และโครงสร้างประโยค', kw: ['grammar', 'tense', 'conditional', 'passive', 'relative clause', 'subjunctive'] },
  // วิทยาศาสตร์
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'วิทยาศาสตร์', sub: 'วิทยาศาสตร์ : หลักสูตรและการจัดการเรียนรู้วิทยาศาสตร์', kw: ['การสอนวิทย์', 'โครงงานวิทย์', 'ทักษะกระบวนการทางวิทยาศาสตร์', 'สสวท.', 'สะเต็ม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'วิทยาศาสตร์', sub: 'วิทยาศาสตร์ : วิทยาศาสตร์โลกและอวกาศ', kw: ['ธรณี', 'แผ่นดิน', 'หิน', 'แร่', 'บรรยากาศ', 'ดวงดาว', 'ระบบสุริยะ', 'ดาราศาสตร์', 'อวกาศ', 'ซากดึกดำบรรพ์'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'วิทยาศาสตร์', sub: 'วิทยาศาสตร์ : วิทยาศาสตร์กายภาพ (เคมีและฟิสิกส์)', kw: ['ฟิสิกส์', 'เคมี', 'โมล', 'กรด', 'เบส', 'ตารางธาตุ', 'พันธะเคมี', 'นิวตัน', 'แรง', 'พลังงาน', 'ไฟฟ้า', 'แม่เหล็ก', 'คลื่น', 'แสง', 'เสียง'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'วิทยาศาสตร์', sub: 'วิทยาศาสตร์ : วิทยาศาสตร์ชีวภาพ', kw: ['ชีววิทยา', 'เซลล์', 'พันธุศาสตร์', 'dna', 'สังเคราะห์ด้วยแสง', 'ระบบนิเวศ', 'ระบบย่อย', 'ระบบหมุนเวียน', 'พืช', 'สัตว์', 'จุลินทรีย์'] },
  // ประถมศึกษา
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : ภาษาไทยระดับประถมศึกษา', kw: ['ประถมศึกษา', 'ภาษาไทยระดับประถม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : คณิตศาสตร์ระดับประถมศึกษา', kw: ['คณิตศาสตร์ระดับประถม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : วิทยาศาสตร์และเทคโนโลยีระดับประถมศึกษา', kw: ['วิทยาศาสตร์และเทคโนโลยีระดับประถม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : สังคมศึกษา ศาสนา และวัฒนธรรมระดับประถมศึกษา', kw: ['สังคมศึกษา ศาสนา และวัฒนธรรมระดับประถม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : ภาษาอังกฤษระดับประถมศึกษา', kw: ['ภาษาอังกฤษระดับประถม'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : สุขศึกษาพลศึกษา ศิลปะ และการงานอาชีพระดับประถมศึกษา', kw: ['สุขศึกษา', 'พลศึกษา', 'ศิลปะ', 'การงานอาชีพ'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ประถมศึกษา', sub: 'ประถมศึกษา : หลักสูตรและการจัดการเรียนรู้ระดับประถมศึกษา', kw: ['จัดการเรียนรู้ระดับประถม', 'หลักสูตรระดับประถม'] },
  // ปฐมวัย
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ปฐมวัย', sub: 'ปฐมวัย : พัฒนาการและจิตวิทยาเด็กปฐมวัย', kw: ['พัฒนาการเด็กปฐมวัย', 'กล้ามเนื้อมัดเล็ก', 'มัดใหญ่', 'เด็กปฐมวัย'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ปฐมวัย', sub: 'ปฐมวัย : หลักสูตรการศึกษาปฐมวัย พ.ศ. 2560', kw: ['หลักสูตรการศึกษาปฐมวัย', '2560', 'สาระที่ควรเรียนรู้'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ปฐมวัย', sub: 'ปฐมวัย : การจัดประสบการณ์และกิจกรรม 6 หลัก', kw: ['กิจกรรม 6 หลัก', 'เสรี', 'สร้างสรรค์', 'เคลื่อนไหวและจังหวะ', 'กลางแจ้ง', 'เกมการศึกษา'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ปฐมวัย', sub: 'ปฐมวัย : การประเมินพัฒนาการ สื่อ และการจัดสภาพแวดล้อม', kw: ['ประเมินพัฒนาการ', 'ศูนย์การเรียนรู้ปฐมวัย', 'อนุบาล'] },
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'ปฐมวัย', sub: 'ปฐมวัย : สุขภาพ โภชนาการ และการเชื่อมต่อผู้ปกครอง', kw: ['โภชนาการเด็ก', 'วัคซีน', 'ผู้ปกครองปฐมวัย'] },
  // อื่นๆ
  { cat: 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)', major: 'อื่นๆ', sub: 'อื่นๆ : วิชาเอกอื่นๆ', kw: ['คอมพิวเตอร์', 'พลศึกษา', 'ดนตรี', 'นาฏศิลป์', 'อุตสาหกรรม', 'เกษตร', 'อื่นๆ'] },
  // Cat 5: ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา
  { cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', sub: 'กฎหมายที่เกี่ยวข้องกับการการศึกษาและบุคลากร', kw: ['กฎหมายการศึกษา', 'พ.ร.บ.การศึกษา', 'สภาครู', 'คุรุสภา', 'กระทรวงศึกษาธิการ', 'ข้าราชการครู', 'คุ้มครองเด็ก', 'ใบอนุญาตประกอบวิชาชีพ'] },
  { cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', sub: 'แนวทางการปฏิรูปการศึกษา', kw: ['ปฏิรูปการศึกษา', 'ปฏิรูปการเรียนรู้'] },
  { cat: 'ความรอบรู้กฎหมายที่เกี่ยวข้องกับการปฏิบัติงาน และแนวทางการปฏิรูปการศึกษา', sub: 'ยุทธศาสตร์ชาติ แผนการศึกษาแห่งชาติ นโยบายและจุดเน้นกระทรวงศึกษาธิการ', kw: ['ยุทธศาสตร์ชาติ', 'แผนการศึกษาแห่งชาติ', 'นโยบาย', 'จุดเน้น', 'ศธ.'] }
];

function normalizeQuestionCategoryAndSub(rawCat, rawSub, qText = '', majorHint = '') {
  const validCat = SUB_CATEGORIES_MAP[rawCat] ? rawCat : CONFIG.DEFAULT_CATEGORY;
  const trimmedSub = String(rawSub || '').trim();
  const isMajorCat = validCat === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)';

  let effectiveMajor = '';
  if (isMajorCat) {
    if (majorHint && MAJOR_SUB_CATEGORIES_MAP[majorHint]) effectiveMajor = majorHint;
    else effectiveMajor = extractMajorFromSubCategory(trimmedSub);
  }

  const allowedSubs = (isMajorCat && effectiveMajor && MAJOR_SUB_CATEGORIES_MAP[effectiveMajor])
    ? MAJOR_SUB_CATEGORIES_MAP[effectiveMajor]
    : (SUB_CATEGORIES_MAP[validCat] || []);

  if (trimmedSub && allowedSubs.includes(trimmedSub)) {
    return { category: validCat, subCategory: trimmedSub };
  }

  // Fuzzy normalize ignoring spaces/dots/major-prefix inside allowedSubs
  const compactSub = trimmedSub.replace(/[\s.]/g, '').toLowerCase();
  if (compactSub) {
    const nearMatch = allowedSubs.find((s) => {
      const fullCompact = s.replace(/[\s.]/g, '').toLowerCase();
      const strandCompact = (s.includes(' : ') ? s.split(' : ')[1] : s).replace(/[\s.]/g, '').toLowerCase();
      return fullCompact === compactSub || strandCompact === compactSub;
    });
    if (nearMatch) return { category: validCat, subCategory: nearMatch };
  }

  // Match keyword rules restricted to validCat (+ effectiveMajor if known)
  const haySub = trimmedSub.toLowerCase();
  const hayText = String(qText || '').toLowerCase();
  const catRules = SUB_CATEGORY_ALIAS_KEYWORDS.filter(
    (r) => r.cat === validCat && (!effectiveMajor || !r.major || r.major === effectiveMajor)
  );

  for (const r of catRules) {
    if (r.kw.some((k) => haySub.includes(k))) {
      return { category: validCat, subCategory: r.sub };
    }
  }
  for (const r of catRules) {
    if (r.kw.some((k) => hayText.includes(k))) {
      return { category: validCat, subCategory: r.sub };
    }
  }

  // Safe canonical fallback inside validCat
  const fallbackSub = isMajorCat
    ? (effectiveMajor && MAJOR_SUB_CATEGORIES_MAP[effectiveMajor]
      ? MAJOR_SUB_CATEGORIES_MAP[effectiveMajor][0]
      : 'อื่นๆ : วิชาเอกอื่นๆ')
    : (allowedSubs[0] || '');
  return { category: validCat, subCategory: fallbackSub };
}

function reconcileExtractedQuestions(rawQuestions, aiAnswersArr, batchId, isAutoAI, selectedCategory, selectedMajor = '', disableAutoCat = false) {
  const catCounts = {};

  const questionsToInsert = rawQuestions.map((q, idx) => {
    let rawCat = '';
    const rawSub = String(q.sub_cat || '').trim();

    if (disableAutoCat) {
      const manualCat = String(selectedCategory || '').trim();
      rawCat = (manualCat && manualCat !== 'AUTO_AI' && manualCat !== 'OTHER') ? manualCat : 'ข้อสอบติวเตอร์';
    } else if (isAutoAI) {
      const catIndex = parseInt(q.cat, 10);
      if (Number.isInteger(catIndex) && catIndex >= 0 && catIndex < MAIN_CATEGORIES_LIST.length) {
        rawCat = MAIN_CATEGORIES_LIST[catIndex];
      } else {
        rawCat = CONFIG.DEFAULT_CATEGORY;
      }
    } else {
      rawCat = selectedCategory || CONFIG.DEFAULT_CATEGORY;
    }

    let qCat = rawCat;
    let qSubCat = rawSub || 'ทั่วไป';
    if (disableAutoCat) {
      qCat = rawCat;
      qSubCat = '';
    } else if (!isCustomSubjectCategory(selectedCategory)) {
      const norm = normalizeQuestionCategoryAndSub(rawCat, rawSub, q.t || '', selectedMajor);
      qCat = norm.category;
      qSubCat = norm.subCategory;
    } else {
      qCat = String(selectedCategory).trim();
      qSubCat = String(rawSub || '').trim() || 'ทั่วไป';
    }

    catCounts[qCat] = (catCounts[qCat] || 0) + 1;

    const rawFileAns = q.ans ? String(q.ans).trim() : '';
    const hasFileAns = Boolean(rawFileAns);
    const normalizedFileAns = hasFileAns ? normalizeAnswerText(rawFileAns) : '';
    const normalizedAiAns = aiAnswersArr[idx] ? normalizeAnswerText(aiAnswersArr[idx]) : '';

    const validChoices = ['ก', 'ข', 'ค', 'ง'];
    if (q.e) validChoices.push('จ');
    if (q.f) validChoices.push('ฉ');
    if (q.g) validChoices.push('ช');
    if (q.h) validChoices.push('ซ');

    let finalAns = 'ก';
    let sourceType = 'เฉลยไฟล์';

    if (hasFileAns) {
      finalAns = normalizedFileAns || 'ก';
      if (!validChoices.includes(finalAns) && finalAns !== 'FREE') {
        sourceType = `[INVALID] เฉลยไม่ตรงช้อยส์ (${finalAns})`;
      } else {
        sourceType = 'เฉลยไฟล์';
      }
    } else {
      finalAns = normalizedAiAns || 'ก';
      sourceType = 'ไม่มีเฉลยในเอกสาร (AI ช่วยตอบ)';
    }

    const qNoVal = q.no ? parseInt(q.no, 10) : idx + 1;
    const choiceAText = String(q.a || '').trim();
    let finalQuestionText = String(q.t || '').trim();
    if (finalQuestionText && choiceAText) {
      const stripChoicePfx = (s) => String(s || '').trim()
        .replace(/^(?:ข้อ\s*)?(?:\d+\s*[\.\)]\s*)?(?:[a-fA-Fก-ฉ1-6]\s*[\.\)]\s*|\([a-fA-Fก-ฉ1-6]\)\s*)/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      const parts = finalQuestionText.split(/\n\s*---+\s*\n/);
      const hasPassage = parts.length > 1;
      const stem = (hasPassage ? parts.slice(1).join('\n') : finalQuestionText).trim();
      const normStem = stripChoicePfx(stem);
      const normA = stripChoicePfx(choiceAText);
      if (normStem && normA && normStem === normA) {
        const stemNum = (stem.match(/^(?:ข้อ\s*)?(\d+)\s*[\.\)]/) || [])[1] || qNoVal;
        const cleanStem = hasPassage
          ? `เลือกคำตอบที่เหมาะสมที่สุดเพื่อเติมลงในช่องว่าง (ข้อ ${stemNum})`
          : `เลือกคำตอบที่ถูกต้องที่สุด (ข้อ ${stemNum})`;
        finalQuestionText = hasPassage ? `${parts[0].trim()}\n---\n${cleanStem}` : cleanStem;
      }
    }

    return {
      id: `${batchId}-Q${idx + 1}`,
      batch_id: batchId,
      question_no: qNoVal,
      category: qCat,
      sub_category: qSubCat,
      question_text: finalQuestionText,
      choice_a: choiceAText,
      choice_b: String(q.b || '').trim(),
      choice_c: String(q.c || '').trim(),
      choice_d: String(q.d || '').trim(),
      choice_e: String(q.e || '').trim(),
      choice_f: String(q.f || '').trim(),
      choice_g: String(q.g || '').trim(),
      choice_h: String(q.h || '').trim(),
      answer: finalAns,
      source_type: sourceType,
      explanation: '',
      is_free_question: finalAns === 'FREE'
    };
  });

  let determinedCategory = selectedCategory;
  if (isAutoAI) {
    const totalQ = questionsToInsert.length || 1;
    let topCat = CONFIG.DEFAULT_CATEGORY;
    let topCount = 0;
    for (const [c, count] of Object.entries(catCounts)) {
      if (count > topCount) {
        topCount = count;
        topCat = c;
      }
    }

    if (topCount / totalQ >= 0.75) {
      determinedCategory = topCat;
    } else {
      determinedCategory = 'ข้อสอบรวมหลายหมวด';
    }
  }

  return { questionsToInsert, determinedCategory };
}

function trackGuestBatchId(batchId) {
  try {
    const guestBatches = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.GUEST_BATCH_IDS) || '[]');
    if (Array.isArray(guestBatches) && !guestBatches.includes(batchId)) {
      guestBatches.push(batchId);
      localStorage.setItem(CONFIG.STORAGE_KEYS.GUEST_BATCH_IDS, JSON.stringify(guestBatches));
    }
  } catch {
    // Ignore storage error
  }
}

function isQuestionVisual(q) {
  if (!q) return false;
  const visualRx = /ดูข้อมูลจากภาพ|ดูภาพ|จากภาพ|จากรูป|รูปต่อไปนี้|แผนภูมิ|นาฬิกา|กราฟ|figure|diagram|chart|graph|clock/i;
  return q.needs_img === true || visualRx.test(String(q.t || ''));
}

function hasVisualQuestionSignals(rawQuestions) {
  if (!Array.isArray(rawQuestions)) return false;
  return rawQuestions.some((q) => isQuestionVisual(q));
}

const HAS_LEGACY_IMG_TAG = (t) => /\[(?:\u{1F5BC}\uFE0F?|IMG_NEEDED:)/u.test(String(t || ''));

function flagVisualQuestionsForManualCrop(rawQuestions) {
  if (!Array.isArray(rawQuestions)) return;
  rawQuestions.forEach((q) => {
    if (isQuestionVisual(q) && !String(q.t || '').includes('[IMG:') && !HAS_LEGACY_IMG_TAG(q.t)) {
      q.t = `[IMG_NEEDED: ข้อนี้มีรูปภาพประกอบ — กด "ครอปจากไฟล์" ในหน้า Review]\n${q.t || ''}`;
    }
  });
}

const UploadQueueService = {
  async enqueueUploadJob(filesArray, customBatchName, selectedCategory, userProfile, selectedMajor = '', selectedVisibility = '', selectedRoomIds = []) {
    try {
      if (!Array.isArray(filesArray) || filesArray.length === 0) {
        throw new Error('ไม่พบไฟล์ที่เลือกสำหรับสกัดข้อสอบ');
      }

      const activeProfile = getActiveProfile(userProfile);
      const isGuest = !activeProfile || activeProfile.isGuest || !activeProfile.uuid;
      const userId = !isGuest ? activeProfile.uuid : currentSupabaseUser?.id || null;

      // Enforce Member-Only AI Extraction (Prevents Anonymous Token Abuse)
      if (isGuest) {
        if (typeof Swal !== 'undefined') {
          Swal.fire({
            icon: 'info',
            title: 'เข้าสู่ระบบด้วย Google เพื่อเริ่มสกัดข้อสอบ',
            html: `ฟีเจอร์แปลงข้อสอบด้วย AI อัตโนมัติ สงวนสิทธิ์สำหรับสมาชิก<br><br><b>เข้าสู่ระบบด้วย Google ฟรี 100% ภายใน 1 คลิก</b><br>เพื่อรับโควต้าอัปโหลดทันที <b>2 ไฟล์ (100 ข้อ)</b> โดยไม่มีค่าใช้จ่าย`,
            confirmButtonText: 'เข้าสู่ระบบด้วย Google (ฟรีทันที)',
            showCancelButton: true,
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#4f46e5',
            cancelButtonColor: '#94a3b8',
            customClass: { popup: 'rounded-3xl' }
          }).then((result) => {
            if (result.isConfirmed) safeCallGlobal('signInWithGoogle');
          });
        }
        return notifyFailure(this, new Error('ฟีเจอร์แปลงข้อสอบด้วย AI สงวนสิทธิ์สำหรับสมาชิก'));
      }

      const batchId = `BATCH-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const isPdf = filesArray.some((f) => f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
      const isMd = filesArray.some((f) => /\.md$/i.test(f.name || ''));
      const isTxt = filesArray.some((f) => /\.txt$/i.test(f.name || '') || (f.mimeType || '').startsWith('text/'));
      const fileTypeLabel = isPdf ? 'PDF' : isMd ? 'MD' : isTxt ? 'TXT' : 'ภาพ';
      const finalBatchName =
        (customBatchName || '').trim() ||
        (filesArray[0].name || 'ชุดข้อสอบใหม่').replace(/\.[^/.]+$/, '');
      const cleanMajor =
        selectedCategory === 'มาตรฐานความรู้ในเนื้อหาวิชาที่สอน (วิชาเอก)' && selectedMajor && MAJOR_SUB_CATEGORIES_MAP[selectedMajor]
          ? selectedMajor
          : '';
      const displayCategory = !selectedCategory || selectedCategory === 'AUTO_AI'
        ? 'AI จัดหมวดหมู่อัตโนมัติ'
        : (cleanMajor ? `${selectedCategory} (${cleanMajor})` : selectedCategory);

      const queueJob = {
        batchId,
        shortBatchId: batchId.slice(-4),
        batchName: finalBatchName,
        category: displayCategory,
        createdAt: new Date().toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        }),
        status: 'PENDING',
        errorMessage: 'อยู่ในคิวรอประมวลผล...',
        fileType: fileTypeLabel,
        totalQuestions: 0,
        uploader: {
          name: activeProfile?.name || 'ผู้ใช้',
          avatar: activeProfile?.avatar || ''
        }
      };

      const isPrivileged = Boolean(activeProfile && (activeProfile.role === 'admin' || activeProfile.role === 'assistant_admin'));
      const canTutorUpload = isPrivileged || Boolean(
        activeProfile && (
          typeof isTutorAccountRole === 'function'
            ? isTutorAccountRole(activeProfile)
            : (activeProfile.role === 'tutor' || Number(activeProfile?.subscription?.tutorMaxStudents || 0) > 0)
        )
      );
      let resolvedVisibility = selectedVisibility && ['public', 'private', 'tutor_code'].includes(selectedVisibility)
        ? selectedVisibility
        : (isPrivileged ? 'public' : 'private');
      if (resolvedVisibility === 'public' && !isPrivileged) resolvedVisibility = 'private';
      if (resolvedVisibility === 'tutor_code' && !canTutorUpload) resolvedVisibility = 'private';
      const normalizedRoomIds = resolvedVisibility === 'tutor_code' && Array.isArray(selectedRoomIds)
        ? selectedRoomIds.filter(Boolean)
        : [];

      activeQueueJobs.unshift(queueJob);
      pendingExtractionTasks.push({
        queueJob,
        batchId,
        filesArray,
        finalBatchName,
        selectedCategory,
        selectedMajor: cleanMajor,
        selectedVisibility: resolvedVisibility,
        selectedRoomIds: normalizedRoomIds,
        fileTypeLabel,
        isGuest,
        userId
      });
      safeCallGlobal('loadQueueStatus', false);

      // Acknowledge immediately so upload form resets without blocking UI
      notifySuccess(this, { success: true, batchId });

      // Start sequential queue worker (processes 1 order at a time)
      UploadQueueService._kickQueueWorker();

      return { success: true, batchId };
    } catch (err) {
      console.error('enqueueUploadJob error:', err);
      safeCallGlobal('showToast', 'error', err?.message || String(err));
      return notifyFailure(this, err);
    }
  },

  async _kickQueueWorker() {
    if (isProcessingUploadQueue) return;
    const nextTask = pendingExtractionTasks.shift();
    if (!nextTask) return;

    isProcessingUploadQueue = true;
    nextTask.queueJob.status = 'PROCESSING';
    nextTask.queueJob.errorMessage = 'Step 1/3: AI กำลังอ่านไฟล์และสกัดโจทย์...';
    safeCallGlobal('loadQueueStatus', false);

    try {
      await UploadQueueService._processExtractionTask(nextTask);
    } finally {
      isProcessingUploadQueue = false;
      UploadQueueService._kickQueueWorker();
    }
  },

  async _processExtractionTask({
    queueJob,
    batchId,
    filesArray,
    finalBatchName,
    selectedCategory,
    selectedMajor,
    selectedVisibility,
    selectedRoomIds,
    fileTypeLabel,
    isGuest,
    userId
  }) {
    const refreshQueueUi = () => safeCallGlobal('loadQueueStatus', false);

    try {
      // Cache source files for Review viewer
      const sourceFilesList = filesArray.map((f, fIdx) => {
        const fid = `${batchId}-FILE-${fIdx + 1}`;
        const mime = f.mimeType || (f.name?.endsWith('.txt') ? 'text/plain' : 'application/pdf');
        const fileObj = {
          id: fid,
          name: f.name || 'document',
          mimeType: mime,
          dataUri: `data:${mime};base64,${f.base64}`
        };
        localFilesCache[fid] = fileObj;
        return fileObj;
      });

      // Build multi-modal content payload
      const disableAutoCat = selectedVisibility === 'tutor_code';
      const customSubjectHint = (!disableAutoCat && isCustomSubjectCategory(selectedCategory)) ? String(selectedCategory).trim() : '';
      const contentParts = [{ type: 'text', text: buildExtractionPrompt(selectedMajor, customSubjectHint, disableAutoCat) }];
      for (const f of filesArray) {
        if (f.mimeType === 'application/pdf' || f.mimeType?.startsWith('image/')) {
          contentParts.push({
            type: 'image_url',
            image_url: { url: `data:${f.mimeType};base64,${f.base64}` }
          });
        } else {
          const textDecoded = decodeBase64ToUtf8(f.base64);
          contentParts.push({
            type: 'text',
            text: `\n\n--- [เนื้อหาไฟล์ข้อสอบต้นฉบับ: ${f.name || 'document.txt'}] ---\n${textDecoded}\n--- [สิ้นสุดเนื้อหาไฟล์] ---\n`
          });
        }
      }

      // Step 1: Extract Questions (TXT/MD/PDF -> Claude Haiku 5.5, Image-only -> Gemini 3.8 Flash)
      queueJob.errorMessage = 'Step 1/3: AI กำลังอ่านไฟล์และสกัดโจทย์...';
      refreshQueueUi();

      const hasDocOrPdf = filesArray.some((f) => f.mimeType === 'application/pdf' || !f.mimeType?.startsWith('image/'));
      const extractionModel = hasDocOrPdf ? CONFIG.MODEL_EXTRACTION_DOC : CONFIG.MODEL_EXTRACTION_IMAGE;

      const resJson1 = await callOpenRouterApi(
        {
          model: extractionModel,
          messages: [{ role: 'user', content: contentParts }],
          temperature: 0.0,
          response_format: { type: 'json_object' }
        },
        'QuizSilo Extraction'
      );
      const parsed1 = safeParseJsonString(resJson1?.choices?.[0]?.message?.content);
      let rawQuestions = Array.isArray(parsed1?.q) ? parsed1.q : [];
      if (rawQuestions.length === 0) {
        throw new Error('ไม่พบข้อสอบที่สมบูรณ์จากไฟล์ที่ส่ง');
      }

      // Flag visual/image questions for manual drag-to-crop in Review & Edit (and use Vision Pro for Solver)
      const hasMediaFiles = filesArray.some((f) => f.mimeType === 'application/pdf' || f.mimeType?.startsWith('image/'));
      const isVisualExam = hasMediaFiles && hasVisualQuestionSignals(rawQuestions);
      flagVisualQuestionsForManualCrop(rawQuestions);

      // Step 2: Solver Double-Check (uses Vision Pro + media if visual questions exist)
      queueJob.errorMessage = isVisualExam
        ? `Step 2/3: สกัดได้ ${rawQuestions.length} ข้อ (โหมดภาพ) กำลังตรวจเฉลยด้วยโมเดลใหญ่...`
        : `Step 2/3: สกัดได้ ${rawQuestions.length} ข้อ AI กำลังตรวจเฉลยสำรอง...`;
      refreshQueueUi();

      let aiAnswersArr = [];
      try {
        const solverMessages = isVisualExam
          ? [
              {
                role: 'user',
                content: [
                  ...contentParts.slice(1),
                  { type: 'text', text: buildSolverPrompt(rawQuestions) }
                ]
              }
            ]
          : [{ role: 'user', content: buildSolverPrompt(rawQuestions) }];

        const resJson2 = await callOpenRouterApi(
          {
            model: isVisualExam ? CONFIG.MODEL_VISION_PRO : CONFIG.MODEL_SOLVER,
            messages: solverMessages,
            temperature: 0.1,
            response_format: { type: 'json_object' }
          },
          'QuizSilo Solver'
        );
        const parsed2 = safeParseJsonString(resJson2?.choices?.[0]?.message?.content);
        if (Array.isArray(parsed2?.answers)) {
          aiAnswersArr = parsed2.answers;
        }
      } catch (solveErr) {
        console.warn('Step 2 Solver warning:', solveErr);
      }

      // Step 3: Reconcile & Persist to Supabase
      queueJob.errorMessage = 'Step 3/3: กำลังตรวจสอบความสอดคล้องและบันทึกลง Supabase...';
      refreshQueueUi();

      const isAutoAI = !disableAutoCat && (!selectedCategory || selectedCategory === 'AUTO_AI');
      const { questionsToInsert, determinedCategory } = reconcileExtractedQuestions(
        rawQuestions,
        aiAnswersArr,
        batchId,
        isAutoAI,
        selectedCategory,
        selectedMajor,
        disableAutoCat
      );

      const batchPayload = {
        id: batchId,
        user_id: userId,
        batch_name: finalBatchName,
        batch_category: determinedCategory,
        total_questions: questionsToInsert.length,
        file_type: fileTypeLabel,
        source_files: sourceFilesList,
        is_verified: false,
        visibility: selectedVisibility || 'private',
        room_ids: Array.isArray(selectedRoomIds) ? selectedRoomIds : []
      };

      const latestProfile = getActiveProfile();
      let savedViaApi = false;

      try {
        const saveRes = await fetchJsonApi('/api/batches?op=save', {
          method: 'POST',
          body: { batch: batchPayload, questions: questionsToInsert, userProfile: latestProfile }
        });
        savedViaApi = Boolean(saveRes?.success);
      } catch (apiErr) {
        console.warn('/api/batches?op=save failed, attempting direct insert fallback:', apiErr);
      }

      if (!savedViaApi) {
        const client = requireSupabaseClient();
        const { error: batchErr } = await client.from('batches').insert(batchPayload);
        if (batchErr) throw batchErr;

        try {
          await chunkInsert('questions', questionsToInsert);
        } catch (qErr) {
          console.warn('chunkInsert questions error, fallback without category columns:', qErr);
          const stripped = questionsToInsert.map(({ category, sub_category, ...rest }) => rest);
          await chunkInsert('questions', stripped);
        }

        try {
          await client.from('scan_ledger').insert({
            user_id: userId,
            batch_id: batchId,
            questions_scanned: questionsToInsert.length,
            status: 'SUCCESS'
          });
        } catch {
          // Non-critical ledger log
        }
      }

      // Finalize Job State
      queueJob.status = 'COMPLETED';
      queueJob.totalQuestions = questionsToInsert.length;
      queueJob.errorMessage = `สกัดสำเร็จ ${questionsToInsert.length} ข้อ (ไปตรวจทานที่หน้าแดชบอร์ด)`;

      safeCallGlobal('recordUserUploadUsage', filesArray.length, questionsToInsert.length, latestProfile);
      if (isGuest) trackGuestBatchId(batchId);

      AdminAuditService.logActivity({
        action: 'UPLOAD_BATCH',
        user_id: userId,
        user_name: latestProfile?.name || (isGuest ? 'ผู้เยี่ยมชม (Guest)' : 'ผู้ใช้'),
        user_avatar: latestProfile?.avatar || '',
        user_role: latestProfile?.role || (isGuest ? 'guest' : 'member'),
        batch_id: batchId,
        batch_name: finalBatchName,
        batch_category: determinedCategory,
        question_count: questionsToInsert.length,
        details: isGuest ? 'สกัดข้อสอบผ่าน AI (โหมดผู้เยี่ยมชม)' : 'สกัดข้อสอบสำเร็จผ่าน AI'
      }).catch((le) => console.warn('logActivity error:', le));

      refreshQueueUi();
      safeCallGlobal('loadBatches', true);
    } catch (taskErr) {
      console.error('AI Queue Task Error:', taskErr);
      const errText = typeof taskErr === 'string' ? taskErr
        : (typeof taskErr?.message === 'string' ? taskErr.message
        : (typeof taskErr?.message?.message === 'string' ? taskErr.message.message
        : (typeof taskErr?.error === 'string' ? taskErr.error
        : (typeof taskErr?.error?.message === 'string' ? taskErr.error.message
        : (() => { try { return JSON.stringify(taskErr); } catch (_) { return ''; } })())))) || 'การสกัดข้อสอบล้มเหลว';
      queueJob.status = 'ERROR';
      queueJob.errorMessage = errText;
      refreshQueueUi();
      safeCallGlobal('showToast', 'error', `สกัดข้อสอบไม่สำเร็จ: ${errText}`);
    }
  },

  async getJobQueueStatus() {
    try {
      let remoteItems = [];
      const activeProf = getActiveProfile();
      const currentUid = resolveUserId(activeProf);

      if (sbClient && currentUid) {
        const { data: batches } = await sbClient
          .from('batches')
          .select('id, batch_name, batch_category, file_type, created_at, total_questions, user_id, profiles(display_name, nickname, avatar)')
          .eq('user_id', currentUid)
          .order('created_at', { ascending: false })
          .limit(10);

        remoteItems = (batches || []).map((b) => {
          const prof = b.profiles;
          return {
            batchId: b.id,
            shortBatchId: b.id.slice(-4),
            batchName: b.batch_name,
            category: b.batch_category,
            createdAt: formatThaiDateTimeShort(b.created_at),
            status: 'COMPLETED',
            errorMessage: `สกัดแล้ว ${b.total_questions || 0} ข้อ`,
            fileType: b.file_type || 'เอกสาร',
            totalQuestions: b.total_questions || 0,
            uploader: {
              avatar: prof?.avatar || '',
              name: prof?.nickname || prof?.display_name || 'ผู้ใช้'
            }
          };
        });
      }

      const activeIds = new Set(activeQueueJobs.map((j) => j.batchId));
      const combinedItems = [...activeQueueJobs, ...remoteItems.filter((r) => !activeIds.has(r.batchId))];

      const res = {
        pending: combinedItems.filter((i) => i.status === 'PENDING').length,
        processing: combinedItems.filter((i) => i.status === 'PROCESSING').length,
        items: combinedItems.slice(0, 15)
      };

      return notifySuccess(this, res);
    } catch {
      return notifySuccess(this, { pending: 0, processing: 0, items: activeQueueJobs });
    }
  },

  getQueueStatus() {
    return UploadQueueService.getJobQueueStatus.call(this);
  }
};

// ==============================================================================
// 7. ADMIN & AUDIT LOG SERVICE
// ==============================================================================
const AdminAuditService = {
  async getAdminConsoleStats() {
    try {
      // 1. Prefer Serverless API (bypasses RLS via Service Role Key)
      try {
        const apiRes = await fetchJsonApi('/api/admin?op=stats');
        if (apiRes?.success) return notifySuccess(this, apiRes);
      } catch (apiErr) {
        console.warn('/api/admin?op=stats failed, falling back to direct client query:', apiErr);
      }

      const client = requireSupabaseClient();
      const [
        { data: profiles, error: pErr },
        { data: attempts, error: aErr },
        { data: batches, error: bErr }
      ] = await Promise.all([
        client.from('profiles').select('id,email,nickname,display_name,avatar,role,target_exams,occupation,age_group,referral_source,last_seen_at,created_at').order('created_at', { ascending: false }),
        client.from('exam_attempts').select('id,user_id,batch_id,score,total_questions,percent,created_at'),
        client.from('batches').select('id,user_id,total_questions,created_at')
      ]);

      if (pErr) throw pErr;
      if (aErr) throw aErr;
      if (bErr) throw bErr;

      const now = Date.now();
      let activeNowCount = 0;
      const targetExamsMap = Object.create(null);
      const referralMap = Object.create(null);
      const userStatsMap = Object.create(null);

      (profiles || []).forEach((p) => {
        const lastSeen = p.last_seen_at ? new Date(p.last_seen_at).getTime() : 0;
        const isOnline = now - lastSeen < CONFIG.ONLINE_THRESHOLD_MS;
        if (isOnline) activeNowCount++;

        const parsedTargetGoal = p.target_exams ? parseTargetExamAndMajor(p.target_exams, p.major_subject || '') : { examGoal: '', major: '' };
        if (parsedTargetGoal.examGoal) {
          const key = parsedTargetGoal.examGoal.trim();
          targetExamsMap[key] = (targetExamsMap[key] || 0) + 1;
        }
        if (p.referral_source) {
          const key = p.referral_source.trim();
          referralMap[key] = (referralMap[key] || 0) + 1;
        }

        userStatsMap[p.id] = {
          id: p.id,
          name: p.nickname || p.display_name || p.email.split('@')[0],
          email: p.email,
          avatar: p.avatar,
          role: p.role,
          targetExams: parsedTargetGoal.examGoal || 'ยังไม่ระบุ',
          preferredMajor: parsedTargetGoal.major || '',
          occupation: p.occupation || 'ยังไม่ระบุ',
          ageGroup: p.age_group || 'ยังไม่ระบุ',
          referralSource: p.referral_source || 'ยังไม่ระบุ',
          createdAt: new Date(p.created_at).toLocaleDateString('th-TH'),
          lastSeenStr: isOnline
            ? 'ออนไลน์'
            : p.last_seen_at
              ? new Date(p.last_seen_at).toLocaleDateString('th-TH')
              : '-',
          isOnline,
          attemptsCount: 0,
          questionsCount: 0,
          totalScore: 0,
          uploadBatches: 0,
          uploadQuestions: 0,
          categoriesDone: {}
        };
      });

      let totalQuestionsAllUsers = 0;
      let totalScoreAllUsers = 0;

      (attempts || []).forEach((a) => {
        totalQuestionsAllUsers += a.total_questions || 0;
        totalScoreAllUsers += a.score || 0;
        const stats = userStatsMap[a.user_id];
        if (stats) {
          stats.attemptsCount++;
          stats.questionsCount += a.total_questions || 0;
          stats.totalScore += a.score || 0;
        }
      });

      (batches || []).forEach((b) => {
        const stats = b.user_id ? userStatsMap[b.user_id] : null;
        if (stats) {
          stats.uploadBatches++;
          stats.uploadQuestions += b.total_questions || 0;
        }
      });

      const users = Object.values(userStatsMap).map((u) => ({
        ...u,
        accuracy: u.questionsCount > 0 ? `${((u.totalScore / u.questionsCount) * 100).toFixed(1)}%` : '-'
      }));

      const avgAccuracy =
        totalQuestionsAllUsers > 0
          ? `${((totalScoreAllUsers / totalQuestionsAllUsers) * 100).toFixed(1)}%`
          : '0%';

      return notifySuccess(this, {
        success: true,
        kpis: {
          totalUsers: (profiles || []).length,
          activeUsers: activeNowCount,
          totalAttempts: (attempts || []).length,
          totalQuestionsDone: totalQuestionsAllUsers,
          avgAccuracy
        },
        insights: {
          targetExams: Object.entries(targetExamsMap).map(([label, count]) => ({ label, count })),
          referrals: Object.entries(referralMap).map(([label, count]) => ({ label, count }))
        },
        users
      });
    } catch (err) {
      console.error('getAdminConsoleStats error:', err);
      return notifyFailure(this, err);
    }
  },

  async resetBatchStats(batchId, adminProfile) {
    try {
      try {
        const data = await fetchJsonApi('/api/admin?op=reset_stats', {
          method: 'POST',
          body: { batchId, adminProfile }
        });
        if (data) return notifySuccess(this, data);
      } catch (apiErr) {
        console.warn('/api/admin?op=reset_stats error, falling back to direct delete:', apiErr);
      }

      if (sbClient) {
        await sbClient.from('exam_attempts').delete().eq('batch_id', batchId);
      }

      return notifySuccess(this, { success: true, message: 'ล้างสถิติเรียบร้อยแล้ว' });
    } catch (err) {
      console.error('resetBatchStats error:', err);
      return notifyFailure(this, err);
    }
  },

  async setUserRole(targetUserId, newRole) {
    try {
      try {
        const data = await fetchJsonApi('/api/admin?op=set_role', {
          method: 'POST',
          body: { targetUserId, newRole }
        });
        if (data) return notifySuccess(this, data);
      } catch (apiErr) {
        console.warn('/api/admin?op=set_role error, falling back to direct update:', apiErr);
      }

      if (sbClient) {
        await sbClient.from('profiles').update({ role: newRole }).eq('id', targetUserId);
      }

      return notifySuccess(this, { success: true, role: newRole });
    } catch (err) {
      console.error('setUserRole error:', err);
      return notifyFailure(this, err);
    }
  },

  async setUserQuota(targetUserId, action, files, questions, adminProfile) {
    try {
      const activeAdmin = getActiveProfile(adminProfile);
      const data = await fetchJsonApi('/api/admin?op=set_role', {
        method: 'POST',
        body: { targetUserId, action, files, questions, adminProfile: activeAdmin }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to update quota');
    } catch (err) {
      console.error('setUserQuota error:', err);
      return notifyFailure(this, err);
    }
  },

  async getActivityLogs() {
    try {
      try {
        const data = await fetchJsonApi('/api/admin?op=activity_logs');
        if (data) return notifySuccess(this, data);
      } catch (apiErr) {
        console.warn('/api/admin?op=activity_logs error:', apiErr);
      }

      return notifySuccess(this, { success: true, logs: [] });
    } catch (err) {
      console.error('getActivityLogs error:', err);
      return notifyFailure(this, err);
    }
  },

  async logActivity(payload) {
    try {
      await fetchJsonApi('/api/admin?op=activity_logs', {
        method: 'POST',
        body: payload
      });
    } catch {
      // Non-critical audit logging
    }
  },

  async reportQuestionIssue(batchId, questionIndex, questionId, questionText, issueType, userNote, userProfile) {
    try {
      const activeUser = getActiveProfile(userProfile);
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'report_question',
          batchId,
          questionIndex,
          questionId,
          questionText,
          issueType,
          userNote,
          reporterProfile: activeUser
        }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to submit issue report');
    } catch (err) {
      console.error('reportQuestionIssue error:', err);
      return notifyFailure(this, err);
    }
  },

  async getFlaggedQuestions() {
    try {
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: { flag: 'get_flags' }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to fetch flagged questions');
    } catch (err) {
      console.error('getFlaggedQuestions error:', err);
      return notifyFailure(this, err);
    }
  },

  async resolveFlaggedQuestion(flagLedgerId, resolutionNote, adminProfile) {
    try {
      const activeAdmin = getActiveProfile(adminProfile);
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'resolve_flag',
          flagLedgerId,
          resolutionNote,
          adminProfile: activeAdmin
        }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to resolve flag');
    } catch (err) {
      console.error('resolveFlaggedQuestion error:', err);
      return notifyFailure(this, err);
    }
  },

  async unhideBatch(batchId, adminProfile) {
    try {
      const activeAdmin = getActiveProfile(adminProfile);
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'unhide_batch',
          batchId,
          adminProfile: activeAdmin
        }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to unhide batch');
    } catch (err) {
      console.error('unhideBatch error:', err);
      return notifyFailure(this, err);
    }
  },

  async getBatchFlags(batchId) {
    try {
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'get_batch_flags',
          batchId
        }
      });
      if (data?.success) return notifySuccess(this, data);
      return notifySuccess(this, { success: true, flags: [], pendingFlags: [] });
    } catch (err) {
      console.warn('getBatchFlags error:', err);
      return notifySuccess(this, { success: true, flags: [], pendingFlags: [] });
    }
  },

  async getGlobalAnnouncement() {
    try {
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: { flag: 'get_announcement' }
      });
      if (data?.success) return notifySuccess(this, data);
      return notifySuccess(this, { success: true, announcement: null });
    } catch (err) {
      console.warn('getGlobalAnnouncement error:', err);
      return notifySuccess(this, { success: true, announcement: null });
    }
  },

  async getCloudExamDrafts(userId) {
    try {
      if (!userId || String(userId).startsWith('guest_')) {
        return notifySuccess(this, { success: true, drafts: [] });
      }
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: { flag: 'get_exam_drafts', userId }
      });
      return notifySuccess(this, data?.success ? data : { success: true, drafts: [] });
    } catch (err) {
      console.warn('getCloudExamDrafts error:', err);
      return notifySuccess(this, { success: true, drafts: [] });
    }
  },

  async saveCloudExamDraft(userId, batchId, draftData) {
    try {
      if (!userId || String(userId).startsWith('guest_') || !batchId || !draftData) {
        return notifySuccess(this, { success: false });
      }
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: { flag: 'save_exam_draft', userId, batchId, draftData }
      });
      return notifySuccess(this, data || { success: true });
    } catch (err) {
      console.warn('saveCloudExamDraft error:', err);
      return notifySuccess(this, { success: false });
    }
  },

  async clearCloudExamDraft(userId, batchId) {
    try {
      if (!userId || String(userId).startsWith('guest_') || !batchId) {
        return notifySuccess(this, { success: true });
      }
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: { flag: 'clear_exam_draft', userId, batchId }
      });
      return notifySuccess(this, data || { success: true });
    } catch (err) {
      console.warn('clearCloudExamDraft error:', err);
      return notifySuccess(this, { success: true });
    }
  },

  async saveGlobalAnnouncement(announcementData, adminProfile) {
    try {
      const activeAdmin = getActiveProfile(adminProfile);
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'set_announcement',
          announcementData,
          adminProfile: activeAdmin
        }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to save announcement');
    } catch (err) {
      console.error('saveGlobalAnnouncement error:', err);
      return notifyFailure(this, err);
    }
  },

  async getFooterConfig() {
    try {
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: { flag: 'get_footer_config' }
      });
      if (data?.success) return notifySuccess(this, data);
      return notifySuccess(this, { success: true, footerConfig: null });
    } catch (err) {
      console.warn('getFooterConfig error:', err);
      return notifySuccess(this, { success: true, footerConfig: null });
    }
  },

  async saveFooterConfig(footerData, adminProfile) {
    try {
      const activeAdmin = getActiveProfile(adminProfile);
      const data = await fetchJsonApi('/api/batch-flag', {
        method: 'POST',
        body: {
          flag: 'set_footer_config',
          footerData,
          adminProfile: activeAdmin
        }
      });
      if (data?.success) return notifySuccess(this, data);
      throw new Error(data?.error || 'Failed to save footer config');
    } catch (err) {
      console.error('saveFooterConfig error:', err);
      return notifyFailure(this, err);
    }
  }
};

// ==============================================================================
// 8. UNIFIED ADAPTER IMPLEMENTATION & GOOGLE.SCRIPT.RUN PROXY WRAPPER
// ==============================================================================
const adapterImpl = {
  // Batches & Questions
  getExamBatches: BatchesQuestionsService.getExamBatches,
  getQuestionsByBatch: BatchesQuestionsService.getQuestionsByBatch,
  getQuestionsByIds: BatchesQuestionsService.getQuestionsByIds,
  deleteExamBatch: BatchesQuestionsService.deleteExamBatch,
  deleteMyBatch: BatchesQuestionsService.deleteMyBatch,
  saveVirtualBatchToLibrary: BatchesQuestionsService.saveVirtualBatchToLibrary,
  getFileBase64ForReview: BatchesQuestionsService.getFileBase64ForReview,
  getFilePreview: BatchesQuestionsService.getFilePreview,
  saveReviewedQuestions: BatchesQuestionsService.saveReviewedQuestions,
  deleteSingleQuestion: BatchesQuestionsService.deleteSingleQuestion,
  deleteMultipleQuestions: BatchesQuestionsService.deleteMultipleQuestions,
  saveQuickEditedQuestions: BatchesQuestionsService.saveQuickEditedQuestions,
  predictSubCategoryWithAi: BatchesQuestionsService.predictSubCategoryWithAi,
  bulkSetBatchFolder: BatchesQuestionsService.bulkSetBatchFolder,
  bulkVerifyBatches: BatchesQuestionsService.bulkVerifyBatches,
  bulkDeleteBatches: BatchesQuestionsService.bulkDeleteBatches,
  bulkDeleteUserAttempts: BatchesQuestionsService.bulkDeleteUserAttempts,
  toggleBatchFlag: BatchesQuestionsService.toggleBatchFlag,
  submitBatchRating: BatchesQuestionsService.submitBatchRating,
  getPrivateAndTutorBatches: BatchesQuestionsService.getPrivateAndTutorBatches,
  redeemTutorBatchCode: BatchesQuestionsService.redeemTutorBatchCode,
  updateBatchVisibility: BatchesQuestionsService.updateBatchVisibility,
  saveTutorHomeConfig: BatchesQuestionsService.saveTutorHomeConfig,
  setPrivateBatchFolder: BatchesQuestionsService.setPrivateBatchFolder,
  getBatchAnalytics: BatchesQuestionsService.getBatchAnalytics,
  createTutorRoom: BatchesQuestionsService.createTutorRoom,
  updateTutorRoom: BatchesQuestionsService.updateTutorRoom,
  joinRoomByCode: BatchesQuestionsService.joinRoomByCode,
  approveRoomMembers: BatchesQuestionsService.approveRoomMembers,
  updateBatchRooms: BatchesQuestionsService.updateBatchRooms,
  getStudentFolderStats: BatchesQuestionsService.getStudentFolderStats,
  getTutorRoomAnalytics: BatchesQuestionsService.getTutorRoomAnalytics,
  getTutorPanelMembers: BatchesQuestionsService.getTutorPanelMembers,
  setTutorMemberRooms: BatchesQuestionsService.setTutorMemberRooms,
  removeTutorMember: BatchesQuestionsService.removeTutorMember,
  resetTutorBatchStats: BatchesQuestionsService.resetTutorBatchStats,
  resetTutorStudentStats: BatchesQuestionsService.resetTutorStudentStats,
  resetMyClassroomStats: BatchesQuestionsService.resetMyClassroomStats,

  // Exam, Custom Quiz & Stats
  recordExamAttempt: ExamStatsService.recordExamAttempt,
  getExamAttemptDetail: ExamStatsService.getExamAttemptDetail,
  saveExamAttempt: ExamStatsService.saveExamAttempt,
  deleteUserExamAttempt: ExamStatsService.deleteUserExamAttempt,
  getUserDashboardStats: ExamStatsService.getUserDashboardStats,
  getUserDashboardData: ExamStatsService.getUserDashboardData,
  generateExplanation: ExamStatsService.generateExplanation,
  getAvailableVerifiedCategories: ExamStatsService.getAvailableVerifiedCategories,
  getCustomQuizCategories: ExamStatsService.getCustomQuizCategories,
  getUserMasteryAnalytics: ExamStatsService.getUserMasteryAnalytics,
  generateAdvancedRandomExam: ExamStatsService.generateAdvancedRandomExam,

  // AI Upload Queue
  enqueueUploadJob: UploadQueueService.enqueueUploadJob,
  _processExtractionTask: UploadQueueService._processExtractionTask,
  getJobQueueStatus: UploadQueueService.getJobQueueStatus,
  getQueueStatus: UploadQueueService.getQueueStatus,

  // Admin & Audit
  getAdminConsoleStats: AdminAuditService.getAdminConsoleStats,
  resetBatchStats: AdminAuditService.resetBatchStats,
  setUserRole: AdminAuditService.setUserRole,
  setUserQuota: AdminAuditService.setUserQuota,
  getActivityLogs: AdminAuditService.getActivityLogs,
  logActivity: AdminAuditService.logActivity,
  reportQuestionIssue: AdminAuditService.reportQuestionIssue,
  getFlaggedQuestions: AdminAuditService.getFlaggedQuestions,
  resolveFlaggedQuestion: AdminAuditService.resolveFlaggedQuestion,
  unhideBatch: AdminAuditService.unhideBatch,
  getBatchFlags: AdminAuditService.getBatchFlags,
  getGlobalAnnouncement: AdminAuditService.getGlobalAnnouncement,
  saveGlobalAnnouncement: AdminAuditService.saveGlobalAnnouncement,
  getCloudExamDrafts: AdminAuditService.getCloudExamDrafts,
  saveCloudExamDraft: AdminAuditService.saveCloudExamDraft,
  clearCloudExamDraft: AdminAuditService.clearCloudExamDraft,
  getFooterConfig: AdminAuditService.getFooterConfig,
  saveFooterConfig: AdminAuditService.saveFooterConfig
};

function createGoogleScriptRunner() {
  let successFn = null;
  let failureFn = null;

  const proxy = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'withSuccessHandler') {
          return function (fn) {
            successFn = fn;
            return proxy;
          };
        }
        if (prop === 'withFailureHandler') {
          return function (fn) {
            failureFn = fn;
            return proxy;
          };
        }

        return async function (...args) {
          const ctx = Object.assign({}, adapterImpl, {
            _successHandler: successFn,
            _failureHandler: failureFn
          });

          if (typeof adapterImpl[prop] === 'function') {
            try {
              return await adapterImpl[prop].apply(ctx, args);
            } catch (err) {
              console.error(`Adapter method error [${String(prop)}]:`, err);
              if (typeof failureFn === 'function') failureFn(err);
            }
          } else {
            console.warn('Unhandled method on adapter:', prop, args);
            if (typeof successFn === 'function') successFn({ success: true });
          }
        };
      }
    }
  );

  return proxy;
}

if (typeof window !== 'undefined') {
  window.google = window.google || {};
  window.google.script = window.google.script || {};
  Object.defineProperty(window.google.script, 'run', {
    configurable: true,
    get() {
      return createGoogleScriptRunner();
    }
  });
}
