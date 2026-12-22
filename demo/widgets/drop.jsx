import { useEffect, useRef, useState } from 'react';

const LANG = 'zh';
const SAY = {
  zh: { size: '雨滴直径', speed: '落地速度', from: '从两千米高的云里下来', min: '分', sec: '秒', tall: '十米', kinds: ['毛毛雨', '小雨点', '普通的雨', '大雨点', '再大就要碎了'] },
  en: { size: 'Width of the drop', speed: 'Speed at the ground', from: 'From a cloud two kilometres up', min: 'min', sec: 's', tall: '10 metres', kinds: ['Drizzle', 'Light rain', 'Ordinary rain', 'Heavy drops', 'Any larger and it breaks'] },
}[LANG];

// Gunn and Kinzer, 1949: millimetres across, metres a second.
const MEASURED = [[0.1, 0.27], [0.5, 2.06], [1, 4.03], [2, 6.49], [3, 8.06], [4, 8.83], [5, 9.09]];
const speedOf = (size) => {
  const at = Math.max(1, MEASURED.findIndex(([known]) => known >= size));
  const [[a, slow], [b, fast]] = [MEASURED[at - 1], MEASURED[at]];
  return slow + ((size - a) / (b - a)) * (fast - slow);
};
/** How flat the air presses it. */
const flatness = (size) => (size <= 1 ? 1 : 1 - 0.075 * (size - 1));
const kindOf = (size) => SAY.kinds[size < 0.5 ? 0 : size < 1.5 ? 1 : size < 3 ? 2 : size < 4.5 ? 3 : 4];

export default function Drop() {
  const [size, setSize] = useState(2);
  const falling = useRef(null);
  const speed = speedOf(size);
  const seconds = Math.round(2000 / speed);

  // Ten metres, at the speed it really has.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let last = performance.now();
    let metres = 0;
    let frame = requestAnimationFrame(function fall(now) {
      metres = (metres + ((now - last) / 1000) * speed) % 11;
      last = now;
      falling.current?.setAttribute('transform', `translate(0 ${metres * 20 - 10})`);
      frame = requestAnimationFrame(fall);
    });
    return () => cancelAnimationFrame(frame);
  }, [speed]);

  const wide = 3 + size * 11;
  const tall = wide * flatness(size);
  // Round on top, and flat below once it is large.
  const shape = `M ${-wide} 0 A ${wide} ${tall} 0 0 1 ${wide} 0 A ${wide} ${tall * flatness(size)} 0 0 1 ${-wide} 0 Z`;

  return (
    <div className="text-foreground">
      <svg viewBox="0 0 400 200" className="block w-full" role="img" aria-label={`${size.toFixed(1)} mm, ${speed.toFixed(1)} m/s`}>
        <path d={shape} transform="translate(130 100)" className="fill-sky-500/25 stroke-sky-600 dark:stroke-sky-400" strokeWidth="1.5" />
        <text x="130" y="188" textAnchor="middle" className="fill-current text-[13px]">{kindOf(size)}</text>
        <g className="stroke-current opacity-25">
          <line x1="300" x2="300" y1="0" y2="200" />
          {Array.from({ length: 11 }, (_, metre) => <line key={metre} x1="300" x2={metre % 5 ? 305 : 310} y1={metre * 20} y2={metre * 20} />)}
        </g>
        <text x="318" y="104" className="fill-current text-[12px] opacity-60">{SAY.tall}</text>
        <g ref={falling} transform="translate(0 100)"><circle cx="285" r={1.5 + size * 0.9} className="fill-sky-600 dark:fill-sky-400" /></g>
      </svg>
      <label className="mt-4 flex items-center gap-4 text-sm">
        <span className="shrink-0">{SAY.size}</span>
        <input type="range" min="0.2" max="5" step="0.1" value={size} onChange={(event) => setSize(Number(event.target.value))} className="min-w-0 flex-1 accent-sky-600" />
        <output className="w-14 shrink-0 text-right tabular-nums">{size.toFixed(1)} mm</output>
      </label>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <div><dt className="text-muted-foreground">{SAY.speed}</dt><dd className="mt-1 text-xl tabular-nums">{speed.toFixed(1)} m/s</dd></div>
        <div><dt className="text-muted-foreground">{SAY.from}</dt><dd className="mt-1 text-xl tabular-nums">{Math.floor(seconds / 60)} {SAY.min} {seconds % 60} {SAY.sec}</dd></div>
      </dl>
    </div>
  );
}
