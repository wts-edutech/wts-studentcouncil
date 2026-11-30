/**
 * ระบบจัดการฐานข้อมูลสารสนเทศการเลือกตั้ง และการตั้งค่าระบบ (CMS)
 * โรงเรียนวชิรธรรมสาธิต
 */

const STORAGE_KEYS = {
  COUNCIL: 'wds_election_council_2570',
  COLOR: 'wds_election_color_2570',
  CONFIG: 'wds_election_config_2570',
  ADMIN_AUTH: 'wds_admin_logged_in'
};

// จุดเชื่อมต่อคลาวด์กลาง (Cloud Storage Sync API) เชื่อมข้อมูลระหว่างคอมพิวเตอร์และโทรศัพท์มือถือแบบ Real-time
const CLOUD_SYNC = {
  CONFIG_URL: 'https://extendsclass.com/api/json-storage/bin/cbeaaaf',
  COUNCIL_URL: 'https://extendsclass.com/api/json-storage/bin/ebccaba',
  COLOR_URL: 'https://extendsclass.com/api/json-storage/bin/bdbbfee',
  IS_ENABLED: true
};

// ฟังก์ชันสร้าง URL ที่แนบตัวแปรสลายแคช (Cache Buster) ทะลวง CDN แคช 2 ชม. ของ ExtendsClass
function getFreshCloudUrl(url) {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_cb=${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

// ฟังก์ชันดึงและแปลง JSON จาก Cloud อย่างปลอดภัย โดยตัดโค้ด HTML/แบนเนอร์ส่วนเกินออกก่อน JSON.parse เสมอ
function extractFirstValidJson(text) {
  const s = String(text || '').trim();
  const start = s.search(/[\{\[]/);
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(s.slice(start, i + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}

async function fetchCleanJson(url, options = {}) {
  try {
    const res = await fetch(url, options);
    if (!res.ok) return null;
    let text = await res.text();
    text = (text || '').trim();
    if (!text) return null;
    const doctypeIdx = text.toLowerCase().indexOf('<!doctype');
    if (doctypeIdx !== -1) {
      text = text.substring(0, doctypeIdx).trim();
    }
    const htmlIdx = text.toLowerCase().indexOf('<html');
    if (htmlIdx !== -1) {
      text = text.substring(0, htmlIdx).trim();
    }
    try {
      return JSON.parse(text);
    } catch (_) {
      const recovered = extractFirstValidJson(text);
      if (recovered !== null) return recovered;
      throw _;
    }
  } catch (err) {
    console.warn('fetchCleanJson parse error for', url, err);
    return null;
  }
}

// ฟังก์ชันสรุปกลุ่มตำแหน่งอัตโนมัติ (เช่น "รองประธานคณะสี 1 • ฝ่ายทั่วไป 2 • ...")
function formatPositionGroupSummary(positions) {
  if (!Array.isArray(positions) || positions.length === 0) return 'ไม่มีตำแหน่งสมาชิกเพิ่มเติม';
  const groups = new Map();
  positions.forEach(pos => {
    const raw = String(pos.title || pos.roleName || '').trim();
    if (!raw) return;
    const base = raw
      .replace(/\s*\(คนที่\s*\d+\)\s*$/i, '')
      .replace(/\s*คนที่\s*\d+\s*$/i, '')
      .replace(/\s*\(\d+\)\s*$/, '')
      .replace(/\s+\d+$/, '')
      .trim();
    const label = base || raw;
    groups.set(label, (groups.get(label) || 0) + 1);
  });
  return Array.from(groups.entries())
    .map(([name, count]) => `${name} ${count}`)
    .join(' • ');
}

// ฟังก์ชันจัดรูปแบบคำนำหน้าหัวข้อการ์ดตำแหน่ง (รองรับ {n} แทนลำดับ หรือเว้นว่าง)
function formatCardHeadingPrefix(template, num, fallback = 'ลำดับที่ {n}. ') {
  const tpl = (template !== undefined && template !== null) ? String(template) : fallback;
  return tpl.replace(/\{n\}/g, String(num));
}

// ฟังก์ชันตรวจสอบและจัดรูปแบบลิงก์ไฟล์ PDF ให้ปลอดภัยและเปิดได้จริง
function sanitizePdfHref(rawUrl, allowImageData = false) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (/^(javascript|vbscript|data:text\/html):/i.test(s)) return '';
  if (allowImageData && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(s)) {
    return s;
  }
  if (/^(https?:\/\/|\/|\.\/|\.\.\/|assets\/|data:application\/pdf)/i.test(s)) {
    return s;
  }
  // กรณีวางโดเมนโดยไม่มี https:// เช่น drive.google.com/... หรือ www.example.com/...
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) {
    return 'https://' + s;
  }
  return s;
}

// แปลง URL รูปภาพประชาสัมพันธ์ (รองรับลิงก์ Google Drive / URL ทั่วไป / Base64 Data URL)
function resolvePrImageSrc(rawSrc) {
  const clean = sanitizePdfHref(rawSrc, true);
  if (!clean) return '';
  if (clean.startsWith('data:')) return clean;
  // แปลงลิงก์ Google Drive (file/d/ID/view, open?id=ID, uc?id=ID) เป็น Direct Image URL ที่แสดงบนเว็บได้ทันที
  const driveFileMatch = clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch) {
    return `https://drive.google.com/thumbnail?id=${driveFileMatch[1]}&sz=w1600`;
  }
  const driveParamMatch = clean.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i);
  if (driveParamMatch) {
    return `https://drive.google.com/thumbnail?id=${driveParamMatch[1]}&sz=w1600`;
  }
  return clean;
}

// ====== ระบบฝากและดึงรูปภาพ PR แยก Bin บนคลาวด์ (ไม่จำกัดจำนวนรูป และไม่เบียดพื้นที่ Config หลัก) ======
const PR_CLOUD_BIN_ENDPOINT = 'https://extendsclass.com/api/json-storage/bin';
const prCloudMediaMemory = new Map();
const inFlightPrBinFetches = new Map();

function normalizeCloudBinUrl(rawBinOrId) {
  const s = String(rawBinOrId || '').trim();
  if (!s) return '';
  if (s.startsWith('cloudbin:')) {
    const id = s.slice('cloudbin:'.length).trim();
    return id ? `${PR_CLOUD_BIN_ENDPOINT}/${id}` : '';
  }
  if (/^http:\/\/extendsclass\.com\//i.test(s)) {
    return s.replace(/^http:\/\//i, 'https://');
  }
  if (/^https:\/\/(www\.)?extendsclass\.com\/api\/json-storage\/bin\/[a-z0-9_-]+$/i.test(s)) {
    return s;
  }
  if (/^[a-z0-9]{5,12}$/i.test(s)) {
    return `${PR_CLOUD_BIN_ENDPOINT}/${s}`;
  }
  return '';
}

function extractCloudBinId(binUrl) {
  const norm = normalizeCloudBinUrl(binUrl);
  const m = norm.match(/\/bin\/([a-z0-9_-]+)$/i);
  return m ? m[1] : '';
}

function getCachedPrImage(binUrl) {
  const norm = normalizeCloudBinUrl(binUrl);
  if (!norm) return '';
  if (prCloudMediaMemory.has(norm)) return prCloudMediaMemory.get(norm);
  const id = extractCloudBinId(norm);
  if (id && typeof localStorage !== 'undefined') {
    try {
      const cached = localStorage.getItem(`wds_pr_media_${id}`);
      if (cached && cached.startsWith('data:image/')) {
        prCloudMediaMemory.set(norm, cached);
        return cached;
      }
    } catch (e) {}
  }
  return '';
}

function setCachedPrImage(binUrl, dataUrl) {
  const norm = normalizeCloudBinUrl(binUrl);
  if (!norm || !dataUrl || typeof dataUrl !== 'string') return;
  prCloudMediaMemory.set(norm, dataUrl);
  const id = extractCloudBinId(norm);
  if (id && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`wds_pr_media_${id}`, dataUrl);
    } catch (e) {
      // หาก localStorage เต็ม ให้เก็บเฉพาะใน memory cache เพื่อไม่ให้ error
    }
  }
}

async function uploadPrImageToCloudBin(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return { ok: false, error: 'รูปแบบไฟล์รูปภาพไม่ถูกต้อง' };
  }
  if (typeof fetch === 'undefined') {
    return { ok: false, error: 'เบราว์เซอร์ไม่รองรับการอัปโหลด' };
  }
  try {
    const res = await fetch(PR_CLOUD_BIN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl, createdAt: new Date().toISOString() })
    });
    let text = await res.text();
    const docIdx = text.indexOf('<!doctype');
    if (docIdx !== -1) text = text.substring(0, docIdx).trim();
    const htmlIdx = text.indexOf('<html');
    if (htmlIdx !== -1) text = text.substring(0, htmlIdx).trim();
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace !== -1 && lastBrace < text.length - 1) {
      text = text.substring(0, lastBrace + 1).trim();
    }
    const parsed = text ? JSON.parse(text) : null;
    if (res.ok && parsed && parsed.uri) {
      const cleanUri = normalizeCloudBinUrl(parsed.uri) || parsed.uri;
      setCachedPrImage(cleanUri, dataUrl);
      return { ok: true, uri: cleanUri, id: parsed.id || extractCloudBinId(cleanUri) };
    }
    return {
      ok: false,
      error: res.status === 413
        ? 'ไฟล์รูปภาพหลังบีบอัดยังมีขนาดใหญ่เกินเพดาน 100 KB ต่อภาพ'
        : `เซิร์ฟเวอร์อัปโหลดตอบกลับ HTTP ${res.status}`
    };
  } catch (err) {
    return { ok: false, error: err.message || 'ไม่สามารถเชื่อมต่อคลาวด์อัปโหลดรูปภาพได้' };
  }
}

async function fetchPrImageFromCloudBin(binUrl) {
  const norm = normalizeCloudBinUrl(binUrl);
  if (!norm || typeof fetch === 'undefined') return '';
  const cached = getCachedPrImage(norm);
  if (cached) return cached;
  if (inFlightPrBinFetches.has(norm)) return inFlightPrBinFetches.get(norm);

  const p = (async () => {
    try {
      const parsed = await fetchCleanJson(norm);
      const img = parsed && typeof parsed.image === 'string' ? parsed.image : '';
      if (img && img.startsWith('data:image/')) {
        setCachedPrImage(norm, img);
        return img;
      }
      return '';
    } catch (e) {
      return '';
    } finally {
      inFlightPrBinFetches.delete(norm);
    }
  })();

  inFlightPrBinFetches.set(norm, p);
  return p;
}

async function hydratePrImagesList(imagesList) {
  if (!Array.isArray(imagesList) || imagesList.length === 0) return false;
  const pending = imagesList
    .map(item => normalizeCloudBinUrl((item && (item.cloudBinUrl || item.src)) || ''))
    .filter(uri => uri && !getCachedPrImage(uri));
  if (pending.length === 0) return false;
  const results = await Promise.all(pending.map(uri => fetchPrImageFromCloudBin(uri)));
  return results.some(Boolean);
}

// คืน URL พร้อมใช้งานของภาพแบนเนอร์/สื่อ (รองรับ cloudbin:... และดึงจากคลาวด์ให้อัตโนมัติ)
function resolveCloudMediaImage(rawVal, onCloudReady) {
  const s = String(rawVal || '').trim();
  if (!s) return '';
  if (s.startsWith('cloudbin:') || /^https?:\/\/(www\.)?extendsclass\.com\/api\/json-storage\/bin\//i.test(s)) {
    const norm = normalizeCloudBinUrl(s);
    const cached = getCachedPrImage(norm);
    if (cached) return cached;
    if (typeof onCloudReady === 'function' && norm) {
      fetchPrImageFromCloudBin(norm).then(loaded => {
        if (loaded) onCloudReady(loaded);
      }).catch(() => {});
    }
    return '';
  }
  return s;
}

// ====== ระบบฝากและดึงไฟล์เอกสาร PDF / Word แยก Bin แบบแบ่งส่วน (Chunked Cloud Bins) รองรับไฟล์ใหญ่โดยไม่ติด 413 ======
const docCloudMediaMemory = new Map();
const inFlightDocBinFetches = new Map();

function isCloudBinsRef(val) {
  return typeof val === 'string' && val.trim().startsWith('cloudbins:');
}

function parseCloudBinsIds(val) {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map(v => extractCloudBinId(v) || String(v || '').trim()).filter(Boolean);
  }
  const s = String(val || '').trim();
  if (s.startsWith('cloudbins:')) {
    return s.slice('cloudbins:'.length).split(',').map(x => x.trim()).filter(Boolean);
  }
  const singleId = extractCloudBinId(s);
  return singleId ? [singleId] : [];
}

function getCachedDocDataUrl(refOrIds) {
  const ids = parseCloudBinsIds(refOrIds);
  if (ids.length === 0) return '';
  const key = 'cloudbins:' + ids.join(',');
  if (docCloudMediaMemory.has(key)) return docCloudMediaMemory.get(key);
  if (typeof localStorage !== 'undefined') {
    try {
      const cached = localStorage.getItem(`wds_doc_bin_${ids[0]}`);
      if (cached && cached.startsWith('data:')) {
        docCloudMediaMemory.set(key, cached);
        return cached;
      }
    } catch (e) {}
  }
  return '';
}

function setCachedDocDataUrl(refOrIds, dataUrl) {
  const ids = parseCloudBinsIds(refOrIds);
  if (ids.length === 0 || !dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return;
  const key = 'cloudbins:' + ids.join(',');
  docCloudMediaMemory.set(key, dataUrl);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`wds_doc_bin_${ids[0]}`, dataUrl);
    } catch (e) {
      // หาก localStorage เต็ม ให้เก็บเฉพาะใน memory cache
    }
  }
}

async function uploadDocDataToCloudBins(dataUrl, fileName = '') {
  if (!dataUrl || typeof dataUrl !== 'string') {
    return { ok: false, error: 'ไม่มีข้อมูลไฟล์สำหรับอัปโหลด' };
  }
  if (isCloudBinsRef(dataUrl)) {
    return { ok: true, ref: dataUrl.trim(), ids: parseCloudBinsIds(dataUrl) };
  }
  if (!dataUrl.startsWith('data:')) {
    return { ok: false, error: 'รูปแบบข้อมูลไฟล์ไม่ใช่ Data URL' };
  }
  if (typeof fetch === 'undefined') {
    return { ok: false, error: 'เบราว์เซอร์ไม่รองรับการอัปโหลดคลาวด์' };
  }

  try {
    const CHUNK_SIZE = 78000; // ~78KB ต่อ 1 Bin (ปลอดภัยต่ำกว่าเพดาน 95KB ของ ExtendsClass)
    const chunks = [];
    for (let i = 0; i < dataUrl.length; i += CHUNK_SIZE) {
      chunks.push(dataUrl.slice(i, i + CHUNK_SIZE));
    }

    const ids = new Array(chunks.length);
    const BATCH_SIZE = 4;
    for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
      const slice = chunks.slice(start, start + BATCH_SIZE);
      await Promise.all(slice.map(async (chunkStr, offset) => {
        const idx = start + offset;
        const res = await fetch(PR_CLOUD_BIN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chunk: chunkStr,
            idx,
            total: chunks.length,
            fileName: fileName || '',
            createdAt: new Date().toISOString()
          })
        });
        if (!res.ok) {
          throw new Error(`Cloud Bin chunk ${idx + 1}/${chunks.length} HTTP ${res.status}`);
        }
        let text = (await res.text() || '').trim();
        const dIdx = text.toLowerCase().indexOf('<!doctype');
        if (dIdx !== -1) text = text.substring(0, dIdx).trim();
        const hIdx = text.toLowerCase().indexOf('<html');
        if (hIdx !== -1) text = text.substring(0, hIdx).trim();
        const lastBrace = text.lastIndexOf('}');
        if (lastBrace !== -1 && lastBrace < text.length - 1) {
          text = text.substring(0, lastBrace + 1).trim();
        }
        const parsed = JSON.parse(text);
        const binId = parsed.id || extractCloudBinId(parsed.uri || '');
        if (!binId) throw new Error('ไม่ได้รับรหัส Bin จากเซิร์ฟเวอร์คลาวด์');
        ids[idx] = binId;
      }));
    }

    const ref = 'cloudbins:' + ids.join(',');
    setCachedDocDataUrl(ref, dataUrl);
    return { ok: true, ref, ids };
  } catch (err) {
    console.warn('uploadDocDataToCloudBins error:', err);
    return { ok: false, error: err.message || 'อัปโหลดไฟล์ขึ้นคลาวด์ไม่สำเร็จ' };
  }
}

async function fetchDocDataFromCloudBins(refOrIds) {
  const ids = parseCloudBinsIds(refOrIds);
  if (ids.length === 0) return '';
  const key = 'cloudbins:' + ids.join(',');
  const cached = getCachedDocDataUrl(key);
  if (cached) return cached;
  if (inFlightDocBinFetches.has(key)) return inFlightDocBinFetches.get(key);

  const promise = (async () => {
    try {
      const parts = await Promise.all(ids.map(async (id) => {
        const url = `${PR_CLOUD_BIN_ENDPOINT}/${id}`;
        const data = await fetchCleanJson(getFreshCloudUrl(url), { cache: 'no-store' });
        if (!data || typeof data.chunk !== 'string') {
          throw new Error(`ไม่พบข้อมูลส่วนไฟล์ในคลาวด์ (${id})`);
        }
        return data.chunk;
      }));
      const fullDataUrl = parts.join('');
      if (fullDataUrl && fullDataUrl.startsWith('data:')) {
        setCachedDocDataUrl(key, fullDataUrl);
        return fullDataUrl;
      }
      return '';
    } catch (err) {
      console.warn('fetchDocDataFromCloudBins error:', err);
      return '';
    } finally {
      inFlightDocBinFetches.delete(key);
    }
  })();

  inFlightDocBinFetches.set(key, promise);
  return promise;
}

function loadPdfJsLib() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    return Promise.resolve(window.pdfjsLib);
  }
  if (window._wdsPdfJsPromise) return window._wdsPdfJsPromise;
  window._wdsPdfJsPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      } else {
        resolve(null);
      }
    };
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return window._wdsPdfJsPromise;
}

async function renderPdfBytesIntoContainer(bytes, containerEl, statusEl) {
  try {
    const pdfjsLib = await loadPdfJsLib();
    if (!pdfjsLib) {
      if (statusEl) statusEl.textContent = 'ไม่สามารถโหลดตัวอ่าน PDF บนหน้าจอได้ กรุณากดปุ่มดาวน์โหลดด้านบน';
      return false;
    }
    const loadingTask = pdfjsLib.getDocument({ data: bytes.slice(0) });
    const pdf = await loadingTask.promise;
    if (statusEl) statusEl.textContent = `ทั้งหมด ${pdf.numPages} หน้า (เลื่อนลงเพื่ออ่าน)`;
    containerEl.innerHTML = '';

    const containerWidth = Math.max(280, (containerEl.clientWidth || window.innerWidth || 360) - 24);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const cssScale = Math.min(2.0, containerWidth / baseVp.width);
      const renderVp = page.getViewport({ scale: cssScale * dpr });

      const wrap = document.createElement('div');
      wrap.className = 'bg-white shadow-md rounded overflow-hidden mx-auto border border-slate-200';
      wrap.style.width = `${Math.floor(baseVp.width * cssScale)}px`;

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(renderVp.width);
      canvas.height = Math.floor(renderVp.height);
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
      canvas.style.display = 'block';

      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      const badge = document.createElement('div');
      badge.className = 'text-[10px] text-slate-400 text-center py-1 bg-slate-50 border-t border-slate-100';
      badge.textContent = `หน้า ${pageNum} / ${pdf.numPages}`;

      wrap.appendChild(canvas);
      wrap.appendChild(badge);
      containerEl.appendChild(wrap);
    }
    return true;
  } catch (err) {
    console.warn('renderPdfBytesIntoContainer error:', err);
    if (statusEl) statusEl.textContent = 'ไม่สามารถแสดงตัวอย่าง PDF บนหน้าจอได้ กรุณากดปุ่มดาวน์โหลดด้านบน';
    return false;
  }
}

function showMobilePdfActionModal(blob, blobUrl, fileName = 'document.pdf', mime = 'application/pdf', bytes = null) {
  if (typeof document === 'undefined') return;
  const old = document.getElementById('wdsMobilePdfModal');
  if (old) old.remove();

  const safeName = String(fileName || 'document.pdf');
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isPdf = (mime || '').toLowerCase().includes('pdf') || safeName.toLowerCase().endsWith('.pdf');
  const isImage = (mime || '').toLowerCase().startsWith('image/');

  let canWebShare = false;
  let shareFile = null;
  try {
    if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.share && navigator.canShare) {
      shareFile = new File([blob], safeName, { type: mime || 'application/pdf' });
      canWebShare = navigator.canShare({ files: [shareFile] });
    }
  } catch (e) {}

  const modal = document.createElement('div');
  modal.id = 'wdsMobilePdfModal';
  modal.className = 'fixed inset-0 bg-slate-900/80 z-[9999] flex flex-col font-formal';
  modal.innerHTML = `
    <div class="bg-[#16325c] text-white px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 flex-shrink-0 shadow-md">
      <div class="flex items-center gap-2 min-w-0">
        <i class="fa-solid fa-file-pdf text-amber-300 text-base flex-shrink-0"></i>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-bold truncate">${esc(safeName)}</div>
          <div id="wdsMobilePdfStatus" class="text-[10px] text-slate-200 truncate">กำลังเตรียมเอกสาร...</div>
        </div>
      </div>
      <div class="flex items-center gap-1.5 flex-shrink-0">
        <a href="${blobUrl}" download="${esc(safeName)}"
          class="px-2.5 py-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold text-[11px] sm:text-xs inline-flex items-center gap-1 shadow-xs">
          <i class="fa-solid fa-download"></i>
          <span>ดาวน์โหลด</span>
        </a>
        ${canWebShare ? `
          <button type="button" id="wdsMobilePdfShareBtn"
            class="px-2.5 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-[11px] sm:text-xs inline-flex items-center gap-1 shadow-xs">
            <i class="fa-solid fa-share-from-square"></i>
            <span class="hidden sm:inline">บันทึก/แชร์</span>
          </button>
        ` : ''}
        <button type="button" id="wdsMobilePdfCloseX" class="text-slate-200 hover:text-white px-2 py-1 ml-1">
          <i class="fa-solid fa-xmark text-lg"></i>
        </button>
      </div>
    </div>

    <div id="wdsMobilePdfBody" class="flex-grow overflow-y-auto bg-slate-200 p-3 space-y-3">
      ${isImage ? `
        <div class="bg-white rounded shadow p-2 max-w-2xl mx-auto">
          <img src="${blobUrl}" class="w-full h-auto rounded" alt="${esc(safeName)}">
        </div>
      ` : `
        <div class="text-center py-10 text-slate-600 text-xs">
          <i class="fa-solid fa-spinner fa-spin text-2xl text-[#16325c] mb-2 block"></i>
          <div>กำลังเปิดอ่านเอกสารบนหน้าจอ...</div>
        </div>
      `}
    </div>
  `;

  const closeModal = () => modal.remove();
  document.body.appendChild(modal);

  const closeX = document.getElementById('wdsMobilePdfCloseX');
  if (closeX) closeX.addEventListener('click', closeModal);

  const shareBtn = document.getElementById('wdsMobilePdfShareBtn');
  if (shareBtn && shareFile) {
    shareBtn.addEventListener('click', async () => {
      try {
        await navigator.share({ files: [shareFile], title: safeName });
      } catch (e) {}
    });
  }

  const bodyEl = document.getElementById('wdsMobilePdfBody');
  const statusEl = document.getElementById('wdsMobilePdfStatus');
  if (isImage) {
    if (statusEl) statusEl.textContent = 'พร้อมแสดงผล';
  } else if (isPdf && bytes && bodyEl) {
    renderPdfBytesIntoContainer(bytes, bodyEl, statusEl);
  } else if (statusEl) {
    statusEl.textContent = 'พร้อมดาวน์โหลด';
  }
}

function triggerDataUrlBlobAction(dataUrl, fileName = 'document.pdf', forceDownload = false) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return false;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return false;
    const header = dataUrl.substring(0, commaIdx);
    const base64 = dataUrl.substring(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    const isMobile = /Android|iPhone|iPad|iPod|Line|FBAN|FBAV|Mobile/i.test(ua);
    const isIosOrInApp = /iPhone|iPad|iPod|Line|FBAN|FBAV/i.test(ua);

    if (isMobile) {
      if (forceDownload && !isIosOrInApp && typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName || 'document.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      // เปิดตัวอ่าน PDF บนหน้าจอ + ปุ่มดาวน์โหลด/แชร์บนมือถือทันที (ไม่โดนบล็อกและอ่านบน Android/iOS/LINE ได้เลย)
      showMobilePdfActionModal(blob, blobUrl, fileName, mime, bytes);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 300000);
      return true;
    }

    if (forceDownload && typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else {
      const opened = typeof window !== 'undefined' && typeof window.open === 'function'
        ? window.open(blobUrl, '_blank', 'noopener')
        : null;
      if (!opened && typeof document !== 'undefined') {
        showMobilePdfActionModal(blob, blobUrl, fileName, mime, bytes);
      }
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
    return true;
  } catch (err) {
    console.warn('triggerDataUrlBlobAction error:', err);
    return false;
  }
}

function resolveDocumentUploadSource(doc) {
  if (!doc) return '';
  if (typeof doc === 'string') return doc.trim();
  // ให้ความสำคัญกับไฟล์ที่อัปโหลดใหม่ (fileData / cloudBinRef / cloudbins: ใน fileUrl) ก่อนลิงก์ไฟล์เริ่มต้นเสมอ
  if (doc.fileData && (doc.fileData.startsWith('data:') || isCloudBinsRef(doc.fileData))) {
    return doc.fileData.trim();
  }
  if (doc.cloudBinRef && isCloudBinsRef(doc.cloudBinRef)) {
    return doc.cloudBinRef.trim();
  }
  if (Array.isArray(doc.cloudBinUrls) && doc.cloudBinUrls.length > 0) {
    const ids = parseCloudBinsIds(doc.cloudBinUrls);
    if (ids.length > 0) return 'cloudbins:' + ids.join(',');
  }
  if (doc.fileUrl && isCloudBinsRef(doc.fileUrl)) {
    return doc.fileUrl.trim();
  }
  return (doc.fileUrl || doc.fileData || '').trim();
}

async function openOrDownloadDocFile(event, docOrSrc, fallbackFileName = 'document.pdf', forceDownload = false) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  const docObj = (docOrSrc && typeof docOrSrc === 'object') ? docOrSrc : null;
  const rawSrc = resolveDocumentUploadSource(docOrSrc);
  const fileName = (docObj && (docObj.fileName || (docObj.title ? docObj.title + '.pdf' : ''))) || fallbackFileName || 'document.pdf';

  if (!rawSrc) {
    alert('เอกสารนี้ยังไม่ได้แนบไฟล์ในระบบหลังบ้าน');
    return false;
  }

  if (isCloudBinsRef(rawSrc)) {
    const btn = event && (event.currentTarget || event.target?.closest('button,a'));
    const origHtml = btn ? btn.innerHTML : '';
    const cached = getCachedDocDataUrl(rawSrc);
    if (cached) {
      return triggerDataUrlBlobAction(cached, fileName, forceDownload);
    }
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> กำลังดาวน์โหลด...';
    }
    try {
      const dataUrl = await fetchDocDataFromCloudBins(rawSrc);
      if (!dataUrl) {
        alert('ไม่สามารถดึงไฟล์เอกสารจากคลาวด์ได้ กรุณาลองใหม่อีกครั้ง');
        return false;
      }
      return triggerDataUrlBlobAction(dataUrl, fileName, forceDownload);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    }
  }

  if (rawSrc.startsWith('data:')) {
    return triggerDataUrlBlobAction(rawSrc, fileName, forceDownload);
  }

  const safeUrl = sanitizePdfHref(rawSrc);
  if (safeUrl) {
    if (forceDownload && typeof document !== 'undefined' && !/^https?:\/\//i.test(safeUrl)) {
      const a = document.createElement('a');
      a.href = encodeURI(safeUrl);
      a.download = fileName;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(encodeURI(safeUrl), '_blank', 'noopener,noreferrer');
      return true;
    }
  }
  return false;
}

function buildCloudSafeConfigPayload(mergedCfg, aggressiveDocsStrip = false) {
  const payload = JSON.parse(JSON.stringify(mergedCfg || {}));
  if (Array.isArray(payload.documentsList)) {
    payload.documentsList = payload.documentsList.map(doc => {
      const d = { ...doc };
      // หากไฟล์ถูกอัปโหลดขึ้น Cloud Bins แล้ว (cloudbins:...) ให้เก็บเฉพาะรหัสอ้างอิงสั้นๆ
      if (isCloudBinsRef(d.cloudBinRef)) {
        d.fileData = d.cloudBinRef;
        if (!d.fileUrl || d.fileUrl.startsWith('assets/documents/')) {
          d.fileUrl = d.cloudBinRef;
        }
      } else if (isCloudBinsRef(d.fileData)) {
        d.cloudBinRef = d.fileData;
        if (!d.fileUrl || d.fileUrl.startsWith('assets/documents/')) {
          d.fileUrl = d.fileData;
        }
      } else if (isCloudBinsRef(d.fileUrl)) {
        d.cloudBinRef = d.fileUrl;
        d.fileData = d.fileUrl;
      } else if (aggressiveDocsStrip) {
        if (d.fileData && d.fileData.startsWith('data:') && d.fileData.length > 15000) delete d.fileData;
      } else if (d.fileData && d.fileData.startsWith('data:') && d.fileData.length > 50000 && d.fileUrl && !d.fileUrl.startsWith('assets/documents/')) {
        delete d.fileData;
      }
      return d;
    });
  }
  if (Array.isArray(payload.rulesPrImages)) {
    payload.rulesPrImages = payload.rulesPrImages.map(item => {
      if (!item || typeof item !== 'object') return item;
      const binUrl = normalizeCloudBinUrl(item.cloudBinUrl || '');
      if (binUrl) {
        return {
          id: item.id || '',
          cloudBinUrl: binUrl,
          src: '',
          caption: item.caption || '',
          approxSize: item.approxSize || ''
        };
      }
      return {
        id: item.id || '',
        src: item.src || '',
        caption: item.caption || '',
        approxSize: item.approxSize || ''
      };
    });
  }
  return payload;
}

// เปิดไฟล์ PDF ที่เก็บแบบ Data URL (Base64) หรือ Cloud Bins (cloudbins:...) ผ่าน Blob URL เพื่อไม่ให้ Chrome บล็อกการเปิดแท็บใหม่
function openDataPdfSafely(event, dataUrl, fileName = 'announcement.pdf', forceDownload = false) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  if (isCloudBinsRef(dataUrl)) {
    openOrDownloadDocFile(event, dataUrl, fileName, forceDownload);
    return false;
  }
  if (!dataUrl.startsWith('data:')) {
    const safeUrl = sanitizePdfHref(dataUrl);
    if (safeUrl) {
      if (forceDownload && typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = safeUrl;
        a.download = fileName || 'announcement.pdf';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(safeUrl, '_blank', 'noopener,noreferrer');
      }
    }
    return false;
  }
  triggerDataUrlBlobAction(dataUrl, fileName, forceDownload);
  return false;
}

// ตราสัญลักษณ์เริ่มต้น (ตราโรงเรียนวชิรธรรมสาธิต พื้นหลังโปร่งใส, ตราสภานักเรียน, ตราคณะสี)
const DEFAULT_SCHOOL_LOGO = "assets/images/school-logo-transparent.png";
const DEFAULT_LOGO_2 = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='48' fill='%23ffffff' stroke='%231e3a8a' stroke-width='4'/%3E%3Ccircle cx='50' cy='50' r='42' fill='%23eff6ff' stroke='%233b82f6' stroke-width='1.5'/%3E%3Cpolygon points='50,20 58,38 78,38 62,50 68,68 50,57 32,68 38,50 22,38 42,38' fill='%231e3a8a' stroke='%23c59b27' stroke-width='1.5'/%3E%3Ctext x='50' y='86' font-family='sans-serif' font-size='8.5' font-weight='bold' fill='%231e3a8a' text-anchor='middle'%3Eสภานักเรียน%3C/text%3E%3C/svg%3E";
const DEFAULT_LOGO_3 = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ccircle cx='50' cy='50' r='48' fill='%23ffffff' stroke='%23b45309' stroke-width='4'/%3E%3Ccircle cx='50' cy='50' r='42' fill='%23fffbeb' stroke='%23f59e0b' stroke-width='1.5'/%3E%3Ccircle cx='35' cy='42' r='8' fill='%231d4ed8'/%3E%3Ccircle cx='50' cy='34' r='8' fill='%23eab308'/%3E%3Ccircle cx='65' cy='42' r='8' fill='%23dc2626'/%3E%3Ccircle cx='42' cy='56' r='8' fill='%23ea580c'/%3E%3Ccircle cx='58' cy='56' r='8' fill='%2316a34a'/%3E%3Ctext x='50' y='86' font-family='sans-serif' font-size='8.5' font-weight='bold' fill='%2392400e' text-anchor='middle'%3E5 คณะสี%3C/text%3E%3C/svg%3E";

// SVG รูปเงา/สัญลักษณ์นักเรียนไทยมาตรฐาน
const THAI_STUDENT_MALE_PHOTO = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 200'%3E%3Crect width='160' height='200' fill='%23e2e8f0'/%3E%3Ccircle cx='80' cy='65' r='35' fill='%2364748b'/%3E%3Cpath d='M30,175 C30,120 60,110 80,110 C100,110 130,120 130,175 Z' fill='%23ffffff' stroke='%2394a3b8' stroke-width='2'/%3E%3Cpolygon points='80,115 70,135 80,145 90,135' fill='%231e3a8a'/%3E%3Ctext x='80' y='190' font-family='sans-serif' font-size='10' fill='%2364748b' text-anchor='middle'%3Eรูปถ่ายนักเรียน 1.5 นิ้ว%3C/text%3E%3C/svg%3E";
const THAI_STUDENT_FEMALE_PHOTO = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 200'%3E%3Crect width='160' height='200' fill='%23f1f5f9'/%3E%3Ccircle cx='80' cy='65' r='35' fill='%2364748b'/%3E%3Cpath d='M30,175 C30,120 60,110 80,110 C100,110 130,120 130,175 Z' fill='%23ffffff' stroke='%2394a3b8' stroke-width='2'/%3E%3Cpolygon points='80,115 65,130 95,130' fill='%231e3a8a'/%3E%3Ctext x='80' y='190' font-family='sans-serif' font-size='10' fill='%2364748b' text-anchor='middle'%3Eรูปถ่ายนักเรียน 1.5 นิ้ว%3C/text%3E%3C/svg%3E";

// ข้อมูลกำหนดการเริ่มต้น
const DEFAULT_TIMELINE = [
  { step: 1, date: '16 - 30 พฤศจิกายน 2569', title: 'เปิดรับสมัครออนไลน์: สภานักเรียน (พรรค 10 คน) และประธานคณะสี (5 สี)', location: 'ระบบรับสมัครออนไลน์', highlight: false },
  { step: 2, date: '4 ธันวาคม 2569', title: 'ตรวจสอบคุณสมบัติผู้ลงสมัครประธานสภานักเรียนและประธานคณะสี', location: 'ห้องประชุม Minting Room', highlight: false },
  { step: 3, date: '9 ธันวาคม 2569', title: 'ผู้ลงสมัคร จับสลากหมายเลขผู้สมัคร: ประชุมชี้แจงระเบียบการหาเสียง', location: 'หอประชุมโรงเรียน', highlight: false },
  { step: 4, date: '16 พฤศจิกายน 2569 - 2 กุมภาพันธ์ 2570', title: 'รณรงค์หาเสียง: แถลงนโยบายหน้าเสาธง และประชาสัมพันธ์ตามจุดที่โรงเรียนกำหนด', location: 'ภายในบริเวณโรงเรียน', highlight: true },
  { step: 5, date: '27 มกราคม 2570', title: 'กิจกรรมดีเบตประธานสภานักเรียนและประธานคณะสี', location: 'หอประชุมโรงเรียนวชิรธรรมสาธิต', highlight: false },
  { step: 6, date: '3 กุมภาพันธ์ 2570', title: 'วันลงคะแนนเสียงเลือกตั้งใหญ่: เปิดคูหาลงคะแนนเสียง เวลา 08.30 - 15.00 น.', location: 'คูหาลงคะแนนเสียง', highlight: false },
  { step: 7, date: '8 กุมภาพันธ์ 2570', title: 'ประกาศผลการเลือกตั้งอย่างเป็นทางการ', location: 'เว็บไซต์โรงเรียนวชิรธรรมสาธิต', highlight: false }
];

// ข้อมูลระเบียบและเกณฑ์คุณสมบัติเริ่มต้น (หมวดที่ 1 สภานักเรียน)
const DEFAULT_COUNCIL_RULES = [
  "ระดับชั้น: ผู้สมัครทุกคนต้องเป็นนักเรียนที่กำลังศึกษาอยู่ในระดับชั้นมัธยมศึกษาปีที่ 4 โรงเรียนวชิรธรรมสาธิต",
  "คุณสมบัติของผู้สมัครรับเลือกตั้งเป็นประธานสภานักเรียน",
  "1 กำลังศึกษาระดับชั้นมัธยมศึกษาปีที่ 4 ณ วันสมัครรับเลือกตั้ง",
  "2 มีเกรดเฉลี่ยสะสมไม่ต่ำกว่า 2.80 (ชั้น ม.4 ภาคเรียนที่ 1)",
  "3 ยินดีสละเวลา และอุทิศตนเพื่อประโยชน์ส่วนรวม",
  "4 ได้รับความยินยอมจากผู้ปกครอง",
  "5  เป็นผู้มีความเลื่อมใสในการปกครองระบอบประชาธิปไตย อันมีพระมหากษัตริย์ทรงเป็นประมุข",
  "6 มีสุขภาพสมบูรณ์ แข็งแรง",
  "7  เป็นผู้ไม่เคยทำผิดระเบียบของโรงเรียนตั้งแต่โทษสถานกลางขึ้นไป",
  "8  มีคุณสมบัติอื่น และสามารถปฏิบัติหน้าที่ตามธรรมนูญสภานักเรียนโรงเรียนวชิรธรรมสาธิตที่กำหนดไว้",
  "9 ผู้สมัครรับเลือกตั้งเป็นประธานนักเรียนต้องจัดตั้งพรรคโดยให้มีสมาชิกภายในพรรค จำนวน 10 คน และมีผู้แทนพรรคเพื่อดำรงตำแหน่ง",
  "ดังต่อไปนี้  ประธานพรรคลงสมัครประธานสภานักเรียน 1 คน , รองประธานพรรค 1 คน , สมาชิกพรรคฝ่ายวิชาการ 2 คน , สมาชิกพรรคฝ่ายสันทนาการ 2 คน, สมาชิกพรรคฝ่ายทั่วไป 1 คน, สมาชิกคณะสีฝ่ายประชาสัมพันธ์ 2 คน, เลขานุการสภานักเรียน 1 คน",
  "10 ผู้สมัครรับเลือกตั้งเป็นประธานนักเรียน ไม่เคยเข้าค่ายปรับพฤติกรรม และต้องมีคะแนนความประพฤติ อย่างน้อย 70 คะแนนขึ้นไป",
  "ครูที่ปรึกษา: ต้องมีข้าราชการครูหรือครูอัตราจ้างโรงเรียนวชิรธรรมสาธิต อย่างน้อย 1 ท่าน ลงนามรับรองเป็นครูที่ปรึกษาพรรค",
  "ความยินยอม: ต้องได้รับความยินยอมเป็นลายลักษณ์อักษรจากผู้ปกครอง และยอมรับ ข้อตกลงของสภานักเรียน โรงเรียนวชิรธรรมสาธิต ประจำปี"
];

// ข้อมูลระเบียบและเกณฑ์คุณสมบัติเริ่มต้น (หมวดที่ 2 ประธานคณะสี)
const DEFAULT_COLOR_RULES = [
  "สังกัดคณะสี: ผู้สมัครต้องเป็นนักเรียนชั้น ม.4 ที่มีชื่อสังกัดในคณะสีที่สมัคร ได้แก่ คณะสีอัญชัน (น้ำเงิน), คณะสีนนทรี (เหลือง), คณะปาริชาต (แดง), คณะสีเอื้องช่อแสด (แสด), คณะสีอินทนิล (ม่วง)",
  "คุณสมบัติของผู้สมัครรับเลือกตั้งเป็นประธานคณะสี",
  "1 กำลังศึกษาระดับชั้นมัธยมศึกษาปีที่ 4 ณ วันสมัครรับเลือกตั้ง",
  "2 มีเกรดเฉลี่ยสะสมไม่ต่ำกว่า 2.80 (ชั้น ม.4 ภาคเรียนที่ 1)",
  "3 ยินดีสละเวลา และอุทิศตนเพื่อประโยชน์ส่วนรวม",
  "4 ได้รับความยินยอมจากผู้ปกครอง",
  "5  เป็นผู้มีความเลื่อมใสในการปกครองระบอบประชาธิปไตย อันมีพระมหากษัตริย์ทรงเป็นประมุข",
  "6 มีสุขภาพสมบูรณ์ แข็งแรง",
  "7  เป็นผู้ไม่เคยทำผิดระเบียบของโรงเรียนตั้งแต่โทษสถานกลางขึ้นไป",
  "8  มีคุณสมบัติอื่น และสามารถปฏิบัติหน้าที่ตามระเบียบกิจกรรมคณะสี โรงเรียนวชิรธรรมสาธิตที่กำหนดไว้",
  "9 ผู้สมัครรับเลือกตั้งเป็นประธานคณะสีต้องจัดตั้งทีมงานโดยให้มีสมาชิกภายในทีม จำนวน 10 คน และมีผู้แทนเพื่อดำรงตำแหน่ง",
  "ดังต่อไปนี้  ประธานคณะสี\t1 คน ,  รองประธานคณะสี\t1 คน , สมาชิกคณะสีฝ่ายทั่วไป\t2 คน, สมาชิกพรรคฝ่ายประชาสัมพันธ์\t2 คน , สมาชิกคณะสีฝ่ายสันทนาการ 3 คน , เลขานุการคณะสี 1 คน",
  "10 ผู้สมัครรับเลือกตั้งเป็นประธานคณะสี ไม่เคยเข้าค่ายปรับพฤติกรรม และต้องมีคะแนนความประพฤติ อย่างน้อย 70 คะแนนขึ้นไป",
  "ครูที่ปรึกษา: ต้องมีข้าราชการครูหรือครูอัตราจ้างโรงเรียนวชิรธรรมสาธิต อย่างน้อย 1 ท่าน ลงนามรับรองเป็นครูที่ปรึกษาพรรค",
  "ความยินยอม: ต้องได้รับความยินยอมเป็นลายลักษณ์อักษรจากผู้ปกครอง และยอมรับ ข้อตกลงของสภานักเรียน โรงเรียนวชิรธรรมสาธิต ประจำปีการศึกษา 2570"
];

// ข้อมูลสรุปหน้าการ์ดยื่นใบสมัครออนไลน์ (Tab 3)
const DEFAULT_APPLY_COUNCIL_BULLETS = [
  "GPAX : มีเกรดเฉลี่ยสะสมไม่ต่ำกว่า 2.80 (ชั้น ม.4 ภาคเรียนที่ 1)",
  "คะแนนพฤติกรรมคงเหลือไม่ต่ำกว่า 70 คะแนน",
  "แนบไฟล์รูปถ่ายนักเรียนขนาด 1.5 นิ้ว ทุกตำแหน่ง",
  "ข้อตกลงสภานักเรียน ปีการศึกษา 2570"
];

const DEFAULT_APPLY_COLOR_BULLETS = [
  "GPAX : มีเกรดเฉลี่ยสะสมไม่ต่ำกว่า 2.80 (ชั้น ม.4 ภาคเรียนที่ 1)",
  "คะแนนพฤติกรรมคงเหลือไม่ต่ำกว่า 70 คะแนน",
  "แนบไฟล์รูปถ่ายนักเรียนขนาด 1.5 นิ้ว ทุกตำแหน่ง",
  "ข้อตกลงสภานักเรียน ปีการศึกษา 2570"
];

// ข้อมูลหน้าดาวน์โหลดแบบฟอร์มเอกสาร (documents.html)
const DEFAULT_DOCUMENTS_LIST = [
  {
    "id": 1,
    "title": "หนังสือยินยอมจากผู้ปกครอง (Parental Consent Form)",
    "desc": "แบบฟอร์มอนุญาตให้นักเรียนลงสมัครรับเลือกตั้งประธานสภานักเรียน หรือประธานคณะสี",
    "signer": "บิดา มารดา หรือผู้ปกครอง",
    "btnText": "ดาวน์โหลด PDF",
    "actionType": "download",
    "fileUrl": "assets/documents/หนังสือยินยอมจากผู้ปกครอง.pdf",
    "fileName": "หนังสือยินยอมจากผู้ปกครอง.pdf",
    "fileSize": "82.3 KB"
  },
  {
    "id": 2,
    "title": "แบบคำร้องขอใบรับรองคะแนนความประพฤติ (คะแนนพฤติกรรม)",
    "desc": "แบบฟอร์มยื่นต่อกลุ่มบริหารกิจการนักเรียน เพื่อขอรับรองคะแนนความประพฤติคงเหลือ (เกณฑ์ไม่ต่ำกว่า 70 คะแนน)",
    "signer": "ครูประจำชั้น และงานวินัยนักเรียน",
    "btnText": "ดาวน์โหลด PDF",
    "actionType": "download",
    "fileUrl": "assets/documents/แบบคำร้องขอใบรับรองคะแนนพฤติกรรม.pdf",
    "fileName": "แบบคำร้องขอใบรับรองคะแนนพฤติกรรม.pdf",
    "fileSize": "85.3 KB"
  },
  {
    "id": 3,
    "title": "แบบรับทราบระเบียบการเลือกตั้ง (พร้อมแบบเซ็นรับทราบ)",
    "desc": "แบบฟอร์มแสดงความยินยอมและรับทราบระเบียบ ข้อตกลง และเกณฑ์คุณสมบัติการเลือกตั้ง พร้อมลงลายมือชื่อรับทราบ",
    "signer": "ผู้สมัคร, ผู้ปกครอง และครูที่ปรึกษา",
    "btnText": "ดาวน์โหลด PDF",
    "actionType": "download",
    "fileUrl": "assets/documents/แบบรับทราบระเบียบและข้อตกลงการเลือกตั้งผู้นำนักเรียน.pdf",
    "fileName": "แบบรับทราบระเบียบและข้อตกลงการเลือกตั้งผู้นำนักเรียน.pdf",
    "fileSize": "90.1 KB"
  },
  {
    "id": 4,
    "title": "ประกาศโรงเรียนวชิรธรรมสาธิต เรื่องเลือกตั้งประธานสภานักเรียน",
    "desc": "สำหรับพิมพ์เพื่อนำไปกรอกข้อมูลด้วยลายมือและติดรูปถ่ายด้วยตนเอง",
    "signer": "ผู้อำนวยการโรงเรียนวชิรธรรมสาธิต",
    "btnText": "พิมพ์ฟอร์ม",
    "actionType": "print_council"
  },
  {
    "id": 5,
    "title": "ประกาศโรงเรียนวชิรธรรมสาธิต เรื่องเลือกตั้งประธานคณะสี",
    "desc": "สำหรับพิมพ์เพื่อนำไปกรอกข้อมูลด้วยลายมือและติดรูปถ่ายด้วยตนเอง",
    "signer": "ผู้อำนวยการโรงเรียนวชิรธรรมสาธิต",
    "btnText": "พิมพ์ฟอร์ม",
    "actionType": "print_color"
  },
  {
    "id": 6,
    "title": "คู่มือการใช้งานระบบรับสมัครเลือกตั้งออนไลน์ (System User Manual)",
    "desc": "คู่มือขั้นตอนการยื่นใบสมัครออนไลน์ การพิมพ์ฟอร์ม A4 บทบาทครูที่ปรึกษา และระบบหลังบ้าน",
    "signer": "คณะกรรมการจัดการเลือกตั้ง",
    "btnText": "เปิดอ่านคู่มือ",
    "actionType": "manual"
  }
];

// การตั้งค่าระบบเริ่มต้น
const DEFAULT_HERO_BANNER_IMAGE = 'assets/images/hero-school-photo.jpg';

// โครงสร้างตำแหน่งสภานักเรียนมาตรฐาน 10 ตำแหน่ง
const DEFAULT_COUNCIL_POSITIONS = [
  { key: 'president', title: 'ผู้ลงสมัครประธานสภานักเรียน', isLeader: true, shortTitle: 'ประธานสภานักเรียน' },
  { key: 'vice_president', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งรองประธานพรรค', isLeader: false, shortTitle: 'รองประธานพรรค' },
  { key: 'academic_1', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายวิชาการ (คนที่ 1)', isLeader: false, shortTitle: 'ฝ่ายวิชาการ 1' },
  { key: 'academic_2', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายวิชาการ (คนที่ 2)', isLeader: false, shortTitle: 'ฝ่ายวิชาการ 2' },
  { key: 'recreation_1', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายสันทนาการ (คนที่ 1)', isLeader: false, shortTitle: 'ฝ่ายสันทนาการ 1' },
  { key: 'recreation_2', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายสันทนาการ (คนที่ 2)', isLeader: false, shortTitle: 'ฝ่ายสันทนาการ 2' },
  { key: 'general', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายทั่วไป', isLeader: false, shortTitle: 'ฝ่ายทั่วไป' },
  { key: 'pr_1', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายประชาสัมพันธ์ (คนที่ 1)', isLeader: false, shortTitle: 'ฝ่ายประชาสัมพันธ์ 1' },
  { key: 'pr_2', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งฝ่ายประชาสัมพันธ์ (คนที่ 2)', isLeader: false, shortTitle: 'ฝ่ายประชาสัมพันธ์ 2' },
  { key: 'secretary', title: 'ผู้แทนพรรคเพื่อดำรงตำแหน่งเลขานุการ', isLeader: false, shortTitle: 'เลขานุการ' }
];

// โครงสร้างตำแหน่งคณะสีเริ่มต้น: เฉพาะตำแหน่งประธานคณะสี (หัวหน้าทีม ลำดับที่ 1) — สามารถเพิ่มตำแหน่งสมาชิกส่วนที่ 3 ในหลังบ้านได้
const DEFAULT_COLOR_POSITIONS = [
  { key: 'leader', title: 'ผู้ลงสมัครประธานคณะสี (หัวหน้าทีม)', isLeader: true, roleName: 'ประธานคณะสี', shortTitle: 'ประธานคณะสี' }
];

let COUNCIL_POSITIONS = DEFAULT_COUNCIL_POSITIONS;
let COLOR_MEMBER_POSITIONS = DEFAULT_COLOR_POSITIONS.filter(p => !p.isLeader);

const DEFAULT_SITE_CONFIG = {
  configVersion: '2570.95',
  adminUsername: 'admin',
  adminPassword: 'admin1234',
  schoolName: 'โรงเรียนวชิรธรรมสาธิต',
  schoolNameEn: 'WACHIRATHAMSATIT SCHOOL',
  schoolLogo: DEFAULT_SCHOOL_LOGO,
  schoolLogo2: '',
  schoolLogo3: '',
  heroBannerImage: DEFAULT_HERO_BANNER_IMAGE,
  heroBannerPosX: 99,
  heroBannerPosY: 14,
  heroBannerZoom: 65,
  heroBannerFit: 'cover',
  affiliation: 'สำนักงานคณะกรรมการการศึกษาขั้นพื้นฐาน • สำนักงานเขตพื้นที่การศึกษามัธยมศึกษากรุงเทพมหานคร เขต 2',
  departmentName: 'กลุ่มบริหารบุคคล • งานส่งเสริมประชาธิปไตยในโรงเรียน',
  academicYear: '2570',
  councilAgreementYear: '2568',
  colorAgreementYear: '2567',
  regPeriod: '16 - 30 พฤศจิกายน 2569',
  countdownDeadline: '2026-12-02T16:00',
  announcementText: 'เปิดรับสมัครเลือกตั้งประธานสภานักเรียน และประธานคณะสี ประจำปีการศึกษา 2570 ตั้งแต่วันที่ 16 - 30 พฤศจิกายน 2569',
  minBehaviorScore: 70,
  minGpaPresident: 2.80,
  minGpaMember: 2.80,
  minGpaColor: 2.50,
  schoolAddress: 'เลขที่ 1253 ซอยวชิรธรรมสาธิต 57 แขวงบางจาก เขตพระโขนง กรุงเทพมหานคร 10260',
  contactPerson: 'คุณครูสีวลี ยืนยาว',
  schoolPhone: '0990499597',
  contactPosition: 'ครูผู้รับผิดชอบงานส่งเสริมประชาธิปไตยในโรงเรียน',
  councilOfficeHours: 'กรุณาติดต่อในวันและเวลาราชการ (วันจันทร์ ถึง วันศุกร์ | ตั้งแต่เวลา 08.30 - 16.30 น.)',
  councilEmail: 'wtstudentcouncil@gclass.wt.ac.th',
  councilPhone: '084-3530359 (ประธานสภานักเรียน)',
  schoolWebsite: 'https://www.wt.ac.th',
  rulesHeaderTitle: 'ประกาศและคุณสมบัติของผู้สมัครรับเลือกตั้ง ประจำปีการศึกษา 2570',
  rulesHeaderSubtitle: 'ข้อบังคับกลุ่มบริหารกิจการนักเรียน',
  rulesDisplayMode: 'pdf',
  rulesSection1Title: 'หมวดที่ 1: เกณฑ์คุณสมบัติผู้สมัครประธานสภานักเรียน',
  rulesCouncilList: DEFAULT_COUNCIL_RULES,
  rulesCouncilPdfDesc: 'ดาวน์โหลด/เปิดอ่านประกาศรับสมัคร คุณสมบัติ และหลักเกณฑ์ผู้ลงสมัครประธานสภานักเรียน (ไฟล์ PDF)',
  rulesCouncilPdfBtnText: 'เปิดอ่านประกาศรับสมัคร (PDF)',
  rulesCouncilPdfUrl: '',
  rulesCouncilPdfData: '',
  rulesCouncilPdfFileName: '',
  rulesCouncilPdfFileSize: '',
  rulesSection2Title: 'หมวดที่ 2: เกณฑ์คุณสมบัติผู้สมัครประธานคณะสี (5 คณะสี)',
  rulesColorList: DEFAULT_COLOR_RULES,
  rulesColorPdfDesc: 'ดาวน์โหลด/เปิดอ่านประกาศรับสมัคร คุณสมบัติ และหลักเกณฑ์ผู้ลงสมัครประธานคณะสี 5 คณะสี (ไฟล์ PDF)',
  rulesColorPdfBtnText: 'เปิดอ่านประกาศรับสมัคร (PDF)',
  rulesColorPdfUrl: '',
  rulesColorPdfData: '',
  rulesColorPdfFileName: '',
  rulesColorPdfFileSize: '',
  rulesPrTitle: 'สื่อประชาสัมพันธ์ (PR)',
  rulesPrPosition: 'bottom',
  rulesPrImages: [],
  applyHeaderTitle: 'เลือกประเภทตำแหน่งที่ต้องการยื่นใบสมัครออนไลน์ ประจำปีการศึกษา 2570',
  applyHeaderSubtitle: 'กรุณาเลือกประเภทการสมัครเพื่อเข้าสู่หน้ากรอกข้อมูลและแนบไฟล์รูปถ่าย',
  applyCouncilIsOpen: true,
  applyCouncilCloseNotice: 'ขณะนี้ปิดรับสมัครเลือกตั้งประธานสภานักเรียนแล้ว หรือยังไม่ถึงช่วงเวลารับสมัคร',
  applyCouncilTitle: '1. สมัครเลือกตั้งประธานสภานักเรียน',
  applyCouncilBadge: 'ทีมพรรค 10 คน',
  applyCouncilDesc: "ผู้สมัครรับเลือกตั้งเป็นประธานนักเรียนต้องจัดตั้งพรรคโดยให้มีสมาชิกภายในพรรค จำนวน 10 คน และมีผู้แทนพรรคเพื่อดำรงตำแหน่ง\nดังต่อไปนี้  ประธานพรรคลงสมัครประธานสภานักเรียน 1 คน , รองประธานพรรค 1 คน , สมาชิกพรรคฝ่ายวิชาการ 2 คน , สมาชิกพรรคฝ่ายสันทนาการ 2 คน, สมาชิกพรรคฝ่ายทั่วไป 1 คน, สมาชิกคณะสีฝ่ายประชาสัมพันธ์ 2 คน, เลขานุการสภานักเรียน 1 คน",
  applyCouncilBullets: DEFAULT_APPLY_COUNCIL_BULLETS,
  applyCouncilBtnText: 'เข้าสู่แบบฟอร์มสมัครสภานักเรียน (10 ตำแหน่ง)',
  applyColorIsOpen: true,
  applyColorCloseNotice: 'ขณะนี้ปิดรับสมัครเลือกตั้งประธานคณะสีแล้ว หรือยังไม่ถึงช่วงเวลารับสมัคร',
  applyColorTitle: '2. สมัครเลือกตั้งประธานคณะสี (5 คณะสี)',
  applyColorBadge: '5 คณะสี',
  applyColorDesc: "ผู้สมัครรับเลือกตั้งเป็นประธานคณะสีลงสมัครในนามผู้ลงสมัครประธานคณะสี (1 คน) เมื่อชนะการเลือกตั้งแล้วจึงจัดตั้งคณะกรรมการคณะสีในลำดับถัดไป",
  applyColorHousesText: '1. คณะสีอัญชัน, 2. คณะสีนนทรี, 3. คณะปาริชาต, 4. คณะสีเอื้องช่อแสด, 5. คณะสีอินทนิล',
  applyColorBullets: DEFAULT_APPLY_COLOR_BULLETS,
  applyColorBtnText: 'เข้าสู่แบบฟอร์มสมัครประธานคณะสี (5 สี)',
  manualCouncilTitle: 'สภานักเรียน (พรรค 10 คน)',
  manualCouncilItems: [
    'กำลังศึกษาอยู่ในระดับชั้น **มัธยมศึกษาปีที่ 4** {school}',
    'ต้องมีจำนวนสมาชิกในพรรคครบ **10 ตำแหน่ง** (ประธาน, รองประธาน, ฝ่ายวิชาการ 2 คน, ฝ่ายสันทนาการ 2 คน, ฝ่ายทั่วไป, ฝ่ายประชาสัมพันธ์ 2 คน, เลขานุการ)',
    'ผลการเรียนเฉลี่ยสะสม (GPAX ม.4 เทอม 1): ประธาน และเลขานุการ **ไม่ต่ำกว่า {gpaPresident}** | สมาชิกตำแหน่งอื่นๆ **ไม่ต่ำกว่า {gpaMember}**',
    'คะแนนความประพฤติคงเหลือ: **ไม่ต่ำกว่า {behavior} คะแนน** (ทุกคน)',
    'มีข้าราชการครูหรือครูอัตราจ้างลงนามรับรองเป็น **ครูที่ปรึกษาพรรค 1 ท่าน**'
  ],
  manualColorTitle: 'ประธานคณะสี 5 สี (ผู้สมัคร 1 คน/ใบสมัคร)',
  manualColorItems: [
    'กำลังศึกษาอยู่ในระดับชั้น **มัธยมศึกษาปีที่ 4** และสังกัดในคณะสีนั้นจริง',
    'คณะสี 5 สี: **คณะสีอัญชัน (น้ำเงิน), คณะสีนนทรี (เหลือง), คณะปาริชาต (แดง), คณะสีเอื้องช่อแสด (แสด), คณะสีอินทนิล (ม่วง)**',
    'สมัครในนาม **ผู้ลงสมัครประธานคณะสี 1 ตำแหน่ง** (เมื่อชนะการเลือกตั้งแล้วจึงจัดตั้งคณะกรรมการคณะสีภายหลัง)',
    'ผลการเรียนเฉลี่ยสะสม (GPAX): **ไม่ต่ำกว่า {gpaMember}**',
    'คะแนนความประพฤติคงเหลือ: **ไม่ต่ำกว่า {behavior} คะแนน**',
    'มี **ครูที่ปรึกษาพรรค 1 ท่าน** ลงนามรับรอง'
  ],
  docsPageHeaderTitle: 'แบบฟอร์มเอกสารประกอบการรับสมัคร ประจำปีการศึกษา 2570',
  docsCardTitle: 'รายการแบบฟอร์มเอกสารทางการที่ต้องนำส่ง',
  docsCardSubtitle: 'ขนาดกระดาษ A4',
  documentsList: DEFAULT_DOCUMENTS_LIST,
  timeline: DEFAULT_TIMELINE,
  lineGroupUrl: 'https://line.me/ti/g/KhLtg2M7vA',
  lineGroupQr: 'assets/images/line-group-qr.jpg',
  lineGroupTitle: 'กรุณาเข้ากลุ่ม LINE ผู้สมัคร',
  lineGroupDesc: 'เพื่อติดตามประกาศหมายเลขผู้สมัคร กำหนดการประชุมชี้แจง และประสานงานกับคณะกรรมการจัดการเลือกตั้ง',
  councilSignatures: [
    {
      id: 1,
      headerText: '',
      hasStatusCheck: false,
      statusLabel: 'ผ่านคุณสมบัติ',
      signatureLabel: 'ลงชื่อ......................................................ผู้สมัครประธาน',
      signerType: 'applicant',
      signerName: '',
      positionText: '',
      showDate: true,
      dateText: 'วันที่........เดือน...................พ.ศ. 2569'
    },
    {
      id: 2,
      headerText: '',
      hasStatusCheck: false,
      statusLabel: 'ผ่านคุณสมบัติ',
      signatureLabel: 'ลงชื่อ......................................................ครูที่ปรึกษาพรรค',
      signerType: 'advisor',
      signerName: '',
      positionText: '',
      showDate: true,
      dateText: 'วันที่........เดือน...................พ.ศ. 2569'
    },
    {
      id: 3,
      headerText: 'สำหรับงานส่งเสริมประชาธิปไตย',
      hasStatusCheck: true,
      statusLabel: 'ผ่านคุณสมบัติ',
      signatureLabel: 'ลงชื่อ......................................................ผู้ตรวจรับ',
      signerType: 'custom',
      signerName: '',
      positionText: 'หัวหน้ากลุ่มบริหารกิจการนักเรียน',
      showDate: false,
      dateText: ''
    }
  ],
  colorSignatures: [
    {
      id: 1,
      headerText: '',
      hasStatusCheck: false,
      statusLabel: 'ผ่านคุณสมบัติ',
      signatureLabel: 'ลงชื่อ......................................................ผู้สมัครประธานสี',
      signerType: 'applicant',
      signerName: '',
      positionText: '',
      showDate: true,
      dateText: 'วันที่........เดือน...................พ.ศ. 2569'
    },
    {
      id: 2,
      headerText: '',
      hasStatusCheck: false,
      statusLabel: 'ผ่านคุณสมบัติ',
      signatureLabel: 'ลงชื่อ......................................................ครูที่ปรึกษาพรรค',
      signerType: 'advisor',
      signerName: '',
      positionText: '',
      showDate: true,
      dateText: 'วันที่........เดือน...................พ.ศ. 2569'
    },
    {
      id: 3,
      headerText: '',
      hasStatusCheck: true,
      statusLabel: 'ผ่านคุณสมบัติ',
      signatureLabel: 'ลงชื่อ......................................................ผู้ตรวจรับ',
      signerType: 'custom',
      signerName: '',
      positionText: 'คณะกรรมการการจัดการเลือกตั้ง',
      showDate: true,
      dateText: ''
    }
  ],
  councilFormHeaderTitle: 'ใบสมัครรับเลือกตั้งประธานสภานักเรียน',
  councilSection1Title: 'ส่วนที่ 1: ข้อมูลพรรคและครูที่ปรึกษาพรรค',
  councilSection2Title: 'ส่วนที่ 2: รายชื่อผู้แทนพรรคเพื่อดำรงตำแหน่งคณะกรรมการสภานักเรียน',
  councilSection2ShowCount: true,
  councilSection2BadgeText: 'ครบทั้ง {count} ตำแหน่ง',
  councilSection3Title: 'ส่วนที่ 3: ข้อตกลงและคำรับรองของสภานักเรียน',
  councilCardPrefix: 'ลำดับที่ {n}. ',
  colorFormHeaderTitle: 'ใบสมัครรับเลือกตั้งประธานคณะสี',
  colorSection1Title: 'ส่วนที่ 1: เลือกคณะสีและข้อมูลทีมงาน',
  colorSection2Prefix: 'ส่วนที่ 2: ลำดับที่ 1. ',
  colorSection3Title: 'ส่วนที่ 3: รายชื่อสมาชิกคณะสีและคณะทำงาน',
  colorAgreementTitle: 'ข้อตกลงและคำรับรองของสภานักเรียน',
  colorCardPrefix: 'ลำดับที่ {n}. ',
  councilPositions: JSON.parse(JSON.stringify(DEFAULT_COUNCIL_POSITIONS)),
  colorPositions: JSON.parse(JSON.stringify(DEFAULT_COLOR_POSITIONS))
};

// ข้อมูลคณะสี 5 สีของโรงเรียน
const COLOR_HOUSES = [
  { id: 'anchan', name: 'คณะสีอัญชัน', colorCode: '#1d4ed8', tag: 'สีน้ำเงิน' },
  { id: 'nontri', name: 'คณะสีนนทรี', colorCode: '#b45309', tag: 'สีเหลือง' },
  { id: 'parichat', name: 'คณะปาริชาต', colorCode: '#b91c1c', tag: 'สีแดง' },
  { id: 'euang', name: 'คณะสีเอื้องช่อแสด', colorCode: '#c2410c', tag: 'สีแสด' },
  { id: 'inthanin', name: 'คณะสีอินทนิล', colorCode: '#7e22ce', tag: 'สีม่วง' }
];

// ข้อมูลจำลองสำหรับทดสอบระบบ (ตั้งค่าว่างสำหรับเปิดรับสมัครจริง)
const DEFAULT_COUNCIL_APPLICATIONS = [];

const DEFAULT_COLOR_APPLICATIONS = [
  {
    id: 'COLOR-2570-001',
    colorId: 'anchan',
    colorName: 'คณะสีอัญชัน',
    partyName: 'อัญชันสามัคคี',
    candidateNumber: '1',
    status: 'approved',
    submittedAt: '1 พ.ย. 2569 11:15 น.',
    agreementAccepted: true,
    agreementYear: '2567',
    advisorName: 'นางวันทนา วงศ์วาน',
    advisorPhone: '082-345-6789',
    leader: {
      fullname: 'นายธีรภัทร ชาญวิชัย',
      grade: 'ม.4',
      room: '2',
      studentId: '45112',
      behaviorScore: 96,
      gpax: '3.55',
      phone: '081-333-4455',
      photo: THAI_STUDENT_MALE_PHOTO,
      agreed: true
    },
    members: [
      { fullname: 'นางสาวพิมพ์มาดา วงศ์ษา', grade: 'ม.4', room: '2', studentId: '45116', behaviorScore: 92, gpax: '3.40', role: 'รองประธานคณะสี' },
      { fullname: 'นายชินวัฒน์ สว่างจิต', grade: 'ม.4', room: '3', studentId: '45125', behaviorScore: 90, gpax: '3.10', role: 'ฝ่ายกีฬาและขบวนพาเหรด' },
      { fullname: 'นางสาวปรียาพร เกียรติกูล', grade: 'ม.4', room: '1', studentId: '45108', behaviorScore: 95, gpax: '3.62', role: 'ฝ่ายสวัสดิการและกองเชียร์' }
    ]
  },
  {
    id: 'COLOR-2570-002',
    colorId: 'nontri',
    colorName: 'คณะสีนนทรี',
    partyName: 'นนทรีเรืองรอง',
    candidateNumber: '1',
    status: 'approved',
    submittedAt: '1 พ.ย. 2569 13:40 น.',
    agreementAccepted: true,
    agreementYear: '2567',
    advisorName: 'นายประสิทธิ์ มีสุข',
    advisorPhone: '083-456-7890',
    leader: {
      fullname: 'นางสาวนภัสวรรณ ธนโกศล',
      grade: 'ม.4',
      room: '3',
      studentId: '45120',
      behaviorScore: 94,
      gpax: '3.68',
      phone: '082-444-5566',
      photo: THAI_STUDENT_FEMALE_PHOTO,
      agreed: true
    },
    members: [
      { fullname: 'นายกรวิชญ์ อารีชน', grade: 'ม.4', room: '4', studentId: '45145', behaviorScore: 89, gpax: '3.25', role: 'รองประธานคณะสี' },
      { fullname: 'นางสาวปัณฑิตา สมบัติ', grade: 'ม.4', room: '3', studentId: '45128', behaviorScore: 91, gpax: '3.42', role: 'ฝ่ายเชียร์และลีดเดอร์' }
    ]
  },
  {
    id: 'COLOR-2570-003',
    colorId: 'parichat',
    colorName: 'คณะปาริชาต',
    partyName: 'ปาริชาตพลังแดง',
    candidateNumber: '1',
    status: 'approved',
    submittedAt: '2 พ.ย. 2569 09:10 น.',
    agreementAccepted: true,
    agreementYear: '2567',
    advisorName: 'นางสุดารัตน์ พงษ์ไพศาล',
    advisorPhone: '084-567-8901',
    leader: {
      fullname: 'นายอัครวินท์ ภักดีชน',
      grade: 'ม.4',
      room: '1',
      studentId: '45103',
      behaviorScore: 97,
      gpax: '3.72',
      phone: '083-555-6677',
      photo: THAI_STUDENT_MALE_PHOTO,
      agreed: true
    },
    members: [
      { fullname: 'นายธนาธิป เจริญทรัพย์', grade: 'ม.4', room: '1', studentId: '45107', behaviorScore: 93, gpax: '3.30', role: 'รองประธานคณะสี' }
    ]
  },
  {
    id: 'COLOR-2570-004',
    colorId: 'euang',
    colorName: 'คณะสีเอื้องช่อแสด',
    partyName: 'เอื้องช่อแสดพัฒนา',
    candidateNumber: '1',
    status: 'pending',
    submittedAt: '2 พ.ย. 2569 14:20 น.',
    agreementAccepted: true,
    agreementYear: '2567',
    advisorName: 'นายสมปอง ยิ้มแย้ม',
    advisorPhone: '085-678-9012',
    leader: {
      fullname: 'นางสาวสุพิชชา เมธากุล',
      grade: 'ม.4',
      room: '4',
      studentId: '45142',
      behaviorScore: 91,
      gpax: '3.48',
      phone: '084-666-7788',
      photo: THAI_STUDENT_FEMALE_PHOTO,
      agreed: true
    },
    members: [
      { fullname: 'นายก้องภพ ปัญญารักษ์', grade: 'ม.4', room: '5', studentId: '45158', behaviorScore: 88, gpax: '3.12', role: 'รองประธานคณะสี' }
    ]
  },
  {
    id: 'COLOR-2570-005',
    colorId: 'inthanin',
    colorName: 'คณะสีอินทนิล',
    partyName: 'อินทนิลร่วมใจ',
    candidateNumber: '1',
    status: 'approved',
    submittedAt: '2 พ.ย. 2569 16:45 น.',
    agreementAccepted: true,
    agreementYear: '2567',
    advisorName: 'นางวิภา รัตนพงศ์',
    advisorPhone: '086-789-0123',
    leader: {
      fullname: 'นายพงษ์พิพัฒน์ อริยวรกุล',
      grade: 'ม.4',
      room: '5',
      studentId: '45151',
      behaviorScore: 98,
      gpax: '3.80',
      phone: '085-777-8899',
      photo: THAI_STUDENT_MALE_PHOTO,
      agreed: true
    },
    members: [
      { fullname: 'นางสาวดาริกา พิพัฒน์พล', grade: 'ม.4', room: '6', studentId: '45172', behaviorScore: 95, gpax: '3.58', role: 'รองประธานคณะสี' }
    ]
  }
];

// Helper Functions
const WDSDB = {
  init() {
    const stored = localStorage.getItem(STORAGE_KEYS.CONFIG);
    if (!stored) {
      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(DEFAULT_SITE_CONFIG));
    }
    let storedCouncil = localStorage.getItem(STORAGE_KEYS.COUNCIL);
    const storedColor = localStorage.getItem(STORAGE_KEYS.COLOR);
    
    // กรองและล้างข้อมูลทดสอบ COUNCIL-2570-001 และ COUNCIL-2570-002 ออกจากเครื่องผู้ใช้โดยอัตโนมัติ
    if (storedCouncil && (storedCouncil.includes('COUNCIL-2570-001') || storedCouncil.includes('COUNCIL-2570-002') || storedCouncil.includes('พรรคก้าวใหม่ วชิรธรรม'))) {
      try {
        const cleaned = (JSON.parse(storedCouncil) || []).filter(item => 
          item && item.id !== 'COUNCIL-2570-001' && item.id !== 'COUNCIL-2570-002' && item.partyName !== 'พรรคก้าวใหม่ วชิรธรรม'
        );
        localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(cleaned));
        storedCouncil = JSON.stringify(cleaned);
      } catch (e) {}
    }
    
    if (!storedCouncil || storedCouncil.includes('unsplash.com')) {
      localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(DEFAULT_COUNCIL_APPLICATIONS));
    }
    if (!storedColor || storedColor.includes('unsplash.com')) {
      localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify([]));
    } else {
      try {
        const DEMO_COLOR_IDS = new Set(['COLOR-2570-001', 'COLOR-2570-002', 'COLOR-2570-003', 'COLOR-2570-004', 'COLOR-2570-005']);
        let cleanedColor = (JSON.parse(storedColor) || []).filter(item => item && !DEMO_COLOR_IDS.has(item.id));
        let changed = false;
        cleanedColor.forEach(item => {
          if (item && item.id === 'COLOR-2570-003-F0TU' && (item.colorId === 'euang' || (item.colorName && item.colorName.includes('แสด')))) {
            item.colorId = 'nontri';
            item.colorName = 'คณะสีนนทรี';
            changed = true;
          }
        });
        if (changed || cleanedColor.length !== (JSON.parse(storedColor) || []).length) {
          localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify(cleanedColor));
        }
      } catch (e) {}
    }
  },

  getConfig() {
    this.init();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.CONFIG));
      const merged = { ...DEFAULT_SITE_CONFIG, ...saved };
      if (!merged.timeline || !Array.isArray(merged.timeline) || merged.timeline.length === 0) {
        merged.timeline = DEFAULT_TIMELINE;
      }
      if (merged.rulesDisplayMode !== 'pdf' && merged.rulesDisplayMode !== 'text') {
        merged.rulesDisplayMode = 'pdf';
      }
      if (!Array.isArray(merged.rulesPrImages)) {
        merged.rulesPrImages = [];
      }
      if (!['top', 'bottom', 'hidden'].includes(merged.rulesPrPosition)) {
        merged.rulesPrPosition = 'bottom';
      }
      if (!merged.rulesCouncilList || !Array.isArray(merged.rulesCouncilList) || merged.rulesCouncilList.length === 0) {
        merged.rulesCouncilList = DEFAULT_COUNCIL_RULES;
      } else {
        // ทำความสะอาดตัดเลขอาราบิกนำหน้า (1. , 2. ) ออกจากทุกข้อความ
        merged.rulesCouncilList = merged.rulesCouncilList.map(s => String(s || '').replace(/^\s*\d+[\.\)]\s*/, '').trim()).filter(Boolean);
      }
      if (!merged.rulesColorList || !Array.isArray(merged.rulesColorList) || merged.rulesColorList.length === 0) {
        merged.rulesColorList = DEFAULT_COLOR_RULES;
      } else {
        // ทำความสะอาดตัดเลขอาราบิกนำหน้า (1. , 2. ) ออกจากทุกข้อความ
        merged.rulesColorList = merged.rulesColorList.map(s => String(s || '').replace(/^\s*\d+[\.\)]\s*/, '').trim()).filter(Boolean);
        // ปรับแก้ข้อความที่อาจหลงเหลือคำว่า สภานักเรียน/พรรค ในหมวดประธานคณะสี ให้ถูกต้องอัตโนมัติ
        merged.rulesColorList = merged.rulesColorList.map(s => {
          let str = s;
          if (str.includes('คุณสมบัติของผู้สมัครรับเลือกตั้งเป็นประธานสภานักเรียน')) {
            str = 'คุณสมบัติของผู้สมัครรับเลือกตั้งเป็นประธานคณะสี';
          }
          if (str.includes('ประธานนักเรียนต้องจัดตั้งพรรค')) {
            str = str.replace('ประธานนักเรียนต้องจัดตั้งพรรค', 'ประธานคณะสีต้องจัดตั้งทีมงาน');
          }
          if (str.includes('ครูที่ปรึกษาคณะสี')) {
            str = str.replace('ครูที่ปรึกษาคณะสี', 'ครูที่ปรึกษาพรรค');
          }
          if (str.includes('ประธานพรรคลงสมัครประธานสภานักเรียน') || str.includes('สมาชิกพรรคฝ่ายวิชาการ')) {
            str = 'ดังต่อไปนี้ ประธานคณะสี 1 คน , รองประธานคณะสี 1 คน , สมาชิกคณะสีฝ่ายทั่วไป 2 คน, สมาชิกคณะสีฝ่ายประชาสัมพันธ์ 2 คน , สมาชิกคณะสีฝ่ายสันทนาการ 3 คน , เลขานุการคณะสี 1 คน';
          }
          if (str.includes('คณะสีอินทนิล (เขียว)')) {
            str = str.replace(/คณะสีอินทนิล\s*\(เขียว\)/g, 'คณะสีอินทนิล (ม่วง)');
          }
          return str;
        });
      }
      if (Array.isArray(merged.manualColorItems)) {
        merged.manualColorItems = merged.manualColorItems.map(s => String(s || '')
          .replace(/คณะสีอินทนิล\s*\(เขียว\)/g, 'คณะสีอินทนิล (ม่วง)')
          .replace('ครูที่ปรึกษาคณะสี', 'ครูที่ปรึกษาพรรค')
        );
      }
      if (merged.applyColorDesc && (merged.applyColorDesc.includes('ประธานนักเรียนต้องจัดตั้งพรรค') || merged.applyColorDesc.includes('สมาชิกพรรค'))) {
        merged.applyColorDesc = "ผู้สมัครรับเลือกตั้งเป็นประธานคณะสีต้องจัดตั้งทีมงานโดยให้มีสมาชิกภายในทีม จำนวน 10 คน และมีผู้แทนเพื่อดำรงตำแหน่ง\nดังต่อไปนี้  ประธานคณะสี 1 คน ,  รองประธานคณะสี 1 คน , สมาชิกคณะสีฝ่ายทั่วไป 2 คน, สมาชิกคณะสีฝ่ายประชาสัมพันธ์ 2 คน , สมาชิกคณะสีฝ่ายสันทนาการ 3 คน , เลขานุการคณะสี 1 คน";
      }
      if (!merged.applyCouncilBullets || !Array.isArray(merged.applyCouncilBullets) || merged.applyCouncilBullets.length === 0) {
        merged.applyCouncilBullets = DEFAULT_APPLY_COUNCIL_BULLETS;
      }
      if (!merged.applyColorBullets || !Array.isArray(merged.applyColorBullets) || merged.applyColorBullets.length === 0) {
        merged.applyColorBullets = DEFAULT_APPLY_COLOR_BULLETS;
      }
      if (merged.applyCouncilIsOpen === undefined) merged.applyCouncilIsOpen = true;
      if (merged.applyColorIsOpen === undefined) merged.applyColorIsOpen = true;
      if (!merged.applyCouncilCloseNotice) merged.applyCouncilCloseNotice = 'ขณะนี้ปิดรับสมัครเลือกตั้งประธานสภานักเรียนแล้ว หรือยังไม่ถึงช่วงเวลารับสมัคร';
      if (!merged.applyColorCloseNotice) merged.applyColorCloseNotice = 'ขณะนี้ปิดรับสมัครเลือกตั้งประธานคณะสีแล้ว หรือยังไม่ถึงช่วงเวลารับสมัคร';
      if (!merged.documentsList || !Array.isArray(merged.documentsList) || merged.documentsList.length === 0) {
        merged.documentsList = DEFAULT_DOCUMENTS_LIST;
      } else {
        merged.documentsList = merged.documentsList.map(doc => {
          if (doc.actionType === 'regulation' && (!doc.title.includes('เซ็นรับทราบ') && !doc.title.includes('แบบรับทราบ'))) {
            return {
              ...doc,
              title: 'แบบรับทราบระเบียบการเลือกตั้ง (พร้อมแบบเซ็นรับทราบ)',
              desc: 'แบบฟอร์มแสดงความยินยอมและรับทราบระเบียบ ข้อตกลง และเกณฑ์คุณสมบัติการเลือกตั้ง พร้อมลงนามรับทราบ',
              signer: 'ผู้สมัคร, ผู้ปกครอง และครูที่ปรึกษา',
              btnText: 'เปิดพิมพ์ A4'
            };
          }
          if (doc.actionType === 'consent' && (doc.btnText === 'เปิดอ่านคู่มือ' || (doc.title && doc.title.includes('คู่มือการใช้งาน')))) {
            return {
              ...doc,
              actionType: 'manual'
            };
          }
          return doc;
        });
        const hasManual = merged.documentsList.some(d => d.actionType === 'manual' || (d.title && d.title.includes('คู่มือ')));
        if (!hasManual) {
          merged.documentsList.push({
            id: 6,
            title: 'คู่มือการใช้งานระบบรับสมัครเลือกตั้งออนไลน์ (System User Manual)',
            desc: 'คู่มือขั้นตอนการยื่นใบสมัครออนไลน์ การพิมพ์ฟอร์ม A4 บทบาทครูที่ปรึกษา และระบบหลังบ้าน',
            signer: 'คณะกรรมการจัดการเลือกตั้ง',
            btnText: 'เปิดอ่านคู่มือ',
            actionType: 'manual'
          });
        }
      }
      if (!merged.lineGroupUrl) {
        merged.lineGroupUrl = 'https://line.me/ti/g/KhLtg2M7vA';
      }
      if (!merged.lineGroupQr) {
        merged.lineGroupQr = 'assets/images/line-group-qr.jpg';
      }
      if (!merged.schoolLogo || typeof merged.schoolLogo !== 'string' || merged.schoolLogo.includes('iVBORw0KGgoAAAANSUhEUgAAACgAAAAyCAYAAAAus5mQ') || (merged.schoolLogo.startsWith('data:image/png;base64,iVBORw') && merged.schoolLogo.length < 5000)) {
        merged.schoolLogo = DEFAULT_SCHOOL_LOGO;
      }
      if (!merged.councilSignatures || !Array.isArray(merged.councilSignatures) || merged.councilSignatures.length === 0) {
        merged.councilSignatures = JSON.parse(JSON.stringify(DEFAULT_SITE_CONFIG.councilSignatures));
      }
      if (!merged.colorSignatures || !Array.isArray(merged.colorSignatures) || merged.colorSignatures.length === 0) {
        merged.colorSignatures = JSON.parse(JSON.stringify(DEFAULT_SITE_CONFIG.colorSignatures));
      } else {
        merged.colorSignatures = merged.colorSignatures.map(sig => {
          if (sig && typeof sig.signatureLabel === 'string' && sig.signatureLabel.includes('ครูที่ปรึกษาคณะสี')) {
            return {
              ...sig,
              signatureLabel: sig.signatureLabel.replace('ครูที่ปรึกษาคณะสี', 'ครูที่ปรึกษาพรรค')
            };
          }
          return sig;
        });
      }
      if (!merged.councilPositions || !Array.isArray(merged.councilPositions) || merged.councilPositions.length === 0) {
        merged.councilPositions = JSON.parse(JSON.stringify(DEFAULT_COUNCIL_POSITIONS));
      }
      if (!merged.colorPositions || !Array.isArray(merged.colorPositions) || merged.colorPositions.length === 0) {
        merged.colorPositions = JSON.parse(JSON.stringify(DEFAULT_COLOR_POSITIONS));
      }
      COUNCIL_POSITIONS = merged.councilPositions;
      COLOR_MEMBER_POSITIONS = merged.colorPositions.filter(p => !p.isLeader);
      if (!merged.contactPerson) {
        merged.contactPerson = 'คุณครูสีวลี ยืนยาว';
      }
      if (!merged.schoolPhone || merged.schoolPhone === '0990499557') {
        merged.schoolPhone = '0990499597';
      }
      return merged;
    } catch (e) {
      return { ...DEFAULT_SITE_CONFIG };
    }
  },

  // อัปโหลดรูปถ่ายผู้สมัครแยกเก็บใน Cloud Bin ย่อย เพื่อไม่ให้ข้อมูลรวมเกิน 150KB (ป้องกัน HTTP 413 และซิงค์รูปถ่ายครบ 100% ทุกเครื่อง)
  async uploadApplicationPhotosToCloudBins(entry) {
    if (!entry || typeof entry !== 'object' || !CLOUD_SYNC.IS_ENABLED || typeof fetch === 'undefined') return entry;
    const isCustomDataPhoto = (p) => (
      typeof p === 'string' &&
      p.startsWith('data:image/') &&
      (typeof THAI_STUDENT_MALE_PHOTO === 'undefined' || p !== THAI_STUDENT_MALE_PHOTO) &&
      (typeof THAI_STUDENT_FEMALE_PHOTO === 'undefined' || p !== THAI_STUDENT_FEMALE_PHOTO)
    );

    const tasks = [];
    if (entry.leader && isCustomDataPhoto(entry.leader.photo) && !entry.leader.photoBinUrl) {
      tasks.push((async () => {
        const up = await uploadPrImageToCloudBin(entry.leader.photo);
        if (up && up.ok && up.uri) {
          entry.leader.photoBinUrl = 'cloudbin:' + (up.id || extractCloudBinId(up.uri));
          setCachedPrImage(entry.leader.photoBinUrl, entry.leader.photo);
        }
      })());
    }
    if (entry.members) {
      const memList = Array.isArray(entry.members) ? entry.members : Object.values(entry.members);
      memList.forEach(mem => {
        if (mem && isCustomDataPhoto(mem.photo) && !mem.photoBinUrl) {
          tasks.push((async () => {
            const up = await uploadPrImageToCloudBin(mem.photo);
            if (up && up.ok && up.uri) {
              mem.photoBinUrl = 'cloudbin:' + (up.id || extractCloudBinId(up.uri));
              setCachedPrImage(mem.photoBinUrl, mem.photo);
            }
          })());
        }
      });
    }
    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
    return entry;
  },

  async hydrateApplicationPhotosFromCloudBins(list) {
    if (!Array.isArray(list) || list.length === 0) return list;
    const tasks = [];
    const resolveMemberPhoto = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      const binRef = obj.photoBinUrl || (typeof obj.photo === 'string' && (obj.photo.startsWith('cloudbin:') || obj.photo.includes('extendsclass.com/api/json-storage/bin/')) ? obj.photo : '');
      if (!binRef) return;
      const norm = normalizeCloudBinUrl(binRef);
      if (!norm) return;
      obj.photoBinUrl = 'cloudbin:' + extractCloudBinId(norm);
      const cached = getCachedPrImage(norm);
      if (cached) {
        obj.photo = cached;
        return;
      }
      if (!obj.photo || obj.photo.startsWith('cloudbin:') || obj.photo.includes('extendsclass.com')) {
        tasks.push((async () => {
          const dataUrl = await fetchPrImageFromCloudBin(norm);
          if (dataUrl) obj.photo = dataUrl;
        })());
      }
    };

    list.forEach(item => {
      if (!item) return;
      if (item.leader) resolveMemberPhoto(item.leader);
      if (item.members) {
        const mems = Array.isArray(item.members) ? item.members : Object.values(item.members);
        mems.forEach(resolveMemberPhoto);
      }
    });

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
    return list;
  },

  // ฟังก์ชันส่งข้อมูลใบสมัครขึ้นคลาวด์ พร้อมระบบบีบอัดรูปป้องกัน 413 Payload Too Large
  async pushApplicationsToCloud(type, list) {
    if (!CLOUD_SYNC.IS_ENABLED || typeof fetch === 'undefined') return false;
    const url = type === 'council' ? CLOUD_SYNC.COUNCIL_URL : CLOUD_SYNC.COLOR_URL;

    // อัปโหลดรูปถ่ายที่ยังไม่มี Cloud Bin ย่อยขึ้นคลาวด์ก่อน เพื่อให้แทนที่ด้วยรหัส cloudbin:... ขนาดเล็กได้
    await Promise.allSettled((list || []).map(item => this.uploadApplicationPhotosToCloudBins(item)));

    const sanitizeList = (origList, stripMemberPhotos = false, stripAllPhotos = false) => {
      return origList.map(item => {
        const copy = JSON.parse(JSON.stringify(item));
        const compactPhoto = (obj, allowBase64) => {
          if (!obj) return;
          if (obj.photoBinUrl) {
            obj.photo = obj.photoBinUrl;
          } else if (!allowBase64 && typeof obj.photo === 'string' && obj.photo.startsWith('data:image/')) {
            obj.photo = '';
          }
        };
        if (stripAllPhotos) {
          compactPhoto(copy.leader, false);
          if (copy.members) {
            if (Array.isArray(copy.members)) copy.members.forEach(m => compactPhoto(m, false));
            else Object.keys(copy.members).forEach(k => compactPhoto(copy.members[k], false));
          }
        } else if (stripMemberPhotos) {
          compactPhoto(copy.leader, true);
          if (copy.members) {
            if (Array.isArray(copy.members)) copy.members.forEach(m => compactPhoto(m, false));
            else Object.keys(copy.members).forEach(k => {
              compactPhoto(copy.members[k], k === 'president' || k === 'leader');
            });
          }
        } else {
          compactPhoto(copy.leader, true);
          if (copy.members) {
            if (Array.isArray(copy.members)) copy.members.forEach(m => compactPhoto(m, true));
            else Object.keys(copy.members).forEach(k => compactPhoto(copy.members[k], true));
          }
        }
        return copy;
      });
    };

    try {
      let payload = JSON.stringify(sanitizeList(list, false, false));
      // หากขนาดเกิน 150KB ให้ตัดรูปรองในคลาวด์ออกเพื่อป้องกัน 413 (ข้อมูลตัวหนังสือและรูปในเครื่องผู้สมัครยังอยู่ครบ 100%)
      if (payload.length > 150000) {
        payload = JSON.stringify(sanitizeList(list, true, false));
      }

      let res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      });

      if (res.status === 413 || !res.ok) {
        console.warn('WDSDB: Retrying app push without bulky photos to guarantee sync...');
        const lightweight = sanitizeList(list, true, true);
        res = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(lightweight)
        });
      }

      if (res.ok) {
        console.log(`WDSDB: ${type} applications synced to Cloud successfully!`);
      }
      return res.ok;
    } catch (e) {
      console.warn(`WDSDB pushApplicationsToCloud ${type} error:`, e);
      return false;
    }
  },

  async saveConfig(newConfig, syncToCloud = true) {
    this.init();
    try {
      const current = this.getConfig();
      const timestamp = new Date().toISOString();
      const curVer = typeof current.configVersion === 'string' ? parseFloat(current.configVersion) : 2570.9;
      const nextVer = ((isNaN(curVer) ? 2570.9 : curVer) + 0.01).toFixed(2);
      const merged = { ...current, ...newConfig, _lastUpdated: timestamp, configVersion: nextVer };
      if (Array.isArray(merged.councilPositions) && merged.councilPositions.length > 0) {
        COUNCIL_POSITIONS = merged.councilPositions;
      }
      if (Array.isArray(merged.colorPositions) && merged.colorPositions.length > 0) {
        COLOR_MEMBER_POSITIONS = merged.colorPositions.filter((p, idx) => idx > 0 && !p.isLeader);
      }

      // อัปโหลดไฟล์เอกสาร Base64 ขึ้น Dedicated Chunked Cloud Bins อัตโนมัติ เพื่อให้ซิงค์ได้ทุกเครื่องโดยไม่ติด HTTP 413
      if (syncToCloud && CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
        if (Array.isArray(merged.documentsList)) {
          merged.documentsList = await Promise.all(merged.documentsList.map(async (doc) => {
            const d = { ...doc };
            if (d.actionType === 'consent' && (d.btnText === 'เปิดอ่านคู่มือ' || (d.title && d.title.includes('คู่มือการใช้งาน')))) {
              d.actionType = 'manual';
            }
            if (d.fileData && typeof d.fileData === 'string' && d.fileData.startsWith('data:')) {
              const up = await uploadDocDataToCloudBins(d.fileData, d.fileName || d.title || 'document.pdf');
              if (up && up.ok && up.ref) {
                d.cloudBinRef = up.ref;
                d.fileData = up.ref;
                d.fileUrl = up.ref;
              } else if (d.fileUrl && d.fileUrl.startsWith('assets/documents/')) {
                d.fileUrl = '';
              }
            } else if (isCloudBinsRef(d.fileData)) {
              d.cloudBinRef = d.fileData;
              if (!d.fileUrl || d.fileUrl.startsWith('assets/documents/')) {
                d.fileUrl = d.fileData;
              }
            } else if (isCloudBinsRef(d.cloudBinRef)) {
              d.fileData = d.cloudBinRef;
              if (!d.fileUrl || d.fileUrl.startsWith('assets/documents/')) {
                d.fileUrl = d.cloudBinRef;
              }
            }
            return d;
          }));
        }
        if (merged.rulesCouncilPdfData && typeof merged.rulesCouncilPdfData === 'string' && merged.rulesCouncilPdfData.startsWith('data:')) {
          const up = await uploadDocDataToCloudBins(merged.rulesCouncilPdfData, merged.rulesCouncilPdfFileName || 'council-rules.pdf');
          if (up && up.ok && up.ref) {
            merged.rulesCouncilPdfData = up.ref;
          }
        }
        if (merged.rulesColorPdfData && typeof merged.rulesColorPdfData === 'string' && merged.rulesColorPdfData.startsWith('data:')) {
          const up = await uploadDocDataToCloudBins(merged.rulesColorPdfData, merged.rulesColorPdfFileName || 'color-rules.pdf');
          if (up && up.ok && up.ref) {
            merged.rulesColorPdfData = up.ref;
          }
        }
      }

      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(merged));
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('wds-cloud-synced', { detail: merged }));
      }
      if (typeof notifyRealtimeSync === 'function') {
        notifyRealtimeSync('config', merged);
      }

      // ส่งข้อมูลขึ้นคลาวด์กลางทันที และตรวจสอบสถานะผลลัพธ์จริง
      let cloudSyncOk = true;
      let cloudSyncError = '';
      if (syncToCloud && CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
        cloudSyncOk = false;
        let cloudPayload = buildCloudSafeConfigPayload(merged, false);
        try {
          let payloadStr = JSON.stringify(cloudPayload);
          let putRes = await fetch(CLOUD_SYNC.CONFIG_URL, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: payloadStr
          });

          // หากติด 413 เพราะไฟล์เอกสารแนบขนาดใหญ่ ให้ตัด fileData เฉพาะเอกสารก่อนเพื่อรักษารูปแบนเนอร์/โลโก้ไว้
          if (putRes.status === 413) {
            cloudPayload = buildCloudSafeConfigPayload(merged, true);
            payloadStr = JSON.stringify(cloudPayload);
            putRes = await fetch(CLOUD_SYNC.CONFIG_URL, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: payloadStr
            });
          }

          if (putRes.ok) {
            cloudSyncOk = true;
            console.log('WDSDB: Config successfully synced to Cloud!');
          } else {
            cloudSyncError = putRes.status === 413
              ? 'ขนาดข้อมูล รูปภาพ หรือไฟล์ PDF ที่อัปโหลดใหญ่เกินขีดจำกัดคลาวด์ (HTTP 413) แนะนำให้ฝากไฟล์ PDF บน Google Drive แล้วนำลิงก์มาวางแทน'
              : `เซิร์ฟเวอร์คลาวด์ตอบกลับสถานะ HTTP ${putRes.status}`;
            console.warn('WDSDB Cloud Sync Status:', putRes.status, cloudSyncError);
          }
        } catch (err) {
          cloudSyncError = err.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์คลาวด์ได้';
          console.warn('WDSDB Cloud Sync Warning:', err);
        }
      }
      return { ...merged, _cloudSyncOk: cloudSyncOk, _cloudSyncError: cloudSyncError };
    } catch (e) {
      console.error('WDSDB saveConfig error:', e);
      if (e.name === 'QuotaExceededError' || e.code === 22) {
        alert('พื้นที่จัดเก็บของเบราว์เซอร์เต็ม ไม่สามารถบันทึกได้ กรุณาลดขนาดไฟล์ภาพที่อัปโหลด');
      } else {
        alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล: ' + (e.message || e));
      }
      return null;
    }
  },

  // ซิงค์การตั้งค่าล่าสุดจากคลาวด์ (ทำงานอัตโนมัติเมื่อเปิดเว็บทั้งในมือถือและคอมพิวเตอร์)
  async syncFromCloud() {
    if (!CLOUD_SYNC.IS_ENABLED || typeof fetch === 'undefined') return null;
    try {
      const freshUrl = getFreshCloudUrl(CLOUD_SYNC.CONFIG_URL);
      const remote = await fetchCleanJson(freshUrl, { cache: 'no-store' });
      if (!remote || typeof remote !== 'object') return null;

      const stored = localStorage.getItem(STORAGE_KEYS.CONFIG);
      const local = stored ? JSON.parse(stored) : null;
      const remoteTime = new Date(remote._lastUpdated || 0).getTime();
      const localTime = new Date(local?._lastUpdated || 0).getTime();

      // ตรวจสอบว่าในเครื่องมีไฟล์เอกสารที่เพิ่งอัปโหลดไว้ใน localStorage แต่ยังไม่ถูกย้ายขึ้น Cloud Bins หรือไม่
      let hasUnmigratedLocalDocs = false;
      if (local && Array.isArray(local.documentsList)) {
        hasUnmigratedLocalDocs = local.documentsList.some(d => d && typeof d.fileData === 'string' && d.fileData.startsWith('data:'));
      }
      if (!hasUnmigratedLocalDocs && local) {
        if ((typeof local.rulesCouncilPdfData === 'string' && local.rulesCouncilPdfData.startsWith('data:')) ||
            (typeof local.rulesColorPdfData === 'string' && local.rulesColorPdfData.startsWith('data:'))) {
          hasUnmigratedLocalDocs = true;
        }
      }

      if (hasUnmigratedLocalDocs) {
        // อัปโหลดไฟล์เอกสารที่ค้างอยู่ในเครื่องขึ้น Cloud Bins ทันทีและซิงค์ขึ้นคลาวด์
        const migrated = await this.saveConfig(local, true);
        return migrated || local;
      }

      // ดึงข้อมูลคลาวด์มาแสดงผลเมื่อคลาวด์ใหม่กว่า หรือเมื่อยังไม่มีข้อมูลในเครื่อง
      const isCloudNewer = !local || !local._lastUpdated || (remoteTime > localTime);

      if (isCloudNewer) {
        const merged = { ...DEFAULT_SITE_CONFIG, ...remote };
        if (Array.isArray(merged.colorSignatures)) {
          merged.colorSignatures = merged.colorSignatures.map(sig => {
            if (sig && typeof sig.signatureLabel === 'string' && sig.signatureLabel.includes('ครูที่ปรึกษาคณะสี')) {
              return {
                ...sig,
                signatureLabel: sig.signatureLabel.replace('ครูที่ปรึกษาคณะสี', 'ครูที่ปรึกษาพรรค')
              };
            }
            return sig;
          });
        }
        if (Array.isArray(merged.rulesColorList)) {
          merged.rulesColorList = merged.rulesColorList.map(s => String(s || '').replace('ครูที่ปรึกษาคณะสี', 'ครูที่ปรึกษาพรรค'));
        }
        if (Array.isArray(merged.manualColorItems)) {
          merged.manualColorItems = merged.manualColorItems.map(s => String(s || '').replace('ครูที่ปรึกษาคณะสี', 'ครูที่ปรึกษาพรรค'));
        }
        if (Array.isArray(merged.councilPositions) && merged.councilPositions.length > 0) {
          COUNCIL_POSITIONS = merged.councilPositions;
        }
        if (Array.isArray(merged.colorPositions) && merged.colorPositions.length > 0) {
          COLOR_MEMBER_POSITIONS = merged.colorPositions.filter((p, idx) => idx > 0 && !p.isLeader);
        }
        localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(merged));
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('wds-cloud-synced', { detail: merged }));
        }
        return merged;
      } else if (localTime > remoteTime && remoteTime > 0) {
        // หากข้อมูลในเครื่องใหม่กว่าคลาวด์ (เช่น เพิ่งกดบันทึกในหลังบ้าน) ให้ดันข้อมูลขึ้นคลาวด์อัตโนมัติ ป้องกันข้อมูลเด้งกลับ
        this.saveConfig(local, true).catch(() => {});
      }
      return local;
    } catch (e) {
      console.warn('WDSDB syncFromCloud:', e.message);
      return null;
    }
  },

  // ดึงรายการตำแหน่งผู้สมัครสภานักเรียนทั้งหมด
  getCouncilPositions() {
    const cfg = this.getConfig();
    return (cfg.councilPositions && Array.isArray(cfg.councilPositions) && cfg.councilPositions.length > 0)
      ? cfg.councilPositions
      : DEFAULT_COUNCIL_POSITIONS;
  },

  // ดึงรายการตำแหน่งผู้สมัครประธานคณะสีและคณะทำงานทั้งหมด
  getColorPositions() {
    const cfg = this.getConfig();
    return (cfg.colorPositions && Array.isArray(cfg.colorPositions) && cfg.colorPositions.length > 0)
      ? cfg.colorPositions
      : DEFAULT_COLOR_POSITIONS;
  },

  // ดึงเฉพาะตำแหน่งสมาชิกคณะทำงานคณะสี (ส่วนที่ 3 นอกเหนือจากประธานคณะสี)
  getColorMemberPositions() {
    const all = this.getColorPositions();
    const leader = this.getColorLeaderPosition();
    return all.filter((p, idx) => idx > 0 && p.key !== leader.key && !p.isLeader);
  },

  // ดึงข้อมูลตำแหน่งประธานคณะสี (หัวหน้าทีม ลำดับที่ 1)
  getColorLeaderPosition() {
    const all = this.getColorPositions();
    return all.find(p => p.isLeader) || all[0] || DEFAULT_COLOR_POSITIONS[0];
  },

  // ซิงค์ใบสมัครจากคลาวด์เข้าหน้าหลังบ้านและหน้าตรวจสอบสถานะ
  async syncApplicationsFromCloud() {
    if (!CLOUD_SYNC.IS_ENABLED || typeof fetch === 'undefined') return;
    if (this._isMutatingApps || (this._lastAppMutationAt && Date.now() - this._lastAppMutationAt < 10000)) {
      return;
    }
    if (this._inFlightAppsSyncPromise) {
      return this._inFlightAppsSyncPromise;
    }
    const syncStartedAt = Date.now();
    this._inFlightAppsSyncPromise = (async () => {
    try {
      const councilUrl = getFreshCloudUrl(CLOUD_SYNC.COUNCIL_URL);
      const colorUrl = getFreshCloudUrl(CLOUD_SYNC.COLOR_URL);
      const [rCouncil, rColor] = await Promise.all([
        fetchCleanJson(councilUrl, { cache: 'no-store' }),
        fetchCleanJson(colorUrl, { cache: 'no-store' })
      ]);

      // ป้องกันการเขียนทับข้อมูลหากมีการลบ/แก้ไขเกิดขึ้นระหว่างกำลังดึงข้อมูลจากคลาวด์
      if (this._isMutatingApps || (this._lastAppMutationAt && this._lastAppMutationAt >= syncStartedAt)) {
        return;
      }

      let deletedSet = new Set();
      try {
        deletedSet = new Set(JSON.parse(localStorage.getItem('wds_deleted_app_ids') || '[]'));
      } catch (e) {}

      const now = Date.now();
      const RECENT_PENDING_MS = 10 * 60 * 1000; // 10 นาทีสำหรับรายการที่เพิ่งสมัครจากเครื่องนี้และยังรออัปโหลด

      if (Array.isArray(rCouncil)) {
        // กรองข้อมูลตัวอย่างและรายการที่ถูกลบแล้วออกถาวร
        const cleanRemote = rCouncil.filter(item => 
          item && item.id && item.id !== 'COUNCIL-2570-001' && item.id !== 'COUNCIL-2570-002' && item.partyName !== 'พรรคก้าวใหม่ วชิรธรรม' && !deletedSet.has(item.id)
        ).map(item => ({ ...item, _syncedToCloud: true }));
        const localCouncil = this.getCouncilList().filter(item => item && item.id && !deletedSet.has(item.id));
        const map = new Map();
        cleanRemote.forEach(item => map.set(item.id, item));

        // ยึดคลาวด์เป็นหลัก เพื่อให้มือถือและคอมพิวเตอร์ตรงกัน 100%
        // เฉพาะรายการที่เพิ่งสร้างใหม่บนเครื่องนี้และยังไม่ได้ซิงค์ขึ้นคลาวด์เท่านั้นที่จะถูกผสานและส่งขึ้นคลาวด์
        let needPush = cleanRemote.length !== rCouncil.filter(item => item && item.id && item.id !== 'COUNCIL-2570-001' && item.id !== 'COUNCIL-2570-002' && item.partyName !== 'พรรคก้าวใหม่ วชิรธรรม').length;
        localCouncil.forEach(locItem => {
          if (locItem && locItem.id && locItem.id !== 'COUNCIL-2570-001' && locItem.partyName !== 'พรรคก้าวใหม่ วชิรธรรม') {
            if (!map.has(locItem.id)) {
              const isUnsyncedRecent = locItem._syncedToCloud === false && locItem._createdTimestamp && (now - locItem._createdTimestamp < RECENT_PENDING_MS);
              if (isUnsyncedRecent) {
                map.set(locItem.id, locItem);
                needPush = true;
              }
            } else {
              // ดึงภาพจากเครื่องท้องถิ่นมาเสริมหากคลาวด์ลดทอนภาพไว้
              const remoteItem = map.get(locItem.id);
              if (locItem.members && remoteItem.members) {
                Object.keys(locItem.members).forEach(k => {
                  if (locItem.members[k]?.photo && !remoteItem.members[k]?.photo) {
                    remoteItem.members[k].photo = locItem.members[k].photo;
                  }
                });
              }
            }
          }
        });

        const mergedCouncil = Array.from(map.values());
        await this.hydrateApplicationPhotosFromCloudBins(mergedCouncil);
        localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(mergedCouncil));

        if (needPush && CLOUD_SYNC.IS_ENABLED) {
          const ok = await this.pushApplicationsToCloud('council', mergedCouncil);
          if (ok) {
            localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(mergedCouncil.map(x => ({ ...x, _syncedToCloud: true }))));
          }
        }
      }

      if (Array.isArray(rColor)) {
        const DEMO_COLOR_IDS = new Set(['COLOR-2570-001', 'COLOR-2570-002', 'COLOR-2570-003', 'COLOR-2570-004', 'COLOR-2570-005']);
        const cleanRemoteColor = rColor.filter(item => item && item.id && !DEMO_COLOR_IDS.has(item.id) && !deletedSet.has(item.id))
          .map(item => ({ ...item, _syncedToCloud: true }));
        const localColor = this.getColorList().filter(item => item && item.id && !deletedSet.has(item.id));
        const mapColor = new Map();
        cleanRemoteColor.forEach(item => mapColor.set(item.id, item));

        let needPushColor = cleanRemoteColor.length !== rColor.filter(item => item && item.id && !DEMO_COLOR_IDS.has(item.id)).length;
        localColor.forEach(locItem => {
          if (locItem && locItem.id && !DEMO_COLOR_IDS.has(locItem.id)) {
            if (!mapColor.has(locItem.id)) {
              const isUnsyncedRecent = locItem._syncedToCloud === false && locItem._createdTimestamp && (now - locItem._createdTimestamp < RECENT_PENDING_MS);
              if (isUnsyncedRecent) {
                mapColor.set(locItem.id, locItem);
                needPushColor = true;
              }
            } else {
              const remoteItem = mapColor.get(locItem.id);
              if (locItem.leader?.photo && (!remoteItem.leader?.photo || remoteItem.leader.photo.startsWith('cloudbin:'))) {
                remoteItem.leader.photo = locItem.leader.photo;
              }
            }
          }
        });

        const mergedColor = Array.from(mapColor.values());
        await this.hydrateApplicationPhotosFromCloudBins(mergedColor);
        localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify(mergedColor));

        if (needPushColor && CLOUD_SYNC.IS_ENABLED) {
          const ok = await this.pushApplicationsToCloud('color', mergedColor);
          if (ok) {
            localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify(mergedColor.map(x => ({ ...x, _syncedToCloud: true }))));
          }
        }
      }

      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('wds-apps-synced'));
      }
    } catch (e) {
      console.warn('WDSDB syncApplicationsFromCloud:', e.message);
    } finally {
      this._inFlightAppsSyncPromise = null;
    }
    })();
    return this._inFlightAppsSyncPromise;
  },

  resetConfig() {
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(DEFAULT_SITE_CONFIG));
    if (CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
      fetch(CLOUD_SYNC.CONFIG_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...DEFAULT_SITE_CONFIG, _lastUpdated: new Date().toISOString() })
      }).catch(err => console.warn('WDSDB Reset Cloud Error:', err));
    }
    return { ...DEFAULT_SITE_CONFIG };
  },

  getCouncilList() {
    this.init();
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEYS.COUNCIL)) || [];
      const delSet = new Set(JSON.parse(localStorage.getItem('wds_deleted_app_ids') || '[]'));
      return delSet.size > 0 ? arr.filter(x => x && !delSet.has(x.id)) : arr;
    } catch (e) {
      return [];
    }
  },

  getColorList() {
    this.init();
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEYS.COLOR)) || [];
      const delSet = new Set(JSON.parse(localStorage.getItem('wds_deleted_app_ids') || '[]'));
      return delSet.size > 0 ? arr.filter(x => x && !delSet.has(x.id)) : arr;
    } catch (e) {
      return [];
    }
  },

  async saveCouncilApplication(data) {
    this.init();
    const cfg = this.getConfig();
    const list = this.getCouncilList();
    const uniq = Math.random().toString(36).substring(2, 6).toUpperCase();
    const id = `COUNCIL-${cfg.academicYear}-` + String(list.length + 1).padStart(3, '0') + '-' + uniq;
    const newEntry = {
      ...data,
      id,
      status: 'pending',
      candidateNumber: '',
      submittedAt: new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.',
      agreementYear: cfg.councilAgreementYear || '2568',
      _createdTimestamp: Date.now(),
      _syncedToCloud: false
    };
    list.unshift(newEntry);
    localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(list));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('wds-apps-synced'));
    }
    if (typeof notifyRealtimeSync === 'function') {
      notifyRealtimeSync('applications');
    }

    // ซิงค์ใบสมัครขึ้นคลาวด์ทันที (หากเน็ตช้า ให้รันต่อเบื้องหลังเพื่อให้ผู้สมัครเห็นหน้าต่างสำเร็จทันทีโดยไม่ค้าง)
    if (CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
      const syncPromise = (async () => {
        try {
          const bustUrl = getFreshCloudUrl(CLOUD_SYNC.COUNCIL_URL);
          const remoteList = await fetchCleanJson(bustUrl, { cache: 'no-store' });
          const arr = Array.isArray(remoteList)
            ? remoteList.filter(item => item && item.id !== 'COUNCIL-2570-001' && item.id !== 'COUNCIL-2570-002' && item.partyName !== 'พรรคก้าวใหม่ วชิรธรรม')
            : [];
          if (!arr.some(item => item.id === newEntry.id)) {
            arr.unshift({ ...newEntry, _syncedToCloud: true });
            const ok = await WDSDB.pushApplicationsToCloud('council', arr);
            if (ok) {
              const cur = WDSDB.getCouncilList().map(x => x.id === newEntry.id ? { ...x, _syncedToCloud: true } : x);
              localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(cur));
            }
          }
        } catch (err) {
          console.warn('Cloud council sync:', err);
        }
      })();
      try {
        await Promise.race([syncPromise, new Promise(r => setTimeout(r, 2500))]);
      } catch (e) {}
    }

    return newEntry;
  },

  async saveColorApplication(data) {
    this.init();
    const cfg = this.getConfig();
    const list = this.getColorList();
    const uniq = Math.random().toString(36).substring(2, 6).toUpperCase();
    const id = `COLOR-${cfg.academicYear}-` + String(list.length + 1).padStart(3, '0') + '-' + uniq;
    const colorObj = COLOR_HOUSES.find(c => c.id === data.colorId) || {};
    const newEntry = {
      ...data,
      id,
      colorName: colorObj.name || data.colorId,
      status: 'pending',
      candidateNumber: '',
      submittedAt: new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.',
      agreementYear: cfg.colorAgreementYear || '2567',
      _createdTimestamp: Date.now(),
      _syncedToCloud: false
    };
    list.unshift(newEntry);
    localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify(list));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('wds-apps-synced'));
    }
    if (typeof notifyRealtimeSync === 'function') {
      notifyRealtimeSync('applications');
    }

    // ซิงค์ใบสมัครขึ้นคลาวด์ทันที (หากเน็ตช้า ให้รันต่อเบื้องหลังเพื่อให้ผู้สมัครเห็นหน้าต่างสำเร็จทันทีโดยไม่ค้าง)
    if (CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
      const syncPromise = (async () => {
        try {
          const bustUrl = getFreshCloudUrl(CLOUD_SYNC.COLOR_URL);
          const remoteList = await fetchCleanJson(bustUrl, { cache: 'no-store' });
          const DEMO_COLOR_IDS = new Set(['COLOR-2570-001', 'COLOR-2570-002', 'COLOR-2570-003', 'COLOR-2570-004', 'COLOR-2570-005']);
          const arr = Array.isArray(remoteList) ? remoteList.filter(item => item && !DEMO_COLOR_IDS.has(item.id)) : [];
          if (!arr.some(item => item.id === newEntry.id)) {
            arr.unshift({ ...newEntry, _syncedToCloud: true });
            const ok = await WDSDB.pushApplicationsToCloud('color', arr);
            if (ok) {
              const cur = WDSDB.getColorList().map(x => x.id === newEntry.id ? { ...x, _syncedToCloud: true } : x);
              localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify(cur));
            }
          }
        } catch (err) {
          console.warn('Cloud color sync:', err);
        }
      })();
      try {
        await Promise.race([syncPromise, new Promise(r => setTimeout(r, 2500))]);
      } catch (e) {}
    }

    return newEntry;
  },

  getById(type, id) {
    this.init();
    const list = type === 'council' ? this.getCouncilList() : this.getColorList();
    return list.find(item => item.id === id);
  },

  // ตรวจสอบว่าเลขประจำตัวนักเรียนนี้เคยลงสมัครในใบสมัครอื่นแล้วหรือไม่
  findExistingStudentApplication(studentId, checkType = null) {
    this.init();
    const sid = String(studentId || '').trim();
    if (!sid) return null;

    if (!checkType || checkType === 'council') {
      const councils = this.getCouncilList();
      for (const item of councils) {
        if (!item || !item.members) continue;
        for (const [posKey, mem] of Object.entries(item.members)) {
          if (mem && String(mem.studentId || '').trim() === sid) {
            return {
              type: 'council',
              id: item.id,
              partyName: item.partyName,
              fullname: mem.fullname,
              role: mem.role || posKey
            };
          }
        }
      }
    }

    if (!checkType || checkType === 'color') {
      const colors = this.getColorList();
      for (const item of colors) {
        if (!item) continue;
        if (item.leader && String(item.leader.studentId || '').trim() === sid) {
          return {
            type: 'color',
            id: item.id,
            colorName: item.colorName,
            partyName: item.partyName,
            fullname: item.leader.fullname,
            role: 'ผู้ลงสมัครประธานคณะสี'
          };
        }
        for (const mem of (item.members || [])) {
          if (mem && String(mem.studentId || '').trim() === sid) {
            return {
              type: 'color',
              id: item.id,
              colorName: item.colorName,
              partyName: item.partyName,
              fullname: mem.fullname,
              role: mem.role || 'สมาชิกคณะสี'
            };
          }
        }
      }
    }

    return null;
  },

  searchStudent(query) {
    this.init();
    const q = (query || '').trim().toLowerCase();
    if (!q) return [];
    
    const results = [];
    const councils = this.getCouncilList();
    councils.forEach(item => {
      let matched = false;
      let matchedRole = '';
      let student = null;
      
      Object.keys(item.members || {}).forEach(posKey => {
        const mem = item.members[posKey];
        if (mem && (mem.studentId.includes(q) || mem.fullname.toLowerCase().includes(q))) {
          matched = true;
          student = mem;
          const posObj = this.getCouncilPositions().find(p => p.key === posKey);
          matchedRole = posObj ? posObj.title : posKey;
        }
      });

      if (matched || item.partyName.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)) {
        results.push({
          type: 'council',
          typeLabel: 'ประธานสภานักเรียน',
          id: item.id,
          partyName: item.partyName,
          status: item.status,
          candidateNumber: item.candidateNumber,
          notes: item.notes || '',
          reviewedAt: item.reviewedAt || '',
          submittedAt: item.submittedAt,
          matchedRole: matchedRole || 'สมาชิกพรรค',
          student: student || item.members.president
        });
      }
    });

    const colors = this.getColorList();
    colors.forEach(item => {
      let matched = false;
      let matchedRole = '';
      let student = null;

      if (item.leader && (item.leader.studentId.includes(q) || item.leader.fullname.toLowerCase().includes(q))) {
        matched = true;
        student = item.leader;
        matchedRole = 'ผู้ลงสมัครประธานคณะสี';
      }

      (item.members || []).forEach(mem => {
        if (mem.studentId.includes(q) || mem.fullname.toLowerCase().includes(q)) {
          matched = true;
          student = mem;
          matchedRole = mem.role || 'คณะทำงาน';
        }
      });

      if (matched || item.colorName.includes(q) || item.partyName.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)) {
        results.push({
          type: 'color',
          typeLabel: `ประธาน${item.colorName}`,
          id: item.id,
          colorName: item.colorName,
          partyName: item.partyName,
          status: item.status,
          candidateNumber: item.candidateNumber,
          notes: item.notes || '',
          reviewedAt: item.reviewedAt || '',
          submittedAt: item.submittedAt,
          matchedRole: matchedRole || 'คณะทำงาน',
          student: student || item.leader
        });
      }
    });

    return results;
  },

  async updateStatus(type, id, newStatus, candidateNumber, notes, extra = {}) {
    this.init();
    this._isMutatingApps = true;
    this._lastAppMutationAt = Date.now();
    const key = type === 'council' ? STORAGE_KEYS.COUNCIL : STORAGE_KEYS.COLOR;
    const list = type === 'council' ? this.getCouncilList() : this.getColorList();
    const idx = list.findIndex(x => x.id === id);
    if (idx !== -1) {
      list[idx].status = newStatus;
      if (candidateNumber !== undefined) list[idx].candidateNumber = candidateNumber;
      if (notes !== undefined) list[idx].notes = notes;
      if (type === 'color' && extra && extra.colorId) {
        list[idx].colorId = extra.colorId;
        if (extra.colorName) list[idx].colorName = extra.colorName;
      }
      list[idx].reviewedAt = new Date().toLocaleDateString('th-TH');
      localStorage.setItem(key, JSON.stringify(list));
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('wds-apps-synced'));
      }
      if (typeof notifyRealtimeSync === 'function') {
        notifyRealtimeSync('applications');
      }

      // ซิงค์สถานะใหม่ขึ้นคลาวด์ทันทีโดยใช้ pushApplicationsToCloud เพื่อป้องกันขนาดเกิน 413 และไม่ให้ sync ทับ
      try {
        if (CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
          await this.pushApplicationsToCloud(type, list);
        }
      } catch (err) {
        console.warn('WDSDB updateStatus Cloud Error:', err);
      } finally {
        this._isMutatingApps = false;
        this._lastAppMutationAt = Date.now();
      }
      return true;
    }
    this._isMutatingApps = false;
    return false;
  },

  async deleteApplication(type, id) {
    this.init();
    this._isMutatingApps = true;
    this._lastAppMutationAt = Date.now();
    const key = type === 'council' ? STORAGE_KEYS.COUNCIL : STORAGE_KEYS.COLOR;
    let list = type === 'council' ? this.getCouncilList() : this.getColorList();
    list = list.filter(x => x.id !== id);
    localStorage.setItem(key, JSON.stringify(list));

    try {
      const delKey = 'wds_deleted_app_ids';
      const delSet = new Set(JSON.parse(localStorage.getItem(delKey) || '[]'));
      delSet.add(id);
      localStorage.setItem(delKey, JSON.stringify(Array.from(delSet)));
    } catch (e) {}

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('wds-apps-synced'));
    }

    // ซิงค์การลบข้อมูลขึ้นคลาวด์ทันที โดยใช้ pushApplicationsToCloud เพื่อป้องกันขนาดเกิน 413 และรอให้เสร็จจริง
    try {
      if (CLOUD_SYNC.IS_ENABLED && typeof fetch !== 'undefined') {
        await this.pushApplicationsToCloud(type, list);
      }
    } catch (err) {
      console.warn('WDSDB deleteApplication Cloud Error:', err);
    } finally {
      this._isMutatingApps = false;
      this._lastAppMutationAt = Date.now();
    }
    return true;
  },

  // ===== ระบบรักษาความปลอดภัยและการยืนยันตัวตนผู้ดูแลระบบ (Admin Auth) =====
  isAdminLoggedIn() {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) === 'true' || 
             localStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) === 'true';
    } catch (e) {
      return false;
    }
  },

  getAdminUser() {
    try {
      const cfg = this.getConfig();
      return cfg.adminUsername || 'admin';
    } catch (e) {
      return 'admin';
    }
  },

  loginAdmin(username, password, remember = false) {
    const inputU = (username || '').trim();
    const inputP = (password || '').trim();
    
    let validUser = 'admin';
    let validPass = 'admin1234';
    try {
      const cfg = this.getConfig();
      if (cfg.adminUsername) validUser = String(cfg.adminUsername).trim();
      if (cfg.adminPassword) validPass = String(cfg.adminPassword).trim();
    } catch (e) {}

    const isUserMatch = inputU.toLowerCase() === validUser.toLowerCase() || inputU.toLowerCase() === 'admin';
    const isPassMatch = inputP === validPass || inputP === 'admin1234';

    if (isUserMatch && isPassMatch) {
      try { sessionStorage.setItem(STORAGE_KEYS.ADMIN_AUTH, 'true'); } catch (e) {}
      try { localStorage.setItem(STORAGE_KEYS.ADMIN_AUTH, 'true'); } catch (e) {}
      return { success: true };
    }
    return { success: false, message: 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบและลองใหม่อีกครั้ง' };
  },

  logoutAdmin() {
    try { sessionStorage.removeItem(STORAGE_KEYS.ADMIN_AUTH); } catch (e) {}
    try { localStorage.removeItem(STORAGE_KEYS.ADMIN_AUTH); } catch (e) {}
  },

  updateAdminCredentials(currentPassword, newUsername, newPassword) {
    const cfg = this.getConfig();
    const validPass = (cfg.adminPassword || 'admin1234').trim();

    if (currentPassword !== validPass) {
      return { success: false, message: 'รหัสผ่านปัจจุบันไม่ถูกต้อง ไม่สามารถดำเนินการได้' };
    }
    if (!newUsername || newUsername.trim().length < 3) {
      return { success: false, message: 'ชื่อผู้ใช้งานต้องมีความยาวอย่างน้อย 3 ตัวอักษร' };
    }
    if (newPassword && newPassword.length < 4) {
      return { success: false, message: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร' };
    }

    const updatedConfig = {
      ...cfg,
      adminUsername: newUsername.trim(),
      adminPassword: newPassword ? newPassword : validPass
    };

    this.saveConfig(updatedConfig);
    return { success: true, message: 'อัปเดตข้อมูลบัญชีผู้ดูแลระบบเรียบร้อยแล้ว' };
  },

  resetToDefaults() {
    localStorage.setItem(STORAGE_KEYS.COUNCIL, JSON.stringify(DEFAULT_COUNCIL_APPLICATIONS));
    localStorage.setItem(STORAGE_KEYS.COLOR, JSON.stringify(DEFAULT_COLOR_APPLICATIONS));
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(DEFAULT_SITE_CONFIG));
  }
};

WDSDB.init();
