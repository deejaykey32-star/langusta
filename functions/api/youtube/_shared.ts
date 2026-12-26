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

function normalizePolish(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l');
}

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
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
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
        : '';
      if (!title) continue;

      const ownerRuns = (r.ownerText as { runs?: Array<{ text?: string }> })?.runs;
      const channel = Array.isArray(ownerRuns)
        ? ownerRuns.map((t) => t.text || '').join('').trim()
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
  chapter: number
): number {
  const titleNorm = normalizePolish(v.title);
  const channelNorm = normalizePolish(v.channel);
  const bookNorm = normalizePolish(bookName);
  const padded = String(chapter).padStart(2, '0');
  let score = 0;

  if (channelNorm.includes('langusta na palmie')) score += 60;
  if (titleNorm.includes(bookNorm)) score += 30;
  if (titleNorm.includes(`rozdzial ${padded}`) || titleNorm.includes(`rozdzial ${chapter}`)) {
    score += 40;
  } else if (new RegExp(`\\b0?${chapter}\\b`).test(titleNorm)) {
    score += 15;
  }
  if (v.durationSeconds >= 180) score += 10;
  return score;
}

export function scoreSeriesCandidate(v: YouTubeVideoDto, query: string): number {
  const titleNorm = normalizePolish(v.title);
  const channelNorm = normalizePolish(v.channel);
  const tokens = normalizePolish(query).split(/\s+/).filter((t) => t.length > 2);
  let score = 0;
  if (channelNorm.includes('langusta na palmie')) score += 50;
  for (const tok of tokens) {
    if (titleNorm.includes(tok)) score += 10;
  }
  return score;
}

export function isStrictlyRelatedToChapter(
  v: YouTubeVideoDto,
  bookName: string,
  bookAbbr: string,
  chapter: number
): boolean {
  const channelNorm = normalizePolish(v.channel);
  if (!channelNorm.includes('langusta na palmie')) return false;
  const titleNorm = normalizePolish(v.title);
  const bookNorm = normalizePolish(bookName);
  const abbrNorm = normalizePolish(bookAbbr);
  const hasBook = titleNorm.includes(bookNorm) || (abbrNorm.length >= 2 && titleNorm.includes(abbrNorm));
  const hasChapter = new RegExp(`\\b0?${chapter}\\b`).test(titleNorm);
  return hasBook && hasChapter;
}
