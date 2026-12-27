import fs from 'fs';
import path from 'path';
import {
  cleanCompactSegments,
  type CompactSegment,
} from '../functions/api/youtube/_transcriptCleaner';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public', 'transcripts');
const CACHE_DIR = path.join(ROOT, '.crawl-cache', 'transcripts');
const SQL_DIR = path.join(ROOT, '.crawl-cache', 'sql-clean');

fs.mkdirSync(SQL_DIR, { recursive: true });

function buildWords(text: string, start: number, end: number) {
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

// 1. Clean all non-Gemini static transcripts in public/transcripts/
let publicCleaned = 0;
let publicSkippedGemini = 0;

if (fs.existsSync(PUBLIC_DIR)) {
  for (const file of fs.readdirSync(PUBLIC_DIR)) {
    if (!file.endsWith('.json')) continue;
    const fullPath = path.join(PUBLIC_DIR, file);
    const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));

    if (data.source === 'gemini_video') {
      publicSkippedGemini++;
      continue;
    }

    const rawSegs: CompactSegment[] = Array.isArray(data.compactSegments)
      ? data.compactSegments
      : Array.isArray(data.segments)
      ? data.segments.map((s: { start: number; end: number; text: string }) => ({
          s: s.start,
          e: s.end,
          t: s.text,
        }))
      : [];

    if (rawSegs.length === 0) continue;

    const cleaned = cleanCompactSegments(rawSegs);
    const nextPayload = {
      available: true,
      source: 'youtube_captions_clean',
      language: data.language || 'pl',
      segments: cleaned.map((c) => ({
        start: c.s,
        end: c.e,
        text: c.t,
        words: buildWords(c.t, c.s, c.e),
      })),
    };
    fs.writeFileSync(fullPath, JSON.stringify(nextPayload), 'utf8');
    publicCleaned++;
  }
}

console.log(`Static public/transcripts/: cleaned=${publicCleaned}, kept_gemini=${publicSkippedGemini}`);

// 2. Clean all .crawl-cache/transcripts/*.json & generate SQL batches for Cloudflare D1
for (const f of fs.readdirSync(SQL_DIR)) {
  if (f.endsWith('.sql')) fs.unlinkSync(path.join(SQL_DIR, f));
}

const crawlFiles = fs.existsSync(CACHE_DIR)
  ? fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith('.json'))
  : [];

const rows: Array<{ vid: string; lang: string; source: string; json: string }> = [];

for (const file of crawlFiles) {
  const vid = file.replace(/\.json$/, '');
  const fullPath = path.join(CACHE_DIR, file);
  const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const rawSegs: CompactSegment[] = Array.isArray(data.compactSegments)
    ? data.compactSegments
    : Array.isArray(data.segments)
    ? data.segments.map((s: { start: number; end: number; text: string }) => ({
        s: s.start,
        e: s.end,
        t: s.text,
      }))
    : [];
  if (rawSegs.length === 0) continue;

  const cleaned = cleanCompactSegments(rawSegs);
  const compactPayload = {
    available: true,
    source: 'youtube_captions_clean',
    language: data.language || 'pl',
    compactSegments: cleaned,
  };
  const serialized = JSON.stringify(compactPayload);
  rows.push({
    vid,
    lang: data.language || 'pl',
    source: 'youtube_captions_clean',
    json: serialized,
  });
}

// Write SQL batches (40 rows per batch -> small enough for D1 upload)
const BATCH_SIZE = 40;
let batchCount = 0;
for (let i = 0; i < rows.length; i += BATCH_SIZE) {
  batchCount++;
  const slice = rows.slice(i, i + BATCH_SIZE);
  const lines = slice.map((r) => {
    const esc = r.json.replace(/'/g, "''");
    return `INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES ('${r.vid}', '${r.lang}', '${r.source}', '${esc}');`;
  });
  fs.writeFileSync(
    path.join(SQL_DIR, `clean-batch-${String(batchCount).padStart(3, '0')}.sql`),
    lines.join('\n'),
    'utf8'
  );
}

console.log(`Crawl cache: cleaned ${rows.length} transcripts -> ${batchCount} SQL batches in .crawl-cache/sql-clean/`);
