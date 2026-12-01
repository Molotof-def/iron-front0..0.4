export const socialSchema = `
  CREATE SEQUENCE IF NOT EXISTS iron_game_id_seq START 100000;
  ALTER TABLE iron_players ADD COLUMN IF NOT EXISTS game_id BIGINT;
  ALTER TABLE iron_players ALTER COLUMN game_id SET DEFAULT nextval('iron_game_id_seq');
  UPDATE iron_players SET game_id = nextval('iron_game_id_seq') WHERE game_id IS NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS iron_players_game_id_idx ON iron_players (game_id);
  CREATE INDEX IF NOT EXISTS iron_players_active_idx ON iron_players (updated_at DESC);
  CREATE TABLE IF NOT EXISTS iron_friends (
    low_id BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    high_id BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    sender BIGINT NOT NULL,
    accepted BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (low_id, high_id),
    CHECK (low_id < high_id AND sender IN (low_id, high_id))
  );
  CREATE INDEX IF NOT EXISTS iron_friends_high_idx ON iron_friends (high_id);
  CREATE TABLE IF NOT EXISTS iron_admin_audit (
    id BIGSERIAL PRIMARY KEY,
    actor BIGINT NOT NULL,
    action TEXT NOT NULL,
    details JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS iron_promos (
    code TEXT PRIMARY KEY,
    reward JSONB NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    max_uses INTEGER NOT NULL CHECK (max_uses > 0),
    min_level INTEGER NOT NULL CHECK (min_level BETWEEN 1 AND 200),
    target BIGINT REFERENCES iron_players(telegram_id),
    enabled BOOLEAN NOT NULL DEFAULT TRUE
  );
  CREATE TABLE IF NOT EXISTS iron_promo_claims (
    code TEXT NOT NULL REFERENCES iron_promos(code),
    player BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (code, player)
  );
  CREATE TABLE IF NOT EXISTS iron_sessions (
    player BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    session_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player, session_id)
  );
  CREATE INDEX IF NOT EXISTS iron_sessions_date_idx ON iron_sessions (created_at DESC);
  CREATE INDEX IF NOT EXISTS iron_events_completed_idx ON iron_events (created_at DESC) WHERE action = 'match_complete';
  CREATE TABLE IF NOT EXISTS iron_runtime (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS iron_player_restrictions (
    player BIGINT PRIMARY KEY REFERENCES iron_players(telegram_id),
    blocked BOOLEAN NOT NULL
  );
`;
