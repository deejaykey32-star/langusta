import { Env, isValidIsoDate, jsonResponse, normalizeSyncCode } from './_types';

interface ProfileRow {
  sync_code: string;
  plan_mode: string;
  theme: string;
  translation: string;
  start_date: string;
  last_book_id: string;
  last_chapter: number;
  updated_at: string;
}

interface ChapterRow {
  book_id: string;
  chapter: number;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

// GET /api/progress?code=XXXX
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const syncCode = normalizeSyncCode(url.searchParams.get('code'));
  if (!syncCode) {
    return jsonResponse({ error: 'Nieprawidłowy kod synchronizacji.' }, 400);
  }

  try {
    const profile = await env.DB.prepare(
      'SELECT sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter, updated_at FROM profiles WHERE sync_code = ?'
    )
      .bind(syncCode)
      .first<ProfileRow>();

    const { results } = await env.DB.prepare(
      'SELECT book_id, chapter FROM read_chapters WHERE sync_code = ? ORDER BY book_id, chapter'
    )
      .bind(syncCode)
      .all<ChapterRow>();

    const books: Record<string, number[]> = {};
    for (const row of results || []) {
      if (!books[row.book_id]) books[row.book_id] = [];
      books[row.book_id].push(row.chapter);
    }

    return jsonResponse({
      exists: Boolean(profile),
      syncCode,
      profile: profile
        ? {
            planMode: profile.plan_mode === '1year' ? '1year' : '4year',
            theme: profile.theme === 'dark' ? 'dark' : 'light',
            translation:
              profile.translation === 'BW' || profile.translation === 'BG'
                ? profile.translation
                : 'UBG18',
            startDate: profile.start_date,
            lastBookId: profile.last_book_id,
            lastChapter: profile.last_chapter,
            updatedAt: profile.updated_at,
          }
        : null,
      books,
    });
  } catch (err) {
    console.error('GET /api/progress error:', err);
    return jsonResponse({ error: 'Błąd odczytu z bazy danych D1.' }, 500);
  }
};

// PUT /api/progress — upsert profile settings
export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const syncCode = normalizeSyncCode(body.syncCode);
    if (!syncCode) {
      return jsonResponse({ error: 'Nieprawidłowy kod synchronizacji.' }, 400);
    }

    const planMode = body.planMode === '1year' ? '1year' : '4year';
    const theme = body.theme === 'dark' ? 'dark' : 'light';
    const translation =
      body.translation === 'BW' || body.translation === 'BG' ? body.translation : 'UBG18';
    const startDate = isValidIsoDate(body.startDate) ? body.startDate : getTodayIso();
    const lastBookId =
      typeof body.lastBookId === 'string' && /^[a-z0-9]{1,10}$/.test(body.lastBookId)
        ? body.lastBookId
        : 'mt';
    const lastChapter =
      typeof body.lastChapter === 'number' &&
      Number.isInteger(body.lastChapter) &&
      body.lastChapter >= 1 &&
      body.lastChapter <= 150
        ? body.lastChapter
        : 1;

    await env.DB.prepare(
      `INSERT INTO profiles (sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(sync_code) DO UPDATE SET
         plan_mode = excluded.plan_mode,
         theme = excluded.theme,
         translation = excluded.translation,
         start_date = excluded.start_date,
         last_book_id = excluded.last_book_id,
         last_chapter = excluded.last_chapter,
         updated_at = datetime('now')`
    )
      .bind(syncCode, planMode, theme, translation, startDate, lastBookId, lastChapter)
      .run();

    return jsonResponse({ ok: true, syncCode });
  } catch (err) {
    console.error('PUT /api/progress error:', err);
    return jsonResponse({ error: 'Błąd zapisu profilu do bazy danych D1.' }, 500);
  }
};

// POST /api/progress — merge local snapshot (profile + chapters) into D1 and return merged state
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as {
      syncCode?: unknown;
      profile?: Record<string, unknown>;
      books?: Record<string, unknown>;
    };
    const syncCode = normalizeSyncCode(body.syncCode);
    if (!syncCode) {
      return jsonResponse({ error: 'Nieprawidłowy kod synchronizacji.' }, 400);
    }

    const p = body.profile || {};
    const planMode = p.planMode === '1year' ? '1year' : '4year';
    const theme = p.theme === 'dark' ? 'dark' : 'light';
    const translation =
      p.translation === 'BW' || p.translation === 'BG' ? p.translation : 'UBG18';
    const startDate = isValidIsoDate(p.startDate) ? p.startDate : getTodayIso();
    const lastBookId =
      typeof p.lastBookId === 'string' && /^[a-z0-9]{1,10}$/.test(p.lastBookId)
        ? p.lastBookId
        : 'mt';
    const lastChapter =
      typeof p.lastChapter === 'number' &&
      Number.isInteger(p.lastChapter) &&
      p.lastChapter >= 1 &&
      p.lastChapter <= 150
        ? p.lastChapter
        : 1;

    // Ensure profile exists (preserve existing remote profile if already present)
    await env.DB.prepare(
      `INSERT OR IGNORE INTO profiles (sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(syncCode, planMode, theme, translation, startDate, lastBookId, lastChapter)
      .run();

    // Merge local chapters into D1 in batches
    const booksObj = body.books && typeof body.books === 'object' ? body.books : {};
    const statements: D1PreparedStatement[] = [];
    for (const [bookId, chapters] of Object.entries(booksObj)) {
      if (!/^[a-z0-9]{1,10}$/.test(bookId) || !Array.isArray(chapters)) continue;
      for (const ch of chapters) {
        if (typeof ch === 'number' && Number.isInteger(ch) && ch >= 1 && ch <= 150) {
          statements.push(
            env.DB.prepare(
              'INSERT OR IGNORE INTO read_chapters (sync_code, book_id, chapter) VALUES (?, ?, ?)'
            ).bind(syncCode, bookId, ch)
          );
        }
      }
    }

    // D1 batch in chunks of 100
    for (let i = 0; i < statements.length; i += 100) {
      await env.DB.batch(statements.slice(i, i + 100));
    }

    const profile = await env.DB.prepare(
      'SELECT sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter, updated_at FROM profiles WHERE sync_code = ?'
    )
      .bind(syncCode)
      .first<ProfileRow>();

    const { results } = await env.DB.prepare(
      'SELECT book_id, chapter FROM read_chapters WHERE sync_code = ? ORDER BY book_id, chapter'
    )
      .bind(syncCode)
      .all<ChapterRow>();

    const mergedBooks: Record<string, number[]> = {};
    for (const row of results || []) {
      if (!mergedBooks[row.book_id]) mergedBooks[row.book_id] = [];
      mergedBooks[row.book_id].push(row.chapter);
    }

    return jsonResponse({
      ok: true,
      syncCode,
      profile: profile
        ? {
            planMode: profile.plan_mode === '1year' ? '1year' : '4year',
            theme: profile.theme === 'dark' ? 'dark' : 'light',
            translation:
              profile.translation === 'BW' || profile.translation === 'BG'
                ? profile.translation
                : 'UBG18',
            startDate: profile.start_date,
            lastBookId: profile.last_book_id,
            lastChapter: profile.last_chapter,
            updatedAt: profile.updated_at,
          }
        : null,
      books: mergedBooks,
    });
  } catch (err) {
    console.error('POST /api/progress error:', err);
    return jsonResponse({ error: 'Błąd synchronizacji z bazą danych D1.' }, 500);
  }
};
