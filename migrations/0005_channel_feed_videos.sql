CREATE TABLE IF NOT EXISTS channel_videos (
  video_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  series TEXT NOT NULL DEFAULT 'Langusta na palmie',
  kind TEXT NOT NULL DEFAULT 'Komentarz',
  description TEXT NOT NULL DEFAULT '',
  liturgical_date TEXT,
  published_at TEXT,
  thumbnail TEXT,
  source TEXT NOT NULL DEFAULT 'rss',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS channel_video_chapters (
  video_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  reference_label TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (video_id, book_id, chapter),
  FOREIGN KEY (video_id) REFERENCES channel_videos(video_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cvc_book_chapter ON channel_video_chapters(book_id, chapter);
CREATE INDEX IF NOT EXISTS idx_channel_videos_published ON channel_videos(published_at DESC);

CREATE TABLE IF NOT EXISTS channel_sync_meta (
  meta_key TEXT PRIMARY KEY,
  meta_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
