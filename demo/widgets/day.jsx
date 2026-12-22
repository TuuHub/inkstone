import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const LANG = 'zh';
const SAY = {
  zh: { hourly: '每小时', sum: '累计', at: (hour) => `${hour} 点`, rained: '毫米' },
  en: { hourly: 'Each hour', sum: 'So far', at: (hour) => `${String(hour).padStart(2, '0')}:00`, rained: 'mm' },
}[LANG];
// Nobody measured this day. It is made up.
const RAIN = [0, 0, 0, 0.2, 0.6, 1.4, 3.8, 6.1, 9.4, 12.2, 8.7, 5.5, 2.1, 0.4, 0, 0, 0.3, 1.8, 4.6, 3.2, 1.1, 0.5, 0.1, 0];
let total = 0;
const DAY = RAIN.map((hourly, hour) => ({ hour, hourly, sum: Number((total += hourly).toFixed(1)) }));

function Said({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground"><span className="text-muted-foreground">{SAY.at(label)}</span> <b className="font-medium tabular-nums">{payload[0].value} {SAY.rained}</b></div>;
}

export default function Day() {
  const [shown, setShown] = useState('hourly');
  const tick = { fill: 'var(--color-text-secondary)', fontSize: 12 };
  return (
    <div className="text-foreground">
      <div className="mb-3 flex gap-1">
        {['hourly', 'sum'].map((one) => <button key={one} type="button" aria-pressed={shown === one} onClick={() => setShown(one)} className={`min-h-9 rounded-full px-4 text-sm ${shown === one ? 'bg-muted' : 'text-muted-foreground'}`}>{SAY[one]}</button>)}
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={DAY} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--color-border-tertiary)" />
          <XAxis dataKey="hour" interval={5} tick={tick} tickLine={false} axisLine={{ stroke: 'var(--color-border-secondary)' }} tickFormatter={SAY.at} />
          <YAxis width={34} tick={tick} tickLine={false} axisLine={false} />
          <Tooltip content={<Said />} cursor={{ fill: 'var(--color-background-secondary)' }} isAnimationActive={false} />
          <Bar dataKey={shown} fill="#378add" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
