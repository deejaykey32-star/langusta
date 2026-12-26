import { Env, jsonResponse } from '../_types';
import {
  isStrictlyRelatedToChapter,
  scoreChapterCandidate,
  searchYouTubeRaw,
  VIDEO_ID_REGEX,
  type YouTubeVideoDto,
} from './_shared';

export const onRequestGet: PagesFunction<Env> = async ({ request }) => {
  const url = new URL(request.url);
  const bookName = String(url.searchParams.get('bookName') || '').trim().slice(0, 80);
  const bookAbbr = String(url.searchParams.get('bookAbbr') || '').trim().slice(0, 20);
  const chapter = Number.parseInt(String(url.searchParams.get('chapter') || '1'), 10);
  const overrideVideoId = String(url.searchParams.get('preferredVideoId') || '').trim();

  if (!bookName || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
    return jsonResponse({ error: 'Nieprawidłowe parametry wyszukiwania odcinka.' }, 400);
  }

  const padded = String(chapter).padStart(2, '0');
  const primaryQuery = `Langusta na Palmie ${bookName} Rozdział ${padded}`;
  const secondaryQuery = `Langusta na Palmie ${bookName} ${chapter}`;
  const relatedQuery = `Langusta na Palmie "${bookAbbr || bookName} ${chapter}"`;

  const [rawPrimary, rawRelated] = await Promise.all([
    searchYouTubeRaw(primaryQuery),
    searchYouTubeRaw(relatedQuery),
  ]);
  const candidates =
    rawPrimary.length > 0 ? rawPrimary : await searchYouTubeRaw(secondaryQuery);

  const scored = candidates
    .map((v) => ({ ...v, score: scoreChapterCandidate(v, bookName, chapter) }))
    .sort((a, b) => b.score - a.score);

  let finalPrimary: YouTubeVideoDto | null = scored[0] || null;
  if (overrideVideoId && VIDEO_ID_REGEX.test(overrideVideoId)) {
    const found = scored.find((v) => v.videoId === overrideVideoId);
    finalPrimary = found || {
      videoId: overrideVideoId,
      title: `${bookName} || Rozdział ${padded}`,
      channel: 'Langusta na palmie',
      duration: '',
      durationSeconds: 0,
      thumbnail: `https://i.ytimg.com/vi/${overrideVideoId}/hqdefault.jpg`,
      score: 120,
    };
  }

  const pool = [...rawRelated, ...scored];
  const seenIds = new Set<string>();
  if (finalPrimary) seenIds.add(finalPrimary.videoId);

  const relatedCandidates: YouTubeVideoDto[] = [];
  for (const v of pool) {
    if (seenIds.has(v.videoId)) continue;
    if (!isStrictlyRelatedToChapter(v, bookName, bookAbbr || bookName, chapter)) continue;
    seenIds.add(v.videoId);
    relatedCandidates.push(v);
    if (relatedCandidates.length >= 4) break;
  }

  return jsonResponse({
    primary: finalPrimary,
    related: relatedCandidates,
    searchUrl: `https://www.youtube.com/@Langustanapalmie/search?query=${encodeURIComponent(
      `${bookName} ${padded}`
    )}`,
  });
};
