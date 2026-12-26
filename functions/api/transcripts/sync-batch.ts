import { Env, jsonResponse } from '../_types';
import {
  scoreSeriesCandidate,
  searchYouTubeRaw,
  VIDEO_ID_REGEX,
} from '../youtube/_shared';

interface SyncItem {
  key: string;
  videoId?: string;
  searchQuery?: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCompactCaptionsXml(xml: string): Array<{ s: number; e: number; t: string }> {
  const segs: Array<{ s: number; e: number; t: string }> = [];
  for (const m of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const attrs = m[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);
    const startMs = Number(tMatch[1]);
    const durMs = dMatch ? Number(dMatch[1]) : 3500;
    const t = decodeXmlEntities(m[2]);
    if (!t) continue;
    segs.push({
      s: Number((startMs / 1000).toFixed(2)),
      e: Number(((startMs + Math.max(500, durMs)) / 1000).toFixed(2)),
      t,
    });
  }
  if (segs.length > 0) return segs;

  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attrs = m[1];
    const sMatch = attrs.match(/\bstart="([\d.]+)"/);
    if (!sMatch) continue;
    const dMatch = attrs.match(/\bdur="([\d.]+)"/);
    const s = Number(Number(sMatch[1]).toFixed(2));
    const dur = dMatch ? Number(dMatch[1]) : 3.5;
    const t = decodeXmlEntities(m[2]);
    if (!t) continue;
    segs.push({ s, e: Number((s + Math.max(0.5, dur)).toFixed(2)), t });
  }
  return segs;
}

async function fetchOneTranscript(
  videoId: string
): Promise<
  { status: 'ok'; payload: string; language: string } | { status: 'rate_limited' } | { status: 'missing' }
> {
  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=pl`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9',
      },
    });
    if (watchRes.status === 429) return { status: 'rate_limited' };
    if (!watchRes.ok) return { status: 'missing' };
    const html = await watchRes.text();
    const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    if (!apiKeyMatch) return { status: 'rate_limited' };

    const playerRes = await fetch(
      `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKeyMatch[1])}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'ANDROID',
              clientVersion: '20.10.38',
              hl: 'pl',
              gl: 'PL',
            },
          },
          videoId,
        }),
      }
    );
    if (playerRes.status === 429) return { status: 'rate_limited' };
    if (!playerRes.ok) return { status: 'missing' };

    const playerData = (await playerRes.json()) as {
      playabilityStatus?: { status?: string };
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: Array<{ languageCode?: string; kind?: string; baseUrl?: string }>;
        };
      };
    };

    if (playerData?.playabilityStatus?.status === 'LOGIN_REQUIRED') {
      return { status: 'rate_limited' };
    }

    const tracks = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    if (!Array.isArray(tracks) || tracks.length === 0) return { status: 'missing' };

    const track =
      tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode === 'pl') ||
      tracks[0];
    if (!track?.baseUrl) return { status: 'missing' };

    const capRes = await fetch(track.baseUrl, {
      headers: {
        'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
      },
    });
    if (capRes.status === 429) return { status: 'rate_limited' };
    if (!capRes.ok) return { status: 'missing' };

    const xml = await capRes.text();
    const segs = parseCompactCaptionsXml(xml);
    if (segs.length === 0) return { status: 'missing' };

    const payload = JSON.stringify({
      available: true,
      source: 'youtube_captions',
      language: track.languageCode || 'pl',
      compactSegments: segs,
    });
    return { status: 'ok', payload, language: track.languageCode || 'pl' };
  } catch {
    return { status: 'missing' };
  }
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as { items?: unknown };
    const rawItems = Array.isArray(body.items) ? (body.items as SyncItem[]) : [];
    const items = rawItems
      .filter((it) => it && typeof it.key === 'string' && it.key.length > 0)
      .slice(0, 4); // max 4 items per request -> safe for Workers free tier subrequest limit

    if (items.length === 0) {
      return jsonResponse({
        saved: [],
        resolved: {},
        skipped: [],
        rateLimited: false,
        retryAfterSeconds: 0,
      });
    }

    const saved: string[] = [];
    const resolved: Record<string, string> = {};
    const skipped: string[] = [];
    let rateLimited = false;

    for (const item of items) {
      let vid = item.videoId && VIDEO_ID_REGEX.test(item.videoId) ? item.videoId : '';

      // If no videoId yet, discover on YouTube using searchQuery
      if (!vid && item.searchQuery) {
        const candidates = await searchYouTubeRaw(item.searchQuery);
        const best = candidates
          .map((v) => ({ ...v, score: scoreSeriesCandidate(v, item.searchQuery!) }))
          .sort((a, b) => b.score - a.score)[0];
        if (best && VIDEO_ID_REGEX.test(best.videoId)) {
          vid = best.videoId;
          resolved[item.key] = vid;
          await env.DB.prepare(
            `INSERT OR REPLACE INTO resolved_videos (item_key, video_id, updated_at) VALUES (?, ?, datetime('now'))`
          )
            .bind(item.key, vid)
            .run();
        }
      }

      if (!vid) {
        skipped.push(item.key);
        continue;
      }

      // Check if transcript is already in D1
      const existing = await env.DB.prepare('SELECT 1 FROM transcripts WHERE video_id = ?')
        .bind(vid)
        .first();
      if (existing) {
        saved.push(vid);
        continue;
      }

      const result = await fetchOneTranscript(vid);
      if (result.status === 'ok') {
        await env.DB.prepare(
          'INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES (?, ?, ?, ?)'
        )
          .bind(vid, result.language, 'youtube_captions', result.payload)
          .run();
        saved.push(vid);
      } else if (result.status === 'rate_limited') {
        rateLimited = true;
        break;
      } else {
        skipped.push(item.key);
      }
    }

    return jsonResponse({
      saved,
      resolved,
      skipped,
      rateLimited,
      retryAfterSeconds: rateLimited ? 300 : 0,
    });
  } catch (err) {
    console.error('POST /api/transcripts/sync-batch error:', err);
    return jsonResponse(
      { saved: [], resolved: {}, skipped: [], rateLimited: true, retryAfterSeconds: 180 },
      500
    );
  }
};
