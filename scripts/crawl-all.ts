import fs from 'fs';
import path from 'path';
import { BIBLE_BOOKS } from '../src/data/bibleBooks';

const ROOT = process.cwd();
const OUT_MAP_FILE = path.join(ROOT, 'src', 'data', 'verifiedChapters.json');
const CRAWL_DIR = path.join(ROOT, '.crawl-cache');
const TRANSCRIPTS_DIR = path.join(CRAWL_DIR, 'transcripts');
const SQL_DIR = path.join(CRAWL_DIR, 'sql');

fs.mkdirSync(TRANSCRIPTS_DIR, { recursive: true });
fs.mkdirSync(SQL_DIR, { recursive: true });

const TEST_LIMIT = Number(process.env.TEST_LIMIT || 0);
const PHASE = process.env.PHASE || 'all'; // 'discover' | 'transcripts' | 'sql' | 'all'

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function normalizePolish(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l');
}

function collectVideoRenderers(node: unknown, out: Record<string, unknown>[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as Record<string, unknown>);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') collectVideoRenderers(val, out);
  }
}

async function searchYouTube(query: string): Promise<Array<{ videoId: string; title: string; channel: string }>> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pl&gl=PL`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const renderers: Record<string, unknown>[] = [];
    collectVideoRenderers(data, renderers);

    const seen = new Set<string>();
    const results: Array<{ videoId: string; title: string; channel: string }> = [];
    for (const r of renderers) {
      const videoId = typeof r.videoId === 'string' ? r.videoId : '';
      if (!VIDEO_ID_RE.test(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);
      const titleRuns = (r.title as { runs?: Array<{ text?: string }> })?.runs;
      const title = Array.isArray(titleRuns) ? titleRuns.map((t) => t.text || '').join('').trim() : '';
      const ownerRuns = (r.ownerText as { runs?: Array<{ text?: string }> })?.runs;
      const channel = Array.isArray(ownerRuns) ? ownerRuns.map((t) => t.text || '').join('').trim() : '';
      if (title) results.push({ videoId, title, channel });
      if (results.length >= 12) break;
    }
    return results;
  } catch {
    return [];
  }
}

function scoreCandidate(
  v: { videoId: string; title: string; channel: string },
  searchName: string,
  chapter: number
): number {
  const tNorm = normalizePolish(v.title);
  const cNorm = normalizePolish(v.channel);
  const bNorm = normalizePolish(searchName);
  const padded = String(chapter).padStart(2, '0');
  let score = 0;

  if (cNorm.includes('langusta na palmie')) score += 60;
  // Match at least one significant word from book name
  const bookTokens = bNorm.split(/\s+/).filter((w) => w.length >= 3 && !['ksiega', 'list', 'swietego', 'ewangelia', 'wedlug'].includes(w));
  if (tNorm.includes(bNorm)) {
    score += 35;
  } else if (bookTokens.some((tok) => tNorm.includes(tok))) {
    score += 20;
  }
  if (tNorm.includes(`rozdzial ${padded}`) || tNorm.includes(`rozdzial ${chapter}`) || tNorm.includes(`psalm ${padded}`) || tNorm.includes(`psalm ${chapter}`)) {
    score += 40;
  } else if (new RegExp(`\\b0?${chapter}\\b`).test(tNorm)) {
    score += 20;
  }
  return score;
}

async function discoverChapterVideoId(searchName: string, chapter: number): Promise<string | null> {
  const padded = String(chapter).padStart(2, '0');
  const q1 = `Langusta na Palmie ${searchName} Rozdział ${padded}`;
  let candidates = await searchYouTube(q1);

  let bestId: string | null = null;
  let bestScore = -1;
  for (const c of candidates) {
    const sc = scoreCandidate(c, searchName, chapter);
    if (sc > bestScore) {
      bestScore = sc;
      bestId = c.videoId;
    }
  }
  if (bestScore >= 80 && bestId) return bestId;

  // Fallback query without "Rozdział" (helpful for Psalms, short books)
  const q2 = `Langusta na Palmie ${searchName} ${chapter}`;
  candidates = await searchYouTube(q2);
  for (const c of candidates) {
    const sc = scoreCandidate(c, searchName, chapter);
    if (sc > bestScore) {
      bestScore = sc;
      bestId = c.videoId;
    }
  }
  return bestScore >= 75 ? bestId : null;
}

function decodeXmlEntities(str: string): string {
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

function parseCompactCaptionsXml(xml: string) {
  const segs: Array<{ s: number; e: number; t: string }> = [];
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

async function fetchCompactTranscript(videoId: string) {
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
    const playerData = (await playerRes.json()) as {
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: Array<{ languageCode?: string; kind?: string; baseUrl?: string }>;
        };
      };
    };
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

async function runPool<T>(items: T[], concurrency: number, fn: (item: T, idx: number) => Promise<void>) {
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const current = idx++;
      await fn(items[current], current);
      await sleep(80);
    }
  });
  await Promise.all(workers);
}

async function main() {
  const allTasks: Array<{ key: string; bookId: string; chapter: number; searchName: string }> = [];
  for (const b of BIBLE_BOOKS) {
    for (let ch = 1; ch <= b.chapters; ch++) {
      allTasks.push({ key: `${b.id}_${ch}`, bookId: b.id, chapter: ch, searchName: b.searchName });
    }
  }
  console.log(`Loaded ${BIBLE_BOOKS.length} books, ${allTasks.length} total chapters.`);

  let chapterMap: Record<string, string> = {};
  if (fs.existsSync(OUT_MAP_FILE)) {
    try {
      chapterMap = JSON.parse(fs.readFileSync(OUT_MAP_FILE, 'utf8'));
    } catch {
      chapterMap = {};
    }
  }

  if (PHASE === 'discover' || PHASE === 'all') {
    let missing = allTasks.filter((t) => !chapterMap[t.key]);
    if (TEST_LIMIT > 0) missing = missing.slice(0, TEST_LIMIT);
    console.log(`Phase 1: Discovering videoIds for ${missing.length} chapters...`);
    let found = 0;
    await runPool(missing, 6, async (task, i) => {
      const vid = await discoverChapterVideoId(task.searchName, task.chapter);
      if (vid) {
        chapterMap[task.key] = vid;
        found++;
      }
      if ((i + 1) % 25 === 0 || i + 1 === missing.length) {
        fs.writeFileSync(OUT_MAP_FILE, JSON.stringify(chapterMap), 'utf8');
        console.log(`  [Discovery] ${i + 1}/${missing.length} (+${found} new, ${Object.keys(chapterMap).length} total mapped)`);
      }
    });
    fs.writeFileSync(OUT_MAP_FILE, JSON.stringify(chapterMap), 'utf8');
  }

  if (PHASE === 'transcripts' || PHASE === 'all') {
    let uniqueIds = Array.from(new Set(Object.values(chapterMap)));
    let missing = uniqueIds.filter((vid) => !fs.existsSync(path.join(TRANSCRIPTS_DIR, `${vid}.json`)));
    if (TEST_LIMIT > 0) missing = missing.slice(0, TEST_LIMIT);
    console.log(`Phase 2: Fetching transcripts for ${missing.length} unique videos...`);
    let fetched = 0;
    await runPool(missing, 8, async (vid, i) => {
      const payload = await fetchCompactTranscript(vid);
      if (payload) {
        fs.writeFileSync(path.join(TRANSCRIPTS_DIR, `${vid}.json`), JSON.stringify(payload), 'utf8');
        fetched++;
      }
      if ((i + 1) % 25 === 0 || i + 1 === missing.length) {
        console.log(`  [Transcripts] ${i + 1}/${missing.length} (${fetched} downloaded)`);
      }
    });
  }

  if (PHASE === 'sql' || PHASE === 'all') {
    // Clean old SQL batches
    for (const f of fs.readdirSync(SQL_DIR)) {
      if (f.endsWith('.sql')) fs.unlinkSync(path.join(SQL_DIR, f));
    }
    const files = fs.readdirSync(TRANSCRIPTS_DIR).filter((f) => f.endsWith('.json'));
    console.log(`Phase 3: Generating SQL batches for ${files.length} transcripts...`);
    const BATCH_SIZE = 35;
    let batchNum = 0;
    for (let i = 0; i < files.length; i += BATCH_SIZE) {
      batchNum++;
      const slice = files.slice(i, i + BATCH_SIZE);
      const lines = slice.map((file) => {
        const vid = file.replace(/\.json$/, '');
        const raw = fs.readFileSync(path.join(TRANSCRIPTS_DIR, file), 'utf8');
        const escaped = raw.replace(/'/g, "''");
        return `INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES ('${vid}', 'pl', 'youtube_captions', '${escaped}');`;
      });
      fs.writeFileSync(
        path.join(SQL_DIR, `batch-${String(batchNum).padStart(3, '0')}.sql`),
        lines.join('\n'),
        'utf8'
      );
    }
    console.log(`Generated ${batchNum} SQL batch files in .crawl-cache/sql/.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
