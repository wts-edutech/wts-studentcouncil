import { readJsonState } from './blobStore.js';

const LINE_PUSH_URL = 'https://api.line.me/v2/bot/message/push';
const LINE_BROADCAST_URL = 'https://api.line.me/v2/bot/message/broadcast';

export async function getLineConfig() {
  const cfg = (await readJsonState('config')) || {};
  const token = String(cfg.lineChannelAccessToken || process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
  const targetRaw = String(cfg.lineTargetId || process.env.LINE_TARGET_ID || '').trim();
  const enabled = cfg.lineEnabled === true || (cfg.lineEnabled === undefined && Boolean(token && targetRaw));
  return {
    enabled,
    token,
    targetRaw,
    notifyOnReport: cfg.lineNotifyOnReport !== false,
    notifyOnBehavior: cfg.lineNotifyOnBehavior !== false,
    minBehaviorScore: Number(cfg.minBehaviorScore || 70),
    schoolName: cfg.schoolName || 'โรงเรียนวชิรธรรมสาธิต'
  };
}

export async function sendLineTextMessage(text, overrideOpts = null) {
  const cfg = overrideOpts || (await getLineConfig());
  const token = String(cfg.token || '').trim();
  const targetRaw = String(cfg.targetRaw || '').trim();

  if (!token) {
    return { ok: false, skipped: true, error: 'ยังไม่ได้ตั้งค่า LINE Channel Access Token' };
  }
  if (!targetRaw) {
    return { ok: false, skipped: true, error: 'ยังไม่ได้ตั้งค่า LINE Target ID (Group ID / User ID หรือ BROADCAST)' };
  }

  const messagePayload = [{ type: 'text', text: String(text || '').slice(0, 4800) }];
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  if (targetRaw.toUpperCase() === 'BROADCAST') {
    const res = await fetch(LINE_BROADCAST_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages: messagePayload })
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: errTxt || `LINE API HTTP ${res.status}` };
    }
    return { ok: true, mode: 'broadcast' };
  }

  const targets = targetRaw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (targets.length === 0) {
    return { ok: false, skipped: true, error: 'ไม่พบ Target ID ที่ถูกต้อง' };
  }

  const results = [];
  for (const to of targets) {
    const res = await fetch(LINE_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to, messages: messagePayload })
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      results.push({ to, ok: false, status: res.status, error: errTxt || `HTTP ${res.status}` });
    } else {
      results.push({ to, ok: true });
    }
  }

  const allOk = results.every((r) => r.ok);
  return {
    ok: allOk,
    results,
    error: allOk ? null : results.find((r) => !r.ok)?.error || 'ส่งข้อความ LINE ไม่สำเร็จบางรายการ'
  };
}

export async function notifyNewReportToLine(report) {
  try {
    const cfg = await getLineConfig();
    if (!cfg.enabled || !cfg.notifyOnReport || !cfg.token || !cfg.targetRaw) return { ok: false, skipped: true };

    const reporterLabel = report.isAnonymous
      ? 'ไม่ประสงค์ออกนาม'
      : `${report.reporterName || '-'}${report.reporterClass ? ` (${report.reporterClass})` : ''}`;

    const lines = [
      `🚨 แจ้งเหตุ / ร้องเรียนใหม่`,
      `รหัสเรื่อง: ${report.id || '-'}`,
      `ประเภท: ${report.category || '-'}`,
      `พรรค/คณะสี: ${report.targetParty || '-'}`,
      report.targetPerson ? `ชื่อผู้ถูกร้องเรียน: ${report.targetPerson}` : null,
      report.incidentDate || report.incidentLocation
        ? `วัน-สถานที่: ${[report.incidentDate, report.incidentLocation].filter(Boolean).join(' • ')}`
        : null,
      `ผู้แจ้ง: ${reporterLabel}`,
      `รายละเอียด: ${String(report.description || '-').slice(0, 300)}`,
      Array.isArray(report.evidenceImages) && report.evidenceImages.length > 0
        ? `แนบหลักฐานภาพ: ${report.evidenceImages.length} รูป`
        : null,
      `ตรวจสอบที่: https://wts-studentcouncil.com/admin.html?tab=reports`
    ].filter(Boolean);

    return await sendLineTextMessage(lines.join('\n'), cfg);
  } catch (err) {
    console.warn('notifyNewReportToLine error:', err);
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function notifyBehaviorUpdateToLine({ studentName, studentRoom, partyName, round, score, result, note, updatedBy }) {
  try {
    const cfg = await getLineConfig();
    if (!cfg.enabled || !cfg.notifyOnBehavior || !cfg.token || !cfg.targetRaw) return { ok: false, skipped: true };

    const roundLabelMap = { round1: 'ครั้งที่ 1', round2: 'ครั้งที่ 2', round3: 'ครั้งที่ 3' };
    const roundLabel = roundLabelMap[round] || round;
    const isLow = (typeof score === 'number' && !Number.isNaN(score) && score < cfg.minBehaviorScore) || result === 'fail';
    const header = isLow
      ? `⚠️ แจ้งเตือนผลติดตามพฤติกรรม (${roundLabel})`
      : `⭐ อัปเดตผลติดตามพฤติกรรม (${roundLabel})`;
    const resultLabel = result === 'pass' ? '✅ ผ่าน' : (result === 'fail' ? '❌ ไม่ผ่าน' : '');

    const lines = [
      header,
      studentName ? `นักเรียน: ${studentName}${studentRoom ? ` (${studentRoom})` : ''}` : null,
      partyName ? `สังกัด: ${partyName}` : null,
      score !== null && score !== undefined ? `คะแนนปัจจุบัน: ${score} คะแนน${score < cfg.minBehaviorScore ? ` (เกณฑ์ ≥ ${cfg.minBehaviorScore})` : ''}` : null,
      resultLabel ? `ผลพิจารณา: ${resultLabel}` : null,
      note ? `หมายเหตุ: ${note}` : null,
      `ผู้บันทึก: ${updatedBy || 'ครูหัวหน้าระดับ'}`,
      `ดูตาราง: https://wts-studentcouncil.com/admin.html?tab=behavior`
    ].filter(Boolean);

    return await sendLineTextMessage(lines.join('\n'), cfg);
  } catch (err) {
    console.warn('notifyBehaviorUpdateToLine error:', err);
    return { ok: false, error: err?.message || String(err) };
  }
}
