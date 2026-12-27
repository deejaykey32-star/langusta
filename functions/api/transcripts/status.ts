import { Env, jsonResponse } from '../_types';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const [{ results: tRows }, { results: rRows }] = await Promise.all([
      env.DB.prepare('SELECT video_id, source FROM transcripts').all<{
        video_id: string;
        source: string;
      }>(),
      env.DB.prepare('SELECT item_key, video_id FROM resolved_videos').all<{
        item_key: string;
        video_id: string;
      }>(),
    ]);

    const cachedIds = (tRows || []).map((r) => r.video_id);
    const unpolishedIds = (tRows || [])
      .filter((r) => r.source === 'youtube_captions')
      .map((r) => r.video_id);
    const resolvedMap: Record<string, string> = {};
    for (const r of rRows || []) {
      resolvedMap[r.item_key] = r.video_id;
    }

    return jsonResponse({
      count: cachedIds.length,
      cachedIds,
      unpolishedIds,
      resolvedMap,
    });
  } catch (err) {
    console.error('GET /api/transcripts/status error:', err);
    return jsonResponse({ error: 'Błąd odczytu statusu transkrypcji z D1.' }, 500);
  }
};
