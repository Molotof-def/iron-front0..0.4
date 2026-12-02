import { CommandDesk } from './components/CommandDesk';
import type { DeskEntry } from './components/CommandDesk';
import { lazy, Suspense, useEffect, useState } from 'react';
import { getSettings, saveSettings } from './lib/settings';
import { tg } from './lib/telegram';
import { Icon } from './components/Icon';
import { AwayModal, HelpModal, TutorialBar } from './components/Guide';
import { Modal, ResIcon, ToastHost } from './components/ui';
import { BaseScreen } from './screens/BaseScreen';
import { BattleScreen } from './screens/BattleScreen';
import { BuildScreen } from './screens/BuildScreen';
import { HangarScreen } from './screens/HangarScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { QuestsScreen } from './screens/QuestsScreen';
import { ResearchScreen } from './screens/ResearchScreen';
import { GameProvider, useGame } from './state/GameProvider';
import { NavProvider, useNav } from './state/nav';
import { RES_ORDER, RES_LABEL, compact, num } from './lib/format';
import type { Screen } from './types';

const AdminScreen = lazy(() => import('./screens/AdminScreen').then((module) => ({ default: module.AdminScreen })));
const NAV = {
  base: { label: 'Штаб', icon: 'base', description: 'Командный центр и территория базы' },
  hangar: { label: 'Ангар', icon: 'hangar', description: 'Техника, экипажи и производство' },
  build: { label: 'Строительство', icon: 'build', description: 'Здания и очереди улучшений' },
  research: { label: 'Лаборатория', icon: 'research', description: 'Дерево технологий и план исследований' },
  battle: { label: 'Сражения', icon: 'battle', description: 'Операции, карта и боевые режимы' },
  quests: { label: 'Задания', icon: 'quests', description: 'Награды, пропуск и календарь' },
  profile: { label: 'Профиль', icon: 'profile', description: 'Командир, друзья, клан и настройки' },
} satisfies Record<Screen, { label: string; icon: string; description: string }>;
const SECTIONS: { title: string; items: Screen[] }[] = [
  { title: 'Операции', items: ['base', 'battle', 'quests'] },
  { title: 'Развитие', items: ['hangar', 'build', 'research'] },
  { title: 'Командир', items: ['profile'] },
];
const MOBILE = ['base', 'hangar', 'battle', 'quests'] as const;
const MOBILE_MORE = ['build', 'research', 'profile'] as const;

const SEARCH_SECTIONS: DeskEntry[] = (Object.keys(NAV) as Screen[]).map((screen) => ({
  screen, title: NAV[screen].label, icon: NAV[screen].icon, kind: 'Раздел', keywords: NAV[screen].description,
}));

function Shell() {
  const { view, config, unread } = useGame();
  const { screen, go, visit } = useNav();
  const [dialog, setDialog] = useState<'help' | 'menu' | 'resources' | 'desk' | null>(null);
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl+K';
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || !['KeyK', 'k'].includes(event.code || event.key.toLowerCase())) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setDialog('desk');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const goals = new Map(config.achievements.map((item) => [item.id, item.goal]));
  const claimable = view.quests.filter((q) => !q.claimed && q.progress >= q.goal).length +
    view.achievements.filter((item) => !item.claimed && item.value >= (item.revealed?.goal ?? goals.get(item.id) ?? Infinity)).length;
  const tutorialTarget = !view.tutorial.done && !view.tutorial.ready ? config.tutorial[view.tutorial.step]?.screen : undefined;
  const tutorialClass = (id: Screen) => id !== screen && tutorialTarget === id ? ' hint' : '';
  const profileBadge = unread + (view.indicators?.friends ?? 0) + (view.indicators?.mail ?? 0);
  const badges: Partial<Record<Screen, number>> = {
    quests: claimable, battle: Number(Boolean(view.battle)) + (view.indicators?.invites ?? 0), profile: profileBadge,
  };
  const page = NAV[screen];
  const navigate = (id: Screen) => { setDialog(null); go(id); };
  const counter = (id: Screen) => badges[id] ? <em className="nbadge">{Math.min(9, badges[id] ?? 0)}</em> : null;

  return (
    <div className="shell" data-screen={screen}>
      <aside className="sidebar" aria-label="Навигация">
        <button className="brand front-brand" onClick={() => navigate('base')} aria-label="IRON FRONT, перейти в штаб">
          <b>IRON FRONT</b>
        </button>
        <nav className="front-navigation" aria-label="Разделы игры">
          {SECTIONS.map((section) => <section key={section.title}>
            <h2>{section.title}</h2>
            {section.items.map((id) => <button key={id} className={`nav-item ${screen === id ? 'on' : ''}${tutorialClass(id)}`}
              onClick={() => navigate(id)} aria-current={screen === id ? 'page' : undefined}>
              <Icon name={NAV[id].icon} size={19} /><span>{NAV[id].label}</span>{counter(id)}
            </button>)}
          </section>)}
        </nav>
        <button className="nav-item help-btn" onClick={() => setDialog('help')}><Icon name="info" size={19} /><span>Справка</span></button>
        <button className="side-foot" onClick={() => navigate('profile')}>
          <span className="front-avatar"><Icon name="profile" size={19} /></span>
          <span><b>{view.nickname}</b><small>{view.commander.rank} · ур. {view.commander.level}</small></span>
          <Icon name="arrow" size={14} />
        </button>
      </aside>

      <div className="main">
        <header className="topbar front-top">
          <div className="front-location"><Icon name={page.icon} size={19} /><b>{page.label}</b></div>
          <div className="topbar-id">
            <button className="front-brand" onClick={() => navigate('base')} aria-label="IRON FRONT, перейти в штаб">
              <b>IRON FRONT</b>
            </button>
            <button className="front-account" onClick={() => navigate('profile')} aria-label={`Профиль: ${view.nickname}, уровень ${view.commander.level}`}>
              <Icon name="profile" size={18} /><b>{view.commander.level}</b>
            </button>
            <button className="help-top" aria-label="Справка" onClick={() => setDialog('help')}><Icon name="info" size={19} /></button>
          </div>
          <div className="front-tools">
            <button type="button" className="theme-control command-launch" aria-label="Пульт командира" aria-haspopup="dialog"
              aria-keyshortcuts="Control+K Meta+K" onClick={() => setDialog('desk')}>
              <Icon name="search" size={19} /><span>Поиск</span><kbd>{shortcut}</kbd>
            </button>
            <ThemeButton />
          </div>
          <ul className="resbar" aria-label="Ресурсы">
            {RES_ORDER.map((key) => <li key={key}>
              <button onClick={() => setDialog('resources')} aria-label={`${RES_LABEL[key]}: ${num(view.resources[key])}`}>
                <ResIcon k={key} size={15} /><span><b>{compact(view.resources[key])}</b><small>{RES_LABEL[key]}</small></span>
              </button>
            </li>)}
          </ul>
        </header>
        <main className={`content ${view.tutorial.done ? '' : 'has-tut'}`} key={`${screen}:${visit}`}>
          {screen !== 'base' && screen !== 'research' && <header className="screen front-page-title">
            <h1>{page.label}</h1><p>{page.description}</p>
          </header>}
          {screen === 'base' && <BaseScreen />}
          {screen === 'hangar' && <HangarScreen />}
          {screen === 'build' && <BuildScreen />}
          {screen === 'research' && <ResearchScreen />}
          {screen === 'battle' && <BattleScreen />}
          {screen === 'quests' && <QuestsScreen />}
          {screen === 'profile' && <ProfileScreen />}
        </main>
      </div>

      <nav className="bottomnav" aria-label="Основная навигация">
        {MOBILE.map((id) => <button key={id} aria-label={NAV[id].label} className={`bn-item ${screen === id ? 'on' : ''}${tutorialClass(id)}`}
          onClick={() => navigate(id)} aria-current={screen === id ? 'page' : undefined}>
          <Icon name={NAV[id].icon} size={21} /><span>{id === 'battle' ? 'Бой' : NAV[id].label}</span>{counter(id)}
        </button>)}
        <button aria-haspopup="dialog" className={`bn-item ${MOBILE_MORE.some((id) => id === screen) ? 'on' : ''}${MOBILE_MORE.some((id) => tutorialClass(id)) ? ' hint' : ''}`}
          onClick={() => setDialog('menu')}><Icon name="menu" size={21} /><span>Ещё</span>{counter('profile')}</button>
      </nav>
      <TutorialBar />
      <AwayModal />
      <HelpModal open={dialog === 'help'} onClose={() => setDialog(null)} />
      <Modal open={dialog === 'menu'} title="Разделы игры" onClose={() => setDialog(null)}>
        <ul className="front-menu">{MOBILE_MORE.map((id) => <li key={id}><button className={tutorialClass(id)} onClick={() => navigate(id)}>
          <Icon name={NAV[id].icon} size={22} />
          <span><b>{NAV[id].label}</b><small>{NAV[id].description}</small></span><Icon name="arrow" size={17} />
        </button></li>)}</ul>
      </Modal>
      <Modal open={dialog === 'resources'} title="Ресурсы и выработка" onClose={() => setDialog(null)}>
        <dl className="front-stock">{RES_ORDER.map((key) => <div key={key}>
          <dt><ResIcon k={key} size={17} />{RES_LABEL[key]}</dt>
          <dd><b>{num(view.resources[key])}</b>{key !== 'credits' && key !== 'science' && <span> / {num(view.caps[key])}</span>}</dd>
          <small>+{view.rates[key].toLocaleString('ru-RU')} в час</small>
        </div>)}</dl>
        <button className="btn btn-ghost" onClick={() => setDialog('help')}>Справка по ресурсам</button>
      </Modal>
      {dialog === 'desk' && <CommandDesk sections={SEARCH_SECTIONS} onClose={() => setDialog(null)} onSelect={({ screen, focus }) => {
        setDialog(null);
        go(screen, focus);
      }} />}
      <ToastHost />
    </div>
  );
}

export function ThemeButton() {
  const [light, setLight] = useState(() => getSettings().theme === 'light');
  return <button className="theme-control" aria-label="Светлая тема" aria-pressed={light} title={light ? 'Переключить на тёмную тему' : 'Переключить на светлую тему'}
    onClick={() => { saveSettings({ ...getSettings(), theme: light ? 'dark' : 'light' }); setLight(!light); }}>
    <Icon name={light ? 'sun' : 'moon'} size={19} /><span>{light ? 'Светлая' : 'Тёмная'}</span>
  </button>;
}

export default function App() {
  if (window.location.pathname.replace(/\/$/, '') === '/admin' || (tg()?.initDataUnsafe?.start_param === 'admin' && !new URLSearchParams(location.search).has('game'))) return <Suspense fallback={<div className="boot">Загрузка панели…</div>}><AdminScreen /></Suspense>;
  return <GameProvider><NavProvider><Shell /></NavProvider></GameProvider>;
}
