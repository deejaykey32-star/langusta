CREATE TABLE IF NOT EXISTS profiles (
  sync_code TEXT PRIMARY KEY,
  plan_mode TEXT NOT NULL DEFAULT '4year',
  theme TEXT NOT NULL DEFAULT 'light',
  translation TEXT NOT NULL DEFAULT 'UBG18',
  start_date TEXT NOT NULL,
  last_book_id TEXT NOT NULL DEFAULT 'mt',
  last_chapter INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS read_chapters (
  sync_code TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  read_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (sync_code, book_id, chapter),
  FOREIGN KEY (sync_code) REFERENCES profiles(sync_code) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_read_chapters_sync_code ON read_chapters(sync_code);
