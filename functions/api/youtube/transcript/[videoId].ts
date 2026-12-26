import { Env, jsonResponse } from '../../_types';
import { VIDEO_ID_REGEX } from '../_shared';

export const onRequestGet: PagesFunction<Env> = async ({ params }) => {
  const videoId = String(params.videoId || '').trim();
  if (!VIDEO_ID_REGEX.test(videoId)) {
    return jsonResponse({ available: false, segments: [] }, 400);
  }

  return jsonResponse({
    available: false,
    segments: [],
  });
};
