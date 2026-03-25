// ============================================================
//  instagram.js — API Handler (NO API KEY, 100% Public)
//  Menggunakan Cobalt API (cobalt.tools) — Open Source & Gratis
//  Fallback: snapinsta scraper approach
// ============================================================

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // GET: proxy download media langsung ke client
  if (req.method === 'GET') {
    const fileUrl = req.query.url;
    if (fileUrl) {
      return handleProxyDownload(fileUrl, res);
    }
    return res.status(400).json({ error: 'URL parameter required' });
  }

  // POST: ambil info media dari Instagram URL
  if (req.method === 'POST') {
    const { url } = req.body || {};
    if (!url) {
      return res.status(400).json({ error: 'URL required' });
    }
    return handleInstagramFetch(url, res);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// ─────────────────────────────────────────────────────────────
//  PROXY DOWNLOAD — streaming media ke client
// ─────────────────────────────────────────────────────────────
async function handleProxyDownload(fileUrl, res) {
  try {
    const response = await fetch(fileUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://www.instagram.com/',
      }
    });

    if (!response.ok) throw new Error(`Upstream HTTP ${response.status}`);

    const contentType = response.headers.get('content-type') ||
      (fileUrl.includes('.mp4') ? 'video/mp4' : 'image/jpeg');
    const contentLength = response.headers.get('content-length');

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', 'attachment; filename="instagram_media"');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    // Stream langsung
    const reader = response.body.getReader();
    const pump = async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    };
    return pump();
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

// ─────────────────────────────────────────────────────────────
//  MAIN FETCH — coba Cobalt dulu, fallback ke scraper
// ─────────────────────────────────────────────────────────────
async function handleInstagramFetch(url, res) {
  // Bersihkan URL Instagram (hapus query params, tracking)
  const cleanUrl = cleanInstagramUrl(url);

  // Coba metode 1: Cobalt API (open source, no key)
  try {
    const result = await fetchViaCobalt(cleanUrl);
    if (result) return res.status(200).json(result);
  } catch (e) {
    console.warn('[Cobalt] failed:', e.message);
  }

  // Coba metode 2: Instaloader public scraper
  try {
    const result = await fetchViaInstaloader(cleanUrl);
    if (result) return res.status(200).json(result);
  } catch (e) {
    console.warn('[Instaloader fallback] failed:', e.message);
  }

  // Coba metode 3: ssinstagram public endpoint
  try {
    const result = await fetchViaSsInstagram(cleanUrl);
    if (result) return res.status(200).json(result);
  } catch (e) {
    console.warn('[SSInstagram fallback] failed:', e.message);
  }

  return res.status(500).json({
    error: 'Gagal mengambil media Instagram',
    suggestion: 'Pastikan link valid, postingan bersifat publik, dan coba beberapa saat lagi.',
  });
}

// ─────────────────────────────────────────────────────────────
//  METODE 1: COBALT API — https://cobalt.tools (open source)
//  Docs: https://github.com/imputnet/cobalt
//  Public instance tanpa API key
// ─────────────────────────────────────────────────────────────
async function fetchViaCobalt(url) {
  // Daftar public Cobalt instance (bisa ditambah jika ada yang mati)
  const instances = [
    'https://api.cobalt.tools',
    'https://cobalt.api.timelessnesses.me',
    'https://cobalt.rnby.co',
  ];

  for (const instance of instances) {
    try {
      const response = await fetch(`${instance}/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          url: url,
          videoQuality: 'max',
          audioFormat: 'best',
          filenameStyle: 'basic',
          downloadMode: 'auto',
        }),
      });

      if (!response.ok) continue;
      const data = await response.json();

      // Cobalt response: { status, url } atau { status, picker: [...] }
      if (data.status === 'error') continue;

      const mediaList = [];

      if (data.status === 'stream' || data.status === 'redirect') {
        // Single media
        const isVideo = data.url?.includes('.mp4') ||
          data.filename?.endsWith('.mp4') ||
          data.status === 'stream';
        mediaList.push({
          url: data.url,
          type: isVideo ? 'video' : 'image',
          thumbnail: data.thumbnail || null,
        });
      } else if (data.status === 'picker') {
        // Carousel / multiple media
        for (const item of data.picker) {
          mediaList.push({
            url: item.url,
            type: item.type === 'video' ? 'video' : 'image',
            thumbnail: item.thumb || null,
          });
        }
      } else if (data.url) {
        // Fallback jika format berbeda
        mediaList.push({
          url: data.url,
          type: data.url.includes('.mp4') ? 'video' : 'image',
          thumbnail: null,
        });
      }

      if (mediaList.length === 0) continue;

      return buildResponse(mediaList, data);

    } catch (e) {
      console.warn(`[Cobalt instance ${instance}] error:`, e.message);
      continue;
    }
  }

  throw new Error('All Cobalt instances failed');
}

// ─────────────────────────────────────────────────────────────
//  METODE 2: SNAPINSTA / SAVEINSTA public form scraper
//  Reverse-engineered dari snapinsta.app
// ─────────────────────────────────────────────────────────────
async function fetchViaInstaloader(url) {
  // Ambil token dari snapinsta dulu
  const initRes = await fetch('https://snapinsta.app/', {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    }
  });

  const html = await initRes.text();

  // Extract token dari form hidden field
  const tokenMatch = html.match(/name="token"\s+value="([^"]+)"/);
  if (!tokenMatch) throw new Error('Token not found in snapinsta');
  const token = tokenMatch[1];

  // Submit form
  const formData = new URLSearchParams();
  formData.append('url', url);
  formData.append('token', token);
  formData.append('lang', 'id');

  const postRes = await fetch('https://snapinsta.app/action.php', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Referer': 'https://snapinsta.app/',
      'Origin': 'https://snapinsta.app',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: formData.toString(),
  });

  if (!postRes.ok) throw new Error(`snapinsta HTTP ${postRes.status}`);

  const result = await postRes.json();
  if (!result || result.status === 'error') throw new Error('snapinsta error');

  const mediaList = [];

  // Parse HTML dari result
  const resultHtml = result.data || result.html || '';
  const urlMatches = [...resultHtml.matchAll(/href="(https?:\/\/[^"]+?(?:\.mp4|\.jpg|\.jpeg|\.webp)[^"]*?)"/gi)];

  for (const match of urlMatches) {
    const mediaUrl = match[1];
    mediaList.push({
      url: mediaUrl,
      type: mediaUrl.includes('.mp4') ? 'video' : 'image',
      thumbnail: null,
    });
  }

  if (mediaList.length === 0) throw new Error('No media parsed from snapinsta');

  return buildResponse(mediaList, {});
}

// ─────────────────────────────────────────────────────────────
//  METODE 3: SSINSTAGRAM — ssinstagram.net public API
// ─────────────────────────────────────────────────────────────
async function fetchViaSsInstagram(url) {
  const response = await fetch('https://ssinstagram.net/api/convert', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0',
      'Referer': 'https://ssinstagram.net/',
    },
    body: JSON.stringify({ url }),
  });

  if (!response.ok) throw new Error(`ssinstagram HTTP ${response.status}`);
  const data = await response.json();

  if (!data || (!data.url && !data.media)) throw new Error('No data from ssinstagram');

  const mediaList = [];

  if (data.url) {
    mediaList.push({
      url: data.url,
      type: data.url.includes('.mp4') ? 'video' : 'image',
      thumbnail: data.thumbnail || null,
    });
  }

  if (data.media && Array.isArray(data.media)) {
    data.media.forEach(item => {
      mediaList.push({
        url: item.url,
        type: item.url.includes('.mp4') ? 'video' : 'image',
        thumbnail: item.thumbnail || null,
      });
    });
  }

  if (mediaList.length === 0) throw new Error('Empty media list from ssinstagram');

  return buildResponse(mediaList, data);
}

// ─────────────────────────────────────────────────────────────
//  HELPER — Bangun response standar ke frontend
// ─────────────────────────────────────────────────────────────
function buildResponse(mediaList, raw) {
  return {
    success: true,
    username: raw.username || raw.author || 'instagram_user',
    caption: raw.caption || raw.description || '',
    likes: raw.likes || raw.like_count || 0,
    comments: raw.comments || raw.comment_count || 0,
    taken_at: Math.floor(Date.now() / 1000),
    media: mediaList,
  };
}

// ─────────────────────────────────────────────────────────────
//  HELPER — Bersihkan URL Instagram
// ─────────────────────────────────────────────────────────────
function cleanInstagramUrl(url) {
  try {
    const u = new URL(url);
    // Hapus query params tracking (utm, igsh, dll)
    return `${u.origin}${u.pathname}`.replace(/\/$/, '') + '/';
  } catch {
    return url;
  }
}