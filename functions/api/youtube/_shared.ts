import {
  normalizePolish,
  scoreStrictChapterCandidate,
  type BookMatchTarget,
} from './_videoMatcher';

export interface YouTubeVideoDto {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  durationSeconds: number;
  thumbnail: string;
  score: number;
}

export const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export { normalizePolish };

function parseDurationToSeconds(duration: string): number {
  const parts = duration.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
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

export async function searchYouTubeRaw(query: string): Promise<YouTubeVideoDto[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pl&gl=PL`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.5',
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
    const videos: YouTubeVideoDto[] = [];

    for (const r of renderers) {
      const videoId = typeof r.videoId === 'string' ? r.videoId : '';
      if (!VIDEO_ID_REGEX.test(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);

      const titleRuns = (r.title as { runs?: Array<{ text?: string }> })?.runs;
      const title = Array.isArray(titleRuns)
        ? titleRuns.map((t) => t.text || '').join('').trim()
        : String((r.title as { simpleText?: string })?.simpleText || '').trim();
      if (!title) continue;

      const ownerRuns = (r.ownerText as { runs?: Array<{ text?: string }> })?.runs;
      const longBylineRuns = (r.longBylineText as { runs?: Array<{ text?: string }> })?.runs;
      const channel = Array.isArray(ownerRuns)
        ? ownerRuns.map((t) => t.text || '').join('').trim()
        : Array.isArray(longBylineRuns)
        ? longBylineRuns.map((t) => t.text || '').join('').trim()
        : '';

      const duration = String(
        (r.lengthText as { simpleText?: string })?.simpleText || ''
      ).trim();

      videos.push({
        videoId,
        title,
        channel,
        duration,
        durationSeconds: parseDurationToSeconds(duration),
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        score: 0,
      });
      if (videos.length >= 20) break;
    }

    return videos;
  } catch {
    return [];
  }
}

export function scoreChapterCandidate(
  v: YouTubeVideoDto,
  bookName: string,
  chapter: number,
  bookTarget?: BookMatchTarget
): number {
  if (bookTarget) {
    return scoreStrictChapterCandidate(v.title, v.channel, v.durationSeconds, bookTarget, chapter);
  }
  const titleNorm = normalizePolish(v.title);
  const channelNorm = normalizePolish(v.channel);
  const bookNorm = normalizePolish(bookName);
  if (!channelNorm.includes('langusta na palmie') && !channelNorm.includes('szustak')) {
    return -1000;
  }

  const explicit = titleNorm.match(/(?:rozdzial|rozdz\.?|psalm|ps\.?)\s*0*(\d+)\b/);
  if (explicit && Number.parseInt(explicit[1], 10) !== chapter) {
    return -1000;
  }

  const cleanBook = bookNorm
    .replace(/^ksiega\s+/, '')
    .replace(/^ewangelia\s+(wedlug\s+sw\.\s*)?/, '')
    .replace(/^list\s+(do\s+|sw\.\s*)?/, '')
    .trim();
  const bookTokens = cleanBook.split(/\s+/).filter((t) => t.length >= 3);
  if (bookTokens.length > 0 && !bookTokens.some((tok) => titleNorm.includes(tok.slice(0, Math.min(tok.length, 6))))) {
    return -1000;
  }

  let score = 0;
  if (channelNorm.includes('langusta na palmie')) score += 60;
  if (titleNorm.includes(bookNorm)) score += 30;
  if (explicit && Number.parseInt(explicit[1], 10) === chapter) {
    score += 40;
  } else if (new RegExp(`\\b0*${chapter}\\b`).test(titleNorm)) {
    score += 15;
  }
  if (v.durationSeconds >= 180) score += 10;
  return score;
}

const SERIES_KEYWORDS = [
  'cnn',
  'pachnidla',
  'straszne rekolekcje',
  'plaster miodu',
  'mleko i miod',
  'bestiariusz',
  'ballady',
  'wilki dwa',
  'akrobatyka',
  'projekt jonasz',
];

export function scoreSeriesCandidate(
  v: YouTubeVideoDto,
  query: string,
  opts?: { excludeChapterReadings?: boolean }
): number {
  const titleNorm = normalizePolish(v.title);
  const channelNorm = normalizePolish(v.channel);
  const queryNorm = normalizePolish(query);

  if (!channelNorm.includes('langusta na palmie') && !channelNorm.includes('szustak')) {
    return -1000;
  }

  if (
    opts?.excludeChapterReadings &&
    /\|\|\s*(?:rozdzial|rozdz\.?|psalm)\s*0*\d+/.test(titleNorm)
  ) {
    return -1000;
  }

  // If the query targets a known @Langustanapalmie series, require that series keyword in title
  for (const kw of SERIES_KEYWORDS) {
    const matched = kw === 'cnn' ? /\bcnn\b/.test(queryNorm) : queryNorm.includes(kw);
    if (matched) {
      const inTitle = kw === 'cnn' ? /\bcnn\b/.test(titleNorm) : titleNorm.includes(kw);
      if (!inTitle) return -1000;
    }
  }

  const tokens = queryNorm
    .split(/\s+/)
    .filter((t) => t.length > 2 && t !== 'langusta' && t !== 'palmie' && t !== 'na');
  let score = 0;
  if (channelNorm.includes('langusta na palmie')) score += 60;
  else if (channelNorm.includes('szustak')) score += 30;
  for (const tok of tokens) {
    if (titleNorm.includes(tok)) score += 15;
  }
  if (v.durationSeconds >= 180) score += 8;
  return score;
}

export function isStrictlyRelatedToChapter(
  v: YouTubeVideoDto,
  bookName: string,
  bookAbbr: string,
  chapter: number
): boolean {
  const channelNorm = normalizePolish(v.channel);
  if (!channelNorm.includes('langusta na palmie') && !channelNorm.includes('szustak')) return false;
  const titleNorm = normalizePolish(v.title);

  // Exclude regular "|| Rozdział XX" chapter readings of other books/chapters
  if (/\|\|\s*(?:rozdzial|rozdz\.?)\s*0*\d+/.test(titleNorm)) {
    return false;
  }

  const bookNorm = normalizePolish(bookName);

  // Allow PLASTER MIODU episodes matching the exact Psalm number
  if (bookNorm.includes('psalm')) {
    if (titleNorm.includes('plaster miodu')) {
      const psMatch = titleNorm.match(/psalm\s*0*(\d+)\b/);
      return Boolean(psMatch && Number.parseInt(psMatch[1], 10) === chapter);
    }
    const otherPs = titleNorm.match(/(?:psalm|ps\.?)\s*0*(\d+)\b/);
    if (otherPs && Number.parseInt(otherPs[1], 10) !== chapter) return false;
  }

  // Reject any explicit chapter reading video belonging to a DIFFERENT chapter number
  const otherRozdzial = titleNorm.match(/(?:rozdzial|rozdz\.?)\s*0*(\d+)\b/);
  if (otherRozdzial && Number.parseInt(otherRozdzial[1], 10) !== chapter) {
    return false;
  }

  const cleanStem = bookNorm
    .replace(/^ksiega\s+/, '')
    .replace(/^ewangelia\s+(wedlug\s+sw\.\s*)?/, '')
    .replace(/^list\s+(do\s+|sw\.\s*)?/, '')
    .replace(/^\d+\s+/, '')
    .trim();
  const stemTokens = cleanStem.split(/\s+/).filter((t) => t.length >= 3);
  const hasBook =
    stemTokens.length > 0 &&
    stemTokens.some((tok) => titleNorm.includes(tok.slice(0, Math.min(tok.length, 6))));

  const abbrNorm = normalizePolish(bookAbbr).replace(/\s+/g, '\\s*');
  const abbrWithCh = new RegExp(`\\b${abbrNorm}\\.?\\s*0*${chapter}(?:\\s*[,:\\-–]|\\b)`);
  const bookWithCh = new RegExp(`(?:rozdzial|rozdz\\.?|psalm)\\s*0*${chapter}\\b`);
  const numericRef = hasBook && new RegExp(`\\b0*${chapter}(?:\\s*[,:\\-–]|\\s|$)`).test(titleNorm);

  return abbrWithCh.test(titleNorm) || (hasBook && bookWithCh.test(titleNorm)) || numericRef;
}
