CREATE TABLE IF NOT EXISTS transcripts (
  video_id TEXT PRIMARY KEY,
  language TEXT NOT NULL DEFAULT 'pl',
  source TEXT NOT NULL DEFAULT 'youtube_captions',
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
