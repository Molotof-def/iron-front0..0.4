import { useRef, useState } from 'react';
import { useGame } from '../state/GameProvider';
import type { TankCfg, TankView } from '../types';
import { TankArt } from './TankArt';
import { Btn, Modal } from './ui';

const backgrounds: { id: string; name: string; color: string; image?: string }[] = [
  { id: 'hangar', name: 'Ангар', color: '#202620' },
  { id: 'archive', name: 'Архив', color: '#31352a' },
  { id: 'night', name: 'Ночная смена', color: '#16252a' },
  { id: 'polar', name: 'Полярный полигон', color: '#21435a' },
  { id: 'copper', name: 'Медный цех', color: '#492f28' },
  { id: 'winter', name: 'Полярные огни', color: '#15263b', image: '/winter-front.webp' },
];

export function TankPhoto({ tank, state, onClose }: { tank: TankCfg; state: TankView; onClose: () => void }) {
  const { notify } = useGame();
  const scene = useRef<HTMLDivElement>(null);
  const [backdrop, setBackdrop] = useState(backgrounds[0]);
  const [flip, setFlip] = useState(false);
  const [closeup, setCloseup] = useState(false);
  const [profile, setProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const svg = scene.current?.querySelector('svg');
    if (!svg || busy) return;
    setBusy(true);
    const art = new XMLSerializer().serializeToString(svg);
    const artUrl = URL.createObjectURL(new Blob([art], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const image = new Image();
      image.src = artUrl;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1200; canvas.height = 800;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Нет холста');
      ctx.fillStyle = backdrop.color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (backdrop.image) {
        const landscape = new Image();
        landscape.src = backdrop.image;
        await landscape.decode();
        const scale = Math.max(canvas.width / landscape.width, canvas.height / landscape.height);
        ctx.drawImage(landscape, (canvas.width - landscape.width * scale) / 2, (canvas.height - landscape.height * scale) / 2,
          landscape.width * scale, landscape.height * scale);
        const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
        shade.addColorStop(0, '#10192369');
        shade.addColorStop(.55, '#10192314');
        shade.addColorStop(1, '#101923ec');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.strokeStyle = '#ffffff22';
        for (let x = 35; x < canvas.width; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
        for (let y = 35; y < canvas.height; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }
      }
      ctx.save();
      if (flip) { ctx.translate(1200, 0); ctx.scale(-1, 1); }
      const width = closeup ? 1152 : 960;
      ctx.drawImage(image, (1200 - width) / 2, closeup ? 48 : 110, width, width * .56);
      ctx.restore();
      ctx.fillStyle = '#f1b85c'; ctx.font = '700 22px system-ui'; ctx.fillText('IRON FRONT', 60, 67);
      ctx.fillStyle = '#f0eee3'; ctx.font = '800 56px system-ui'; ctx.fillText(tank.name, 60, 690);
      ctx.font = '500 29px system-ui';
      ctx.fillText(`${tank.rarity} · ${tank.collection || tank.country} · ${state.owned ? 'уровень ' + state.level : 'каталог'}`, 60, 738);
      const file = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!file) throw new Error('Не удалось создать файл');
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url; link.download = `iron-front-${tank.id}.png`;
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch { notify('err', 'Не удалось сохранить снимок. Попробуйте открыть игру в браузере.'); }
    finally { setBusy(false); URL.revokeObjectURL(artUrl); }
  };
  return <Modal open title="Фоторежим" onClose={onClose}>
    <div ref={scene} className="photo-scene" data-winter={Boolean(backdrop.image)} style={{ backgroundColor: backdrop.color,
      backgroundImage: backdrop.image ? `linear-gradient(0deg,#101923e8,transparent 58%), url(${backdrop.image})` : undefined }}>
      <div className="inspection-model" data-closeup={closeup}>
        <div className="inspection-side" data-flipped={flip}>
        <TankArt presentation={profile ? 'profile' : 'raised'} cls={tank.class} shape={tank.shape} size={600} camoId={state.cosmetic?.camo} emblemId={state.cosmetic?.emblem} />
        </div>
      </div>
      <b>{tank.name}</b>
    </div>
    <div className="operations-form">
      <label className="field">Фон<select value={backdrop.id} onChange={(e) => setBackdrop(backgrounds.find((bg) => bg.id === e.target.value) ?? backgrounds[0])}>
        {backgrounds.map((bg) => <option key={bg.id} value={bg.id}>{bg.name}</option>)}
      </select></label>
      <Btn variant="ghost" onClick={() => setFlip((value) => !value)}>Развернуть</Btn>
      <Btn variant="ghost" aria-pressed={closeup} onClick={() => setCloseup(!closeup)}>Крупнее</Btn>
      <Btn variant="ghost" aria-pressed={profile} onClick={() => setProfile(!profile)}>Профиль</Btn>
      <Btn variant="amber" disabled={busy} onClick={save}>Сохранить PNG</Btn>
    </div>
  </Modal>;
}
