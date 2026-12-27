import { Env, jsonResponse } from '../_types';
import { scoreSeriesCandidate, searchYouTubeRaw, VIDEO_ID_REGEX } from './_shared';

export const onRequestGet: PagesFunction<Env> = async ({ request }) => {
  const url = new URL(request.url);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
  const excludeVideoId = String(url.searchParams.get('excludeVideoId') || '').trim();
  const excludeChapterReadings = url.searchParams.get('excludeChapterReadings') === '1';

  if (!q) {
    return jsonResponse({ error: 'Brak zapytania.' }, 400);
  }

  const raw = await searchYouTubeRaw(q);
  const scored = raw
    .filter((v) => !excludeVideoId || !VIDEO_ID_REGEX.test(excludeVideoId) || v.videoId !== excludeVideoId)
    .map((v) => ({
      ...v,
      score: scoreSeriesCandidate(v, q, { excludeChapterReadings }),
    }))
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score);

  return jsonResponse({
    videos: scored.slice(0, 4),
    searchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  });
};
