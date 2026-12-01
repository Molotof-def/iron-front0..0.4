interface TgWebApp {
  initData: string; ready(): void; expand(): void; disableVerticalSwipes?(): void;
  setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void;
  HapticFeedback?: { impactOccurred(s: string): void; notificationOccurred(s: string): void; selectionChanged(): void };
  colorScheme?: string;
  requestFullscreen?(): void;
  openTelegramLink?(url: string): void;
  initDataUnsafe?: { start_param?: string };
  contentSafeAreaInset?: { top: number; right: number; bottom: number; left: number };
  onEvent?(event: string, callback: () => void): void;
}
declare global { interface Window { Telegram?: { WebApp?: TgWebApp } } }

export const tg = (): TgWebApp | undefined => window.Telegram?.WebApp;
export const initData = (): string => tg()?.initData || '';
export const insideTelegram = (): boolean => Boolean(initData());

export function setupTelegram(): void {
  const w = tg();
  if (!w) return;
  const applyInsets = () => {
    const inset = w.contentSafeAreaInset;
    if (!inset) return;
    for (const [edge, value] of Object.entries(inset)) {
      if (Number.isFinite(value)) document.documentElement.style.setProperty(`--tg-safe-${edge}`, `${Math.max(0, value)}px`);
    }
  };
  try { w.onEvent?.('contentSafeAreaChanged', applyInsets); applyInsets(); } catch { /* старые клиенты */ }
  try { w.ready(); w.expand(); w.disableVerticalSwipes?.(); syncTelegramTheme(); } catch { /* старые клиенты */ }
}
export function syncTelegramTheme(): void {
  const color = document.documentElement.dataset.theme === 'light' ? '#f8fbff' : '#101722';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  try { tg()?.setHeaderColor?.(color); } catch { /* старые клиенты */ }
  try { tg()?.setBackgroundColor?.(color); } catch { /* старые клиенты */ }
}
type Kind = 'tap' | 'success' | 'error' | 'select';
export function haptic(kind: Kind): void {
  const h = tg()?.HapticFeedback;
  if (!h) return;
  try {
    if (kind === 'tap') h.impactOccurred('light');
    else if (kind === 'select') h.selectionChanged();
    else h.notificationOccurred(kind === 'success' ? 'success' : 'error');
  } catch { /* ignore */ }
}
