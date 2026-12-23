import { useState } from 'react';
import { Bar, BarChart, LabelList, ResponsiveContainer, XAxis, YAxis } from 'recharts';

const LANG = 'zh';
const SAY = {
  zh: { before: '改动前', after: '改动后', steps: ['取代码', '装依赖', '构建', '测试', '上传'], time: (s) => (s >= 60 ? `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : ''}` : `${s} 秒`) },
  en: { before: 'Before', after: 'After', steps: ['Check out', 'Install', 'Build', 'Test', 'Upload'], time: (s) => (s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`) },
}[LANG];
const TIMES = { before: [10, 270, 40, 150, 70], after: [10, 20, 20, 40, 0] };

export default function Builds() {
  const [shown, setShown] = useState('before');
  const steps = SAY.steps.map((name, at) => ({ name, seconds: TIMES[shown][at] }));
  const all = TIMES[shown].reduce((sum, one) => sum + one, 0);
  const tick = { fill: 'var(--color-text-secondary)', fontSize: 13 };
  return (
    <div className="text-foreground">
      <div className="mb-3 flex items-center gap-1">
        {['before', 'after'].map((one) => <button key={one} type="button" aria-pressed={shown === one} onClick={() => setShown(one)} className={`min-h-9 rounded-full px-4 text-sm ${shown === one ? 'bg-muted' : 'text-muted-foreground'}`}>{SAY[one]}</button>)}
        <b className="ml-auto text-lg font-medium tabular-nums" aria-live="polite">{SAY.time(all)}</b>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={steps} layout="vertical" margin={{ top: 0, right: 84, bottom: 0, left: 0 }} barCategoryGap="28%">
          <XAxis type="number" domain={[0, 270]} hide />
          <YAxis type="category" dataKey="name" width={72} tick={tick} tickLine={false} axisLine={false} />
          <Bar dataKey="seconds" fill="#378add" radius={[0, 3, 3, 0]} animationDuration={400}><LabelList dataKey="seconds" position="right" formatter={SAY.time} fill="var(--color-text-secondary)" fontSize={13} /></Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
