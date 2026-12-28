import { metric, waitUntil } from '@vercel/functions';
import {
  isValidStateType,
  readJsonState,
  writeJsonState,
  ensureApplicationPhotosInBlob,
  mergeItemPreservingPhotos,
  normalizeConfigMediaInBlob,
  normalizePersonPhotoObject,
  normalizeReportEvidenceInBlob
} from '../lib/blobStore.js';
import {
  notifyNewReportToLine,
  notifyBehaviorUpdateToLine,
  sendLineTextMessage
} from '../lib/lineNotify.js';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate'
};

export async function GET(request) {
  const startedAt = performance.now();
  const { searchParams } = new URL(request.url);
  const type = String(searchParams.get('type') || 'all').trim();

  try {
    if (type === 'all') {
      const [config, council, color] = await Promise.all([
        readJsonState('config'),
        readJsonState('council'),
        readJsonState('color')
      ]);
      metric('storage.read', 1, { type: 'all', outcome: 'success' });
      return Response.json(
        { ok: true, config, council: council || [], color: color || [] },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (type === 'report_track') {
      const code = String(searchParams.get('code') || '').trim().toUpperCase();
      if (!code) {
        return Response.json({ ok: false, error: 'กรุณาระบุรหัสติดตามเรื่อง' }, { status: 400, headers: NO_STORE_HEADERS });
      }
      const list = (await readJsonState('reports')) || [];
      const found = (Array.isArray(list) ? list : []).find(r => r && String(r.id || '').toUpperCase() === code);
      if (!found) {
        return Response.json({ ok: false, error: 'ไม่พบข้อมูลเรื่องร้องเรียนตามรหัสที่ระบุ' }, { status: 404, headers: NO_STORE_HEADERS });
      }
      return Response.json(
        {
          ok: true,
          report: {
            id: found.id,
            category: found.category || '',
            targetParty: found.targetParty || '',
            targetPerson: found.targetPerson || '',
            incidentDate: found.incidentDate || '',
            status: found.status || 'pending',
            adminNotes: found.adminNotes || '',
            warningLevel: found.warningLevel || '',
            warningDocNo: found.warningDocNo || '',
            warningDeadline: found.warningDeadline || '',
            warningActionText: found.warningActionText || '',
            warningIssuedAt: found.warningIssuedAt || '',
            submittedAt: found.submittedAt || '',
            reviewedAt: found.reviewedAt || ''
          }
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (!isValidStateType(type)) {
      return Response.json({ ok: false, error: 'Invalid type' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const data = await readJsonState(type);
    metric('storage.read', 1, { type, outcome: 'success' });
    return Response.json(
      { ok: true, data: data ?? (type === 'config' ? null : []) },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('GET /api/storage error:', error);
    metric('storage.read', 1, { type: isValidStateType(type) ? type : 'other', outcome: 'error' });
    return Response.json(
      { ok: false, error: error?.message || 'ไม่สามารถอ่านข้อมูลจากระบบคลาวด์ได้' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('storage.read.duration_ms', performance.now() - startedAt);
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  let actionTag = 'unknown';

  try {
    const body = await request.json();
    const action = String(body?.action || '').trim();
    const type = String(body?.type || '').trim();
    actionTag = action || 'unknown';

    if (action === 'saveApplication') {
      if (type !== 'council' && type !== 'color') {
        return Response.json({ ok: false, error: 'Invalid application type' }, { status: 400 });
      }
      const rawEntry = body?.entry;
      if (!rawEntry || typeof rawEntry !== 'object' || !rawEntry.id) {
        return Response.json({ ok: false, error: 'Missing application entry' }, { status: 400 });
      }

      const normalizedEntry = await ensureApplicationPhotosInBlob({
        ...rawEntry,
        _syncedToCloud: true
      });

      const currentList = (await readJsonState(type)) || [];
      const arr = Array.isArray(currentList) ? [...currentList] : [];
      const existingIdx = arr.findIndex(item => item && item.id === normalizedEntry.id);

      let savedEntry = normalizedEntry;
      if (existingIdx !== -1) {
        savedEntry = mergeItemPreservingPhotos(normalizedEntry, arr[existingIdx]);
        arr[existingIdx] = savedEntry;
      } else {
        // Check collision on generated sequence number if two students submitted simultaneously
        arr.unshift(savedEntry);
      }

      const { cleanupPromise } = await writeJsonState(type, arr);
      waitUntil(cleanupPromise);
      metric('storage.mutation', 1, { action: 'saveApplication', type, outcome: 'success' });

      return Response.json({ ok: true, entry: savedEntry, count: arr.length }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'updateStatus') {
      if (type !== 'council' && type !== 'color') {
        return Response.json({ ok: false, error: 'Invalid application type' }, { status: 400 });
      }
      const id = String(body?.id || '').trim();
      if (!id) {
        return Response.json({ ok: false, error: 'Missing application id' }, { status: 400 });
      }

      const currentList = (await readJsonState(type)) || [];
      const arr = Array.isArray(currentList) ? [...currentList] : [];
      const idx = arr.findIndex(item => item && item.id === id);
      if (idx === -1) {
        return Response.json({ ok: false, error: 'Application not found' }, { status: 404 });
      }

      const updated = { ...arr[idx] };
      if (body.status !== undefined) updated.status = body.status;
      if (body.candidateNumber !== undefined) updated.candidateNumber = body.candidateNumber;
      if (body.notes !== undefined) updated.notes = body.notes;
      if (body.reviewedAt !== undefined) updated.reviewedAt = body.reviewedAt;
      if (body.withdrawnReason !== undefined) updated.withdrawnReason = String(body.withdrawnReason || '').trim();
      if (body.withdrawnAt !== undefined) updated.withdrawnAt = String(body.withdrawnAt || '').trim();
      if (body.status === 'withdrawn' && !updated.withdrawnAt) {
        updated.withdrawnAt = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
      }
      if (type === 'color' && body.extra && body.extra.colorId) {
        updated.colorId = body.extra.colorId;
        if (body.extra.colorName) updated.colorName = body.extra.colorName;
      }
      arr[idx] = updated;

      const { cleanupPromise } = await writeJsonState(type, arr);
      waitUntil(cleanupPromise);
      metric('storage.mutation', 1, { action: 'updateStatus', type, outcome: 'success' });

      return Response.json({ ok: true, entry: updated }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'updatePhotos') {
      if (type !== 'council' && type !== 'color') {
        return Response.json({ ok: false, error: 'Invalid application type' }, { status: 400 });
      }
      const id = String(body?.id || '').trim();
      if (!id) {
        return Response.json({ ok: false, error: 'Missing application id' }, { status: 400 });
      }

      const currentList = (await readJsonState(type)) || [];
      const arr = Array.isArray(currentList) ? [...currentList] : [];
      const idx = arr.findIndex(item => item && item.id === id);
      if (idx === -1) {
        return Response.json({ ok: false, error: 'ไม่พบใบสมัครที่ระบุ' }, { status: 404 });
      }

      const target = JSON.parse(JSON.stringify(arr[idx]));
      const appPrefix = id.toLowerCase().replace(/[^a-z0-9_-]/g, '');

      if (body.leaderPhoto !== undefined && target.leader) {
        target.leader.photo = body.leaderPhoto;
        target.leader = await normalizePersonPhotoObject(target.leader, `${appPrefix}-leader`);
      }

      if (body.memberPhotos && typeof body.memberPhotos === 'object' && target.members) {
        if (Array.isArray(target.members)) {
          for (const [k, photoVal] of Object.entries(body.memberPhotos)) {
            const memIdx = Number(k);
            if (!Number.isNaN(memIdx) && target.members[memIdx]) {
              target.members[memIdx].photo = photoVal;
              target.members[memIdx] = await normalizePersonPhotoObject(
                target.members[memIdx],
                `${appPrefix}-m${memIdx + 1}`
              );
            } else {
              const byKeyIdx = target.members.findIndex(m => m && (m.key === k || m.studentId === k));
              if (byKeyIdx !== -1) {
                target.members[byKeyIdx].photo = photoVal;
                target.members[byKeyIdx] = await normalizePersonPhotoObject(
                  target.members[byKeyIdx],
                  `${appPrefix}-${k}`
                );
              }
            }
          }
        } else {
          for (const [posKey, photoVal] of Object.entries(body.memberPhotos)) {
            if (target.members[posKey]) {
              target.members[posKey].photo = photoVal;
              target.members[posKey] = await normalizePersonPhotoObject(
                target.members[posKey],
                `${appPrefix}-${posKey}`
              );
            }
          }
        }
      }

      arr[idx] = target;
      const { cleanupPromise } = await writeJsonState(type, arr);
      waitUntil(cleanupPromise);
      metric('storage.mutation', 1, { action: 'updatePhotos', type, outcome: 'success' });

      return Response.json({ ok: true, entry: target }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'deleteApplication') {
      if (type !== 'council' && type !== 'color') {
        return Response.json({ ok: false, error: 'Invalid application type' }, { status: 400 });
      }
      const id = String(body?.id || '').trim();
      if (!id) {
        return Response.json({ ok: false, error: 'Missing application id' }, { status: 400 });
      }

      const currentList = (await readJsonState(type)) || [];
      const arr = (Array.isArray(currentList) ? currentList : []).filter(item => item && item.id !== id);
      const { cleanupPromise } = await writeJsonState(type, arr);
      waitUntil(cleanupPromise);
      metric('storage.mutation', 1, { action: 'deleteApplication', type, outcome: 'success' });

      return Response.json({ ok: true, count: arr.length }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'submitReport') {
      const rawReport = body?.report;
      if (!rawReport || typeof rawReport !== 'object' || !String(rawReport.description || '').trim()) {
        return Response.json({ ok: false, error: 'กรุณากรอกรายละเอียดเหตุการณ์ / การกระทำความผิด' }, { status: 400 });
      }
      const currentList = (await readJsonState('reports')) || [];
      const arr = Array.isArray(currentList) ? [...currentList] : [];
      const year = String(rawReport.academicYear || '2570').trim() || '2570';
      const seq = String(arr.length + 1).padStart(3, '0');
      const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
      const id = String(rawReport.id || `REP-${year}-${seq}-${rand}`).trim().toUpperCase();

      const cleanReport = await normalizeReportEvidenceInBlob({
        id,
        category: String(rawReport.category || 'อื่นๆ').trim(),
        targetParty: String(rawReport.targetParty || 'ไม่ระบุ').trim(),
        targetPerson: String(rawReport.targetPerson || '').trim(),
        incidentDate: String(rawReport.incidentDate || '').trim(),
        incidentLocation: String(rawReport.incidentLocation || '').trim(),
        description: String(rawReport.description || '').trim(),
        evidenceLink: String(rawReport.evidenceLink || '').trim(),
        evidenceImages: Array.isArray(rawReport.evidenceImages) ? rawReport.evidenceImages : [],
        isAnonymous: Boolean(rawReport.isAnonymous),
        reporterName: rawReport.isAnonymous ? 'ไม่ประสงค์ออกนาม' : String(rawReport.reporterName || 'ไม่ระบุ').trim(),
        reporterClass: rawReport.isAnonymous ? '-' : String(rawReport.reporterClass || '').trim(),
        reporterPhone: rawReport.isAnonymous ? '' : String(rawReport.reporterPhone || '').trim(),
        status: 'pending',
        adminNotes: '',
        submittedAt: new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.',
        _createdTimestamp: Date.now()
      });

      arr.unshift(cleanReport);
      const { cleanupPromise } = await writeJsonState('reports', arr);
      waitUntil(cleanupPromise);
      waitUntil(notifyNewReportToLine(cleanReport));
      metric('storage.mutation', 1, { action: 'submitReport', type: 'reports', outcome: 'success' });

      return Response.json({ ok: true, report: cleanReport, count: arr.length }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'updateReportStatus') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return Response.json({ ok: false, error: 'Missing report id' }, { status: 400 });
      }
      const currentList = (await readJsonState('reports')) || [];
      const arr = Array.isArray(currentList) ? [...currentList] : [];
      const idx = arr.findIndex(r => r && r.id === id);
      if (idx === -1) {
        return Response.json({ ok: false, error: 'ไม่พบเรื่องร้องเรียนที่ระบุ' }, { status: 404 });
      }
      const validWarningLevels = new Set(['', 'yellow', 'orange', 'red']);
      const prevReport = arr[idx];
      const nextWarningLevel = body.warningLevel !== undefined
        ? (validWarningLevels.has(String(body.warningLevel).trim()) ? String(body.warningLevel).trim() : '')
        : (prevReport.warningLevel || '');
      const nowFormatted = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.';

      const updated = {
        ...prevReport,
        status: body.status || prevReport.status || 'pending',
        adminNotes: body.adminNotes !== undefined ? String(body.adminNotes).trim() : (prevReport.adminNotes || ''),
        warningLevel: nextWarningLevel,
        warningDocNo: body.warningDocNo !== undefined ? String(body.warningDocNo).trim() : (prevReport.warningDocNo || ''),
        warningOffenseCount: body.warningOffenseCount !== undefined ? String(body.warningOffenseCount).trim() : (prevReport.warningOffenseCount || ''),
        warningDeadline: body.warningDeadline !== undefined ? String(body.warningDeadline).trim() : (prevReport.warningDeadline || ''),
        warningActionText: body.warningActionText !== undefined ? String(body.warningActionText).trim() : (prevReport.warningActionText || ''),
        warningPointDeduct: body.warningPointDeduct !== undefined ? String(body.warningPointDeduct).trim() : (prevReport.warningPointDeduct || ''),
        warningSignerName: body.warningSignerName !== undefined ? String(body.warningSignerName).trim() : (prevReport.warningSignerName || ''),
        warningSignerRole: body.warningSignerRole !== undefined ? String(body.warningSignerRole).trim() : (prevReport.warningSignerRole || ''),
        warningCustomTitle: body.warningCustomTitle !== undefined ? String(body.warningCustomTitle).trim() : (prevReport.warningCustomTitle || ''),
        warningCustomDetail: body.warningCustomDetail !== undefined ? String(body.warningCustomDetail).trim() : (prevReport.warningCustomDetail || ''),
        warningIssuedDate: body.warningIssuedDate !== undefined ? String(body.warningIssuedDate).trim() : (prevReport.warningIssuedDate || ''),
        warningPhotoMode: body.warningPhotoMode !== undefined ? String(body.warningPhotoMode).trim() : (prevReport.warningPhotoMode || ''),
        warningImages: Array.isArray(body.warningImages) ? body.warningImages.filter(Boolean).map(x => String(x).trim()) : (Array.isArray(prevReport.warningImages) ? prevReport.warningImages : undefined),
        warningIssuedAt: nextWarningLevel
          ? (body.warningLevel !== undefined && body.warningLevel !== prevReport.warningLevel ? nowFormatted : (prevReport.warningIssuedAt || nowFormatted))
          : '',
        reviewedAt: nowFormatted
      };
      arr[idx] = updated;
      const { cleanupPromise } = await writeJsonState('reports', arr);
      waitUntil(cleanupPromise);
      metric('storage.mutation', 1, { action: 'updateReportStatus', type: 'reports', outcome: 'success' });
      if (body.warningLevel !== undefined && nextWarningLevel) {
        metric('reports.warning_issued', 1, { level: nextWarningLevel, outcome: 'success' });
      }

      return Response.json({ ok: true, report: updated }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'deleteReport') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return Response.json({ ok: false, error: 'Missing report id' }, { status: 400 });
      }
      const currentList = (await readJsonState('reports')) || [];
      const arr = (Array.isArray(currentList) ? currentList : []).filter(r => r && r.id !== id);
      const { cleanupPromise } = await writeJsonState('reports', arr);
      waitUntil(cleanupPromise);
      metric('storage.mutation', 1, { action: 'deleteReport', type: 'reports', outcome: 'success' });

      return Response.json({ ok: true, count: arr.length }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'updateBehaviorRound') {
      const studentKey = String(body?.studentKey || '').trim();
      const round = String(body?.round || '').trim();
      if (!studentKey || !['round1', 'round2', 'round3'].includes(round)) {
        return Response.json({ ok: false, error: 'ข้อมูลรหัสนักเรียนหรือรอบติดตามไม่ถูกต้อง' }, { status: 400 });
      }
      const rawScore = body?.score;
      const hasScore = rawScore !== undefined && rawScore !== null && String(rawScore).trim() !== '';
      const scoreVal = hasScore ? Number(rawScore) : null;
      if (hasScore && Number.isNaN(scoreVal)) {
        return Response.json({ ok: false, error: 'ค่าคะแนนต้องเป็นตัวเลข' }, { status: 400 });
      }
      const rawResult = String(body?.result || '').trim().toLowerCase();
      const resultVal = (rawResult === 'pass' || rawResult === 'fail') ? rawResult : '';
      const noteStr = String(body?.note || '').trim();
      const updatedBy = String(body?.updatedBy || 'ครูหัวหน้าระดับ').trim();
      const updatedAt = new Date().toLocaleDateString('th-TH', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }) + ' น.';

      const currentState = (await readJsonState('behavior')) || {};
      const state = (currentState && typeof currentState === 'object' && !Array.isArray(currentState))
        ? { ...currentState }
        : {};
      const prevRec = (state[studentKey] && typeof state[studentKey] === 'object') ? { ...state[studentKey] } : {};
      prevRec[round] = {
        score: scoreVal,
        result: resultVal,
        note: noteStr,
        updatedBy,
        updatedAt
      };
      prevRec.lastUpdatedAt = updatedAt;
      prevRec.lastUpdatedBy = updatedBy;
      state[studentKey] = prevRec;

      const { cleanupPromise } = await writeJsonState('behavior', state);
      waitUntil(cleanupPromise);
      waitUntil(notifyBehaviorUpdateToLine({
        studentName: String(body?.studentName || '').trim(),
        studentRoom: String(body?.studentRoom || '').trim(),
        partyName: String(body?.partyName || '').trim(),
        round,
        score: scoreVal,
        result: resultVal,
        note: noteStr,
        updatedBy
      }));
      metric('storage.mutation', 1, { action: 'updateBehaviorRound', type: 'behavior', outcome: 'success' });

      return Response.json({ ok: true, studentKey, record: prevRec, data: state }, { headers: NO_STORE_HEADERS });
    }

    if (action === 'testLineNotify') {
      const tokenOverride = String(body?.token || '').trim();
      const targetOverride = String(body?.targetId || '').trim();
      const nowStr = new Date().toLocaleDateString('th-TH', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }) + ' น.';
      const testText = `✅ ทดสอบการแจ้งเตือน LINE สำเร็จ!\nระบบเลือกตั้งประธานสภานักเรียนและประธานคณะสี โรงเรียนวชิรธรรมสาธิต\nเชื่อมต่อ LINE Messaging API เรียบร้อยแล้ว (${nowStr})`;
      const result = await sendLineTextMessage(
        testText,
        tokenOverride || targetOverride ? { token: tokenOverride, targetRaw: targetOverride } : null
      );
      if (!result.ok) {
        return Response.json({ ok: false, error: result.error || 'ส่งข้อความทดสอบไม่สำเร็จ' }, { status: 400, headers: NO_STORE_HEADERS });
      }
      return Response.json({ ok: true, result }, { headers: NO_STORE_HEADERS });
    }

    return Response.json({ ok: false, error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error) {
    console.error('POST /api/storage error:', error);
    metric('storage.mutation', 1, { action: actionTag, outcome: 'error' });
    return Response.json(
      { ok: false, error: error?.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูล' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('storage.mutation.duration_ms', performance.now() - startedAt, { action: actionTag });
  }
}

export async function PUT(request) {
  const startedAt = performance.now();
  const { searchParams } = new URL(request.url);
  const type = String(searchParams.get('type') || '').trim();

  try {
    if (!isValidStateType(type)) {
      return Response.json({ ok: false, error: 'Invalid state type' }, { status: 400 });
    }

    const payload = await request.json();

    if (type === 'config') {
      const normalizedCfg = await normalizeConfigMediaInBlob(payload);
      const { cleanupPromise } = await writeJsonState('config', normalizedCfg);
      waitUntil(cleanupPromise);
      metric('storage.put', 1, { type: 'config', outcome: 'success' });
      return Response.json({ ok: true, data: normalizedCfg }, { headers: NO_STORE_HEADERS });
    }

    if (!Array.isArray(payload)) {
      return Response.json({ ok: false, error: 'Expected array payload' }, { status: 400 });
    }

    const existingList = (await readJsonState(type)) || [];
    const existingMap = new Map(
      (Array.isArray(existingList) ? existingList : [])
        .filter(item => item && item.id)
        .map(item => [item.id, item])
    );

    const normalizedList = await Promise.all(
      payload.filter(Boolean).map(async item => {
        const withPhotos = await ensureApplicationPhotosInBlob({ ...item, _syncedToCloud: true });
        const existing = existingMap.get(withPhotos.id);
        return existing ? mergeItemPreservingPhotos(withPhotos, existing) : withPhotos;
      })
    );

    const { cleanupPromise } = await writeJsonState(type, normalizedList);
    waitUntil(cleanupPromise);
    metric('storage.put', 1, { type, outcome: 'success' });

    return Response.json({ ok: true, count: normalizedList.length, data: normalizedList }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error('PUT /api/storage error:', error);
    metric('storage.put', 1, { type: isValidStateType(type) ? type : 'other', outcome: 'error' });
    return Response.json(
      { ok: false, error: error?.message || 'ไม่สามารถบันทึกข้อมูลขึ้นระบบคลาวด์ได้' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('storage.put.duration_ms', performance.now() - startedAt);
  }
}
