import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { showTogether } from '@pennytold/engine/money';
import type { Micros } from '@pennytold/fees';
import { Water, type Afloat } from '../harbour/Water.tsx';
import type { Load } from '../harbour/ship.ts';
import { phone } from '../harbour/look.ts';
import { cents, say, usd } from '../words.ts';
import { CATEGORIES } from './categories.ts';
import { DropBox } from './DropBox.tsx';
import { hand, handItem, isPast, showHand, type Hand } from './hand.ts';
import { boxSentence } from './words.ts';

export type Moment = 'before' | 'today' | 'after';
const moment = signal<Moment>('before');
let touched = false;

/** The parts of a sale as freight, in whole cents that add up. */
export function freight(s: e.Sale): { loads: Load[]; left: number } {
  const parts = [
    ['maker', 'measured', s.maker ?? 0],
    ['commission', 'measured', s.commission],
    ['delivery', 'measured', s.delivery.total],
    ['adverts', 'measured', s.adverts],
    ['shelf', s.shelfSurety === 'assumed' ? 'assumed' : 'shared', s.shelf],
    ['returns', 'assumed', s.returns],
  ] as const;
  const shown = showTogether([...parts.map((p) => p[2]), s.left ?? 0]);
  const loads = parts
    .map(([id, kind], i) => ({ id, kind, cents: Math.max(0, shown.parts[i] ?? 0) }))
    .filter((l) => l.cents > 0);
  return { loads, left: cents(s.price) - loads.reduce((a, l) => a + l.cents, 0) };
}

const LABEL: Record<Moment, string> = {
  before: 'Last spring',
  today: 'Today',
  after: 'From 15 January',
};

export function Moments(p: { now: Moment; onPick: (m: Moment) => void }): JSX.Element {
  const list: Moment[] = isPast ? ['before', 'after'] : ['before', 'today', 'after'];
  return (
    <div class="pills moments" role="group" aria-label="Fees of which day">
      {list.map((m) => (
        <button key={m} type="button" aria-pressed={p.now === m} onClick={() => p.onPick(m)}>
          {isPast && m === 'after' ? 'Since 15 January' : LABEL[m]}
        </button>
      ))}
    </div>
  );
}

const FIELDS: readonly { key: keyof Hand; label: string; unit: string; before?: boolean }[] = [
  { key: 'price', label: 'You sell it for', unit: '$', before: true },
  { key: 'cost', label: 'It costs you', unit: '$', before: true },
  { key: 'long', label: 'Longest side', unit: 'in' },
  { key: 'wide', label: 'Middle side', unit: 'in' },
  { key: 'thin', label: 'Thinnest side', unit: 'in' },
  { key: 'ounces', label: 'Packed weight', unit: 'oz' },
];

export function Start(): JSX.Element {
  const checked = showHand.value;
  const m = moment.value;
  useEffect(() => {
    // The page shows by itself what the date does, once, unless somebody was quicker.
    const t = setTimeout(() => {
      if (!touched) moment.value = 'after';
    }, 1900);
    return () => clearTimeout(t);
  }, []);
  const pick = (x: Moment) => {
    touched = true;
    moment.value = x;
  };
  const sale = checked?.[m] ?? null;
  const ships = useMemo<Afloat[]>(() => {
    if (!sale || sale.left === null) return [];
    const f = freight(sale);
    return [
      { id: 'yours', price: cents(sale.price), loads: f.loads, share: sale.left / sale.price },
    ];
  }, [sale]);
  const left = sale?.left ?? null;
  return (
    <section class="start">
      <Water
        ships={ships}
        water={phone.value ? 0.7 : 0.44}
        from={phone.value ? 0.14 : 0.5}
        to={0.97}
        quay
        scale={1.18}
        label={
          left === null
            ? 'A calm bay'
            : `A ship that carries the costs of one sale. ${left >= 0 ? `${say(left)} are left.` : `${say(left)} are missing.`}`
        }
      />
      <div class="start-say">
        <h1>
          {isPast
            ? 'What did the January fees do to your products?'
            : 'Which of your products lose money from 15 January?'}
        </h1>
        <p>
          {isPast
            ? 'Amazon’s US fees changed on 15 January. Drop in the files you already have and see what is left of each sale, before and after.'
            : 'Amazon’s US fees change that day. Drop in the files you already have and see what is left of each sale, before and after.'}
        </p>
        <Moments now={m} onPick={pick} />
      </div>
      <div class="start-left" aria-live="polite">
        {sale && left !== null ? (
          <p>
            {left >= 0 ? 'You keep ' : 'You lose '}
            <b class="num">{say(left)}</b> {left >= 0 ? 'of every sale' : 'on every sale'}
          </p>
        ) : (
          <p>Fill in the fields to see it float.</p>
        )}
      </div>
      <DropBox />
      <form class="sheet one" onSubmit={(ev) => ev.preventDefault()} aria-label="Try one product">
        <h2>Or try one product</h2>
        <div class="fields">
          {FIELDS.map((f) => (
            <label key={f.key} class="field">
              <span>{f.label}</span>
              <span class="box-in">
                {f.before ? <i>{f.unit}</i> : null}
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  value={hand.value[f.key]}
                  onInput={(ev) => {
                    hand.value = { ...hand.value, [f.key]: ev.currentTarget.value };
                    handItem();
                  }}
                />
                {f.before ? null : <i>{f.unit}</i>}
              </span>
            </label>
          ))}
          <label class="field wide">
            <span>Amazon’s fee category</span>
            <select
              value={hand.value.category}
              onChange={(ev) => {
                hand.value = { ...hand.value, category: ev.currentTarget.value };
                handItem();
              }}
            >
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <Advice c={checked} />
      </form>
    </section>
  );
}

function Advice(p: { c: e.Checked | null }): JSX.Element | null {
  const c = p.c;
  if (!c?.after || !c.before)
    return <p class="advice">A price, a cost, three sides and a weight are enough.</p>;
  const box = c.boxes[0];
  const change: Micros = c.change ?? 0;
  return (
    <p class="advice">
      {change < 0
        ? `The new fees take ${say(change)} more of each sale than last spring. `
        : change > 0
          ? `The new fees leave you ${say(change)} more than last spring. `
          : 'For this one nothing changes compared with last spring. '}
      {box
        ? boxSentence(box)
        : c.restore !== null
          ? `At ${usd(c.restore)} you would keep what you kept.`
          : ''}
    </p>
  );
}
