import { Env, jsonResponse } from '../../../_types';

const ALLOWED_TRANSLATIONS = new Set(['UBG18', 'BW', 'BG']);

function stripHtmlAndFootnotes(raw: string): string {
  return raw
    .replace(/<S>[\s\S]*?<\/S>/gi, '')
    .replace(/<sup>[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export const onRequestGet: PagesFunction<Env> = async ({ params }) => {
  const translation = String(params.translation || '').toUpperCase();
  const bookNr = Number.parseInt(String(params.bookNr || ''), 10);
  const chapter = Number.parseInt(String(params.chapter || ''), 10);

  if (!ALLOWED_TRANSLATIONS.has(translation)) {
    return jsonResponse({ error: 'Nieobsługiwany przekład Biblii.' }, 400);
  }
  if (!Number.isInteger(bookNr) || bookNr < 1 || bookNr > 66) {
    return jsonResponse({ error: 'Nieprawidłowy numer księgi.' }, 400);
  }
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
    return jsonResponse({ error: 'Nieprawidłowy numer rozdziału.' }, 400);
  }

  try {
    const upstream = await fetch(
      `https://bolls.life/get-chapter/${translation}/${bookNr}/${chapter}/`,
      {
        headers: { 'User-Agent': 'SlowoILangusta/1.0' },
        cf: { cacheTtl: 86400, cacheEverything: true },
      } as RequestInit
    );

    if (!upstream.ok) {
      return jsonResponse(
        { error: 'Nie udało się pobrać tekstu rozdziału ze źródła zewnętrznego.' },
        502
      );
    }

    const rawVerses = (await upstream.json()) as Array<{ verse: number; text: string }>;
    const verses = Array.isArray(rawVerses)
      ? rawVerses
          .filter((v) => v && typeof v.verse === 'number' && typeof v.text === 'string')
          .map((v) => ({
            verse: v.verse,
            text: stripHtmlAndFootnotes(v.text),
          }))
          .filter((v) => v.text.length > 0)
      : [];

    if (verses.length === 0) {
      return jsonResponse({ error: 'Brak tekstu dla wybranego rozdziału.' }, 404);
    }

    return new Response(JSON.stringify({ translation, bookNr, chapter, verses }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch {
    return jsonResponse({ error: 'Błąd połączenia z serwisem tekstu biblijnego.' }, 502);
  }
};
