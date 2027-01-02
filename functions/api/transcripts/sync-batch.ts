import { Env, jsonResponse } from '../_types';
import {
  scoreChapterCandidate,
  scoreSeriesCandidate,
  searchYouTubeRaw,
  VIDEO_ID_REGEX,
} from '../youtube/_shared';
import {
  annotateCompactSections,
  cleanCompactSegments,
  proofreadWithWorkersAI,
  type CompactSegment,
} from '../youtube/_transcriptCleaner';
import type { BookMatchTarget } from '../youtube/_videoMatcher';

interface SyncItem {
  key: string;
  videoId?: string;
  searchQuery?: string;
  bookId?: string;
  bookName?: string;
  bookNr?: number;
  chapter?: number;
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

function stripBibleMarkup(raw: string): string {
  return raw
    .replace(/<S>[\s\S]*?<\/S>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchReferenceBibleVerses(
  bookNr?: number,
  chapter?: number
): Promise<Array<{ verse: number; text: string }>> {
  if (
    !bookNr ||
    !chapter ||
    !Number.isInteger(bookNr) ||
    !Number.isInteger(chapter) ||
    bookNr < 1 ||
    bookNr > 66 ||
    chapter < 1 ||
    chapter > 150
  ) {
    return [];
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`https://bolls.life/get-chapter/UBG18/${bookNr}/${chapter}/`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{ verse?: number; text?: string }>;
    if (!Array.isArray(data)) return [];
    return data
      .filter((v) => typeof v.verse === 'number' && typeof v.text === 'string')
      .map((v) => ({ verse: v.verse as number, text: stripBibleMarkup(v.text as string) }))
      .filter((v) => v.text.length > 0);
  } catch {
    return [];
  }
}

function parseCompactCaptionsXml(xml: string): CompactSegment[] {
  const segs: CompactSegment[] = [];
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
  | { status: 'ok'; segments: CompactSegment[]; language: string; isManual: boolean }
  | { status: 'rate_limited' }
  | { status: 'missing' }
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

    const manualPl = tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr');
    const track = manualPl || tracks.find((t) => t.languageCode === 'pl') || tracks[0];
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

    return {
      status: 'ok',
      segments: segs,
      language: track.languageCode || 'pl',
      isManual: Boolean(manualPl),
    };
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
      .slice(0, 4);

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
      const isChapterItem = !item.key.startsWith('series:') && Boolean(item.bookId && item.chapter);

      if (!vid && item.searchQuery) {
        const candidates = await searchYouTubeRaw(item.searchQuery);
        let bestId = '';
        if (isChapterItem && item.bookId && item.bookName && item.chapter) {
          const target: BookMatchTarget = {
            id: item.bookId,
            searchName: item.bookName,
            name: item.bookName,
            chapters: 200,
          };
          const ranked = candidates
            .map((v) => ({
              ...v,
              score: scoreChapterCandidate(v, item.bookName!, item.chapter!, target),
            }))
            .filter((v) => v.score > 0)
            .sort((a, b) => b.score - a.score);
          if (ranked[0]) bestId = ranked[0].videoId;
        } else {
          const ranked = candidates
            .map((v) => ({ ...v, score: scoreSeriesCandidate(v, item.searchQuery!) }))
            .filter((v) => v.score >= 60)
            .sort((a, b) => b.score - a.score);
          if (ranked[0]) bestId = ranked[0].videoId;
        }

        if (bestId && VIDEO_ID_REGEX.test(bestId)) {
          vid = bestId;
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

      const existing = await env.DB.prepare(
        'SELECT source, language, payload_json FROM transcripts WHERE video_id = ?'
      )
        .bind(vid)
        .first<{ source: string; language: string; payload_json: string }>();

      if (existing) {
        const isLegacy =
          existing.source === 'youtube_captions' ||
          existing.source === 'youtube_captions_clean' ||
          existing.source === 'youtube_captions_ai';
        if (isLegacy) {
          try {
            const parsed = JSON.parse(existing.payload_json) as {
              compactSegments?: CompactSegment[];
            };
            if (Array.isArray(parsed.compactSegments) && parsed.compactSegments.length > 0) {
              const referenceVerses = await fetchReferenceBibleVerses(item.bookNr, item.chapter);
              const bibleReferenceText =
                referenceVerses.length > 0
                  ? referenceVerses.map((v) => `${v.verse}. ${v.text}`).join(' ')
                  : undefined;

              const cleaned = cleanCompactSegments(parsed.compactSegments);
              const { segments: polished, proofread } = await proofreadWithWorkersAI(
                env.AI,
                cleaned,
                { bookName: item.bookName, chapter: item.chapter, bibleReferenceText }
              );
              const annotated = annotateCompactSections(polished, referenceVerses);
              const nextSource = proofread ? 'youtube_captions_ai_v2' : 'youtube_captions_clean';
              const payload = JSON.stringify({
                available: true,
                source: nextSource,
                language: existing.language || 'pl',
                compactSegments: annotated,
              });
              await env.DB.prepare(
                'INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES (?, ?, ?, ?)'
              )
                .bind(vid, existing.language || 'pl', nextSource, payload)
                .run();
            }
          } catch {
            // non-fatal upgrade error
          }
        }
        saved.push(vid);
        continue;
      }

      const [result, referenceVerses] = await Promise.all([
        fetchOneTranscript(vid),
        fetchReferenceBibleVerses(item.bookNr, item.chapter),
      ]);
      if (result.status === 'ok') {
        const bibleReferenceText =
          referenceVerses.length > 0
            ? referenceVerses.map((v) => `${v.verse}. ${v.text}`).join(' ')
            : undefined;

        const cleaned = cleanCompactSegments(result.segments);
        const { segments: polished, proofread } = result.isManual
          ? { segments: cleaned, proofread: false }
          : await proofreadWithWorkersAI(env.AI, cleaned, {
              bookName: item.bookName,
              chapter: item.chapter,
              bibleReferenceText,
            });
        const annotated = annotateCompactSections(polished, referenceVerses);
        const finalSource = result.isManual
          ? 'youtube_captions_clean'
          : proofread
            ? 'youtube_captions_ai_v2'
            : 'youtube_captions_clean';
        const payload = JSON.stringify({
          available: true,
          source: finalSource,
          language: result.language,
          compactSegments: annotated,
        });

        await env.DB.prepare(
          'INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES (?, ?, ?, ?)'
        )
          .bind(vid, result.language, finalSource, payload)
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
