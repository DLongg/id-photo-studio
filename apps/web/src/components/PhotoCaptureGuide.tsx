import { useEffect, useId, useRef, useState } from 'react';
import { Check, Image, Maximize2, Pause, Play, RotateCcw, ScanLine, X } from 'lucide-react';
import { BACKGROUND_COLOR_LABELS, type BackgroundColor } from '@id-photo/shared';

type Props = { backgroundColor: BackgroundColor };
const backgrounds = { WHITE: '#fff', BLUE: '#c5e5fa', ORIGINAL: '#eee9df' };
const presets = [
  { name: 'Đạt chuẩn', reason: 'Chụp từ ngang bụng trở lên, khoảng trống trên đầu và hai bên vai thoáng, ánh sáng đều.', scale: 1, offset: 0, angle: 0 },
  { name: 'Quá sát', reason: 'Chụp quá gần khiến đầu sát mép trên và mất phần vai.', scale: 1.85, offset: -5, angle: 0 },
  { name: 'Quá xa / Ngang', reason: 'Đứng quá xa hoặc xoay ngang điện thoại làm khuôn mặt quá nhỏ, dễ bị mờ.', scale: 0.58, offset: 3, angle: 0 },
  { name: 'Nghiêng / Ngược sáng', reason: 'Đầu nghiêng hoặc ánh sáng sau lưng làm mặt bị tối và đổ bóng.', scale: 1, offset: 0, angle: -13 },
];
const steps = [
  { title: 'Chọn vị trí và ánh sáng', text: 'Không tựa lưng vào tường, quay mặt về nguồn sáng để mặt sáng rõ, không bị ngược sáng.' },
  { title: 'Đặt máy ngang tầm mắt', text: 'Giữ điện thoại thẳng đứng, nâng ống kính đến ngang mắt.' },
  { title: 'Giữ đầu thẳng và vai cân đối', text: 'Nhìn thẳng ống kính, giữ đầu thẳng, hai vai cân đối và biểu cảm tự nhiên.' },
  { title: 'Chụp rộng từ ngang bụng lên', text: 'Chụp từ ngang bụng trở lên, chừa thoáng phía trên đầu và hai bên vai rồi bấm chụp.' },
];
const tabs = [{ label: 'Căn khung', icon: ScanLine }, { label: 'Video 4 bước', icon: Play }, { label: 'Ví dụ ảnh', icon: Image }];
const button = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D7A6F]';
const selected = 'border-[#0D7A6F] bg-[#EBF7F4] text-[#0B665C]';
const idle = 'border-[#E5E7EB] bg-white text-slate-700 hover:border-[#0D7A6F]';

function Portrait({ dark = false }: { dark?: boolean }) {
  const skin = dark ? '#866656' : '#e9ad87';
  return <>
    <path d="M-72 213V177Q-70 161-43 151L-22 143H22L43 151Q70 161 72 177V213Z" fill="#1d5753" />
    <path d="M-20 126H20L23 148Q0 174-23 148Z" fill={skin} />
    <path d="M-43 80V61Q-43 27 0 26Q43 27 43 61V83Z" fill="#253034" />
    <ellipse cx="-35" cy="95" rx="8" ry="12" fill={skin} /><ellipse cx="35" cy="95" rx="8" ry="12" fill={skin} />
    <path d="M-34 70Q-32 48-13 52Q1 58 16 48Q34 52 34 72V98Q34 122 13 136Q0 145-13 136Q-34 122-34 98Z" fill={skin} />
    <path d="M-24 79Q-17 76-10 79M10 79Q17 76 24 79M-3 89L-5 105H2M-9 117Q0 121 9 117" fill="none" stroke="#70453d" strokeWidth="2" strokeLinecap="round" />
    <circle cx="-16" cy="88" r="3" fill="#273237" /><circle cx="16" cy="88" r="3" fill="#273237" />
    <path d="M-22 146L0 161L22 146" stroke="#c8ebe0" fill="none" strokeWidth="2" />
  </>;
}

function FramingModel({ backgroundColor, presetIndex, flash = 0 }: Pick<Props, 'backgroundColor'> & { presetIndex: number; flash?: number }) {
  const id = useId();
  const preset = presets[presetIndex];
  const far = presetIndex === 2;
  const outerWidth = far ? 258 : 186;
  const outerHeight = far ? 153 : 226;
  const outerX = (360 - outerWidth) / 2;
  const outerY = (246 - outerHeight) / 2;
  const animate = 'motion-safe:transition-all motion-safe:duration-300';
  return <svg viewBox="0 0 360 246" role="img" aria-label={`${preset.name}: ${preset.reason}`} className="mx-auto max-h-64 w-full">
    <defs><clipPath id={id}><rect x={outerX} y={outerY} width={outerWidth} height={outerHeight} rx="10" className={animate} /></clipPath></defs>
    <rect x={outerX} y={outerY} width={outerWidth} height={outerHeight} rx="10" fill={backgrounds[backgroundColor]} className={animate} />
    <g clipPath={`url(#${id})`}>
      {presetIndex === 3 && <circle cx={outerX + outerWidth - 29} cy={outerY + 36} r="26" fill="#ffd986" />}
      <g transform="translate(180 36) scale(.9)">
        <g style={{ transform: `translateY(${preset.offset}px) rotate(${preset.angle}deg) scale(${preset.scale})`, transformOrigin: '0px 140px' }} className={animate}>
          <path d="M-72 209H72L67 230H-67Z" fill="#1d5753" />
          <Portrait dark={presetIndex === 3} />
        </g>
      </g>
      <rect x={outerX} y={outerY} width={outerWidth} height={outerHeight} fill="white" opacity={flash} />
    </g>
    <rect x={outerX} y={outerY} width={outerWidth} height={outerHeight} rx="10" fill="none" stroke={presetIndex ? '#9a501a' : '#314e4a'} strokeWidth="2.5" className={animate} />
  </svg>;
}

function Phone({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}><rect width="28" height="51" rx="6" fill="#295354" /><rect x="4" y="7" width="20" height="34" rx="2" fill="#d6ede7" /><circle cx="14" cy="4" r="1.5" fill="#d6ede7" /></g>;
}

function Scene({ step, progress, backgroundColor }: Pick<Props, 'backgroundColor'> & { step: number; progress: number }) {
  const p = Math.min(1, progress * 1.45);
  const id = useId();
  if (step === 3) {
    const shutter = Math.max(0, 1 - Math.abs(progress - .74) * 18) * .42;
    return <div className="rounded-xl bg-[#EBF7F4] p-2">
      <FramingModel backgroundColor={backgroundColor} presetIndex={0} flash={shutter} />
    </div>;
  }
  return <svg viewBox="0 0 440 235" role="img" aria-label={steps[step].title} className="mx-auto max-h-60 w-full rounded-xl bg-[#edf5f1]">
    <defs><clipPath id={id}><rect x="50" y="12" width="340" height="210" rx="12" /></clipPath></defs>
    {step < 2 ? <>
      <path d="M30 186H410M385 48V186" stroke="#90ada6" strokeWidth="2" />
      <g transform="translate(254 18) scale(.76)"><Portrait /></g>
      {step === 0 ? <>
        <rect x="38" y="45" width="63" height="85" rx="5" fill="#d2ecf6" stroke="#0D7A6F" strokeWidth="3" />
        <path d="M69 45V130M38 85H101" stroke="#0D7A6F" strokeWidth="2" />
        <g transform={`translate(${p * 19} 0)`} stroke="#b56d0b" strokeWidth="3" fill="none" strokeDasharray="7 4"><path d="M110 68L206 79M110 87L206 88M110 107L206 96" /></g>
        <circle cx="353" cy="75" r="17" fill="#fed987" /><path d="M341 63l24 24m0-24l-24 24" stroke="#a12626" strokeWidth="4" strokeLinecap="round" />
      </> : <>
        <Phone x={104} y={136 - p * 60} />
        <path d="M133 84H235" stroke="#0D7A6F" strokeWidth="2" strokeDasharray="5 5" opacity={p} /><circle cx="235" cy="84" r="9" fill="none" stroke="#0D7A6F" strokeWidth="2" opacity={p} />
      </>}
    </> : <g clipPath={`url(#${id})`}>
      <rect x="50" y="12" width="340" height="210" fill={backgrounds[backgroundColor]} />
      <g transform={`translate(220 27) rotate(${-15 * (1 - p)} 0 85) scale(.86)`}><Portrait /></g>
      <path d="M220 39V190M142 156H298" stroke="#0D7A6F" strokeWidth="1.5" strokeDasharray="4 4" />
    </g>}
  </svg>;
}

function Explainer(props: Props) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  useEffect(() => {
    if (!playing || !visible) return;
    let frame: number;
    let previous: number | undefined;
    const tick = (now: number) => {
      if (document.hidden) return;
      const elapsed = previous === undefined ? 0 : (now - previous) / 1000;
      previous = now;
      if (elapsed) setTime((current) => ((current === 16 ? 0 : current) + elapsed) % 16);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, visible]);
  const step = Math.min(3, Math.floor(time / 4));
  return <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-3 sm:p-4">
    <Scene {...props} step={step} progress={(time - step * 4) / 4} />
    <div className="flex items-center gap-2">
      <button type="button" className={`${button} ${selected}`} aria-label={playing ? 'Tạm dừng video' : 'Phát video'} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
      <button type="button" className={`${button} ${idle}`} aria-label="Phát lại từ đầu" onClick={() => { setTime(0); setPlaying(true); }}><RotateCcw size={18} /></button>
      <input type="range" aria-label="Tiến trình video" aria-valuetext={`${Math.floor(time)} trên 16 giây`} min="0" max="16" step="0.1" value={time} onChange={(e) => { setPlaying(false); setTime(Number(e.target.value)); }} className="min-w-0 flex-1 accent-[#0D7A6F]" />
      <span aria-hidden="true" className="shrink-0 text-xs tabular-nums text-slate-600">0:{String(Math.floor(time)).padStart(2, '0')} / 0:16</span>
    </div>
    <div className="grid grid-cols-4 gap-2">{steps.map((item, i) => <button key={item.title} type="button" aria-label={`B${i + 1}: ${item.title}`} aria-pressed={step === i} className={`${button} ${step === i ? selected : idle}`} onClick={() => { setTime(i * 4); setPlaying(false); }}>B{i + 1}</button>)}</div>
    <div className="min-h-22"><h3 className="font-bold text-slate-900">{steps[step].title}</h3><p className="mt-1 text-sm leading-relaxed text-slate-700">{steps[step].text}</p></div>
  </div>;
}

function FramingExamplesIllustration({ backgroundColor }: Props) {
  const id = useId();
  return <svg viewBox="0 0 640 360" role="img" aria-label="Khung chụp đạt và ba ví dụ chưa đạt: quá sát, quá xa hoặc ngang, nghiêng và ngược sáng" className="block aspect-video w-full">
    <defs>
      <linearGradient id={`${id}-bg`} x2=".6" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#faf9f4" /><stop offset="1" stopColor="#eeeee7" />
      </linearGradient>
      <clipPath id={`${id}-ok`}><rect x="36" y="75" width="186" height="226" rx="10" /></clipPath>
    </defs>
    <rect width="640" height="360" fill={`url(#${id}-bg)`} />
    <path d="M248 58V308" stroke="#c4cfcc" strokeWidth="2" />
    <rect x="42" y="81" width="186" height="226" rx="10" fill="#a4b5ad" opacity=".26" />
    <rect x="36" y="75" width="186" height="226" rx="10" fill={backgrounds[backgroundColor]} />
    <g clipPath={`url(#${id}-ok)`}>
      <g transform="translate(129 101) scale(.9)"><path d="M-72 209H72L67 230H-67Z" fill="#1d5753" /><Portrait /></g>
    </g>
    <rect x="36" y="75" width="186" height="226" rx="10" fill="none" stroke="#314e4a" strokeWidth="2.5" />
    <circle cx="42" cy="73" r="20" fill="#0c936e" stroke="#faf9f4" strokeWidth="4" />
    <path d="M33 73l6 6 12-13" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="286" cy="73" r="20" fill="#c84444" stroke="#faf9f4" strokeWidth="4" />
    <path d="M279 66l14 14m0-14-14 14" stroke="white" strokeWidth="4" strokeLinecap="round" />
    {[{ x: 272, y: 123, w: 99, h: 146 }, { x: 385, y: 148, w: 106, h: 96 }, { x: 505, y: 123, w: 99, h: 146 }].map(({ x, y, w, h }, i) => (
      <g key={x}>
        <rect x={x + 3} y={y + 5} width={w} height={h} rx="11" fill="#a4b5ad" opacity=".26" />
        <rect x={x} y={y} width={w} height={h} rx="11" fill="#fffefa" stroke="#c8d2cf" strokeWidth="2" />
        <svg x={x + 6} y={y + 6} width={w - 12} height={h - 12} overflow="hidden" viewBox={`0 0 ${w - 12} ${h - 12}`}>
          <rect width={w - 12} height={h - 12} rx="5" fill={i === 2 ? '#e7dfcc' : '#dce8e4'} />
          {i === 2 && <><rect x="44" y="9" width="35" height="45" rx="2" fill="#fff1bf" stroke="#c5af78" /><path d="M61 9v45M44 30h35" stroke="#c5af78" /></>}
          <g transform={i === 0 ? 'translate(44 -27) scale(1.1)' : i === 1 ? 'translate(47 25) scale(.27)' : 'translate(43 18) rotate(-13 0 73) scale(.62)'}><Portrait dark={i === 2} /></g>
        </svg>
      </g>
    ))}
  </svg>;
}

function Examples(props: Props) {
  return <div className="grid gap-3 md:grid-cols-2">
    <figure className="studio-card overflow-hidden">
      <FramingExamplesIllustration {...props} />
      <figcaption className="space-y-2 p-3 text-sm leading-relaxed text-slate-700">
        <div className="flex flex-wrap gap-2"><span className="rounded-full bg-[#EBF7F4] px-2.5 py-1 font-bold text-[#0B665C]">✓ Đạt</span><span className="rounded-full bg-[#FFF7E6] px-2.5 py-1 font-bold text-[#92400E]">✕ Chưa đạt</span></div>
        <ul className="list-disc space-y-1 pl-5"><li>Chụp từ ngang bụng trở lên, khoảng trống trên đầu và hai bên vai thoáng.</li><li>Tránh chụp quá sát mép, đứng quá xa hoặc nghiêng đầu, ngược sáng.</li></ul>
      </figcaption>
    </figure>
    <figure className="studio-card overflow-hidden">
      <img src="/guide/lighting-setup.jpg?v=2" width={1344} height={756} alt="Bố trí điện thoại ngang mắt và nguồn sáng ở phía trước người chụp" loading="lazy" className="w-full bg-[#EBF7F4] object-contain" />
      <figcaption className="space-y-2 p-3 text-sm leading-relaxed text-slate-700">
        <span className="inline-block rounded-full bg-[#EBF7F4] px-2.5 py-1 font-bold text-[#0B665C]">Bố trí ánh sáng</span>
        <ul className="list-disc space-y-1 pl-5"><li>Không tựa lưng vào tường, quay mặt về nguồn sáng.</li><li>Đặt điện thoại dọc, ngang tầm mắt.</li></ul>
      </figcaption>
    </figure>
  </div>;
}

export function PhotoCaptureGuide(props: Props) {
  const { backgroundColor } = props;
  const [tab, setTab] = useState(0);
  const [preset, setPreset] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (expanded) dialog.current?.showModal();
  }, [expanded]);
  const content = <>
    <div role="tablist" aria-label="Nội dung hướng dẫn" className="flex gap-1.5 overflow-x-auto">
      {tabs.map(({ label, icon: Icon }, i) => <button type="button" key={label} id={`${id}-t${i}`} role="tab" aria-selected={tab === i} aria-controls={`${id}-p${i}`} tabIndex={tab === i ? 0 : -1} className={`${button} shrink-0 px-2 text-xs sm:px-3 sm:text-sm ${tab === i ? selected : idle}`} onClick={() => setTab(i)} onKeyDown={(e) => {
        const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (next === null) return;
        e.preventDefault(); setTab(next); document.getElementById(`${id}-t${next}`)?.focus();
      }}><Icon size={15} aria-hidden="true" />{label}</button>)}
    </div>
    <div role="tabpanel" id={`${id}-p${tab}`} aria-labelledby={`${id}-t${tab}`} tabIndex={0}>
      {tab === 0 ? <div className="grid gap-3 rounded-2xl border border-[#d6e8e2] bg-[#EBF7F4] p-3 sm:grid-cols-[1fr_1fr] sm:items-center sm:p-4">
        <FramingModel {...props} presetIndex={preset} />
        <div className="space-y-3">
          <div><h3 className="font-bold text-slate-900">Chụp rộng từ ngang bụng lên</h3><p className="mt-1 text-sm leading-relaxed text-slate-700">Chừa khoảng trống thoáng phía trên đầu và hai bên vai, giữ đầu và hai vai cân đối.</p></div>
          <p className="text-xs text-slate-600">Nền minh họa: {BACKGROUND_COLOR_LABELS[backgroundColor]}</p>
          <div className="grid grid-cols-2 gap-2" aria-label="So sánh cách căn khung">{presets.map((option, i) => <button type="button" key={option.name} onClick={() => setPreset(i)} aria-pressed={preset === i} className={`${button} min-h-11 px-2 text-xs ${preset === i ? i ? 'border-[#d68f39] bg-[#FFF7E6] text-[#92400E]' : selected : idle}`}>{i ? <X size={15} className="shrink-0" /> : <Check size={15} className="shrink-0" />}{option.name}</button>)}</div>
          <p aria-live="polite" className="min-h-10 rounded-xl bg-white/85 px-3 py-2 text-sm leading-relaxed text-slate-700">{presets[preset].reason}</p>
        </div>
      </div> : tab === 1 ? <Explainer {...props} /> : <Examples {...props} />}
    </div>
  </>;
  return <div className="space-y-3 border-t border-[#E5E7EB] bg-[#FAF9F6] p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-700">Thử căn khung trước khi chụp.</p><button ref={opener} type="button" className={`${button} ${idle}`} onClick={() => setExpanded(true)}><Maximize2 size={15} /> Xem toàn màn hình</button></div>
    {expanded ? <dialog ref={dialog} aria-labelledby={`${id}-title`} onClose={() => { setExpanded(false); requestAnimationFrame(() => opener.current?.focus()); }} className="fixed inset-0 m-auto max-h-dvh w-full max-w-4xl overflow-auto border border-[#E5E7EB] bg-[#FAF9F6] p-3 text-slate-900 backdrop:bg-black/55 sm:max-h-[92dvh] sm:rounded-2xl sm:p-5">
      <div className="space-y-3"><div className="flex items-center justify-between gap-2"><h2 id={`${id}-title`} className="text-lg font-bold">Hướng dẫn chụp ảnh</h2><button type="button" autoFocus className={`${button} ${idle}`} onClick={() => dialog.current?.close()}><X size={18} /> Đóng</button></div>{content}</div>
    </dialog> : content}
  </div>;
}
