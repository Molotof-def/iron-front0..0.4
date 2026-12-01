export const clanSchema = `
  ALTER TABLE iron_clans ADD COLUMN IF NOT EXISTS description VARCHAR(220) NOT NULL DEFAULT '';
  ALTER TABLE iron_clans ADD COLUMN IF NOT EXISTS emblem VARCHAR(16) NOT NULL DEFAULT 'flag';
  ALTER TABLE iron_clans ADD COLUMN IF NOT EXISTS approval BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE iron_clan_members ADD COLUMN IF NOT EXISTS officer BOOLEAN NOT NULL DEFAULT FALSE;
  CREATE TABLE IF NOT EXISTS iron_clan_applications (
    clan_id BIGINT NOT NULL REFERENCES iron_clans(id) ON DELETE CASCADE,
    player BIGINT NOT NULL REFERENCES iron_players(telegram_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (clan_id, player)
  );
  CREATE INDEX IF NOT EXISTS iron_clan_applications_player_idx ON iron_clan_applications(player);
`;
