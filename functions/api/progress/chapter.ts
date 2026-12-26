import { Env, jsonResponse, normalizeSyncCode } from '../_types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as {
      syncCode?: unknown;
      bookId?: unknown;
      chapter?: unknown;
      read?: unknown;
    };

    const syncCode = normalizeSyncCode(body.syncCode);
    const bookId =
      typeof body.bookId === 'string' && /^[a-z0-9]{1,10}$/.test(body.bookId)
        ? body.bookId
        : null;
    const chapter =
      typeof body.chapter === 'number' &&
      Number.isInteger(body.chapter) &&
      body.chapter >= 1 &&
      body.chapter <= 150
        ? body.chapter
        : null;
    const read = Boolean(body.read);

    if (!syncCode || !bookId || !chapter) {
      return jsonResponse({ error: 'Nieprawidłowe parametry rozdziału.' }, 400);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO profiles (sync_code, start_date) VALUES (?, ?)`
    )
      .bind(syncCode, todayIso)
      .run();

    if (read) {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO read_chapters (sync_code, book_id, chapter) VALUES (?, ?, ?)`
      )
        .bind(syncCode, bookId, chapter)
        .run();
    } else {
      await env.DB.prepare(
        `DELETE FROM read_chapters WHERE sync_code = ? AND book_id = ? AND chapter = ?`
      )
        .bind(syncCode, bookId, chapter)
        .run();
    }

    return jsonResponse({ ok: true, syncCode, bookId, chapter, read });
  } catch (err) {
    console.error('POST /api/progress/chapter error:', err);
    return jsonResponse({ error: 'Błąd zapisu postępu rozdziału.' }, 500);
  }
};
