import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const CACHE_DIR = path.join(ROOT, '.transcript-cache');
const OUT_DIR = path.join(ROOT, 'public', 'transcripts');
const RELATED_FILE = path.join(ROOT, 'src', 'data', 'relatedSeries.ts');

fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. Copy existing .transcript-cache/*.json into public/transcripts/
if (fs.existsSync(CACHE_DIR)) {
  for (const file of fs.readdirSync(CACHE_DIR)) {
    if (file.endsWith('.json')) {
      fs.copyFileSync(path.join(CACHE_DIR, file), path.join(OUT_DIR, file));
      console.log(`Copied cached transcript: ${file}`);
    }
  }
}

// 2. Collect all verified video IDs from src/data/relatedSeries.ts
const src = fs.readFileSync(RELATED_FILE, 'utf8');
const idMatches = new Set();
for (const m of src.matchAll(/(?:videoId:\s*'|'\w+_\d+':\s*')([a-zA-Z0-9_-]{11})'/g)) {
  idMatches.add(m[1]);
}
const videoIds = Array.from(idMatches);
console.log(`Found ${videoIds.length} verified video IDs in relatedSeries.ts`);

function buildWords(text, start, end) {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalLen = tokens.reduce((sum, t) => sum + t.length, 0) || 1;
  const dur = Math.max(0.2, end - start);
  let cursor = start;
  return tokens.map((token, idx) => {
    const share = (token.length / totalLen) * dur;
    const wStart = Number(cursor.toFixed(2));
    const wEnd = Number((idx === tokens.length - 1 ? end : cursor + share).toFixed(2));
    cursor += share;
    return { text: token, start: wStart, end: wEnd };
  });
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCaptionsXml(xml) {
  const segments = [];
  // Format 1: <p t="1234" d="5678"><s>word</s>...</p> (srv3 / timedtext format=3)
  for (const m of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const attrs = m[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);
    const startMs = Number(tMatch[1]);
    const durMs = dMatch ? Number(dMatch[1]) : 3500;
    const text = decodeXmlEntities(m[2]);
    if (!text) continue;
    const start = Number((startMs / 1000).toFixed(2));
    const end = Number(((startMs + Math.max(500, durMs)) / 1000).toFixed(2));
    segments.push({ start, end, text, words: buildWords(text, start, end) });
  }
  if (segments.length > 0) return segments;

  // Format 2: <text start="1.23" dur="4.56">...</text>
  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attrs = m[1];
    const sMatch = attrs.match(/\bstart="([\d.]+)"/);
    if (!sMatch) continue;
    const dMatch = attrs.match(/\bdur="([\d.]+)"/);
    const start = Number(Number(sMatch[1]).toFixed(2));
    const dur = dMatch ? Number(dMatch[1]) : 3.5;
    const end = Number((start + Math.max(0.5, dur)).toFixed(2));
    const text = decodeXmlEntities(m[2]);
    if (!text) continue;
    segments.push({ start, end, text, words: buildWords(text, start, end) });
  }
  return segments;
}

async function fetchCaptionsForVideo(videoId) {
  const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=pl`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.5',
    },
  });
  if (!watchRes.ok) return null;
  const html = await watchRes.text();

  const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const apiKey = apiKeyMatch ? apiKeyMatch[1] : null;
  if (!apiKey) return null;

  const playerRes = await fetch(
    `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            hl: 'pl',
            gl: 'PL',
          },
        },
        videoId,
      }),
    }
  );
  if (!playerRes.ok) return null;
  const playerResponse = await playerRes.json();
  const tracks =
    playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  if (!Array.isArray(tracks) || tracks.length === 0) {
    console.log(`  [${videoId}] no captionTracks in ANDROID playerResponse`);
    return null;
  }

  // Prefer Polish manual captions, then Polish auto captions, then first available
  const track =
    tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr') ||
    tracks.find((t) => t.languageCode === 'pl') ||
    tracks[0];

  if (!track?.baseUrl) return null;

  const captionUrl = track.baseUrl;
  const capRes = await fetch(captionUrl, {
    headers: {
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    },
  });
  if (!capRes.ok) {
    console.log(`  [${videoId}] caption fetch HTTP ${capRes.status}`);
    return null;
  }
  const text = await capRes.text();
  if (!text.trim()) {
    console.log(`  [${videoId}] caption response empty (status ${capRes.status})`);
    return null;
  }

  const segments = parseCaptionsXml(text);
  if (segments.length === 0) return null;

  return {
    available: true,
    source: 'youtube_captions',
    language: track.languageCode || 'pl',
    segments,
  };
}

let okCount = 0;
let failCount = 0;
for (const vid of videoIds) {
  const outFile = path.join(OUT_DIR, `${vid}.json`);
  if (fs.existsSync(outFile)) {
    console.log(`[SKIP] ${vid} already exists`);
    okCount++;
    continue;
  }
  try {
    const payload = await fetchCaptionsForVideo(vid);
    if (payload) {
      fs.writeFileSync(outFile, JSON.stringify(payload), 'utf8');
      console.log(`[OK] ${vid} -> ${payload.segments.length} segments (${payload.language})`);
      okCount++;
    } else {
      console.log(`[MISS] ${vid} -> no captions returned`);
      failCount++;
    }
  } catch (err) {
    console.log(`[ERR] ${vid} -> ${err.message}`);
    failCount++;
  }
}
console.log(`Done. Available: ${okCount}, Missing: ${failCount}`);
