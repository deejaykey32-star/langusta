import { Env, jsonResponse } from '../_types';
import { scoreSeriesCandidate, searchYouTubeRaw } from './_shared';

export const onRequestGet: PagesFunction<Env> = async ({ request }) => {
  const url = new URL(request.url);
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
  if (!q) {
    return jsonResponse({ error: 'Brak zapytania.' }, 400);
  }

  const raw = await searchYouTubeRaw(q);
  const scored = raw
    .map((v) => ({ ...v, score: scoreSeriesCandidate(v, q) }))
    .sort((a, b) => b.score - a.score);

  return jsonResponse({
    videos: scored.slice(0, 4),
    searchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  });
};
