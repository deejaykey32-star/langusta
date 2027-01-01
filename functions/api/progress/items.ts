import {
  Env,
  jsonResponse,
  normalizeBookId,
  normalizeChapter,
  normalizeSyncCode,
  optionsResponse,
} from '../_types';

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

const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 4000;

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

export const onRequestOptions: PagesFunction<Env> = async () => optionsResponse();

// POST /api/progress/items — create or update a persistent editable plan item in D1
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const body = (await request.json()) as {
      syncCode?: unknown;
      id?: unknown;
      title?: unknown;
      content?: unknown;
      bookId?: unknown;
      chapter?: unknown;
      isCompleted?: unknown;
      sortOrder?: unknown;
    };

    const syncCode = normalizeSyncCode(body.syncCode);
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, MAX_TITLE_LENGTH) : '';
    const content =
      typeof body.content === 'string' ? body.content.trim().slice(0, MAX_CONTENT_LENGTH) : '';
    const bookId = normalizeBookId(body.bookId);
    const chapter = normalizeChapter(body.chapter);
    const isCompleted = body.isCompleted ? 1 : 0;
    const sortOrder =
      typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.round(body.sortOrder)
        : 0;

    if (!syncCode || !title) {
      return jsonResponse({ error: 'Wymagany jest kod synchronizacji oraz tytuł elementu.' }, 400);
    }

    const rawId = typeof body.id === 'string' ? body.id.trim() : '';
    const id = /^[a-zA-Z0-9_-]{6,80}$/.test(rawId) ? rawId : crypto.randomUUID();

    const todayIso = new Date().toISOString().slice(0, 10);
    await env.DB.prepare(
      'INSERT OR IGNORE INTO profiles (sync_code, start_date) VALUES (?, ?)'
    )
      .bind(syncCode, todayIso)
      .run();

    await env.DB.prepare(
      `INSERT INTO custom_items (id, sync_code, title, content, book_id, chapter, is_completed, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         content = excluded.content,
         book_id = excluded.book_id,
         chapter = excluded.chapter,
         is_completed = excluded.is_completed,
         sort_order = excluded.sort_order,
         updated_at = datetime('now')
       WHERE custom_items.sync_code = excluded.sync_code`
    )
      .bind(id, syncCode, title, content, bookId, chapter, isCompleted, sortOrder)
      .run();

    const saved = await env.DB.prepare(
      'SELECT id, title, content, book_id, chapter, is_completed, sort_order, created_at, updated_at FROM custom_items WHERE id = ? AND sync_code = ?'
    )
      .bind(id, syncCode)
      .first<CustomItemRow>();

    if (!saved) {
      return jsonResponse({ error: 'Nie znaleziono elementu do aktualizacji w tym profilu.' }, 404);
    }

    return jsonResponse({ ok: true, item: mapItem(saved) });
  } catch (err) {
    console.error('POST /api/progress/items error:', err);
    return jsonResponse({ error: 'Błąd zapisu elementu w bazie danych D1.' }, 500);
  }
};

// DELETE /api/progress/items?code=...&id=... — delete an editable item from D1
export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const url = new URL(request.url);
    let syncCode = normalizeSyncCode(url.searchParams.get('code'));
    let id = (url.searchParams.get('id') || '').trim();

    if (!syncCode || !id) {
      try {
        const body = (await request.json()) as { syncCode?: unknown; id?: unknown };
        if (!syncCode) syncCode = normalizeSyncCode(body.syncCode);
        if (!id && typeof body.id === 'string') id = body.id.trim();
      } catch {
        // ignore missing body
      }
    }

    if (!syncCode || !/^[a-zA-Z0-9_-]{6,80}$/.test(id)) {
      return jsonResponse({ error: 'Nieprawidłowy kod synchronizacji lub ID elementu.' }, 400);
    }

    await env.DB.prepare('DELETE FROM custom_items WHERE id = ? AND sync_code = ?')
      .bind(id, syncCode)
      .run();

    return jsonResponse({ ok: true, id });
  } catch (err) {
    console.error('DELETE /api/progress/items error:', err);
    return jsonResponse({ error: 'Błąd usuwania elementu z bazy danych D1.' }, 500);
  }
};
