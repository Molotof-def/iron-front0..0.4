import { useId, useMemo, useState } from 'react';
import { Icon } from './Icon';
import { Modal } from './ui';
import { useGame } from '../state/GameProvider';
import type { Screen } from '../types';

export interface DeskEntry {
  screen: Screen;
  focus?: string;
  title: string;
  kind: string;
  icon: string;
  keywords?: string;
}

const RECENTS = 'ironfront.desk.recents';
const shortcuts: DeskEntry[] = [
  { title: 'План исследований', screen: 'research', focus: 'roadmap', kind: 'Лаборатория', icon: 'research', keywords: 'цель технологии' },
  { title: 'Экспедиция «Затонувшая дуга»', screen: 'battle', focus: 'expedition', kind: 'Боевой режим', icon: 'radar', keywords: 'маршруты архива' },
];

const normalize = (value: string) => value.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/т(?=[ -]?\d)/g, 't').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const keyOf = (entry: DeskEntry) => `${entry.screen}:${entry.focus ?? ''}`;
function recentKeys(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENTS) ?? '[]');
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string').slice(0, 5) : [];
  } catch { return []; }
}

export function CommandDesk({ sections, onClose, onSelect }: {
  sections: DeskEntry[]; onClose: () => void; onSelect: (entry: DeskEntry) => void;
}) {
  const { config } = useGame();
  const [recents] = useState(recentKeys);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const entries = useMemo(() => [
    ...sections, ...shortcuts,
    ...config.buildings.map((item): DeskEntry => ({ screen: 'build', focus: item.id, title: item.name, kind: 'Здание', icon: 'build' })),
    ...config.tanks.map((item): DeskEntry => ({ screen: 'hangar', focus: item.id, title: item.name, kind: 'Техника', icon: 'hangar', keywords: [item.country, item.collection].filter(Boolean).join(' ') })),
    ...config.techs.map((item): DeskEntry => ({ screen: 'research', focus: item.id, title: item.name, kind: 'Технология', icon: 'research' })),
  ].map((entry) => ({ entry, title: normalize(entry.title), text: normalize([entry.title, entry.kind, entry.keywords].join(' ')) })), [sections, config]);
  const term = normalize(query);
  const words = term ? term.split(' ') : [];
  const previous = recents.flatMap((id) => entries.find(({ entry }) => keyOf(entry) === id)?.entry ?? []);
  const rows = term ? entries.filter(({ title, text }) => words.every((word) => text.includes(word)) || title.replace(/ /g, '').includes(term.replace(/ /g, '')))
    .sort((a, b) => score(b.title, term) - score(a.title, term))
    .slice(0, 9).map(({ entry }) => entry) : previous.length ? previous : [...shortcuts, ...sections.slice(0, 3)];

  function select(entry: DeskEntry) {
    const id = keyOf(entry);
    try { localStorage.setItem(RECENTS, JSON.stringify([id, ...recents.filter((key) => key !== id)].slice(0, 5))); } catch { /* local storage unavailable */ }
    onSelect(entry);
  }

  return <Modal open title="Пульт командира" onClose={onClose}>
    <div className="command-search">
      <Icon name="search" size={19} />
      <input type="search" aria-label="Поиск по игре" placeholder="Например, Т-34 или лаборатория"
        data-modal-focus role="combobox" aria-controls={listId} aria-expanded={rows.length > 0}
        aria-autocomplete="list" aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
        value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !rows.length) return;
          if (event.key === 'Enter' && rows[active]) { event.preventDefault(); select(rows[active]); }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
            setActive(next);
            document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
          }
        }} />
    </div>
    <p className="command-caption" aria-live="polite">
      {term ? rows.length ? 'Результаты поиска' : 'Ничего не найдено. Попробуй другое название.' : previous.length ? 'Недавние переходы' : 'Быстрые переходы'}
    </p>
    <ul className="command-results" id={listId} role="listbox" aria-label="Переходы по игре">
      {rows.map((entry, index) => <li key={keyOf(entry)} role="presentation">
        <button type="button" className="command-result" role="option" tabIndex={-1}
          id={`${listId}-${index}`} aria-selected={active === index} onClick={() => select(entry)}>
          <span className="command-result-icon"><Icon name={entry.icon} size={19} /></span>
          <span><b>{entry.title}</b><small>{entry.kind}</small></span><Icon name="arrow" size={16} />
        </button>
      </li>)}
    </ul>
  </Modal>;
}

function score(title: string, query: string) {
  const titleKey = title.replace(/ /g, '');
  const queryKey = query.replace(/ /g, '');
  return titleKey === queryKey ? 3 : title.startsWith(query) || titleKey.startsWith(queryKey) ? 2 : title.includes(query) ? 1 : 0;
}
