export const seasonSchema = `
  CREATE TABLE IF NOT EXISTS iron_seasons (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(60) NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL UNIQUE,
    ends_at TIMESTAMPTZ NOT NULL,
    rewards JSONB NOT NULL DEFAULT '{}'::jsonb,
    CHECK (ends_at > starts_at)
  );
`;
