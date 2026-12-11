CREATE TABLE IF NOT EXISTS auth_tokens (
  owner_key TEXT NOT NULL,
  token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_key, token)
);

CREATE TABLE IF NOT EXISTS contacts (
  owner_key TEXT NOT NULL,
  phone_key TEXT NOT NULL,
  name TEXT,
  phone TEXT,
  region TEXT,
  grp TEXT,
  favorite INTEGER DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_key, phone_key)
);

CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY,
  owner_key TEXT NOT NULL,
  call_id TEXT,
  peer_phone TEXT,
  peer_name TEXT,
  direction TEXT,
  duration_sec INTEGER,
  size INTEGER,
  blob_url TEXT,
  download_url TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recordings_owner ON recordings (owner_key, created_at DESC);
