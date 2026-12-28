// Range-request support for videos.
//
// Cloudflare Pages static assets ignore the Range header and always return
// 200 with the whole file, which breaks seeking/scrubbing in browsers
// (reported by the user 2026-12-28: summary videos would not play or scrub
// on his phone). This function intercepts /assets/videos/* (see
// _routes.json), fetches the asset, and returns only the requested byte
// range with a proper 206 response. Applies to every video on the site,
// course lessons included.

export async function onRequest(context) {
  const { request, env } = context;
  const range = request.headers.get('Range');

  // Fetch the asset plainly (the asset server ignores Range anyway).
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  if (!asset.ok || !asset.body) return asset;

  const contentType = asset.headers.get('Content-Type') || 'video/mp4';
  let total = Number(asset.headers.get('Content-Length'));

  const passthrough = () => {
    const headers = new Headers(asset.headers);
    headers.set('Accept-Ranges', 'bytes');
    return new Response(request.method === 'HEAD' ? null : asset.body, {
      status: asset.status,
      headers,
    });
  };

  if (!range) return passthrough();

  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || (m[1] === '' && m[2] === '')) return passthrough();

  // The ASSETS binding may stream without Content-Length; if so, buffer
  // the file once to learn its size (videos are < 25 MB).
  let buffered = null;
  if (!Number.isFinite(total) || total <= 0) {
    buffered = await asset.arrayBuffer();
    total = buffered.byteLength;
  }

  let start, end;
  if (m[1] === '') {
    // Suffix range: last N bytes.
    start = Math.max(0, total - Number(m[2]));
    end = total - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
  }

  if (start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}`, 'Accept-Ranges': 'bytes' },
    });
  }

  const length = end - start + 1;
  const headers = new Headers({
    'Content-Type': contentType,
    'Content-Length': String(length),
    'Content-Range': `bytes ${start}-${end}/${total}`,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
  });
  const etag = asset.headers.get('ETag');
  if (etag) headers.set('ETag', etag);

  if (request.method === 'HEAD') {
    return new Response(null, { status: 206, headers });
  }

  if (buffered) {
    return new Response(buffered.slice(start, end + 1), { status: 206, headers });
  }

  // Stream-slice the asset body: skip `start` bytes, emit `length` bytes.
  // Streaming (instead of arrayBuffer) keeps CPU low on the free plan.
  const reader = asset.body.getReader();
  let skipped = 0;
  let remaining = length;
  const stream = new ReadableStream({
    async pull(controller) {
      while (remaining > 0) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        let chunk = value;
        if (skipped < start) {
          const skipHere = Math.min(chunk.byteLength, start - skipped);
          skipped += skipHere;
          chunk = chunk.subarray(skipHere);
          if (chunk.byteLength === 0) continue;
        }
        if (chunk.byteLength > remaining) chunk = chunk.subarray(0, remaining);
        remaining -= chunk.byteLength;
        controller.enqueue(chunk);
        if (remaining === 0) {
          controller.close();
          reader.cancel().catch(() => {});
        }
        return; // one chunk per pull: respect backpressure
      }
      controller.close();
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, { status: 206, headers });
}
