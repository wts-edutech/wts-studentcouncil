import { metric } from '@vercel/functions';
import { readMediaFile } from '../lib/blobStore.js';

export async function GET(request) {
  const startedAt = performance.now();
  const { searchParams } = new URL(request.url);
  const id = String(searchParams.get('id') || '').trim();

  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  try {
    const file = await readMediaFile(id);
    if (!file) {
      metric('storage.media', 1, { outcome: 'not_found' });
      return new Response('Not found', { status: 404 });
    }

    const buffer = Buffer.from(file.data_base64, 'base64');
    metric('storage.media', 1, { outcome: 'success' });

    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': file.content_type || 'application/octet-stream',
        'Content-Length': String(buffer.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'CDN-Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Disposition': `inline; filename="${encodeURIComponent(file.filename || file.id)}"`
      }
    });
  } catch (error) {
    console.error('GET /api/media error:', error);
    metric('storage.media', 1, { outcome: 'error' });
    return new Response('Internal server error', { status: 500 });
  } finally {
    metric('storage.media.duration_ms', performance.now() - startedAt);
  }
}
