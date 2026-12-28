import { signal, useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { many, say, short, usd, whole as money } from '../words.ts';
import { change, month, open } from './state.ts';
import { dayName, percent } from './words.ts';
import { each } from './Products.tsx';
import type { ProductView } from './worker.ts';

type What = 'drop' | 'price' | 'ads' | 'box';
const TABS: readonly { id: What; label: string }[] = [
  { id: 'price', label: 'Change the price' },
  { id: 'ads', label: 'Spend less on adverts' },
  { id: 'box', label: 'Use a smaller box' },
  { id: 'drop', label: 'Drop it' },
];
const what = signal<What>('price');
type Range = { best: number; low: number; high: number };
const range = (r: Range): string =>
  r.low < 0 && r.high > 0
    ? `Anything from ${money(r.low)} to +${money(r.high)}`
    : `Between ${money(r.low)} and ${money(r.high)}`;

/** Try something before doing it, write it down, and look back later. */
export function Decide({ p }: { p: ProductView }): JSX.Element {
  return (
    <div class="sheet decide">
      <h2>Before you decide</h2>
      <div class="pills soft" role="group" aria-label="What to try">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={what.value === t.id}
            onClick={() => (what.value = t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {what.value === 'price' ? (
        <Price p={p} />
      ) : what.value === 'ads' ? (
        <Ads p={p} />
      ) : what.value === 'box' ? (
        <Box p={p} />
      ) : (
        <Drop p={p} />
      )}
      <p class="small">
        These are calculations from your own figures. They aren’t tax, accounting or investment
        advice, and nobody knows what customers will do.
      </p>
      <Written p={p} />
    </div>
  );
}
/** The buttons under each try-out: what was decided goes into the diary with what was expected. */
function Note(q: {
  p: ProductView;
  what: e.Decision['what'];
  expected: Range;
  text: string;
}): JSX.Element {
  const done = useSignal(false);
  useEffect(() => {
    done.value = false;
  }, [q.text]);
  const write = () => {
    const o = open.value;
    if (!o) return;
    const d: e.Decision = {
      id: `${o.stored.decisions.length + 1}-${Date.now().toString(36)}`,
      sku: q.p.row.sku,
      name: q.p.row.name,
      day: o.over.today,
      what: q.what,
      note: q.text,
      expected: {
        best: Math.round(q.expected.best),
        low: Math.round(q.expected.low),
        high: Math.round(q.expected.high),
      },
      before: q.p.row.left?.best ?? 0,
    };
    done.value = true;
    void change({ decisions: [...o.stored.decisions, d] });
  };
  return done.value ? (
    <p class="since">
      Written down. After 30, 60 and 90 days you see here whether it came out that way.
    </p>
  ) : (
    <button type="button" class="btn quiet" onClick={write}>
      I’ll do this, write it down
    </button>
  );
}

/** The price somebody tries, and what the worker says about it. The ship lies by it too. */
export const tried = signal<{
  readonly sku: string;
  readonly price: number;
  readonly r: { repriced: e.Repriced; fee: number; share: number } | null;
} | null>(null);
const priceNow = (p: ProductView) => Math.round(p.row.price / 10_000) * 10_000;
/** What one sale would leave at the tried price. */
export const leftAt = (p: ProductView): number =>
  (each(p.row)?.best ?? 0) +
  (tried.value?.sku === p.row.sku ? (tried.value.r?.repriced.perSale ?? 0) : 0);

/** The slider on the water, right under the ship that answers to it. */
export function PriceOnWater({ p }: { p: ProductView }): JSX.Element | null {
  const now = priceNow(p);
  const mine = tried.value?.sku === p.row.sku ? tried.value : null;
  useEffect(() => {
    tried.value = null;
    return () => (tried.value = null);
  }, [p.row.sku, month.value]);
  if (!p.hasSize || !p.row.left) return null;
  const at = mine?.price ?? now;
  const left = leftAt(p);
  const move = (price: number) => {
    tried.value = { sku: p.row.sku, price, r: mine?.r ?? null };
    void open.value?.room.ask('reprice', [p.row.sku, month.value, price]).then((r) => {
      if (tried.value?.sku === p.row.sku && tried.value.price === price)
        tried.value = { sku: p.row.sku, price, r };
    });
  };
  return (
    <div class="sheet on-water">
      <label class="slide">
        <span>Try a price</span>
        <output class="num">{usd(at)}</output>
        <input
          type="range"
          min={Math.max(100, Math.floor((now * 0.6) / 10_000))}
          max={Math.ceil((now * 1.6) / 10_000)}
          value={Math.round(at / 10_000)}
          aria-valuetext={`${usd(at)}, ${left >= 0 ? `${say(left)} left` : `${say(left)} lost`}`}
          onInput={(ev) => {
            what.value = 'price';
            move(Number(ev.currentTarget.value) * 10_000);
          }}
        />
      </label>
      <p aria-live="polite">
        {left >= 0 ? 'keeps' : 'loses'}
        <b class="num">{say(left)}</b>a sale
      </p>
    </div>
  );
}
function Price({ p }: { p: ProductView }): JSX.Element {
  const now = priceNow(p);
  const mine = tried.value?.sku === p.row.sku ? tried.value : null;
  if (!p.hasSize)
    return (
      <p>
        The size of this product isn’t known. Add a Fee Preview file, because the delivery fee
        changes with the price.
      </p>
    );
  const r = mine?.r;
  if (!mine || !r || mine.price === now)
    return (
      <p>
        Move the price under the ship. The commission and Amazon’s delivery fee move with it, and
        here you see what it does to a month.
      </p>
    );
  const { repriced } = r;
  return (
    <div class="stack">
      <p class="lead">
        <b class="num">{money(Math.abs(repriced.same))}</b> {repriced.same < 0 ? 'less' : 'more'} a
        month at {usd(mine.price)}, if as many are sold as now
      </p>
      <p>
        {repriced.canLose === null
          ? repriced.perSale < 0
            ? 'You would have to sell more to make up for it.'
            : ''
          : repriced.canLose > 0.995
            ? 'Each sale loses money now, so even a few sales at this price are better than all of them today.'
            : `It still pays off if you lose up to ${percent(repriced.canLose)} of the sales.`}{' '}
        If customers react the way they usually do: {range(repriced.reacting).toLowerCase()} a
        month.
      </p>
      <Note
        p={p}
        what="price"
        expected={repriced.reacting}
        text={`Price from ${usd(now)} to ${usd(mine.price)}`}
      />
    </div>
  );
}
function Ads({ p }: { p: ProductView }): JSX.Element {
  const cut = useSignal(50);
  const got = useSignal<e.LessAds | null>(null);
  useEffect(() => {
    void open.value?.room
      .ask('ads', [p.row.sku, month.value, cut.value / 100])
      .then((r) => (got.value = r));
  }, [cut.value, p]);
  const r = got.value;
  if (r && r.saved <= 0) return <p>No adverts are counted for this product.</p>;
  return (
    <div class="trying two">
      <label class="slide">
        <span>Spend this much less</span>
        <output class="num">{cut.value}%</output>
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          value={cut.value}
          onInput={(ev) => (cut.value = Number(ev.currentTarget.value))}
        />
      </label>
      {r ? (
        <div class="stack">
          <p class="lead">
            <b class="num">{money(r.saved)}</b> less spent in a month
          </p>
          <p>
            {r.canLose === null
              ? 'Each sale already loses money before adverts, so fewer sales wouldn’t hurt.'
              : `It pays off as long as no more than ${percent(r.canLose)} of the sales go away with them, about ${many(Math.round(r.canLose * p.row.units), 'sale')} a month.`}
          </p>
          <Note
            p={p}
            what="ads"
            expected={{ best: r.saved / 2, low: 0, high: r.saved }}
            text={`Adverts down by ${cut.value}%`}
          />
        </div>
      ) : null}
    </div>
  );
}
function Box({ p }: { p: ProductView }): JSX.Element {
  const s = p.size;
  const form = useSignal({ a: '', b: '', c: '', oz: '' });
  const got = useSignal<{ perSale: number; perMonth: number } | null>(null);
  useEffect(() => {
    if (s)
      form.value = {
        a: short(s.sides[0]),
        b: short(s.sides[1]),
        c: short(s.sides[2]),
        oz: short(s.ounces),
      };
  }, [p.row.sku]);
  useEffect(() => {
    const f = form.value;
    const n = [f.a, f.b, f.c, f.oz].map((x) => Number(x.replace(',', '.')));
    if (!s || n.some((x) => !(x > 0))) {
      got.value = null;
      return;
    }
    const [a, b, c] = n.slice(0, 3).sort((x, y) => y - x) as [number, number, number];
    void open.value?.room
      .ask('box', [p.row.sku, month.value, { ...s, sides: [a, b, c], ounces: n[3] as number }])
      .then((r) => (got.value = r));
  }, [form.value, p]);
  if (!s) return <p>The size of this product isn’t known. Add a Fee Preview file.</p>;
  const field = (k: 'a' | 'b' | 'c' | 'oz', label: string, unit: string) => (
    <label class="field">
      <span>{label}</span>
      <span class="box-in">
        <input
          inputMode="decimal"
          value={form.value[k]}
          onInput={(ev) => (form.value = { ...form.value, [k]: ev.currentTarget.value })}
        />
        <i>{unit}</i>
      </span>
    </label>
  );
  const r = got.value;
  return (
    <div class="trying two">
      <div class="fields">
        {field('a', 'Long', 'in')}
        {field('b', 'Wide', 'in')}
        {field('c', 'Thin', 'in')}
        {field('oz', 'Weight', 'oz')}
      </div>
      <div class="stack">
        {r && Math.round(r.perMonth / 10_000) !== 0 ? (
          <>
            <p class="lead">
              <b class="num">{money(Math.abs(r.perMonth))}</b> {r.perMonth >= 0 ? 'less' : 'more'}{' '}
              to pay in a month
            </p>
            <p>
              {usd(Math.abs(r.perSale))} {r.perSale >= 0 ? 'less' : 'more'} for each delivery, and{' '}
              {r.perMonth >= 0 ? 'less' : 'more'} room on the shelf.
            </p>
            <Note
              p={p}
              what="box"
              expected={{ best: r.perMonth, low: r.perMonth * 0.8, high: r.perMonth * 1.2 }}
              text={`Box of ${form.value.a} by ${form.value.b} by ${form.value.c} in, ${form.value.oz} oz`}
            />
          </>
        ) : (
          <p>This is the box as Amazon measured it. Change a side or the weight.</p>
        )}
      </div>
    </div>
  );
}
function Drop({ p }: { p: ProductView }): JSX.Element {
  const d = p.dropping;
  if (!d) return <p>Without a cost nobody can say.</p>;
  const stays = d.stays.reduce((a, s) => a + s.micros, 0);
  return (
    <div class="stack">
      <p class="lead">
        <b class="num">{money(Math.abs(d.change.best))}</b> a month{' '}
        {d.change.best >= 0 ? 'more for the shop without it' : 'less for the shop without it'}
      </p>
      <p>
        {range(d.change)}. Counted in 100 fair ways, the shop has more without it in{' '}
        {Math.round(d.betterWithout * 100)}.
      </p>
      {stays > 0 ? (
        <p>
          {d.stays.map((s) => s.share.bill.name).join(' and ')} would still have to be paid. Its
          part of {money(stays)} would land on the other products, and that is already counted here.
        </p>
      ) : null}
      <Note p={p} what="drop" expected={d.change} text="Stop selling it" />
    </div>
  );
}

/** The diary of this product, and what became of each decision. */
function Written({ p }: { p: ProductView }): JSX.Element | null {
  const all = open.value?.stored.decisions.filter((d) => d.sku === p.row.sku) ?? [];
  const looks = useSignal<readonly { decision: e.Decision; looks: readonly e.LookBack[] }[]>([]);
  useEffect(() => {
    if (all.length > 0) void open.value?.room.ask('lookBacks', []).then((l) => (looks.value = l));
  }, [all.length, p]);
  if (all.length === 0) return null;
  return (
    <div class="written">
      <h2>What you decided</h2>
      <ul>
        {all.map((d) => {
          const l = looks.value.find((x) => x.decision.id === d.id)?.looks ?? [];
          return (
            <li key={d.id}>
              <b>
                {dayName(d.day)}: {d.note}
              </b>
              <span>Expected {range(d.expected).toLowerCase()} a month.</span>
              <span class="backs">
                {l.map((x) => (
                  <i key={x.after} class={x.inside === null ? '' : x.inside ? 'in' : 'out'}>
                    {x.happened === null
                      ? `${x.after} days: look back on ${dayName(x.due)}`
                      : `${x.after} days: ${money(x.happened)}, ${x.inside ? 'as expected' : 'not as expected'}`}
                  </i>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
