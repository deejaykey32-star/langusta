import { Env, jsonResponse } from '../_types';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const [{ results: tRows }, { results: rRows }] = await Promise.all([
      env.DB.prepare('SELECT video_id FROM transcripts').all<{ video_id: string }>(),
      env.DB.prepare('SELECT item_key, video_id FROM resolved_videos').all<{
        item_key: string;
        video_id: string;
      }>(),
    ]);

    const cachedIds = (tRows || []).map((r) => r.video_id);
    const resolvedMap: Record<string, string> = {};
    for (const r of rRows || []) {
      resolvedMap[r.item_key] = r.video_id;
    }

    return jsonResponse({
      count: cachedIds.length,
      cachedIds,
      resolvedMap,
    });
  } catch (err) {
    console.error('GET /api/transcripts/status error:', err);
    return jsonResponse({ error: 'Błąd odczytu statusu transkrypcji z D1.' }, 500);
  }
};
