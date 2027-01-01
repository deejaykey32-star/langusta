import verifiedChaptersJson from './verifiedChapters.json';
import verifiedRelatedVideosJson from './verifiedRelatedVideos.json';
import knotkiVideosJson from './knotkiVideos.json';

export interface CuratedVideoLink {
  title: string;
  series: string;
  kind:
    | 'Rekolekcje'
    | 'Konferencja'
    | 'Czytanie'
    | 'Podcast'
    | 'Komentarz niedzielny'
    | 'Komentarz codzienny'
    | 'Vlog';
  description: string;
  videoId: string; // Guaranteed verified YouTube video ID from @Langustanapalmie
  duration?: string;
  thumbnail?: string;
  liturgicalDate?: string | null;
  referenceLabel?: string;
  searchQuery: string;
}

interface StoredRelatedEntry {
  videoId: string;
  title: string;
  series: string;
  kind: CuratedVideoLink['kind'];
  description: string;
  duration?: string;
  liturgicalDate?: string | null;
  referenceLabel?: string;
}

export interface KnotkiSeedChapterRef {
  bookId: string;
  chapter: number;
  referenceLabel: string;
}

export interface KnotkiSeedVideo {
  videoId: string;
  title: string;
  series: string;
  kind: string;
  description: string;
  liturgicalDate: string | null;
  publishedAt: string | null;
  thumbnail: string;
  chapters: KnotkiSeedChapterRef[];
}

interface KnotkiSeedPayload {
  generatedAt?: string;
  episodeCount?: number;
  chapterCount?: number;
  latest?: KnotkiSeedVideo[];
  byChapter?: Record<string, StoredRelatedEntry[]>;
}

/**
 * Verified YouTube video IDs discovered from Langusta na Palmie search results
 * across all 73 books of the Bible (1,243+ chapters).
 */
export const VERIFIED_READING_VIDEOS: Record<string, string> = {
  ...(verifiedChaptersJson as Record<string, string>),
  'mt_1': '7eDzVHij8cE',
  'mt_2': 'dvBHz0_8xYg',
  'mt_5': 'sglfTQDBa5A',
  'mt_11': '9V9Zrm_WZlg',
};

const VERIFIED_RELATED_MAP = verifiedRelatedVideosJson as Record<string, StoredRelatedEntry[]>;
const KNOTKI_PAYLOAD = knotkiVideosJson as KnotkiSeedPayload;
const KNOTKI_BY_CHAPTER = KNOTKI_PAYLOAD.byChapter || {};

export const LATEST_KNOTKI_SEED: KnotkiSeedVideo[] = Array.isArray(KNOTKI_PAYLOAD.latest)
  ? KNOTKI_PAYLOAD.latest
  : [];

/**
 * Complete deduplicated list of all tracked YouTube video IDs across all 73 Bible books
 * and verified related Langusta na Palmie series (CNN, Pachnidła, Straszne rekolekcje,
 * Plaster miodu, Mleko i miód, Bestiariusz, Knotki, etc.).
 */
export const ALL_TRACKED_VIDEO_IDS: string[] = Array.from(
  new Set([
    ...Object.values(VERIFIED_READING_VIDEOS),
    ...Object.values(VERIFIED_RELATED_MAP).flatMap((list) => list.map((it) => it.videoId)),
    ...Object.values(KNOTKI_BY_CHAPTER).flatMap((list) => list.map((it) => it.videoId)),
  ])
);

/**
 * Returns ONLY verified, directly playable related @Langustanapalmie videos for a given chapter,
 * including daily "Knotki" episodes mapped by liturgical date, never duplicating the primary video.
 */
export function getCuratedRelatedVideos(
  bookId: string,
  _bookName: string,
  chapter: number
): CuratedVideoLink[] {
  const key = `${bookId}_${chapter}`;
  const primaryId = VERIFIED_READING_VIDEOS[key];
  const knotkiEntries = Array.isArray(KNOTKI_BY_CHAPTER[key]) ? KNOTKI_BY_CHAPTER[key] : [];
  const baseEntries = Array.isArray(VERIFIED_RELATED_MAP[key]) ? VERIFIED_RELATED_MAP[key] : [];
  const entries = [...knotkiEntries, ...baseEntries];

  if (entries.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const results: CuratedVideoLink[] = [];
  for (const entry of entries) {
    if (!entry?.videoId || entry.videoId === primaryId || seen.has(entry.videoId)) continue;
    seen.add(entry.videoId);
    results.push({
      videoId: entry.videoId,
      title: entry.title,
      series: entry.series,
      kind: entry.kind,
      description: entry.description,
      duration: entry.duration,
      liturgicalDate: entry.liturgicalDate ?? null,
      referenceLabel: entry.referenceLabel,
      thumbnail: `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
      searchQuery: `Langusta na Palmie ${entry.title}`,
    });
  }
  return results;
}
