export const mailSchema = `
  CREATE TABLE IF NOT EXISTS iron_broadcasts (
    id BIGSERIAL PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('notice','news')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    reward JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS iron_mail_receipts (
    player BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    message BIGINT NOT NULL REFERENCES iron_broadcasts(id),
    claimed BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (player, message)
  );
  CREATE TABLE IF NOT EXISTS iron_feedback (
    id BIGSERIAL PRIMARY KEY,
    player BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS iron_feedback_player_date_idx ON iron_feedback (player, created_at DESC);
`;
