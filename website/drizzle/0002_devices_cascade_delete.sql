-- SQLite doesn't support ALTER FOREIGN KEY, so recreate the table
-- with ON DELETE CASCADE on user_id.
PRAGMA foreign_keys=OFF;

CREATE TABLE devices_new (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_fingerprint TEXT NOT NULL,
  device_name TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

INSERT INTO devices_new SELECT id, user_id, device_fingerprint, device_name, created_at, last_seen_at FROM devices;

DROP TABLE devices;
ALTER TABLE devices_new RENAME TO devices;

CREATE UNIQUE INDEX uniq_devices_user_fingerprint ON devices(user_id, device_fingerprint);

PRAGMA foreign_keys=ON;
