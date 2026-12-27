import verifiedChaptersJson from './verifiedChapters.json';
import verifiedRelatedVideosJson from './verifiedRelatedVideos.json';

export interface CuratedVideoLink {
  title: string;
  series: string;
  kind: 'Rekolekcje' | 'Konferencja' | 'Czytanie' | 'Podcast' | 'Komentarz niedzielny' | 'Vlog';
  description: string;
  videoId: string; // Guaranteed verified YouTube video ID from @Langustanapalmie
  duration?: string;
  thumbnail?: string;
  searchQuery: string;
}

interface StoredRelatedEntry {
  videoId: string;
  title: string;
  series: string;
  kind: CuratedVideoLink['kind'];
  description: string;
  duration?: string;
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

/**
 * Complete deduplicated list of all tracked YouTube video IDs across all 73 Bible books
 * and verified related Langusta na Palmie series (CNN, Pachnidła, Straszne rekolekcje,
 * Plaster miodu, Mleko i miód, Bestiariusz, etc.).
 */
export const ALL_TRACKED_VIDEO_IDS: string[] = Array.from(
  new Set([
    ...Object.values(VERIFIED_READING_VIDEOS),
    ...Object.values(VERIFIED_RELATED_MAP).flatMap((list) => list.map((it) => it.videoId)),
  ])
);

/**
 * Returns ONLY verified, directly playable related @Langustanapalmie videos for a given chapter,
 * guaranteed to never duplicate the chapter's primary reading video.
 */
export function getCuratedRelatedVideos(
  bookId: string,
  _bookName: string,
  chapter: number
): CuratedVideoLink[] {
  const key = `${bookId}_${chapter}`;
  const primaryId = VERIFIED_READING_VIDEOS[key];
  const entries = VERIFIED_RELATED_MAP[key];
  if (!Array.isArray(entries) || entries.length === 0) {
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
      thumbnail: `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
      searchQuery: `Langusta na Palmie ${entry.title}`,
    });
  }
  return results;
}
