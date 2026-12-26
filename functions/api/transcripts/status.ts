import { Env, jsonResponse } from '../_types';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const { results } = await env.DB.prepare('SELECT video_id FROM transcripts').all<{
      video_id: string;
    }>();
    const cachedIds = (results || []).map((r) => r.video_id);
    return jsonResponse({
      count: cachedIds.length,
      cachedIds,
    });
  } catch (err) {
    console.error('GET /api/transcripts/status error:', err);
    return jsonResponse({ error: 'Błąd odczytu statusu transkrypcji z D1.' }, 500);
  }
};
