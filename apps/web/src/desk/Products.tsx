import { computed, signal, useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { Mark } from '../harbour/Frame.tsx';
import { ShoreList, type Column } from '../harbour/ShoreList.tsx';
import type { Tide } from '../harbour/shore.ts';
import { cents, many, say, usd, whole as money } from '../words.ts';
import { go, month, open, pick, product, showMonth, sku, view } from './state.ts';
import {
  monthName,
  leanSentence,
  PART,
  percent,
  question,
  shortMonth,
  turnSentence,
  VERDICT,
  verdictWords,
} from './words.ts';
import type { MonthView, ProductRow } from './worker.ts';

type Sort = 'month' | 'left' | 'units' | 'unsure' | 'name';
const SORTS: readonly { by: Sort; label: string }[] = [
  { by: 'month', label: 'Costs you most' },
  { by: 'left', label: 'What you keep' },
  { by: 'units', label: 'Sells most' },
  { by: 'unsure', label: 'Least sure' },
  { by: 'name', label: 'Name' },
];
const ORDER: readonly e.Verdict[] = ['makes', 'depends', 'loses', 'cantTell'];
const sort = signal<{ by: Sort; up: boolean }>({ by: 'month', up: true });
const only = signal<e.Verdict | null>(null);
const search = signal('');

export const each = (r: ProductRow): { best: number; low: number; high: number } | null =>
  r.left && r.units > 0
    ? { best: r.left.best / r.units, low: r.left.low / r.units, high: r.left.high / r.units }
    : null;
const KEY: Record<Sort, (r: ProductRow) => number | string | null> = {
  month: (r) => r.left?.best ?? null,
  left: (r) => each(r)?.best ?? null,
  units: (r) => -r.units,
  unsure: (r) => (r.left ? -(r.left.high - r.left.low) : null),
  name: (r) => r.name.toLowerCase(),
};
const shown = computed<readonly ProductRow[]>(() => {
  const f = KEY[sort.value.by];
  const q = search.value.trim().toLowerCase();
  const turn = sort.value.up ? 1 : -1;
  return (view.value?.rows ?? [])
    .filter(
      (r) =>
        (only.value === null || r.verdict === only.value) &&
        (q === '' || `${r.name} ${r.sku}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => {
      const x = f(a);
      const y = f(b);
      if (x === null || y === null)
        return Number(x === null) - Number(y === null) || (a.sku < b.sku ? -1 : 1);
      return (x < y ? -1 : x > y ? 1 : 0) * turn || (a.sku < b.sku ? -1 : 1);
    });
});
const tideOf = (r: ProductRow): Tide | null => {
  const x = each(r);
  return x && [cents(x.low), cents(x.best), cents(x.high)];
};
const COLUMNS: readonly Column<ProductRow>[] = [
  {
    key: 'left',
    label: 'You keep',
    width: 88,
    right: true,
    cell: (r) => (r.left ? usd(each(r)?.best ?? 0) : ''),
  },
  { key: 'pile', label: 'Verdict', width: 168, grows: true, cell: verdictWords },
  {
    key: 'month',
    label: 'In the month',
    width: 100,
    right: true,
    from: 760,
    cell: (r) => (r.left ? money(r.left.best) : ''),
  },
  {
    key: 'units',
    label: 'Sold',
    width: 56,
    right: true,
    from: 860,
    cell: (r) => r.units.toLocaleString('en-US'),
  },
  { key: 'price', label: 'Price', width: 76, right: true, from: 940, cell: (r) => usd(r.price) },
];

export function Products(): JSX.Element {
  const v = view.value;
  const list = shown.value;
  useEffect(() => {
    if (!sku.value && list[0]) void pick(list[0].sku);
  }, [list, sku.value]);
  if (!v)
    return (
      <p class="empty-say">
        No sales in these files yet. Add a payout file under “Files and costs”.
      </p>
    );
  const count = (x: e.Verdict) => v.rows.filter((r) => r.verdict === x).length;
  return (
    <section class="result products">
      <MonthSay v={v} />
      <Convoy />
      <div class="tools">
        <div class="pills groups" role="group" aria-label="Show only">
          <button
            type="button"
            aria-pressed={only.value === null}
            onClick={() => (only.value = null)}
          >
            All <b class="num">{v.rows.length.toLocaleString('en-US')}</b>
          </button>
          {ORDER.filter((x) => count(x) > 0).map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={only.value === x}
              onClick={() => (only.value = x)}
            >
              {VERDICT[x].group} <b class="num">{count(x).toLocaleString('en-US')}</b>
            </button>
          ))}
        </div>
        <label class="find">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.500" cy="10.500" r="6" />
            <path d="M15 15l5 5" />
          </svg>
          <input
            type="search"
            placeholder="Name or SKU"
            aria-label="Find a product"
            value={search.value}
            onInput={(ev) => (search.value = ev.currentTarget.value)}
          />
        </label>
      </div>
      <div class="sorts" role="group" aria-label="Order">
        {SORTS.map((s) => {
          const on = sort.value.by === s.by;
          return (
            <button
              key={s.by}
              type="button"
              aria-pressed={on}
              class={on && !sort.value.up ? 'down' : ''}
              onClick={() => (sort.value = { by: s.by, up: on ? !sort.value.up : true })}
            >
              {s.label}
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 9.500l4-4 4 4" />
              </svg>
            </button>
          );
        })}
      </div>
      <ShoreList
        rows={list}
        id={(r) => r.sku}
        name={(r) => r.name}
        note={verdictWords}
        tide={tideOf}
        columns={COLUMNS}
        selected={sku.value}
        onSelect={(s) => void pick(s)}
        onOpen={(s) => go({ sku: s })}
        label="Products and what is left of one sale"
        order={`${sort.value.by}${sort.value.up}|${only.value}|${search.value}|${month.value}`}
        empty={
          <p>
            No product fits.{' '}
            <button
              type="button"
              class="link"
              onClick={() => {
                search.value = '';
                only.value = null;
              }}
            >
              Show all of them
            </button>
          </p>
        }
      />
      <aside class="sheet detail" aria-label="The selected product">
        <Glance />
      </aside>
    </section>
  );
}

/** The month in two sentences, and the answer to the question every client asks. */
function MonthSay({ v }: { v: MonthView }): JSX.Element {
  const why = useSignal(false);
  const t = v.total;
  const f = v.finished;
  const name = monthName(v.month);
  const last = v.versusLast;
  return (
    <div class="result-top month-say">
      <div class="result-say">
        <h1>
          {name} {f.held > 0 ? 'so far ' : ''}
          {t.best >= 0 ? 'left' : 'cost you'} {money(Math.abs(t.best))}
        </h1>
        <p>
          {t.low < 0 && t.high > 0
            ? `Anything from losing ${money(Math.abs(t.low))} to keeping ${money(t.high)}`
            : `Somewhere between ${money(t.low)} and ${money(t.high)}`}
          , out of {money(v.sales)} in sales.
          {t.without > 0
            ? ` ${many(t.without, 'product')} without a cost ${t.without === 1 ? 'isn’t' : 'aren’t'} in it.`
            : ''}{' '}
          {f.held > 0
            ? `About ${many(f.held, 'more sale')} ${f.held === 1 ? 'is' : 'are'} still held back by Amazon. They are in no payout yet, and not in this figure. `
            : ''}
          {f.share < 0.99 ? (
            <>
              The month is {percent(f.share)} finished
              {f.refundsToCome >= 0.5
                ? `. About ${many(Math.round(f.refundsToCome), 'return')} will still come, and ${money(f.toCome)} is already taken off for ${Math.round(f.refundsToCome) === 1 ? 'it' : 'them'}`
                : ''}
              {f.bills.length > 0
                ? `. ${f.bills.join(' and ')} ${f.bills.length === 1 ? 'hasn’t' : 'haven’t'} been billed yet, so that part is an estimate`
                : ''}
              .
            </>
          ) : (
            'The month is finished.'
          )}
        </p>
        {v.moved ? <Since m={v.moved} /> : null}
      </div>
      {last && last.by !== 0 && f.held === 0 ? (
        <button
          type="button"
          class="btn quiet"
          aria-expanded={why.value}
          onClick={() => (why.value = !why.value)}
        >
          Why {money(Math.abs(last.by) * 10_000)} {last.by < 0 ? 'less' : 'more'} than the month
          before?
        </button>
      ) : null}
      {why.value && last ? <Why v={v} last={last} /> : null}
    </div>
  );
}
function Since({ m }: { m: e.Moved }): JSX.Element {
  return (
    <p class="since">
      Since you last looked: {money(Math.abs(m.by) * 10_000)} {m.by < 0 ? 'less' : 'more'}.{' '}
      {m.pieces
        .slice(0, 2)
        .map(
          (p) =>
            `${PART[p.part][p.cents > 0 ? 'more' : 'less']} (${money(Math.abs(p.cents) * 10_000)})`,
        )
        .join(', ')}
      .{m.refundsArrived > 0 ? ` ${many(m.refundsArrived, 'refund')} arrived.` : ''}
      {m.costsAdded.length > 0 ? ` ${many(m.costsAdded.length, 'cost')} came in.` : ''}
    </p>
  );
}
function Why({ v, last }: { v: MonthView; last: e.Moved }): JSX.Element {
  const most = Math.max(...last.pieces.map((p) => Math.abs(p.cents)), 1);
  return (
    <div class="sheet why">
      <div>
        <h2>Where the difference comes from</h2>
        <ul class="diverge">
          {last.pieces.map((p) => (
            <li key={p.part}>
              <span>{PART[p.part][p.cents > 0 ? 'more' : 'less']}</span>
              <i aria-hidden="true">
                <b
                  class={p.cents < 0 ? 'loss' : 'gain'}
                  style={{ '--w': `${(Math.abs(p.cents) / most) * 50}%` }}
                />
              </i>
              <span class="num">{signed(p.cents * 10_000)}</span>
            </li>
          ))}
          <li class="all">
            <span>Together</span>
            <i aria-hidden="true" />
            <span class="num">{signed(last.by * 10_000)}</span>
          </li>
        </ul>
      </div>
      <div>
        <h2>The products behind it</h2>
        <ul class="movers">
          {v.movers.map((m) => (
            <li key={m.sku}>
              <button type="button" class="link" onClick={() => go({ sku: m.sku })}>
                {m.name}
              </button>
              <span class="num">{signed(m.by)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
export const signed = (m: number): string => `${m > 0 ? '+' : ''}${money(m)}`;

/** The months as load lines. Waves are high where little is known. */
function Convoy(): JSX.Element | null {
  const c = open.value?.over.convoy.slice(-7) ?? [];
  if (c.length < 2) return null;
  return (
    <div class="convoy" role="group" aria-label="Month">
      {c.map((m) => (
        <button
          key={m.month}
          type="button"
          aria-pressed={m.month === month.value}
          onClick={() => void showMonth(m.month)}
          aria-label={`${monthName(m.month)}: ${money(m.best)}`}
        >
          <Mark
            size={44}
            share={m.sales ? m.best / m.sales : 0}
            low={m.sales ? m.low / m.sales : 0}
            high={m.sales ? m.high / m.sales : 0}
            fine={false}
          />
          <span>
            <b>{shortMonth(m.month)}</b>
            <small class="num">
              {money(m.best)}
              {m.held > 0 ? ' so far' : ''}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** The product beside the list: the answer, how sure it is, and what would settle it. */
function Glance(): JSX.Element {
  const p = product.value;
  if (!p) return <p class="small">Choose a product.</p>;
  const r = p.row;
  const x = each(r);
  const part = (m: number) => (r.price ? m / r.price : 0);
  return (
    <div class="detail-in">
      <div class="detail-head">
        <Mark
          size={132}
          share={x ? part(x.best) : 0}
          low={x ? part(x.low) : undefined}
          high={x ? part(x.high) : undefined}
          fog={!x}
        />
        <div>
          <h2>{r.name}</h2>
          <p class="small">{r.sku}</p>
          {x ? (
            <p class="lead">
              {x.best >= 0 ? 'You keep ' : 'You lose '}
              <b class="num">{say(x.best)}</b> {x.best >= 0 ? 'of every sale.' : 'on every sale.'}
            </p>
          ) : (
            <p class="lead">
              {r.units === 0 && r.left
                ? `Nothing sold, and ${money(Math.abs(r.left.best))} ${r.left.best < 0 ? 'to pay' : 'came in'}.`
                : 'What is left can’t be worked out without its cost.'}
            </p>
          )}
        </div>
      </div>
      {x ? (
        <div class="stack">
          <p>{rangeSentence(x)}</p>
          {r.verdict === 'depends' ? (
            <>
              <p>{turnSentence(r, p.rate)}</p>
              <p>{leanSentence(r.odds)}</p>
              <p class="find-out">Worth finding out: {question(r)}</p>
            </>
          ) : null}
        </div>
      ) : r.units === 0 ? null : (
        <p>{many(r.missing, 'sale')} without a cost. You can type it on the product’s own page.</p>
      )}
      <button type="button" class="btn" onClick={() => go({ sku: r.sku })}>
        Open it
      </button>
    </div>
  );
}
export const rangeSentence = (x: { low: number; high: number }): string =>
  x.low >= 0
    ? `Between ${say(x.low)} and ${say(x.high)}. It makes money however you count.`
    : x.high < 0
      ? `A loss of ${say(x.high)} to ${say(x.low)}. It loses money however you count.`
      : `Anything from losing ${say(x.low)} to keeping ${say(x.high)}.`;
