import { useState } from 'react';

const LANG = 'zh';
const SAY = {
  zh: { people: '几个人吃', of: (n) => `${n} 人`, things: ['牛腩', '番茄', '洋葱', '胡萝卜', '热水', '盐'], units: ['克', '个', '个', '根', '毫升', '克'] },
  en: { people: 'How many people', of: (n) => `${n}`, things: ['Beef brisket', 'Tomatoes', 'Onions', 'Carrots', 'Hot water', 'Salt'], units: ['g', '', '', '', 'ml', 'g'] },
}[LANG];
/** For one person, and what it is rounded to. */
const EACH = [[200, 50], [1.5, 0.5], [0.25, 0.5], [0.5, 0.5], [350, 50], [2, 1]];
const amount = ([each, step], people) => Math.max(step, Math.round((each * people) / step) * step).toLocaleString(LANG);

export default function Portions() {
  const [people, setPeople] = useState(4);
  return (
    <div className="text-foreground">
      <label className="mb-4 flex items-center gap-4 text-sm">
        <span className="text-muted-foreground">{SAY.people}</span>
        <input type="range" min={2} max={10} value={people} onChange={({ target }) => setPeople(Number(target.value))} className="min-w-0 flex-1" />
        <b className="w-12 text-right text-lg font-medium tabular-nums">{SAY.of(people)}</b>
      </label>
      <dl className="m-0 grid grid-cols-2 gap-x-8 sm:grid-cols-3">
        {SAY.things.map((name, at) => (
          <div key={name} className="flex items-baseline justify-between gap-2 border-b border-border py-2 text-sm">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="m-0 font-medium tabular-nums">{amount(EACH[at], people)} {SAY.units[at]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
