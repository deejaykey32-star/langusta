import { Env, jsonResponse } from '../_types';
import {
  isStrictlyRelatedToChapter,
  scoreChapterCandidate,
  searchYouTubeRaw,
  VIDEO_ID_REGEX,
  type YouTubeVideoDto,
} from './_shared';
import { matchesBookAndChapter, type BookMatchTarget } from './_videoMatcher';
import {
  getChannelVideosForChapter,
  syncLangustaChannelVideos,
  type SyncedChannelVideoDto,
} from './_channelSync';

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const url = new URL(request.url);
  const bookId = String(url.searchParams.get('bookId') || '').trim().toLowerCase();
  const bookName = String(url.searchParams.get('bookName') || '').trim().slice(0, 80);
  const bookAbbr = String(url.searchParams.get('bookAbbr') || '').trim().slice(0, 20);
  const chapter = Number.parseInt(String(url.searchParams.get('chapter') || '1'), 10);
  const overrideVideoId = String(url.searchParams.get('preferredVideoId') || '').trim();

  if (!bookName || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
    return jsonResponse({ error: 'Nieprawidłowe parametry wyszukiwania odcinka.' }, 400);
  }

  const bookTarget: BookMatchTarget | undefined = bookId
    ? { id: bookId, searchName: bookName, name: bookName, chapters: 200 }
    : undefined;

  const padded = String(chapter).padStart(2, '0');
  const isPsalm = bookId === 'ps' || bookName.toLowerCase().includes('psalm');
  const isGospel = bookId === 'mt' || bookId === 'mk' || bookId === 'lk' || bookId === 'j';
  const primaryQuery = isPsalm
    ? `Langusta na Palmie "Księga Psalmów" "Psalm ${padded}"`
    : `Langusta na Palmie "${bookName}" "Rozdział ${padded}"`;
  const secondaryQuery = isPsalm
    ? `Langusta na Palmie "Księga Psalmów" "Psalm ${chapter}"`
    : `Langusta na Palmie "${bookName}" "Rozdział ${chapter}"`;
  const relatedQuery = isPsalm
    ? `Langusta na Palmie "PLASTER MIODU" "Psalm ${chapter}"`
    : isGospel
    ? `Langusta na Palmie CNN "${bookAbbr || bookName} ${chapter}"`
    : `Langusta na Palmie "${bookAbbr || bookName} ${chapter}"`;

  const [rawPrimary, rawRelated, channelFeedVideos] = await Promise.all([
    searchYouTubeRaw(primaryQuery),
    searchYouTubeRaw(relatedQuery),
    env?.DB && bookId
      ? getChannelVideosForChapter(env.DB, bookId, chapter)
      : Promise.resolve([] as SyncedChannelVideoDto[]),
  ]);

  if (env?.DB) {
    waitUntil(
      syncLangustaChannelVideos(env.DB, { force: false, maxOpokaLookups: 4 }).catch(() => {})
    );
  }
  let candidates = rawPrimary;

  let scored = candidates
    .map((v) => ({ ...v, score: scoreChapterCandidate(v, bookName, chapter, bookTarget) }))
    .sort((a, b) => b.score - a.score);

  if (!scored[0] || scored[0].score < 0) {
    const rawSecondary = await searchYouTubeRaw(secondaryQuery);
    candidates = [...candidates, ...rawSecondary];
    scored = candidates
      .map((v) => ({ ...v, score: scoreChapterCandidate(v, bookName, chapter, bookTarget) }))
      .sort((a, b) => b.score - a.score);
  }

  // Only accept a candidate that strictly matches the book & chapter!
  const bestMatch = scored[0] && scored[0].score > 0 ? scored[0] : null;

  let finalPrimary: YouTubeVideoDto | null = bestMatch;
  if (overrideVideoId && VIDEO_ID_REGEX.test(overrideVideoId)) {
    const found = scored.find((v) => v.videoId === overrideVideoId && v.score > 0);
    if (found) {
      finalPrimary = found;
    } else {
      // Verify overrideVideoId title via YouTube oEmbed before accepting it
      try {
        const oeRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${overrideVideoId}&format=json`
        );
        if (oeRes.ok) {
          const oe = (await oeRes.json()) as { title?: string; author_name?: string };
          const ok =
            oe.title && oe.author_name && bookTarget
              ? matchesBookAndChapter(oe.title, oe.author_name, bookTarget, chapter)
              : true;
          if (ok) {
            finalPrimary = {
              videoId: overrideVideoId,
              title: oe.title || `${bookName} || Rozdział ${padded}`,
              channel: oe.author_name || 'Langusta na palmie',
              duration: '',
              durationSeconds: 0,
              thumbnail: `https://i.ytimg.com/vi/${overrideVideoId}/hqdefault.jpg`,
              score: 180,
            };
          }
        }
      } catch {
        if (!finalPrimary) {
          finalPrimary = {
            videoId: overrideVideoId,
            title: `${bookName} || Rozdział ${padded}`,
            channel: 'Langusta na palmie',
            duration: '',
            durationSeconds: 0,
            thumbnail: `https://i.ytimg.com/vi/${overrideVideoId}/hqdefault.jpg`,
            score: 120,
          };
        }
      }
    }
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
    channelFeedVideos,
    searchUrl: `https://www.youtube.com/@Langustanapalmie/search?query=${encodeURIComponent(
      `${bookName} ${padded}`
    )}`,
  });
};
