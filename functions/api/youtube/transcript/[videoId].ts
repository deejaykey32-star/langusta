import { Env, jsonResponse } from '../../_types';
import { VIDEO_ID_REGEX } from '../_shared';

interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words: TranscriptWord[];
}

function buildWords(text: string, start: number, end: number): TranscriptWord[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalLen = tokens.reduce((sum, t) => sum + t.length, 0) || 1;
  const dur = Math.max(0.2, end - start);
  let cursor = start;
  return tokens.map((token, idx) => {
    const share = (token.length / totalLen) * dur;
    const wStart = Number(cursor.toFixed(2));
    const wEnd = Number((idx === tokens.length - 1 ? end : cursor + share).toFixed(2));
    cursor += share;
    return { text: token, start: wStart, end: wEnd };
  });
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

function parseCaptionsXml(xml: string): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  for (const m of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const attrs = m[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);
    const startMs = Number(tMatch[1]);
    const durMs = dMatch ? Number(dMatch[1]) : 3500;
    const text = decodeXmlEntities(m[2]);
    if (!text) continue;
    const start = Number((startMs / 1000).toFixed(2));
    const end = Number(((startMs + Math.max(500, durMs)) / 1000).toFixed(2));
    segments.push({ start, end, text, words: buildWords(text, start, end) });
  }
  if (segments.length > 0) return segments;

  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attrs = m[1];
    const sMatch = attrs.match(/\bstart="([\d.]+)"/);
    if (!sMatch) continue;
    const dMatch = attrs.match(/\bdur="([\d.]+)"/);
    const start = Number(Number(sMatch[1]).toFixed(2));
    const dur = dMatch ? Number(dMatch[1]) : 3.5;
    const end = Number((start + Math.max(0.5, dur)).toFixed(2));
    const text = decodeXmlEntities(m[2]);
    if (!text) continue;
    segments.push({ start, end, text, words: buildWords(text, start, end) });
  }
  return segments;
}

async function fetchYouTubeCaptions(videoId: string) {
  const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=pl`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.5',
    },
  });
  if (!watchRes.ok) return null;
  const html = await watchRes.text();

  const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const apiKey = apiKeyMatch ? apiKeyMatch[1] : null;
  if (!apiKey) return null;

  const playerRes = await fetch(
    `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`,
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
  if (!playerRes.ok) return null;
  const playerResponse = (await playerRes.json()) as {
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: Array<{ languageCode?: string; kind?: string; baseUrl?: string }>;
      };
    };
  };

  const tracks =
    playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  if (!Array.isArray(tracks) || tracks.length === 0) return null;

  const track =
    tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr') ||
    tracks.find((t) => t.languageCode === 'pl') ||
    tracks[0];
  if (!track?.baseUrl) return null;

  const capRes = await fetch(track.baseUrl, {
    headers: {
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    },
  });
  if (!capRes.ok) return null;
  const xml = await capRes.text();
  if (!xml.trim()) return null;

  const segments = parseCaptionsXml(xml);
  if (segments.length === 0) return null;

  return {
    available: true,
    source: 'youtube_captions' as const,
    language: track.languageCode || 'pl',
    segments,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ params, env }) => {
  const videoId = String(params.videoId || '').trim();
  if (!VIDEO_ID_REGEX.test(videoId)) {
    return jsonResponse({ available: false, segments: [] }, 400);
  }

  // 1. Check Cloudflare D1 cache first
  try {
    const cached = await env.DB.prepare(
      'SELECT payload_json FROM transcripts WHERE video_id = ?'
    )
      .bind(videoId)
      .first<{ payload_json: string }>();

    if (cached?.payload_json) {
      const parsed = JSON.parse(cached.payload_json) as {
        available?: boolean;
        source?: string;
        language?: string;
        segments?: TranscriptSegment[];
        compactSegments?: Array<{ s: number; e: number; t: string }>;
      };
      if (Array.isArray(parsed.compactSegments) && parsed.compactSegments.length > 0) {
        const expanded = {
          available: true,
          source: parsed.source || 'youtube_captions',
          language: parsed.language || 'pl',
          segments: parsed.compactSegments.map((c) => ({
            start: c.s,
            end: c.e,
            text: c.t,
            words: buildWords(c.t, c.s, c.e),
          })),
        };
        return new Response(JSON.stringify(expanded), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
          },
        });
      }
      return new Response(cached.payload_json, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }
  } catch {
    // non-fatal cache miss
  }

  // 2. Fetch Polish YouTube captions and cache permanently in D1
  try {
    const payload = await fetchYouTubeCaptions(videoId);
    if (payload) {
      const serialized = JSON.stringify(payload);
      try {
        await env.DB.prepare(
          'INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES (?, ?, ?, ?)'
        )
          .bind(videoId, payload.language, payload.source, serialized)
          .run();
      } catch {
        // non-fatal D1 write error
      }
      return new Response(serialized, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }
  } catch {
    // fall through
  }

  return jsonResponse({
    available: false,
    segments: [],
  });
};
