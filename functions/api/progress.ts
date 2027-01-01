import {
  Env,
  isValidIsoDate,
  jsonResponse,
  normalizeBookId,
  normalizeChapter,
  normalizeSelectedDay,
  normalizeSyncCode,
  optionsResponse,
} from './_types';

interface ProfileRow {
  sync_code: string;
  plan_mode: string;
  theme: string;
  translation: string;
  start_date: string;
  last_book_id: string;
  last_chapter: number;
  selected_day: number;
  updated_at: string;
}

interface ChapterRow {
  book_id: string;
  chapter: number;
}

interface NoteRow {
  book_id: string;
  chapter: number;
  note_text: string;
}

interface CustomItemRow {
  id: string;
  title: string;
  content: string;
  book_id: string | null;
  chapter: number | null;
  is_completed: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function mapProfile(profile: ProfileRow | null) {
  if (!profile) return null;
  return {
    planMode: profile.plan_mode === '1year' ? '1year' : '4year',
    theme: profile.theme === 'dark' ? 'dark' : 'light',
    translation:
      profile.translation === 'BW' || profile.translation === 'BG'
        ? profile.translation
        : 'UBG18',
    startDate: profile.start_date,
    lastBookId: profile.last_book_id,
    lastChapter: profile.last_chapter,
    selectedDay: normalizeSelectedDay(profile.selected_day),
    updatedAt: profile.updated_at,
  };
}

function mapItem(row: CustomItemRow) {
  return {
    id: row.id,
    title: row.title,
    content: row.content || '',
    bookId: row.book_id ?? null,
    chapter: typeof row.chapter === 'number' ? row.chapter : null,
    isCompleted: Boolean(row.is_completed),
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchFullProgress(db: D1Database, syncCode: string) {
  const [profile, chaptersRes, notesRes, itemsRes] = await Promise.all([
    db
      .prepare(
        'SELECT sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter, selected_day, updated_at FROM profiles WHERE sync_code = ?'
      )
      .bind(syncCode)
      .first<ProfileRow>(),
    db
      .prepare('SELECT book_id, chapter FROM read_chapters WHERE sync_code = ? ORDER BY book_id, chapter')
      .bind(syncCode)
      .all<ChapterRow>(),
    db
      .prepare('SELECT book_id, chapter, note_text FROM chapter_notes WHERE sync_code = ? ORDER BY book_id, chapter')
      .bind(syncCode)
      .all<NoteRow>(),
    db
      .prepare(
        'SELECT id, title, content, book_id, chapter, is_completed, sort_order, created_at, updated_at FROM custom_items WHERE sync_code = ? ORDER BY sort_order ASC, updated_at DESC'
      )
      .bind(syncCode)
      .all<CustomItemRow>(),
  ]);

  const books: Record<string, number[]> = {};
  for (const row of chaptersRes.results || []) {
    if (!books[row.book_id]) books[row.book_id] = [];
    books[row.book_id].push(row.chapter);
  }

  const notes: Record<string, string> = {};
  for (const row of notesRes.results || []) {
    if (row.note_text) {
      notes[`${row.book_id}_${row.chapter}`] = row.note_text;
    }
  }

  const items = (itemsRes.results || []).map(mapItem);

  return {
    exists: Boolean(profile),
    syncCode,
    profile: mapProfile(profile),
    books,
    notes,
    items,
  };
}

export const onRequestOptions: PagesFunction<Env> = async () => optionsResponse();

// GET /api/progress?code=XXXX
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const syncCode = normalizeSyncCode(url.searchParams.get('code'));
  if (!syncCode) {
    return jsonResponse({ error: 'Nieprawidłowy kod synchronizacji.' }, 400);
  }

  try {
    const payload = await fetchFullProgress(env.DB, syncCode);
    return jsonResponse(payload);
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
    const lastBookId = normalizeBookId(body.lastBookId) ?? 'mt';
    const lastChapter = normalizeChapter(body.lastChapter) ?? 1;
    const selectedDay = normalizeSelectedDay(body.selectedDay);

    await env.DB.prepare(
      `INSERT INTO profiles (sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter, selected_day, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(sync_code) DO UPDATE SET
         plan_mode = excluded.plan_mode,
         theme = excluded.theme,
         translation = excluded.translation,
         start_date = excluded.start_date,
         last_book_id = excluded.last_book_id,
         last_chapter = excluded.last_chapter,
         selected_day = excluded.selected_day,
         updated_at = datetime('now')`
    )
      .bind(syncCode, planMode, theme, translation, startDate, lastBookId, lastChapter, selectedDay)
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
    const lastBookId = normalizeBookId(p.lastBookId) ?? 'mt';
    const lastChapter = normalizeChapter(p.lastChapter) ?? 1;
    const selectedDay = normalizeSelectedDay(p.selectedDay);

    await env.DB.prepare(
      `INSERT OR IGNORE INTO profiles (sync_code, plan_mode, theme, translation, start_date, last_book_id, last_chapter, selected_day)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(syncCode, planMode, theme, translation, startDate, lastBookId, lastChapter, selectedDay)
      .run();

    const booksObj = body.books && typeof body.books === 'object' ? body.books : {};
    const statements: D1PreparedStatement[] = [];
    for (const [bookIdRaw, chapters] of Object.entries(booksObj)) {
      const bookId = normalizeBookId(bookIdRaw);
      if (!bookId || !Array.isArray(chapters)) continue;
      for (const ch of chapters) {
        const chapter = normalizeChapter(ch);
        if (chapter !== null) {
          statements.push(
            env.DB.prepare(
              'INSERT OR IGNORE INTO read_chapters (sync_code, book_id, chapter) VALUES (?, ?, ?)'
            ).bind(syncCode, bookId, chapter)
          );
        }
      }
    }

    for (let i = 0; i < statements.length; i += 100) {
      await env.DB.batch(statements.slice(i, i + 100));
    }

    const payload = await fetchFullProgress(env.DB, syncCode);
    return jsonResponse({ ok: true, ...payload });
  } catch (err) {
    console.error('POST /api/progress error:', err);
    return jsonResponse({ error: 'Błąd synchronizacji z bazą danych D1.' }, 500);
  }
};
