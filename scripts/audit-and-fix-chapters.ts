import fs from 'fs';
import path from 'path';
import { BIBLE_BOOKS, type BibleBook } from '../src/data/bibleBooks';
import {
  matchesBookAndChapter,
  scoreStrictChapterCandidate,
} from '../functions/api/youtube/_videoMatcher';

const ROOT = process.cwd();
const MAP_FILE = path.join(ROOT, 'src', 'data', 'verifiedChapters.json');
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  delayMs: number,
  fn: (item: T, idx: number) => Promise<void>
) {
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const current = idx++;
      await fn(items[current], current);
      if (delayMs > 0) await sleep(delayMs);
    }
  });
  await Promise.all(workers);
}

interface OEmbedInfo {
  title: string;
  author_name: string;
}

async function fetchOEmbed(videoId: string): Promise<OEmbedInfo | 'not_found' | 'error'> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
    );
    if (res.status === 404 || res.status === 401 || res.status === 403 || res.status === 400) {
      return 'not_found';
    }
    if (!res.ok) return 'error';
    const data = (await res.json()) as { title?: string; author_name?: string };
    if (!data.title || !data.author_name) return 'error';
    return { title: data.title, author_name: data.author_name };
  } catch {
    return 'error';
  }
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

async function searchYouTube(
  query: string
): Promise<Array<{ videoId: string; title: string; channel: string }>> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pl&gl=PL`;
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
      const title = Array.isArray(titleRuns)
        ? titleRuns.map((t) => t.text || '').join('').trim()
        : String((r.title as { simpleText?: string })?.simpleText || '').trim();
      const ownerRuns = (r.ownerText as { runs?: Array<{ text?: string }> })?.runs;
      const longBylineRuns = (r.longBylineText as { runs?: Array<{ text?: string }> })?.runs;
      const channel = Array.isArray(ownerRuns)
        ? ownerRuns.map((t) => t.text || '').join('').trim()
        : Array.isArray(longBylineRuns)
        ? longBylineRuns.map((t) => t.text || '').join('').trim()
        : '';
      if (title) results.push({ videoId, title, channel });
      if (results.length >= 16) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function findStrictChapterVideo(
  book: BibleBook,
  chapter: number,
  usedIds: Set<string>
): Promise<{ videoId: string; title: string } | null> {
  const padded = String(chapter).padStart(2, '0');
  const queries: string[] =
    book.id === 'ps'
      ? [
          `Langusta na Palmie "Księga Psalmów" "Psalm ${padded}"`,
          `Langusta na Palmie "Księga Psalmów" "Psalm ${chapter}"`,
          `Langusta na Palmie Psalm ${padded}`,
        ]
      : book.chapters === 1
      ? [
          `Langusta na Palmie "${book.searchName}"`,
          `Langusta na Palmie ${book.searchName} Rozdział 1`,
        ]
      : [
          `Langusta na Palmie "${book.searchName}" "Rozdział ${padded}"`,
          `Langusta na Palmie "${book.searchName}" "Rozdział ${chapter}"`,
          `Langusta na Palmie ${book.searchName} ${padded}`,
        ];

  for (const q of queries) {
    const candidates = await searchYouTube(q);
    const ranked = candidates
      .filter((c) => !usedIds.has(c.videoId))
      .map((c) => ({
        ...c,
        score: scoreStrictChapterCandidate(c.title, c.channel, 300, book, chapter),
      }))
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score);

    if (ranked[0]) {
      return { videoId: ranked[0].videoId, title: ranked[0].title };
    }
    await sleep(60);
  }
  return null;
}

async function main() {
  const booksById = new Map<string, BibleBook>(BIBLE_BOOKS.map((b) => [b.id, b]));
  const rawMap: Record<string, string> = fs.existsSync(MAP_FILE)
    ? JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'))
    : {};

  // Phase 1: oEmbed audit of every unique videoId in verifiedChapters.json
  const uniqueIds = Array.from(new Set(Object.values(rawMap).filter((v) => VIDEO_ID_RE.test(v))));
  console.log(`Phase 1: Auditing ${uniqueIds.length} unique videoIds via YouTube oEmbed...`);
  const metaMap = new Map<string, OEmbedInfo>();
  let oembedErrors = 0;
  let oembedNotFound = 0;

  await runPool(uniqueIds, 20, 20, async (vid, i) => {
    const info = await fetchOEmbed(vid);
    if (info === 'error') {
      oembedErrors++;
    } else if (info === 'not_found') {
      oembedNotFound++;
    } else {
      metaMap.set(vid, info);
    }
    if ((i + 1) % 200 === 0 || i + 1 === uniqueIds.length) {
      console.log(
        `  [oEmbed] ${i + 1}/${uniqueIds.length} checked (ok=${metaMap.size}, notFound=${oembedNotFound}, err=${oembedErrors})`
      );
    }
  });

  if (oembedErrors > uniqueIds.length * 0.3) {
    console.error(`ABORTING: oEmbed error rate too high (${oembedErrors}/${uniqueIds.length}).`);
    process.exit(1);
  }

  // Validate every entry and deduplicate strictly
  const validMap: Record<string, string> = {};
  const usedIds = new Set<string>();
  const invalidExamples: string[] = [];
  let validKept = 0;
  let invalidRemoved = 0;

  for (const [key, vid] of Object.entries(rawMap)) {
    const m = key.match(/^([a-z0-9]+)_(\d+)$/);
    if (!m) {
      invalidRemoved++;
      continue;
    }
    const book = booksById.get(m[1]);
    const chapter = Number.parseInt(m[2], 10);
    if (!book || !Number.isInteger(chapter)) {
      invalidRemoved++;
      continue;
    }
    const info = metaMap.get(vid);
    if (!info) {
      invalidRemoved++;
      continue;
    }
    if (matchesBookAndChapter(info.title, info.author_name, book, chapter) && !usedIds.has(vid)) {
      validMap[key] = vid;
      usedIds.add(vid);
      validKept++;
    } else {
      invalidRemoved++;
      if (invalidExamples.length < 30) {
        invalidExamples.push(`  REMOVED ${key} -> ${vid} | "${info.title}" (${info.author_name})`);
      }
    }
  }

  console.log(`\nAudit summary: kept=${validKept}, removed=${invalidRemoved}`);
  for (const line of invalidExamples) console.log(line);

  // Build ordered list of missing chapters across all 73 books
  const missingTasks: Array<{ key: string; book: BibleBook; chapter: number }> = [];
  for (const book of BIBLE_BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      const key = `${book.id}_${ch}`;
      if (!validMap[key]) {
        missingTasks.push({ key, book, chapter: ch });
      }
    }
  }

  console.log(`\nPhase 2: Searching strictly for ${missingTasks.length} missing/fixed chapters...`);
  let fixedCount = 0;
  let stillMissing = 0;

  await runPool(missingTasks, 5, 100, async (task, i) => {
    const found = await findStrictChapterVideo(task.book, task.chapter, usedIds);
    if (found && !usedIds.has(found.videoId)) {
      validMap[task.key] = found.videoId;
      usedIds.add(found.videoId);
      fixedCount++;
    } else {
      stillMissing++;
    }
    if ((i + 1) % 25 === 0 || i + 1 === missingTasks.length) {
      console.log(
        `  [Repair] ${i + 1}/${missingTasks.length} (+${fixedCount} fixed, ${stillMissing} not found)`
      );
    }
  });

  // Sort output cleanly by canonical BIBLE_BOOKS order & chapter number
  const sortedOut: Record<string, string> = {};
  for (const book of BIBLE_BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      const key = `${book.id}_${ch}`;
      if (validMap[key]) {
        sortedOut[key] = validMap[key];
      }
    }
  }

  fs.writeFileSync(MAP_FILE, JSON.stringify(sortedOut, null, 2), 'utf8');

  // Verify zero duplicates
  const seenCheck = new Set<string>();
  let dupCount = 0;
  for (const vid of Object.values(sortedOut)) {
    if (seenCheck.has(vid)) dupCount++;
    seenCheck.add(vid);
  }

  const finalMissing: string[] = [];
  for (const book of BIBLE_BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      const key = `${book.id}_${ch}`;
      if (!sortedOut[key]) finalMissing.push(key);
    }
  }

  console.log(`\n=== FINAL RESULT ===`);
  console.log(`Total chapters in canon: 1326`);
  console.log(`Verified mapped chapters: ${Object.keys(sortedOut).length}`);
  console.log(`Duplicate videoIds: ${dupCount}`);
  console.log(`Still unmapped (${finalMissing.length}): ${finalMissing.slice(0, 40).join(', ')}`);
  console.log(`hi_1 -> ${sortedOut['hi_1'] || 'MISSING'}`);
  console.log(`mt_1 -> ${sortedOut['mt_1'] || 'MISSING'}, mt_2 -> ${sortedOut['mt_2'] || 'MISSING'}, mt_3 -> ${sortedOut['mt_3'] || 'MISSING'}`);
  console.log(`rdz_20 -> ${sortedOut['rdz_20'] || 'MISSING'}, rdz_22 -> ${sortedOut['rdz_22'] || 'MISSING'}, rdz_23 -> ${sortedOut['rdz_23'] || 'MISSING'}, rdz_39 -> ${sortedOut['rdz_39'] || 'MISSING'}`);
  console.log(`dz_1 -> ${sortedOut['dz_1'] || 'MISSING'}, ps_23 -> ${sortedOut['ps_23'] || 'MISSING'}, 1kor_8 -> ${sortedOut['1kor_8'] || 'MISSING'}, 2kor_8 -> ${sortedOut['2kor_8'] || 'MISSING'}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
