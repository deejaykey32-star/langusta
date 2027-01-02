import { Env, jsonResponse } from '../../_types';
import { VIDEO_ID_REGEX } from '../_shared';
import {
  annotateCompactSections,
  cleanCompactSegments,
  proofreadWithWorkersAI,
  type CompactSegment,
} from '../_transcriptCleaner';

interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

interface TranscriptSegment {
  start: number;
  end: number;
  section?: 'wstep' | 'czytanie' | 'komentarz';
  text: string;
  words: TranscriptWord[];
}

interface BibleVerseRef {
  verse: number;
  text: string;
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

function expandCompact(
  compactSegments: CompactSegment[],
  source: string,
  language: string
): {
  available: boolean;
  source: string;
  language: string;
  segments: TranscriptSegment[];
} {
  return {
    available: true,
    source,
    language,
    segments: compactSegments.map((c) => ({
      start: c.s,
      end: c.e,
      ...(c.sec ? { section: c.sec } : {}),
      text: c.t,
      words: buildWords(c.t, c.s, c.e),
    })),
  };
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
): Promise<BibleVerseRef[]> {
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
      .map((v) => ({
        verse: v.verse as number,
        text: stripBibleMarkup(v.text as string),
      }))
      .filter((v) => v.text.length > 0);
  } catch {
    return [];
  }
}

function parseCompactCaptionsXml(xml: string): CompactSegment[] {
  const segments: CompactSegment[] = [];
  for (const m of xml.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const attrs = m[1];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    if (!tMatch) continue;
    const dMatch = attrs.match(/\bd="(\d+)"/);
    const startMs = Number(tMatch[1]);
    const durMs = dMatch ? Number(dMatch[1]) : 3500;
    const t = decodeXmlEntities(m[2]);
    if (!t) continue;
    segments.push({
      s: Number((startMs / 1000).toFixed(2)),
      e: Number(((startMs + Math.max(500, durMs)) / 1000).toFixed(2)),
      t,
    });
  }
  if (segments.length > 0) return segments;

  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attrs = m[1];
    const sMatch = attrs.match(/\bstart="([\d.]+)"/);
    if (!sMatch) continue;
    const dMatch = attrs.match(/\bdur="([\d.]+)"/);
    const s = Number(Number(sMatch[1]).toFixed(2));
    const dur = dMatch ? Number(dMatch[1]) : 3.5;
    const t = decodeXmlEntities(m[2]);
    if (!t) continue;
    segments.push({ s, e: Number((s + Math.max(0.5, dur)).toFixed(2)), t });
  }
  return segments;
}

async function fetchRawYouTubeCaptions(
  videoId: string
): Promise<{ language: string; isManual: boolean; compactSegments: CompactSegment[] } | null> {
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

  const manualPl = tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr');
  const track = manualPl || tracks.find((t) => t.languageCode === 'pl') || tracks[0];
  if (!track?.baseUrl) return null;

  const capRes = await fetch(track.baseUrl, {
    headers: {
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    },
  });
  if (!capRes.ok) return null;
  const xml = await capRes.text();
  if (!xml.trim()) return null;

  const compactSegments = parseCompactCaptionsXml(xml);
  if (compactSegments.length === 0) return null;

  return {
    language: track.languageCode || 'pl',
    isManual: Boolean(manualPl),
    compactSegments,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, params, env }) => {
  const videoId = String(params.videoId || '').trim();
  if (!VIDEO_ID_REGEX.test(videoId)) {
    return jsonResponse({ available: false, segments: [] }, 400);
  }

  const url = new URL(request.url);
  const bookName = url.searchParams.get('bookName')?.trim().slice(0, 80) || undefined;
  const chapterRaw = url.searchParams.get('chapter');
  const chapter = chapterRaw ? Number.parseInt(chapterRaw, 10) : undefined;
  const bookNrRaw = url.searchParams.get('bookNr');
  const bookNr = bookNrRaw ? Number.parseInt(bookNrRaw, 10) : undefined;
  const validChapter = chapter && Number.isInteger(chapter) ? chapter : undefined;
  const validBookNr =
    bookNr && Number.isInteger(bookNr) && bookNr >= 1 && bookNr <= 66 ? bookNr : undefined;

  // 1. Check Cloudflare D1 cache first
  try {
    const cached = await env.DB.prepare(
      'SELECT source, language, payload_json FROM transcripts WHERE video_id = ?'
    )
      .bind(videoId)
      .first<{ source: string; language: string; payload_json: string }>();

    if (cached?.payload_json) {
      const parsed = JSON.parse(cached.payload_json) as {
        available?: boolean;
        source?: string;
        language?: string;
        segments?: TranscriptSegment[];
        compactSegments?: CompactSegment[];
      };
      const rowSource = cached.source || parsed.source || 'youtube_captions';
      const lang = cached.language || parsed.language || 'pl';

      // Full Gemini transcript or already AI-v2-proofread & section-tagged transcript -> serve immediately
      if (rowSource === 'gemini_video' || rowSource === 'youtube_captions_ai_v2') {
        if (Array.isArray(parsed.compactSegments) && parsed.compactSegments.length > 0) {
          return new Response(JSON.stringify(expandCompact(parsed.compactSegments, rowSource, lang)), {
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

      // Extract compact segments from legacy raw, clean, or old v1 AI row to upgrade to v2
      let baseCompact: CompactSegment[] = [];
      if (Array.isArray(parsed.compactSegments) && parsed.compactSegments.length > 0) {
        baseCompact = parsed.compactSegments;
      } else if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
        baseCompact = parsed.segments.map((seg) => ({
          s: Number(seg.start.toFixed(2)),
          e: Number(seg.end.toFixed(2)),
          t: seg.text,
        }));
      }

      if (baseCompact.length > 0) {
        const referenceVerses = await fetchReferenceBibleVerses(validBookNr, validChapter);
        const bibleReferenceText =
          referenceVerses.length > 0
            ? referenceVerses.map((v) => `${v.verse}. ${v.text}`).join(' ')
            : undefined;

        const cleaned = cleanCompactSegments(baseCompact);
        const { segments: polished, proofread } = await proofreadWithWorkersAI(
          env.AI,
          cleaned,
          { bookName, chapter: validChapter, bibleReferenceText }
        );
        const annotated = annotateCompactSections(polished, referenceVerses);
        const nextSource = proofread ? 'youtube_captions_ai_v2' : 'youtube_captions_clean';

        const compactPayload = JSON.stringify({
          available: true,
          source: nextSource,
          language: lang,
          compactSegments: annotated,
        });
        try {
          await env.DB.prepare(
            'INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES (?, ?, ?, ?)'
          )
            .bind(videoId, lang, nextSource, compactPayload)
            .run();
        } catch {
          // non-fatal D1 upgrade error
        }

        return new Response(JSON.stringify(expandCompact(annotated, nextSource, lang)), {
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
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }
  } catch {
    // non-fatal cache miss
  }

  // 2. Fetch Polish YouTube captions, clean (Layer A) + AI v2 proofread (Layer B) + classify sections, and cache in D1
  try {
    const [raw, referenceVerses] = await Promise.all([
      fetchRawYouTubeCaptions(videoId),
      fetchReferenceBibleVerses(validBookNr, validChapter),
    ]);

    if (raw) {
      const bibleReferenceText =
        referenceVerses.length > 0
          ? referenceVerses.map((v) => `${v.verse}. ${v.text}`).join(' ')
          : undefined;

      const cleaned = cleanCompactSegments(raw.compactSegments);
      const { segments: finalSegments, proofread } = raw.isManual
        ? { segments: cleaned, proofread: false }
        : await proofreadWithWorkersAI(env.AI, cleaned, {
            bookName,
            chapter: validChapter,
            bibleReferenceText,
          });

      const annotated = annotateCompactSections(finalSegments, referenceVerses);
      const finalSource = raw.isManual
        ? 'youtube_captions_clean'
        : proofread
          ? 'youtube_captions_ai_v2'
          : 'youtube_captions_clean';

      const compactPayload = JSON.stringify({
        available: true,
        source: finalSource,
        language: raw.language,
        compactSegments: annotated,
      });

      try {
        await env.DB.prepare(
          'INSERT OR REPLACE INTO transcripts (video_id, language, source, payload_json) VALUES (?, ?, ?, ?)'
        )
          .bind(videoId, raw.language, finalSource, compactPayload)
          .run();
      } catch {
        // non-fatal D1 write error
      }

      return new Response(JSON.stringify(expandCompact(annotated, finalSource, raw.language)), {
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
