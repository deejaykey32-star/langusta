import {
  Env,
  jsonResponse,
  normalizeBookId,
  normalizeChapter,
  normalizeSyncCode,
  optionsResponse,
} from '../_types';

const MAX_NOTE_LENGTH = 4000;

export const onRequestOptions: PagesFunction<Env> = async () => optionsResponse();

// POST /api/progress/note — upsert or delete an editable chapter note in D1
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as {
      syncCode?: unknown;
      bookId?: unknown;
      chapter?: unknown;
      noteText?: unknown;
    };

    const syncCode = normalizeSyncCode(body.syncCode);
    const bookId = normalizeBookId(body.bookId);
    const chapter = normalizeChapter(body.chapter);
    const rawNote = typeof body.noteText === 'string' ? body.noteText.slice(0, MAX_NOTE_LENGTH) : '';
    const noteText = rawNote.trim();

    if (!syncCode || !bookId || chapter === null) {
      return jsonResponse({ error: 'Nieprawidłowe parametry notatki.' }, 400);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    await env.DB.prepare(
      'INSERT OR IGNORE INTO profiles (sync_code, start_date) VALUES (?, ?)'
    )
      .bind(syncCode, todayIso)
      .run();

    if (!noteText) {
      await env.DB.prepare(
        'DELETE FROM chapter_notes WHERE sync_code = ? AND book_id = ? AND chapter = ?'
      )
        .bind(syncCode, bookId, chapter)
        .run();
    } else {
      await env.DB.prepare(
        `INSERT INTO chapter_notes (sync_code, book_id, chapter, note_text, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(sync_code, book_id, chapter) DO UPDATE SET
           note_text = excluded.note_text,
           updated_at = datetime('now')`
      )
        .bind(syncCode, bookId, chapter, noteText)
        .run();
    }

    return jsonResponse({ ok: true, syncCode, bookId, chapter, noteText });
  } catch (err) {
    console.error('POST /api/progress/note error:', err);
    return jsonResponse({ error: 'Błąd zapisu notatki w bazie danych D1.' }, 500);
  }
};
