import fs from 'node:fs';
import path from 'node:path';

const LANGUSTA_CHANNEL_ID = 'UCme4ZOv65uzGADXuvtHkSvA';
const KNOTKI_PLAYLIST_ID = 'PLVdrvbY9AVQp35z3JMTiWeQ11rjMSTmeB';
const OUT_FILE = path.join(process.cwd(), 'src', 'data', 'knotkiVideos.json');

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'pl-PL,pl;q=0.9',
};

const BOOK_MAX_CHAPTERS = {
  mt: 28, mk: 16, lk: 24, j: 21, dz: 28,
  rdz: 50, wj: 40, kpl: 27, lb: 36, pwt: 34,
  joz: 24, sdz: 21, rt: 4, '1sm': 31, '2sm': 24,
  '1krl': 22, '2krl': 25, '1krn': 29, '2krn': 36,
  ezd: 10, ne: 13, est: 10, tb: 14, jdt: 16, '1mch': 16, '2mch': 15,
  hi: 42, ps: 150, prz: 31, koh: 12, pnp: 8, mdr: 19, syr: 51,
  iz: 66, jr: 52, lm: 5, ba: 6, ez: 48, dn: 12,
  oz: 14, jl: 3, am: 9, ab: 1, jon: 4, mi: 7, na: 3, ha: 3, so: 3, ag: 2, za: 14, ml: 4,
  rz: 16, '1kor': 16, '2kor': 13, ga: 6, ef: 6, flp: 4, kol: 4,
  '1tes': 5, '2tes': 3, '1tm': 6, '2tm': 4, tt: 3, flm: 1, hbr: 13,
  jk: 5, '1p': 5, '2p': 3, '1j': 5, '2j': 1, '3j': 1, jud: 1, ap: 22,
};

const RAW_ABBR_MAP = [
  ['1 Kor', '1kor'], ['2 Kor', '2kor'], ['1 Tes', '1tes'], ['2 Tes', '2tes'],
  ['1 Tm', '1tm'], ['2 Tm', '2tm'], ['1 Sm', '1sm'], ['2 Sm', '2sm'],
  ['1 Krl', '1krl'], ['2 Krl', '2krl'], ['1 Krn', '1krn'], ['2 Krn', '2krn'],
  ['1 Mch', '1mch'], ['2 Mch', '2mch'], ['1 P', '1p'], ['2 P', '2p'],
  ['1 J', '1j'], ['2 J', '2j'], ['3 J', '3j'],
  ['1Kor', '1kor'], ['2Kor', '2kor'], ['1Tes', '1tes'], ['2Tes', '2tes'],
  ['1Tm', '1tm'], ['2Tm', '2tm'], ['1Sm', '1sm'], ['2Sm', '2sm'],
  ['1Krl', '1krl'], ['2Krl', '2krl'], ['1Krn', '1krn'], ['2Krn', '2krn'],
  ['1Mch', '1mch'], ['2Mch', '2mch'], ['1P', '1p'], ['2P', '2p'],
  ['1J', '1j'], ['2J', '2j'], ['3J', '3j'],
  ['Kpł', 'kpl'], ['Rdz', 'rdz'], ['Pwt', 'pwt'], ['Joz', 'joz'],
  ['Sdz', 'sdz'], ['Ezd', 'ezd'], ['Est', 'est'], ['Jdt', 'jdt'],
  ['Prz', 'prz'], ['Koh', 'koh'], ['Pnp', 'pnp'], ['Mdr', 'mdr'],
  ['Syr', 'syr'], ['Jon', 'jon'], ['Jud', 'jud'], ['Flp', 'flp'],
  ['Kol', 'kol'], ['Flm', 'flm'], ['Hbr', 'hbr'], ['Wj', 'wj'],
  ['Lb', 'lb'], ['Rt', 'rt'], ['Ne', 'ne'], ['Tb', 'tb'],
  ['Hi', 'hi'], ['Ps', 'ps'], ['Iz', 'iz'], ['Jr', 'jr'],
  ['Lm', 'lm'], ['Ba', 'ba'], ['Ez', 'ez'], ['Dn', 'dn'],
  ['Oz', 'oz'], ['Jl', 'jl'], ['Am', 'am'], ['Ab', 'ab'],
  ['Mi', 'mi'], ['Na', 'na'], ['Ha', 'ha'], ['So', 'so'],
  ['Ag', 'ag'], ['Za', 'za'], ['Ml', 'ml'], ['Mt', 'mt'],
  ['Mk', 'mk'], ['Łk', 'lk'], ['Dz', 'dz'], ['Rz', 'rz'],
  ['Ga', 'ga'], ['Ef', 'ef'], ['Tt', 'tt'], ['Jk', 'jk'],
  ['Ap', 'ap'], ['J', 'j'],
].sort((a, b) => b[0].length - a[0].length);

const ABBR_LOOKUP = new Map(
  RAW_ABBR_MAP.map(([a, id]) => [a.toLowerCase().replace(/\s+/g, ''), id])
);
const SIGLA_SRC = RAW_ABBR_MAP.map(([a]) =>
  a.split(/\s+/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')
).join('|');

function extractChapters(text) {
  const cleaned = String(text || '')
    .replace(/\[#?\d+\]/g, ' ')
    .replace(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
  const re = new RegExp(
    `(?<![A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9])(${SIGLA_SRC})\\.?\\s*(\\d{1,3})(?:\\s*\\(\\d{1,3}\\))?(?:\\s*[,:\\-–]\\s*[\\d\\s,a-f\\-–i.()por:]+)?(?![A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż])`,
    'gi'
  );
  const seen = new Set();
  const out = [];
  for (const m of cleaned.matchAll(re)) {
    const bookId = ABBR_LOOKUP.get(m[1].toLowerCase().replace(/\s+/g, ''));
    if (!bookId) continue;
    const ch = Number.parseInt(m[2], 10);
    const maxCh = BOOK_MAX_CHAPTERS[bookId];
    if (!maxCh || ch < 1 || ch > maxCh) continue;
    const key = `${bookId}_${ch}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ bookId, chapter: ch, referenceLabel: cleaned.trim().slice(0, 60) });
  }
  return out;
}

function decodeXml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseAtom(xml) {
  const list = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const b = m[1];
    const videoId = b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim();
    const title = decodeXml(b.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim());
    const publishedAt = b.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() || '';
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && /knotki/i.test(title)) {
      list.push({ videoId, title, publishedAt });
    }
  }
  return list;
}

function extractDateIso(title) {
  const m = String(title || '').match(/\b(\d{2})\.(\d{2})\.(\d{4})\b/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  return `${yyyy}-${mm}-${dd}`;
}

function collectPlaylistVideos(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectPlaylistVideos(item, out);
    return;
  }
  if (node.playlistVideoRenderer && typeof node.playlistVideoRenderer === 'object') {
    out.push(node.playlistVideoRenderer);
  }
  for (const v of Object.values(node)) {
    if (v && typeof v === 'object') collectPlaylistVideos(v, out);
  }
}

async function fetchOpokaReadings(isoDate) {
  const res = await fetch(`https://opoka.org.pl/liturgia/${isoDate}`, { headers: HEADERS });
  if (!res.ok) return [];
  const html = await res.text();
  const re =
    /<div class="subsec (?:czyt1|psalm|czyt2|ewangelia)"[^>]*>[\s\S]*?<div>([\s\S]*?)<\/div>\s*<\/div>/gi;
  const seen = new Set();
  const refs = [];
  for (const m of html.matchAll(re)) {
    const inner = m[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    for (const p of extractChapters(inner)) {
      const k = `${p.bookId}_${p.chapter}`;
      if (seen.has(k)) continue;
      seen.add(k);
      refs.push({ bookId: p.bookId, chapter: p.chapter, referenceLabel: inner.slice(0, 60) });
    }
  }
  return refs;
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const videoMap = new Map();

  // 1. Channel RSS (latest episodes including newest Knotki)
  try {
    const chXml = await (
      await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${LANGUSTA_CHANNEL_ID}`, {
        headers: HEADERS,
      })
    ).text();
    for (const e of parseAtom(chXml)) videoMap.set(e.videoId, e);
  } catch (err) {
    console.warn('Channel RSS warning:', err.message);
  }

  // 2. Knotki playlist RSS
  try {
    const plXml = await (
      await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${KNOTKI_PLAYLIST_ID}`, {
        headers: HEADERS,
      })
    ).text();
    for (const e of parseAtom(plXml)) {
      if (!videoMap.has(e.videoId)) videoMap.set(e.videoId, e);
    }
  } catch (err) {
    console.warn('Playlist RSS warning:', err.message);
  }

  // 3. Playlist HTML ytInitialData for deeper history (~50 newest episodes)
  try {
    const html = await (
      await fetch(`https://www.youtube.com/playlist?list=${KNOTKI_PLAYLIST_ID}&hl=pl`, {
        headers: HEADERS,
      })
    ).text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (m) {
      const data = JSON.parse(m[1]);
      const renderers = [];
      collectPlaylistVideos(data, renderers);
      for (const r of renderers) {
        const videoId = r.videoId;
        const title = (r.title?.runs || []).map((t) => t.text || '').join('').trim();
        if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && /knotki/i.test(title)) {
          if (!videoMap.has(videoId)) {
            videoMap.set(videoId, { videoId, title, publishedAt: '' });
          }
        }
      }
    }
  } catch (err) {
    console.warn('Playlist HTML warning:', err.message);
  }

  const withDates = Array.from(videoMap.values())
    .map((v) => ({ ...v, liturgicalDate: extractDateIso(v.title) }))
    .filter((v) => Boolean(v.liturgicalDate))
    .sort((a, b) => b.liturgicalDate.localeCompare(a.liturgicalDate))
    .slice(0, 50);

  console.log(`Found ${withDates.length} dated Knotki episodes. Fetching liturgical readings...`);

  const byChapter = {};
  const latest = [];

  for (let i = 0; i < withDates.length; i++) {
    const ep = withDates[i];
    try {
      const refs = await fetchOpokaReadings(ep.liturgicalDate);
      if (refs.length === 0) continue;
      const datePl = ep.liturgicalDate.split('-').reverse().join('.');
      const refSummary = refs.map((r) => r.referenceLabel).join(', ');
      const desc = `Komentarz do czytań z dnia ${datePl} (${refSummary}).`;

      latest.push({
        videoId: ep.videoId,
        title: ep.title,
        series: 'Knotki',
        kind: 'Komentarz codzienny',
        description: desc,
        liturgicalDate: ep.liturgicalDate,
        publishedAt: ep.publishedAt || `${ep.liturgicalDate}T00:00:00Z`,
        thumbnail: `https://i.ytimg.com/vi/${ep.videoId}/hqdefault.jpg`,
        chapters: refs,
      });

      for (const r of refs) {
        const key = `${r.bookId}_${r.chapter}`;
        if (!byChapter[key]) byChapter[key] = [];
        if (!byChapter[key].some((x) => x.videoId === ep.videoId)) {
          byChapter[key].push({
            videoId: ep.videoId,
            title: ep.title,
            series: 'Knotki',
            kind: 'Komentarz codzienny',
            description: `Czytanie z ${datePl}: ${r.referenceLabel}`,
            liturgicalDate: ep.liturgicalDate,
            referenceLabel: r.referenceLabel,
            publishedAt: ep.publishedAt || `${ep.liturgicalDate}T00:00:00Z`,
          });
        }
      }

      if ((i + 1) % 10 === 0 || i === withDates.length - 1) {
        console.log(`  [${i + 1}/${withDates.length}] ${ep.liturgicalDate} -> ${refs.length} readings`);
      }
      await sleep(160);
    } catch (err) {
      console.warn(`  Skip ${ep.liturgicalDate}: ${err.message}`);
    }
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const payload = {
    generatedAt: new Date().toISOString(),
    episodeCount: latest.length,
    chapterCount: Object.keys(byChapter).length,
    latest: latest.slice(0, 24),
    byChapter,
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Saved ${latest.length} Knotki episodes across ${Object.keys(byChapter).length} chapters to ${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
