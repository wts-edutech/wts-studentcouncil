import { metric } from '@vercel/functions';
import { uploadDataUrlToBlob } from '../lib/blobStore.js';

const ALLOWED_FOLDERS = new Set(['photos', 'pr', 'docs', 'config-media', 'banners', 'logos', 'qr', 'evidence']);

export async function POST(request) {
  const startedAt = performance.now();
  let folderTag = 'photos';

  try {
    const body = await request.json();
    const dataUrl = body?.dataUrl || body?.image || '';
    const rawFolder = String(body?.folder || 'photos').trim();
    folderTag = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : 'photos';
    const fileName = String(body?.fileName || 'upload').trim();

    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      metric('storage.upload', 1, { folder: folderTag, outcome: 'bad_request' });
      return Response.json(
        { ok: false, error: 'รูปแบบข้อมูลไฟล์ไม่ถูกต้อง (ต้องเป็น Data URL)' },
        { status: 400 }
      );
    }

    const uploaded = await uploadDataUrlToBlob(dataUrl, folderTag, fileName);
    metric('storage.upload', 1, { folder: folderTag, outcome: 'success' });

    return Response.json(
      {
        ok: true,
        url: uploaded.url,
        pathname: uploaded.pathname,
        size: uploaded.size,
        contentType: uploaded.contentType
      },
      {
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      }
    );
  } catch (error) {
    console.error('POST /api/upload error:', error);
    metric('storage.upload', 1, { folder: folderTag, outcome: 'error' });
    return Response.json(
      { ok: false, error: error?.message || 'อัปโหลดไฟล์ไม่สำเร็จ' },
      { status: 500 }
    );
  } finally {
    metric('storage.upload.duration_ms', performance.now() - startedAt, { folder: folderTag });
  }
}
