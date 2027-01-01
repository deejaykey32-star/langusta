import {
  Env,
  jsonResponse,
  normalizeBookId,
  normalizeChapter,
  normalizeSyncCode,
  optionsResponse,
} from '../_types';

export const onRequestOptions: PagesFunction<Env> = async () => optionsResponse();

// POST /api/progress/chapters-batch — bulk mark/unmark chapters as read in D1
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as {
      syncCode?: unknown;
      items?: unknown;
    };

    const syncCode = normalizeSyncCode(body.syncCode);
    if (!syncCode || !Array.isArray(body.items)) {
      return jsonResponse({ error: 'Nieprawidłowe parametry zbiorczego zapisu.' }, 400);
    }

    const rawItems = body.items.slice(0, 1500);
    const statements: D1PreparedStatement[] = [];

    for (const entry of rawItems) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as { bookId?: unknown; chapter?: unknown; read?: unknown };
      const bookId = normalizeBookId(item.bookId);
      const chapter = normalizeChapter(item.chapter);
      if (!bookId || chapter === null) continue;
      if (item.read) {
        statements.push(
          env.DB.prepare(
            'INSERT OR IGNORE INTO read_chapters (sync_code, book_id, chapter) VALUES (?, ?, ?)'
          ).bind(syncCode, bookId, chapter)
        );
      } else {
        statements.push(
          env.DB.prepare(
            'DELETE FROM read_chapters WHERE sync_code = ? AND book_id = ? AND chapter = ?'
          ).bind(syncCode, bookId, chapter)
        );
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    await env.DB.prepare(
      'INSERT OR IGNORE INTO profiles (sync_code, start_date) VALUES (?, ?)'
    )
      .bind(syncCode, todayIso)
      .run();

    for (let i = 0; i < statements.length; i += 100) {
      await env.DB.batch(statements.slice(i, i + 100));
    }

    return jsonResponse({ ok: true, syncCode, updatedCount: statements.length });
  } catch (err) {
    console.error('POST /api/progress/chapters-batch error:', err);
    return jsonResponse({ error: 'Błąd zbiorczego zapisu rozdziałów w D1.' }, 500);
  }
};
