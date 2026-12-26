CREATE TABLE IF NOT EXISTS resolved_videos (
  item_key TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
