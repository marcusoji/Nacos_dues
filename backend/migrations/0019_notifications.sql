CREATE TABLE notification_reads(
  user_id INTEGER NOT NULL REFERENCES users(id),
  notification_key TEXT NOT NULL,
  read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id,notification_key)
);
CREATE INDEX notification_reads_user ON notification_reads(user_id,read_at);
