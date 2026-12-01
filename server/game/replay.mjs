const FRAME_LIMIT = 48;
const ARCHIVE_LIMIT = 8;

export function recordFrame(battle, action, previousLog = []) {
  const units = (rows) => rows.map(({ name, tankId, hp, maxHp, energy }) => ({ name, tankId, hp, maxHp, energy }));
  let overlap = Math.min(previousLog.length, battle.log.length);
  while (overlap && previousLog.slice(-overlap).some((entry, index) => entry !== battle.log[index])) overlap--;
  const frame = {
    turn: battle.turn, action, wave: battle.raid?.wave ?? null,
    squad: units(battle.squad), enemies: units(battle.enemies),
    log: battle.log.slice(overlap).slice(-8),
  };
  battle.replay ??= [];
  battle.replay.push(frame);
  // Retain the opening frame and the most recent actions in long sessions.
  if (battle.replay.length > FRAME_LIMIT) battle.replay.splice(1, battle.replay.length - FRAME_LIMIT);
}

export function archiveReplay(state, battle, title) {
  state.replays ??= [];
  state.replays.unshift({ id: battle.id, title, frames: battle.replay });
  state.replays.length = Math.min(ARCHIVE_LIMIT, state.replays.length);
}
