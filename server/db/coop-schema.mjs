export const coopSchema = `
  CREATE TABLE IF NOT EXISTS iron_coop (
    id UUID PRIMARY KEY,
    host BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    guest BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    status TEXT NOT NULL CHECK (status IN ('pending','active','won','lost','closed')),
    version INTEGER NOT NULL DEFAULT 0,
    battle JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (host <> guest)
  );
  CREATE INDEX IF NOT EXISTS iron_coop_host_idx ON iron_coop(host, updated_at DESC);
  CREATE INDEX IF NOT EXISTS iron_coop_guest_idx ON iron_coop(guest, updated_at DESC);
  CREATE TABLE IF NOT EXISTS iron_coop_rewards (
    player BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    week INTEGER NOT NULL,
    match UUID NOT NULL REFERENCES iron_coop(id),
    PRIMARY KEY (player, week), UNIQUE (player, match)
  );
`;
