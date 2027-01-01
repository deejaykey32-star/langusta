ALTER TABLE profiles ADD COLUMN selected_day INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS chapter_notes (
  sync_code TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  note_text TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (sync_code, book_id, chapter),
  FOREIGN KEY (sync_code) REFERENCES profiles(sync_code) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chapter_notes_sync_code ON chapter_notes(sync_code);

CREATE TABLE IF NOT EXISTS custom_items (
  id TEXT PRIMARY KEY,
  sync_code TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  book_id TEXT,
  chapter INTEGER,
  is_completed INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (sync_code) REFERENCES profiles(sync_code) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_custom_items_sync_code ON custom_items(sync_code);
