import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';

const VALID_TYPES = new Set(['config', 'council', 'color', 'reports', 'behavior']);

const MIME_EXT_MAP = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
};

let _sql = null;
let _schemaReadyPromise = null;

export function getSql() {
  if (!_sql) {
    const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connStr) {
      throw new Error('DATABASE_URL is not configured');
    }
    _sql = neon(connStr);
  }
  return _sql;
}

export async function ensureSchema() {
  if (!_schemaReadyPromise) {
    _schemaReadyPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS app_state (
          key TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS media_files (
          id TEXT PRIMARY KEY,
          folder TEXT NOT NULL DEFAULT 'photos',
          filename TEXT NOT NULL DEFAULT 'upload',
          content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
          size_bytes INTEGER NOT NULL DEFAULT 0,
          data_base64 TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
    })().catch((err) => {
      _schemaReadyPromise = null;
      throw err;
    });
  }
  return _schemaReadyPromise;
}

export function isValidStateType(type) {
  return VALID_TYPES.has(type);
}

export function isPlaceholderSvgDataUrl(val) {
  return typeof val === 'string' && val.trim().startsWith('data:image/svg+xml');
}

export function isCustomImageDataUrl(val) {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  return s.startsWith('data:image/') && !s.startsWith('data:image/svg+xml');
}

export function isHttpUrl(val) {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  return /^https?:\/\//i.test(s) || s.startsWith('/api/media?');
}

function sanitizeFileSlug(rawName = 'file') {
  const base = String(rawName || 'file')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'file';
}

export async function uploadDataUrlToBlob(dataUrl, folder = 'photos', fileNameHint = 'upload') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Invalid data URL');
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Malformed data URL');
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const mimeMatch = header.match(/^data:([^;,]+)/i);
  const mime = (mimeMatch ? mimeMatch[1] : 'application/octet-stream').toLowerCase();

  let ext = MIME_EXT_MAP[mime] || '';
  if (!ext && fileNameHint) {
    const extMatch = String(fileNameHint).match(/\.([a-zA-Z0-9]{2,5})$/);
    if (extMatch) ext = extMatch[1].toLowerCase();
  }
  if (!ext) ext = 'bin';

  const safeFolder = String(folder || 'uploads').replace(/[^a-zA-Z0-9/_-]+/g, '') || 'uploads';
  const slug = sanitizeFileSlug(fileNameHint);
  const buffer = Buffer.from(base64, 'base64');
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  const id = `${slug}-${hash}.${ext}`;
  const pathname = `${safeFolder}/${id}`;

  await ensureSchema();
  const sql = getSql();
  await sql`
    INSERT INTO media_files (id, folder, filename, content_type, size_bytes, data_base64)
    VALUES (${id}, ${safeFolder}, ${String(fileNameHint || id)}, ${mime}, ${buffer.length}, ${base64})
    ON CONFLICT (id) DO NOTHING
  `;

  return {
    url: `/api/media?id=${encodeURIComponent(id)}`,
    pathname,
    contentType: mime,
    size: buffer.length
  };
}

export async function readMediaFile(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId || cleanId.length > 160 || !/^[a-zA-Z0-9._-]+$/.test(cleanId)) {
    return null;
  }
  await ensureSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT id, filename, content_type, size_bytes, data_base64
    FROM media_files
    WHERE id = ${cleanId}
    LIMIT 1
  `;
  if (!rows || rows.length === 0) return null;
  return rows[0];
}

export async function normalizePersonPhotoObject(personObj, hintPrefix = 'student') {
  if (!personObj || typeof personObj !== 'object') return personObj;
  const copy = { ...personObj };
  const rawPhoto = typeof copy.photo === 'string' ? copy.photo.trim() : '';

  if (copy._clearPhoto) {
    copy.photo = '';
    delete copy._clearPhoto;
    delete copy.photoBinUrl;
    return copy;
  }

  if (isPlaceholderSvgDataUrl(rawPhoto) || rawPhoto.startsWith('cloudbin:')) {
    copy.photo = '';
    delete copy.photoBinUrl;
    return copy;
  }

  if (isCustomImageDataUrl(rawPhoto)) {
    const sid = String(copy.studentId || hintPrefix).replace(/[^a-zA-Z0-9_-]/g, '');
    const up = await uploadDataUrlToBlob(rawPhoto, 'photos', `${hintPrefix}-${sid || 'photo'}`);
    copy.photo = up.url;
    delete copy.photoBinUrl;
    return copy;
  }

  if (isHttpUrl(rawPhoto)) {
    copy.photo = rawPhoto;
    delete copy.photoBinUrl;
  }
  return copy;
}

export async function ensureApplicationPhotosInBlob(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  const copy = JSON.parse(JSON.stringify(entry));
  const appPrefix = String(copy.id || 'app').toLowerCase().replace(/[^a-z0-9_-]/g, '');

  if (copy.leader && typeof copy.leader === 'object') {
    copy.leader = await normalizePersonPhotoObject(copy.leader, `${appPrefix}-leader`);
  }

  if (copy.members && typeof copy.members === 'object') {
    if (Array.isArray(copy.members)) {
      copy.members = await Promise.all(
        copy.members.map((m, idx) => normalizePersonPhotoObject(m, `${appPrefix}-m${idx + 1}`))
      );
    } else {
      const entries = await Promise.all(
        Object.entries(copy.members).map(async ([k, m]) => [
          k,
          await normalizePersonPhotoObject(m, `${appPrefix}-${k}`)
        ])
      );
      copy.members = Object.fromEntries(entries);
    }
  }

  return copy;
}

export function mergeItemPreservingPhotos(incoming, existing) {
  if (!existing || typeof existing !== 'object') return incoming;
  if (!incoming || typeof incoming !== 'object') return incoming;

  const merged = JSON.parse(JSON.stringify(incoming));

  if (existing.leader && isHttpUrl(existing.leader.photo)) {
    if (!merged.leader) merged.leader = {};
    if (!isHttpUrl(merged.leader.photo) && !isCustomImageDataUrl(merged.leader.photo) && !merged.leader._clearPhoto) {
      merged.leader.photo = existing.leader.photo;
    }
  }

  if (existing.members && merged.members) {
    if (Array.isArray(existing.members) && Array.isArray(merged.members)) {
      merged.members = merged.members.map((m, idx) => {
        if (!m || isHttpUrl(m.photo) || isCustomImageDataUrl(m.photo) || m._clearPhoto) return m;
        const match = existing.members.find(em => em && m.studentId && em.studentId === m.studentId) || existing.members[idx];
        if (match && isHttpUrl(match.photo)) {
          return { ...m, photo: match.photo };
        }
        return m;
      });
    } else if (!Array.isArray(existing.members) && !Array.isArray(merged.members)) {
      for (const [k, exMem] of Object.entries(existing.members)) {
        if (exMem && isHttpUrl(exMem.photo) && merged.members[k]) {
          const inMem = merged.members[k];
          if (!isHttpUrl(inMem.photo) && !isCustomImageDataUrl(inMem.photo) && !inMem._clearPhoto) {
            merged.members[k] = { ...inMem, photo: exMem.photo };
          }
        }
      }
    }
  }

  return merged;
}

export async function normalizeConfigMediaInBlob(cfg) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const copy = JSON.parse(JSON.stringify(cfg));

  for (const field of ['heroBannerImage', 'schoolLogo', 'schoolLogo2', 'schoolLogo3', 'lineGroupQr']) {
    if (isCustomImageDataUrl(copy[field])) {
      const up = await uploadDataUrlToBlob(copy[field], 'config-media', field);
      copy[field] = up.url;
    }
  }

  for (const [dataField, urlField, nameField] of [
    ['rulesCouncilPdfData', 'rulesCouncilPdfUrl', 'rulesCouncilPdfFileName'],
    ['rulesColorPdfData', 'rulesColorPdfUrl', 'rulesColorPdfFileName']
  ]) {
    if (typeof copy[dataField] === 'string' && copy[dataField].startsWith('data:')) {
      const up = await uploadDataUrlToBlob(copy[dataField], 'docs', copy[nameField] || `${dataField}.pdf`);
      copy[urlField] = up.url;
      copy[dataField] = '';
    }
  }

  if (Array.isArray(copy.rulesPrImages)) {
    copy.rulesPrImages = await Promise.all(
      copy.rulesPrImages.map(async (item, idx) => {
        if (!item || typeof item !== 'object') return item;
        const d = { ...item };
        if (isCustomImageDataUrl(d.src)) {
          const up = await uploadDataUrlToBlob(d.src, 'pr', `pr-${idx + 1}`);
          d.src = up.url;
          d.cloudBinUrl = '';
        }
        return d;
      })
    );
  }

  if (Array.isArray(copy.documentsList)) {
    copy.documentsList = await Promise.all(
      copy.documentsList.map(async (doc, idx) => {
        if (!doc || typeof doc !== 'object') return doc;
        const d = { ...doc };
        if (typeof d.fileData === 'string' && d.fileData.startsWith('data:')) {
          const up = await uploadDataUrlToBlob(d.fileData, 'docs', d.fileName || `doc-${d.id || idx + 1}.pdf`);
          d.fileUrl = up.url;
          d.fileData = '';
          d.cloudBinRef = '';
        }
        return d;
      })
    );
  }

  return copy;
}

export async function normalizeReportEvidenceInBlob(report) {
  if (!report || typeof report !== 'object') return report;
  const copy = JSON.parse(JSON.stringify(report));
  const repPrefix = String(copy.id || 'rep').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (Array.isArray(copy.evidenceImages)) {
    copy.evidenceImages = await Promise.all(
      copy.evidenceImages.slice(0, 5).map(async (item, idx) => {
        if (typeof item !== 'string') return '';
        const s = item.trim();
        if (isCustomImageDataUrl(s)) {
          const up = await uploadDataUrlToBlob(s, 'evidence', `${repPrefix}-ev${idx + 1}`);
          return up.url;
        }
        if (isHttpUrl(s)) return s;
        return '';
      })
    );
    copy.evidenceImages = copy.evidenceImages.filter(Boolean);
  } else {
    copy.evidenceImages = [];
  }
  return copy;
}

export async function readJsonState(type) {
  if (!isValidStateType(type)) {
    throw new Error(`Invalid state type: ${type}`);
  }
  await ensureSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT data FROM app_state WHERE key = ${type} LIMIT 1
  `;
  if (!rows || rows.length === 0) return null;
  return rows[0].data;
}

export async function writeJsonState(type, data) {
  if (!isValidStateType(type)) {
    throw new Error(`Invalid state type: ${type}`);
  }
  await ensureSchema();
  const sql = getSql();
  const jsonText = JSON.stringify(data);
  await sql`
    INSERT INTO app_state (key, data, updated_at)
    VALUES (${type}, ${jsonText}::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE
      SET data = EXCLUDED.data,
          updated_at = NOW()
  `;
  return { blob: { pathname: `db/${type}` }, cleanupPromise: Promise.resolve() };
}
