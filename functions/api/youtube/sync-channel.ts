import { Env, jsonResponse, optionsResponse } from '../_types';
import { getLatestSyncedChannelVideos, syncLangustaChannelVideos } from './_channelSync';

export const onRequestOptions: PagesFunction<Env> = async () => optionsResponse();

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const force = url.searchParams.get('force') === '1';
  const limit = Number.parseInt(url.searchParams.get('limit') || '16', 10) || 16;

  try {
    const syncInfo = await syncLangustaChannelVideos(env.DB, {
      force,
      maxOpokaLookups: force ? 10 : 6,
    });
    const latestVideos = await getLatestSyncedChannelVideos(env.DB, limit);
    return jsonResponse({
      ok: true,
      ...syncInfo,
      latestVideos,
    });
  } catch (err) {
    console.error('GET /api/youtube/sync-channel error:', err);
    const latestVideos = await getLatestSyncedChannelVideos(env.DB, limit);
    return jsonResponse({
      ok: false,
      syncedCount: 0,
      totalVideos: latestVideos.length,
      lastSyncAt: null,
      latestVideos,
      error: 'Nie udało się odświeżyć kanału YouTube.',
    }, 200);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const force = url.searchParams.get('force') !== '0';
  const limit = Number.parseInt(url.searchParams.get('limit') || '16', 10) || 16;

  try {
    const syncInfo = await syncLangustaChannelVideos(env.DB, {
      force,
      maxOpokaLookups: 10,
    });
    const latestVideos = await getLatestSyncedChannelVideos(env.DB, limit);
    return jsonResponse({
      ok: true,
      ...syncInfo,
      latestVideos,
    });
  } catch (err) {
    console.error('POST /api/youtube/sync-channel error:', err);
    return jsonResponse({ ok: false, error: 'Błąd synchronizacji kanału YouTube.' }, 500);
  }
};
