import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const BOOKS_FILE = path.join(ROOT, 'src', 'data', 'bibleBooks.ts');
const OUT_MAP_FILE = path.join(ROOT, 'src', 'data', 'verifiedChapters.json');
const CRAWL_DIR = path.join(ROOT, '.crawl-cache');
const TRANSCRIPTS_DIR = path.join(CRAWL_DIR, 'transcripts');
const SQL_DIR = path.join(CRAWL_DIR, 'sql');

fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });
fs.mkdirSync(SQL_DIR, { recursive: true });

// 1. Parse all books (id, chapters, searchName) from src/data/bibleBooks.ts
const booksSrc = fs.readFileSync(BOOKS_FILE, 'utf8');
const books = [];
const blockRe = /\{\s*id:\s*'([^']+)'[\s\S]*?chapters:\s*(\d+)[\s\S]*?searchName:\s*'([^']+)'[\s\S]*?\}/g;
for (const m of booksSrc.matchAll(blockRe)) {
  books.push({ id: m[1], chapters: Number(m[2]), searchName: m[3] });
}

const allTasks = [];
for (const b of books) {
  for (let ch = 1; ch <= b.chapters; ch++) {
    allTasks.push({ key: `${b.id}_${ch}`, bookId: b.id, chapter: ch, searchName: b.searchName });
  }
}
console.log(`Loaded ${books.length} books, ${allTasks.length} total chapters.`);

// Load existing chapter->videoId map if resuming
let chapterMap = {};
if (fs.existsSync(OUT_MAP_FILE)) {
  try {
    chapterMap = JSON.parse(fs.readFileSync(OUT_MAP_FILE, 'utf8'));
  } catch {
    chapterMap = {};
  }
}

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function normalizePolish(s) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l');
}

function collectVideoRenderers(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out);
    return;
  }
  if (node.videoRenderer && typeof node.videoRenderer === 'object') {
    out.push(node.videoRenderer);
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectVideoRenderers(val, out);
  }
}

async function discoverChapterVideoId(searchName, chapter) {
  const padded = String(chapter).padStart(2, '0');
  const query = `Langusta na Palmie ${searchName} Rozdział ${padded}`;
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pl&gl=PL`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return null;
    const data = JSON.parse(match[1]);
    const renderers = [];
    collectVideoRenderers(data, renderers);

    const bookNorm = normalizePolish(searchName);
    let bestId = null;
    let bestScore = -1;

    for (const r of renderers.slice(0, 10)) {
      const vid = typeof r.videoId === 'string' ? r.videoId : '';
      if (!VIDEO_ID_RE.test(vid)) continue;
      const title = Array.isArray(r.title?.runs)
        ? r.title.runs.map((t) => t.text || '').join('')
        : '';
      const channel = Array.isArray(r.ownerText?.runs)
        ? r.ownerText.runs.map((t) => t.text || '').join('')
        : '';

      const tNorm = normalizePolish(title);
      const cNorm = normalizePolish(channel);
      let score = 0;
      if (cNorm.includes('langusta na palmie')) score += 60;
      if (tNorm.includes(bookNorm)) score += 30;
      if (tNorm.includes(`rozdzial ${padded}`) || tNorm.includes(`rozdzial ${chapter}`)) score += 40;
      else if (new RegExp(`\\b0?${chapter}\\b`).test(tNorm)) score += 15;

      if (score > bestScore) {
        bestScore = score;
        bestId = vid;
      }
    }
    return bestScore >= 60 ? bestId : null;
  } catch {
    return null;
  }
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

function parseCompactCaptionsXml(xml) {
  const segs = [];
  for (const m of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const attrs = m[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);
    const startMs = Number(tMatch[1]);
    const durMs = dMatch ? Number(dMatch[1]) : 3500;
    const t = decodeXmlEntities(m[2]);
    if (!t) continue;
    segs.push({
      s: Number((startMs / 1000).toFixed(2)),
      e: Number(((startMs + Math.max(500, durMs)) / 1000).toFixed(2)),
      t,
    });
  }
  if (segs.length > 0) return segs;

  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attrs = m[1];
    const sMatch = attrs.match(/\bstart="([\d.]+)"/);
    if (!sMatch) continue;
    const dMatch = attrs.match(/\bdur="([\d.]+)"/);
    const s = Number(Number(sMatch[1]).toFixed(2));
    const dur = dMatch ? Number(dMatch[1]) : 3.5;
    const t = decodeXmlEntities(m[2]);
    if (!t) continue;
    segs.push({ s, e: Number((s + Math.max(0.5, dur)).toFixed(2)), t });
  }
  return segs;
}

async function fetchCompactTranscript(videoId) {
  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=pl`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9',
      },
    });
    if (!watchRes.ok) return null;
    const html = await watchRes.text();
    const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    if (!apiKeyMatch) return null;

    const playerRes = await fetch(
      `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKeyMatch[1])}`,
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
    const playerData = await playerRes.json();
    const tracks = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    if (!Array.isArray(tracks) || tracks.length === 0) return null;

    const track =
      tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode === 'pl') ||
      tracks[0];
    if (!track?.baseUrl) return null;

    const capRes = await fetch(track.baseUrl, {
      headers: {
        'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
      },
    });
    if (!capRes.ok) return null;
    const xml = await capRes.text();
    const segs = parseCompactCaptionsXml(xml);
    if (segs.length === 0) return null;

    return {
      available: true,
      source: 'youtube_captions',
      language: track.languageCode || 'pl',
      compactSegments: segs,
    };
  } catch {
    return null;
  }
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const current = idx++;
      await fn(items[current], current);
    }
  });
  await Promise.all(workers);
}

// Phase 1: Discover videoIds for all chapters
const missingChapters = allTasks.filter((t) => !chapterMap[t.key]);
console.log(`Phase 1: Discovering videoIds for ${missingChapters.length} chapters...`);
let discovered = 0;
await runPool(missingChapters, 16, async (task, i) => {
  const vid = await discoverChapterVideoId(task.searchName, task.chapter);
  if (vid) {
    chapterMap[task.key] = vid;
    discovered++;
  }
  if ((i + 1) % 50 === 0 || i + 1 === missingChapters.length) {
    fs.writeFileSync(OUT_MAP_FILE, JSON.stringify(chapterMap), 'utf8');
    console.log(`  [Discovery] ${i + 1}/${missingChapters.length} processed (${Object.keys(chapterMap).length} mapped)`);
  }
});
fs.writeFileSync(OUT_MAP_FILE, JSON.stringify(chapterMap), 'utf8');
console.log(`Phase 1 complete: ${Object.keys(chapterMap).length} chapters mapped.`);

// Phase 2: Fetch Polish transcripts for all unique videoIds
const uniqueIds = Array.from(new Set(Object.values(chapterMap)));
const missingTranscripts = uniqueIds.filter(
  (vid) => !fs.existsSync(path.join(TRANSCRIPTS_DIR, `${vid}.json`))
);
console.log(`Phase 2: Fetching transcripts for ${missingTranscripts.length} unique videos...`);
let fetched = 0;
await runPool(missingTranscripts, 16, async (vid, i) => {
  const payload = await fetchCompactTranscript(vid);
  if (payload) {
    fs.writeFileSync(path.join(TRANSCRIPTS_DIR, `${vid}.json`), JSON.stringify(payload), 'utf8');
    fetched++;
  }
  if ((i + 1) % 50 === 0 || i + 1 === missingTranscripts.length) {
    console.log(`  [Transcripts] ${i + 1}/${missingTranscripts.length} processed (${fetched} downloaded)`);
  }
});

// Phase 3: Build SQL batches for Cloudflare D1 import (50 rows per SQL file)
const transcriptFiles = fs.readdirSync(TRANSCRIPTS_DIR).filter((f) => f.endsWith('.json'));
console.log(`Phase 3: Generating SQL batches for ${transcriptFiles.length} transcripts...`);
const BATCH_SIZE = 40;
let batchNum = 0;
for (let i = 0; i < transcriptFiles.length; i += BATCH_SIZE) {
  batchNum++;
  const slice = transcriptFiles.slice(i, i + BATCH_SIZE);
  const lines = [];
  for (const file of slice) {
    const vid = file.replace(/\.json$/, '');
    const raw = fs.readFileSync(path.join(TRANSCRIPTS_DIR, file), 'utf8');
    const escaped = raw.replace(/'/g, "''");
    lines.push(
      `INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES ('${vid}', 'pl', 'youtube_captions', '${escaped}');`
    );
  }
  fs.writeFileSync(
    path.join(SQL_DIR, `batch-${String(batchNum).padStart(3, '0')}.sql`),
    lines.join('\n'),
    'utf8'
  );
}
console.log(`All done! Generated ${batchNum} SQL batch files in .crawl-cache/sql/.`);
