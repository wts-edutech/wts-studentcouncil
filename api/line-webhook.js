import { getLineConfig } from '../lib/lineNotify.js';

const LINE_REPLY_URL = 'https://api.line.me/v2/bot/message/reply';

export async function GET() {
  return Response.json({ ok: true, service: 'wts-studentcouncil-line-webhook' });
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const events = Array.isArray(body?.events) ? body.events : [];
    if (events.length === 0) {
      return Response.json({ ok: true, received: 0 });
    }

    const cfg = await getLineConfig();
    const token = cfg.token;

    for (const ev of events) {
      if (ev?.type === 'message' && ev?.message?.type === 'text') {
        const txt = String(ev.message.text || '').trim().toLowerCase();
        if (txt === '!id' || txt === '/id' || txt === 'เช็คไอดี' || txt === 'id') {
          const src = ev.source || {};
          const targetId = src.groupId || src.roomId || src.userId || '';
          const typeLabel = src.groupId ? 'Group ID (กลุ่ม)' : (src.roomId ? 'Room ID' : 'User ID (แชตส่วนตัว)');
          if (token && ev.replyToken && targetId) {
            await fetch(LINE_REPLY_URL, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({
                replyToken: ev.replyToken,
                messages: [
                  {
                    type: 'text',
                    text: `📌 รหัสสำหรับตั้งค่าแจ้งเตือนระบบเลือกตั้ง (${typeLabel}):\n${targetId}\n\nนำรหัสนี้ไปวางในช่อง "LINE Target ID" ที่หน้าตั้งค่าหลังบ้าน (admin.html) ได้เลยครับ`
                  }
                ]
              })
            }).catch(() => {});
          }
        }
      }
    }

    return Response.json({ ok: true, processed: events.length });
  } catch (err) {
    console.error('LINE webhook error:', err);
    return Response.json({ ok: true });
  }
}
