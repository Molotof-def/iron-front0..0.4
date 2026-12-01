import type { BattleUnit, ProfileStyle } from '../types';
import { request, requestId } from './client';

export type Reward = Record<string, string | number>;
export interface Friend { id: string; nickname: string; level: number; wins: number; accepted: boolean; outgoing: boolean; online: boolean | null; collection: string[] | null; style: ProfileStyle | null }
type FriendList = { id: string; friends: Friend[] };
export interface AdminStats {
  players: Record<string, number>;
  activity: { new_players: number; sessions_week: number; matches: number; maintenance: boolean };
  modes: { mode: string; total: number }[];
  tanks: { tank: string; total: number }[];
  server: string;
  database: string;
}
export interface AdminPlayer { id: string; telegram: string; nickname: string; level: number; xp: number; wins: number; blocked: boolean; resources: Record<string, number>; stats: Record<string, number> }
export interface Promo { code: string; uses: number; max_uses: number; starts_at: string; ends_at: string; enabled: boolean; target: string | null; min_level: number; reward: Reward }
export interface Season { id: string; title: string; starts_at: string; ends_at: string; rewards: Record<number, Reward> }
export interface Broadcast { id: string; kind: 'notice' | 'news'; title: string; body: string; reward: Reward | null; created_at: string; claimed?: boolean }
export interface Feedback { id: string; player: string; body: string; created_at: string }
export interface Audit { actor: string; action: string; created_at: string; details: Record<string, unknown> }

export interface CoopMatch {
  id: string; nickname: string; outgoing: boolean; claimed: boolean; version: number; yours: boolean;
  status: 'pending' | 'active' | 'won' | 'lost' | 'closed';
  battle: { contributions?: { damage: number; task: boolean; benefit: number }[]; turn: number; squad: BattleUnit[]; enemies: BattleUnit[]; foe: number; log: string[] } | null;
}

type ClanDesk = { incoming: { id: string; nickname: string; level: number }[]; outgoing: { id: string; name: string; tag: string }[] };
export const operations = {
  clanDesk: (body?: Record<string, unknown>) => request<ClanDesk>(body ? 'POST' : 'GET', '/api/social/clan', body),
  mail: (id?: string) => request<{ rows: Broadcast[] }>(id ? 'POST' : 'GET', '/api/social/mail', id ? { id } : undefined),
  feedback: (body: string) => request('POST', '/api/social/feedback', { body }),
  tournament: () => request<{ mission: { id: string; name: string }; endsAt: number; rows: { nickname: string; turns: number }[] }>('GET', '/api/social/tournament'),
  coop: () => request<{ matches: CoopMatch[] }>('GET', '/api/social/coop'),
  coopAction: (action: string, id: string, extra?: Record<string, unknown>) => request<{ matches: CoopMatch[] }>('POST', '/api/social/coop', { action, id, ...extra }),
  friends: () => request<FriendList>('GET', '/api/social/friends'),
  findFriend: (id: string) => request<{ player: Friend }>('GET', `/api/social/friends?id=${encodeURIComponent(id)}`),
  friend: (action: string, id: string) => request<FriendList>('POST', '/api/social/friends', { action, id }),
  redeem: (code: string) => request('POST', '/api/promo/redeem', { code }),
  session: (id: string) => request('POST', '/api/social/session', { id }),
};
export const admin = {
  mail: () => request<{ rows: Broadcast[] }>('GET', '/api/admin/mail'),
  feedback: () => request<{ rows: Feedback[] }>('GET', '/api/admin/feedback'),
  stats: () => request<AdminStats>('GET', '/api/admin/stats'),
  player: (id: string, kind: string) => request<{ player: AdminPlayer }>('GET', `/api/admin/player?id=${encodeURIComponent(id)}&kind=${kind}`),
  seasons: () => request<{ rows: Season[]; active: { endsAt: number } }>('GET', '/api/admin/seasons'),
  promos: () => request<{ rows: Promo[] }>('GET', '/api/admin/promos'),
  audit: () => request<{ rows: Audit[] }>('GET', '/api/admin/audit'),
  grant: (id: string, change: { reward: Reward } | { level: number }) => request('POST', '/api/admin/grant', { id, ...change, requestId: requestId() }),
  change: (route: 'maintenance' | 'restriction' | 'promos' | 'seasons' | 'mail', body: Record<string, unknown>) => request('POST', `/api/admin/${route}`, body),
};
