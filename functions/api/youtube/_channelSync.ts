import { VIDEO_ID_REGEX } from './_shared';

export const LANGUSTA_CHANNEL_ID = 'UCme4ZOv65uzGADXuvtHkSvA';
export const KNOTKI_PLAYLIST_ID = 'PLVdrvbY9AVQp35z3JMTiWeQ11rjMSTmeB';

const SYNC_INTERVAL_MS = 3 * 60 * 60 * 1000; // 3 hours

export interface BookAliasRule {
  bookId: string;
  maxChapter: number;
  aliases: string[];
}

export const BOOK_MAX_CHAPTERS: Record<string, number> = {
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

// Map sorted longest-first during matching so e.g. "1 J", "Joz", "Jr", "Jud" never collide with "J"
const RAW_ABBR_MAP: Array<[string, string]> = [
  // Multi-word / numbered books first
  ['1 list do koryntian', '1kor'], ['2 list do koryntian', '2kor'],
  ['1 list do tesaloniczan', '1tes'], ['2 list do tesaloniczan', '2tes'],
  ['1 list do tymoteusza', '1tm'], ['2 list do tymoteusza', '2tm'],
  ['1 list piotra', '1p'], ['2 list piotra', '2p'],
  ['1 list jana', '1j'], ['2 list jana', '2j'], ['3 list jana', '3j'],
  ['1 księga samuela', '1sm'], ['2 księga samuela', '2sm'],
  ['1 księga królewska', '1krl'], ['2 księga królewska', '2krl'],
  ['1 księga kronik', '1krn'], ['2 księga kronik', '2krn'],
  ['1 księga machabejska', '1mch'], ['2 księga machabejska', '2mch'],
  ['pieśń nad pieśniami', 'pnp'], ['dzieje apostolskie', 'dz'],
  ['ewangelia mateusza', 'mt'], ['ewangelia marka', 'mk'],
  ['ewangelia łukasza', 'lk'], ['ewangelia jana', 'j'],
  ['apokalipsa', 'ap'], ['księga rodzaju', 'rdz'], ['księga wyjścia', 'wj'],
  ['księga kapłańska', 'kpl'], ['księga liczb', 'lb'],
  ['księga powtórzonego prawa', 'pwt'], ['księga jozuego', 'joz'],
  ['księga sędziów', 'sdz'], ['księga rut', 'rt'], ['księga ezdrasza', 'ezd'],
  ['księga nehemiasza', 'ne'], ['księga estery', 'est'], ['księga tobiasza', 'tb'],
  ['księga judyty', 'jdt'], ['księga hioba', 'hi'], ['księga psalmów', 'ps'],
  ['księga przysłów', 'prz'], ['księga koheleta', 'koh'], ['księga mądrości', 'mdr'],
  ['księga syracha', 'syr'], ['mądrość syracha', 'syr'],
  ['księga izajasza', 'iz'], ['księga jeremiasza', 'jr'], ['lamentacje', 'lm'],
  ['księga barucha', 'ba'], ['księga ezechiela', 'ez'], ['księga daniela', 'dn'],
  ['księga ozeasza', 'oz'], ['księga joela', 'jl'], ['księga amosa', 'am'],
  ['księga abdiasza', 'ab'], ['księga jonasza', 'jon'], ['księga micheasza', 'mi'],
  ['księga nahuma', 'na'], ['księga habakuka', 'ha'], ['księga sofoniasza', 'so'],
  ['księga aggeusza', 'ag'], ['księga zachariasza', 'za'], ['księga malachiasza', 'ml'],
  ['list do rzymian', 'rz'], ['list do galatów', 'ga'], ['list do efezjan', 'ef'],
  ['list do filipian', 'flp'], ['list do kolosan', 'kol'], ['list do tytusa', 'tt'],
  ['list do filemona', 'flm'], ['list do hebrajczyków', 'hbr'],
  ['list jakuba', 'jk'], ['list judy', 'jud'],
  // Standard Polish liturgical abbreviations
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
];

const SORTED_ABBR_RULES = [...RAW_ABBR_MAP].sort((a, b) => b[0].length - a[0].length);

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SIGLA_REGEX_SOURCE = SORTED_ABBR_RULES.map(([abbr]) => {
  const parts = abbr.split(/\s+/).map(escapeRegex).join('\\s*');
  return parts;
}).join('|');

const ABBR_LOOKUP = new Map<string, string>(
  SORTED_ABBR_RULES.map(([abbr, bookId]) => [abbr.toLowerCase().replace(/\s+/g, ''), bookId])
);

export interface ParsedChapterRef {
  bookId: string;
  chapter: number;
  referenceLabel: string;
}

export interface FeedVideoEntry {
  videoId: string;
  title: string;
  publishedAt: string;
  description: string;
  source: 'channel_rss' | 'knotki_playlist';
}

export interface SyncedChannelVideoDto {
  videoId: string;
  title: string;
  series: string;
  kind: string;
  description: string;
  liturgicalDate: string | null;
  publishedAt: string | null;
  thumbnail: string;
  referenceLabel?: string;
  chapters?: ParsedChapterRef[];
}

export function extractBibleChaptersFromText(text: string): ParsedChapterRef[] {
  if (!text) return [];
  // Strip dates (DD.MM.YYYY / YYYY-MM-DD) and episode tags ([#123]) to prevent false positives
  const cleaned = text
    .replace(/\[#?\d+\]/g, ' ')
    .replace(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ');

  const regex = new RegExp(
    `(?<![A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9])(${SIGLA_REGEX_SOURCE})\\.?\\s*(\\d{1,3})(?:\\s*\\(\\d{1,3}\\))?(?:\\s*[,:\\-–]\\s*[\\d\\s,a-f\\-–i.()por:]+)?(?![A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż])`,
    'gi'
  );

  const seen = new Set<string>();
  const results: ParsedChapterRef[] = [];

  for (const match of cleaned.matchAll(regex)) {
    const rawBook = match[1].toLowerCase().replace(/\s+/g, '');
    const bookId = ABBR_LOOKUP.get(rawBook);
    if (!bookId) continue;
    const chapter = Number.parseInt(match[2], 10);
    const maxCh = BOOK_MAX_CHAPTERS[bookId];
    if (!maxCh || !Number.isInteger(chapter) || chapter < 1 || chapter > maxCh) continue;
    const key = `${bookId}_${chapter}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const label = match[0].trim().replace(/\s+/g, ' ').slice(0, 60);
    results.push({ bookId, chapter, referenceLabel: label });
  }

  return results;
}

export function classifyLangustaVideo(title: string): { series: string; kind: string } {
  const lower = title.toLowerCase();
  if (lower.includes('knotki')) return { series: 'Knotki', kind: 'Komentarz codzienny' };
  if (lower.includes('plaster miodu')) return { series: 'Plaster Miodu', kind: 'Konferencja' };
  if (lower.includes('pachnid')) return { series: 'Pachnidła', kind: 'Rekolekcje' };
  if (lower.includes('straszne rekolekcje')) return { series: 'Straszne rekolekcje', kind: 'Rekolekcje' };
  if (lower.includes('cnn')) return { series: 'CNN', kind: 'Komentarz niedzielny' };
  if (lower.includes('wstawaki')) return { series: 'Wstawaki', kind: 'Vlog' };
  if (lower.includes('zasypiaki')) return { series: 'Zasypiaki', kind: 'Podcast' };
  if (lower.includes('bukłaki') || lower.includes('buklaki')) return { series: 'Bukłaki', kind: 'Konferencja' };
  if (lower.includes('rozdział') || lower.includes('rozdzial')) return { series: 'Czytamy Pismo Święte', kind: 'Czytanie' };
  return { series: 'Langusta na palmie', kind: 'Komentarz' };
}

export function extractPolishDateToIso(title: string): string | null {
  const m = title.match(/\b(\d{2})\.(\d{2})\.(\d{4})\b/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = Number.parseInt(dd, 10);
  const mo = Number.parseInt(mm, 10);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${yyyy}-${mm}-${dd}`;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number.parseInt(num, 10)));
}

export function parseAtomFeed(
  xml: string,
  source: 'channel_rss' | 'knotki_playlist'
): FeedVideoEntry[] {
  const entries: FeedVideoEntry[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;

  for (const m of xml.matchAll(entryRegex)) {
    const block = m[1];
    const videoId = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() || '';
    if (!VIDEO_ID_REGEX.test(videoId)) continue;
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() || '';
    const publishedAt = block.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() || '';
    const rawDesc =
      block.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1]?.trim() || '';

    entries.push({
      videoId,
      title: decodeXmlEntities(rawTitle),
      publishedAt,
      description: decodeXmlEntities(rawDesc).slice(0, 600),
      source,
    });
  }

  return entries;
}

export async function fetchOpokaReadingsForDate(isoDate: string): Promise<ParsedChapterRef[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];
  try {
    const res = await fetch(`https://opoka.org.pl/liturgia/${isoDate}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const blockRegex =
      /<div class="subsec (?:czyt1|psalm|czyt2|ewangelia)"[^>]*>[\s\S]*?<div>([\s\S]*?)<\/div>\s*<\/div>/gi;

    const seen = new Set<string>();
    const refs: ParsedChapterRef[] = [];

    for (const m of html.matchAll(blockRegex)) {
      const innerText = m[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const parsed = extractBibleChaptersFromText(innerText);
      for (const p of parsed) {
        const key = `${p.bookId}_${p.chapter}`;
        if (seen.has(key)) continue;
        seen.add(key);
        refs.push({
          bookId: p.bookId,
          chapter: p.chapter,
          referenceLabel: innerText.slice(0, 60),
        });
      }
    }

    return refs;
  } catch {
    return [];
  }
}

export async function syncLangustaChannelVideos(
  db: D1Database,
  options: { force?: boolean; maxOpokaLookups?: number } = {}
): Promise<{ syncedCount: number; totalVideos: number; lastSyncAt: string; skipped: boolean }> {
  const force = Boolean(options.force);
  const maxOpokaLookups = Math.max(1, Math.min(12, options.maxOpokaLookups ?? 8));

  const metaRow = await db
    .prepare("SELECT meta_value FROM channel_sync_meta WHERE meta_key = 'last_sync_at'")
    .first<{ meta_value: string }>();

  const lastSyncMs = metaRow?.meta_value ? Date.parse(metaRow.meta_value) : 0;
  if (!force && lastSyncMs && Date.now() - lastSyncMs < SYNC_INTERVAL_MS) {
    const countRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM channel_videos')
      .first<{ cnt: number }>();
    return {
      syncedCount: 0,
      totalVideos: countRow?.cnt ?? 0,
      lastSyncAt: metaRow!.meta_value,
      skipped: true,
    };
  }

  const [channelRes, knotkiRes] = await Promise.all([
    fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${LANGUSTA_CHANNEL_ID}`).catch(
      () => null
    ),
    fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${KNOTKI_PLAYLIST_ID}`).catch(
      () => null
    ),
  ]);

  const feedMap = new Map<string, FeedVideoEntry>();
  if (channelRes?.ok) {
    const xml = await channelRes.text();
    for (const e of parseAtomFeed(xml, 'channel_rss')) {
      feedMap.set(e.videoId, e);
    }
  }
  if (knotkiRes?.ok) {
    const xml = await knotkiRes.text();
    for (const e of parseAtomFeed(xml, 'knotki_playlist')) {
      if (!feedMap.has(e.videoId)) feedMap.set(e.videoId, e);
    }
  }

  const candidateIds = Array.from(feedMap.keys());
  const existingIds = new Set<string>();
  if (candidateIds.length > 0) {
    const placeholders = candidateIds.map(() => '?').join(',');
    const existing = await db
      .prepare(`SELECT video_id FROM channel_videos WHERE video_id IN (${placeholders})`)
      .bind(...candidateIds)
      .all<{ video_id: string }>();
    for (const row of existing.results || []) {
      existingIds.add(row.video_id);
    }
  }

  let syncedCount = 0;
  let opokaLookupsUsed = 0;

  for (const entry of feedMap.values()) {
    if (existingIds.has(entry.videoId)) continue;

    const { series, kind } = classifyLangustaVideo(entry.title);
    const liturgicalDate = series === 'Knotki' ? extractPolishDateToIso(entry.title) : null;
    let chapters: ParsedChapterRef[] = [];

    if (series === 'Knotki' && liturgicalDate) {
      if (opokaLookupsUsed < maxOpokaLookups) {
        opokaLookupsUsed++;
        chapters = await fetchOpokaReadingsForDate(liturgicalDate);
      } else {
        continue; // Retry in next sync pass so we don't store Knotki without readings
      }
    } else {
      chapters = extractBibleChaptersFromText(`${entry.title}\n${entry.description}`);
      // Keep non-Knotki videos only if they reference at least one Bible chapter
      if (chapters.length === 0) continue;
    }

    const shortDesc =
      chapters.length > 0
        ? series === 'Knotki' && liturgicalDate
          ? `Komentarz do czytań z dnia ${liturgicalDate.split('-').reverse().join('.')} (${chapters
              .map((c) => c.referenceLabel)
              .join(', ')}).`
          : `Powiązane fragmenty: ${chapters.map((c) => c.referenceLabel).join(', ')}.`
        : entry.description.split('\n')[0]?.slice(0, 180) || 'Nowy odcinek z kanału Langusta na palmie.';

    const statements: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT OR REPLACE INTO channel_videos
           (video_id, title, series, kind, description, liturgical_date, published_at, thumbnail, source, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
        )
        .bind(
          entry.videoId,
          entry.title,
          series,
          kind,
          shortDesc,
          liturgicalDate,
          entry.publishedAt || new Date().toISOString(),
          `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
          entry.source
        ),
    ];

    for (const ch of chapters) {
      statements.push(
        db
          .prepare(
            `INSERT OR REPLACE INTO channel_video_chapters
             (video_id, book_id, chapter, reference_label)
             VALUES (?, ?, ?, ?)`
          )
          .bind(entry.videoId, ch.bookId, ch.chapter, ch.referenceLabel)
      );
    }

    await db.batch(statements);
    syncedCount++;
  }

  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR REPLACE INTO channel_sync_meta (meta_key, meta_value, updated_at)
       VALUES ('last_sync_at', ?, datetime('now'))`
    )
    .bind(nowIso)
    .run();

  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM channel_videos')
    .first<{ cnt: number }>();

  return {
    syncedCount,
    totalVideos: countRow?.cnt ?? 0,
    lastSyncAt: nowIso,
    skipped: false,
  };
}

export async function getChannelVideosForChapter(
  db: D1Database,
  bookId: string,
  chapter: number
): Promise<SyncedChannelVideoDto[]> {
  try {
    const res = await db
      .prepare(
        `SELECT v.video_id, v.title, v.series, v.kind, v.description,
                v.liturgical_date, v.published_at, v.thumbnail, c.reference_label
         FROM channel_video_chapters c
         JOIN channel_videos v ON v.video_id = c.video_id
         WHERE c.book_id = ? AND c.chapter = ?
         ORDER BY COALESCE(v.liturgical_date, v.published_at) DESC
         LIMIT 12`
      )
      .bind(bookId, chapter)
      .all<{
        video_id: string;
        title: string;
        series: string;
        kind: string;
        description: string;
        liturgical_date: string | null;
        published_at: string | null;
        thumbnail: string | null;
        reference_label: string;
      }>();

    return (res.results || []).map((row) => ({
      videoId: row.video_id,
      title: row.title,
      series: row.series,
      kind: row.kind,
      description: row.description,
      liturgicalDate: row.liturgical_date,
      publishedAt: row.published_at,
      thumbnail: row.thumbnail || `https://i.ytimg.com/vi/${row.video_id}/hqdefault.jpg`,
      referenceLabel: row.reference_label,
    }));
  } catch {
    return [];
  }
}

export async function getLatestSyncedChannelVideos(
  db: D1Database,
  limit = 16
): Promise<SyncedChannelVideoDto[]> {
  try {
    const safeLimit = Math.max(1, Math.min(40, limit));
    const vidsRes = await db
      .prepare(
        `SELECT video_id, title, series, kind, description, liturgical_date, published_at, thumbnail
         FROM channel_videos
         ORDER BY COALESCE(liturgical_date, published_at) DESC
         LIMIT ?`
      )
      .bind(safeLimit)
      .all<{
        video_id: string;
        title: string;
        series: string;
        kind: string;
        description: string;
        liturgical_date: string | null;
        published_at: string | null;
        thumbnail: string | null;
      }>();

    const rows = vidsRes.results || [];
    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.video_id);
    const placeholders = ids.map(() => '?').join(',');
    const chRes = await db
      .prepare(
        `SELECT video_id, book_id, chapter, reference_label
         FROM channel_video_chapters
         WHERE video_id IN (${placeholders})`
      )
      .bind(...ids)
      .all<{
        video_id: string;
        book_id: string;
        chapter: number;
        reference_label: string;
      }>();

    const chByVideo = new Map<string, ParsedChapterRef[]>();
    for (const c of chRes.results || []) {
      const list = chByVideo.get(c.video_id) || [];
      list.push({
        bookId: c.book_id,
        chapter: c.chapter,
        referenceLabel: c.reference_label,
      });
      chByVideo.set(c.video_id, list);
    }

    return rows.map((row) => ({
      videoId: row.video_id,
      title: row.title,
      series: row.series,
      kind: row.kind,
      description: row.description,
      liturgicalDate: row.liturgical_date,
      publishedAt: row.published_at,
      thumbnail: row.thumbnail || `https://i.ytimg.com/vi/${row.video_id}/hqdefault.jpg`,
      chapters: chByVideo.get(row.video_id) || [],
    }));
  } catch {
    return [];
  }
}
