import { signal, useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { Amount, typedCents } from '../Amount.tsx';
import { Mark } from '../harbour/Frame.tsx';
import { phone } from '../harbour/look.ts';
import { Water } from '../harbour/Water.tsx';
import { cents, many, say, short, usd, whole as money } from '../words.ts';
import { go, month, open, pick, product, settle, showMonth, sku, view } from './state.ts';
import {
  dayName,
  hangsOn,
  keyWords,
  KIND,
  leanSentence,
  monthName,
  percent,
  findOut,
  shortMonth,
  turnSentence,
} from './words.ts';
import { billNow, each, GapSay, rangeSentence, shown } from './Products.tsx';
import { nearMonths, OtherMonths } from './months.tsx';
import { Decide, leftAt, PriceOnWater, tried } from './Decide.tsx';
import type { PartView, ProductView } from './worker.ts';

const pointed = signal<string | null>(null);

/** One product: a sale on the water, everyone who took from it, and what could be done. */
export function Product(): JSX.Element {
  const p = product.value;
  const chosen = useSignal<string | null>(null);
  useEffect(() => {
    chosen.value = null;
    pointed.value = null;
  }, [sku.value]);
  const x = p ? each(p.row) : null;
  const ships = useMemo(() => {
    if (!p || p.row.price <= 0) return [];
    return [
      {
        id: p.row.sku,
        price: Math.round(cents(p.row.price)),
        share: x
          ? leftAt(p) / (tried.value?.sku === p.row.sku ? tried.value.price : p.row.price)
          : 0,
        loads: p.parts
          .filter((q) => q.each < 0)
          .map((q) => ({ id: q.id, cents: Math.round(cents(-q.each)), kind: q.kind })),
      },
    ];
  }, [p, tried.value]);
  if (!p) return <p class="empty-say">Opening the product</p>;
  const r = p.row;
  const part = p.parts.find((q) => q.id === (chosen.value ?? pointed.value));
  return (
    <section class="one-product">
      <Water
        ships={ships}
        water={0.72}
        depth={phone.value ? 120 : 196}
        from={0.03}
        to={phone.value ? 0.97 : 0.56}
        scale={phone.value ? 1.1 : 1.25}
        label={`${r.name} as a cargo ship`}
        point={chosen.value ?? pointed.value}
        onPoint={(id) => (pointed.value = id)}
        onTouch={(id) => {
          const k = p.parts.find((q) => q.id === id)?.kind;
          if (k) openKinds.value = new Set([...openKinds.value, k]);
          chosen.value = id;
        }}
      />
      <div class="one-say">
        <nav class="walk" aria-label="Products">
          <button type="button" class="link" onClick={() => go({ sku: null })}>
            All products
          </button>
          <Step by={-1} label="Previous" />
          <Step by={1} label="Next" />
        </nav>
        <h1>
          {x
            ? `You ${x.best >= 0 ? 'keep' : 'lose'} ${say(x.best)} ${x.best >= 0 ? 'of' : 'on'} every ${r.name.toLowerCase()}`
            : r.units === 0 && r.left
              ? `${r.name}: nothing sold, and ${money(Math.abs(r.left.best))} ${r.left.best < 0 ? 'to pay' : 'came in'}`
              : `${r.name} has no cost yet`}
        </h1>
        <p>
          {monthName(month.value)}, {many(r.units, 'sale')} at {usd(r.price)} on average.{' '}
          {x && !r.gap ? rangeSentence(x, r.verdict) : ''}
        </p>
        {r.gap ? <GapSay gaps={view.value?.finished.missing ?? []} /> : null}
      </div>
      {x && !r.gap ? <PriceOnWater p={p} /> : null}
      <aside class="sheet breakdown">
        {x || r.units === 0 ? null : <CostField id={r.sku} />}
        {r.verdict === 'depends' && x && !r.gap ? (
          <div class="stack verdict">
            <h2>It turns on {hangsOn(r)}</h2>
            <p>
              {turnSentence(r, p.rate, billNow(p)).replace(/^It turns on [^.]*\. ?/, '')}{' '}
              {leanSentence(r.odds)}
            </p>
            <p class="find-out">{findOut(r)}</p>
          </div>
        ) : null}
        <Parts
          p={p}
          chosen={chosen.value}
          onChoose={(id) => (chosen.value = chosen.value === id ? null : id)}
        />
      </aside>
      <div class="one-more">
        {part && chosen.value ? <Behind key={part.id} p={p} part={part} /> : <span />}
        <History p={p} />
        {x && !r.gap ? <Decide p={p} /> : null}
      </div>
    </section>
  );
}
/** From one product to the next in the order of the list, without going back to it. */
function Step({ by, label }: { by: 1 | -1; label: string }): JSX.Element | null {
  const list = shown.value;
  const to = list[list.findIndex((r) => r.sku === sku.value) + by];
  if (list.length < 2) return null;
  return (
    <button
      type="button"
      class="link"
      disabled={!to}
      title={to?.name}
      onClick={() => to && void pick(to.sku)}
    >
      {label}
    </button>
  );
}
export const Sample = ({ kind }: { kind: e.Kind }): JSX.Element => (
  <svg class="swatch" viewBox="0 0 28 14" aria-hidden="true">
    {kind === 'measured' ? (
      <>
        <rect x="1" y="1" width="26" height="12" rx="3" class="b-m" />
        <rect x="1" y="1" width="26" height="12" rx="3" fill="url(#cor)" />
      </>
    ) : kind === 'shared' ? (
      <>
        <rect x="1" y="1" width="26" height="12" rx="3" class="b-s" />
        <rect x="1" y="1" width="26" height="12" rx="3" fill="url(#net)" />
      </>
    ) : (
      <rect x="1" y="1" width="26" height="12" rx="6" class="b-a" />
    )}
  </svg>
);

/** What takes money has a minus, what brings some a plus. */
const plus = (cents: number): string =>
  `${cents > 0 ? '+' : ''}${usd(cents * 10_000).replace('$', '')}`;
/** Which kinds are opened. Stays while somebody walks from product to product. */
const openKinds = signal<ReadonlySet<e.Kind>>(new Set(['measured']));
const GROUP: Readonly<Record<e.Kind, string>> = {
  measured: 'Known for this product',
  shared: 'Its part of shared bills',
  assumed: 'Estimates',
};
function Parts(q: {
  p: ProductView;
  chosen: string | null;
  onChoose: (id: string) => void;
}): JSX.Element {
  const { p } = q;
  const x = each(p.row);
  // The last line has to be the sum of the lines above it, cent for cent.
  const shownSum = p.shown.price + p.shown.parts.reduce((a, c) => a + c, 0);
  return (
    <div class="parts" onPointerLeave={() => (q.chosen ? undefined : (pointed.value = null))}>
      <div class="part head">
        <span />
        <span>One sale brings in</span>
        <span class="num">{usd(p.shown.price * 10_000)}</span>
      </div>
      {(['measured', 'shared', 'assumed'] as const).map((k) => {
        const mine = p.parts
          .map((c, i) => ({ c, cents: p.shown.parts[i] ?? 0 }))
          .filter((q) => q.c.kind === k);
        if (mine.length === 0) return null;
        const isOpen = openKinds.value.has(k);
        return (
          <div key={k} class="kind">
            <button
              type="button"
              class="part group"
              aria-expanded={isOpen}
              title={KIND[k].says}
              onClick={() => {
                const next = new Set(openKinds.value);
                if (!next.delete(k)) next.add(k);
                openKinds.value = next;
              }}
            >
              <Sample kind={k} />
              <span>
                {GROUP[k]}
                <svg class="chev" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 6.5l4 4 4-4" />
                </svg>
              </span>
              <span class="num">{plus(mine.reduce((a, q) => a + q.cents, 0))}</span>
            </button>
            {isOpen
              ? mine.map(({ c, cents: shown }) => (
                  <button
                    key={c.id}
                    type="button"
                    class="part one"
                    aria-pressed={q.chosen === c.id}
                    onClick={() => q.onChoose(c.id)}
                    onPointerEnter={() => (pointed.value = c.id)}
                    onFocus={() => (pointed.value = c.id)}
                  >
                    <span />
                    <span>{c.name}</span>
                    <span class="num">{plus(shown)}</span>
                  </button>
                ))
              : null}
          </div>
        );
      })}
      {x ? (
        <div class="part sum">
          <span />
          <span>{x.best >= 0 ? 'Yours' : 'Loss'}</span>
          <span class="num">{usd(shownSum * 10_000)}</span>
        </div>
      ) : null}
    </div>
  );
}

function CostField({ id }: { id: string }): JSX.Element {
  const text = useSignal('');
  return (
    <form
      class="ask"
      onSubmit={(ev) => {
        ev.preventDefault();
        const n = typedCents(text.value);
        if (n !== null) void settle((x) => ({ costs: { ...x.costs, [id]: n * 10_000 } }));
      }}
    >
      <label class="field">
        <span>What does one cost you, delivered to Amazon?</span>
        <Amount text={text.value} onText={(x) => (text.value = x)} />
      </label>
      <button class="btn" type="submit">
        Count it
      </button>
    </form>
  );
}

/** Who made it. LotSieve compares makers, and no file from Amazon names one. */
function Maker({ sku }: { sku: string }): JSX.Element {
  const known = open.value?.stored.settings.suppliers ?? {};
  return (
    <label class="field maker">
      <span>Who makes it? Only the file for LotSieve needs this.</span>
      <span class="box-in">
        <input
          value={Object.hasOwn(known, sku) ? known[sku] : ''}
          onChange={(ev) => {
            const name = ev.currentTarget.value.trim();
            void settle((s) => ({ suppliers: { ...s.suppliers, [sku]: name } }));
          }}
        />
      </span>
    </label>
  );
}

/** Where one figure comes from: lines of a file, a bill with its ways of splitting, or a reason. */
function Behind({ p, part }: { p: ProductView; part: PartView }): JSX.Element {
  const lines = useSignal<Awaited<ReturnType<typeof ask>> | null>(null);
  const ask = async () =>
    open.value?.room.ask('lines', [p.row.sku, month.value, part.place as e.Place]);
  useEffect(() => {
    if (part.place) void ask().then((l) => (lines.value = l ?? null));
  }, [part.id, month.value]);
  const n = Math.max(1, p.row.units);
  const share = p.result.shares.find((s) => `bill:${s.bill.id}` === part.id);
  return (
    <div class="sheet behind">
      <h2>
        {part.name}: {say(part.each)} a sale
      </h2>
      {part.place ? (
        <>
          <p>
            {many(part.lines ?? 0, 'line')} in the payout files, together{' '}
            {usd((lines.value?.sum ?? 0) * 10_000)}. Divided by {many(p.row.units, 'sale')}.
          </p>
          <div class="table-in">
            <table class="lines" data-hard="tinted rows, rounded at their ends">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>What the file says</th>
                  <th>Order</th>
                  <th>File and line</th>
                  <th class="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.value?.lines.slice(0, 60).map((l, i) => (
                  <tr key={i}>
                    <td>{dayName(l.day)}</td>
                    <td>{l.kind}</td>
                    <td class="num">{l.order}</td>
                    <td>
                      {l.file}, {l.row.toLocaleString('en-US')}
                    </td>
                    <td class="right num">{usd(l.amount * 10_000)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(part.lines ?? 0) > 60 ? (
            <p class="small">
              The first 60 of {many(part.lines ?? 0, 'line')}. All of them are in the sum.
            </p>
          ) : null}
        </>
      ) : share ? (
        <>
          <p>
            The bill {share.bill.expected ? 'will probably be' : 'was'}{' '}
            {usd((share.bill.whole ?? share.bill.cents) * 10_000)} for the whole shop
            {share.bill.expected ? ', like in the months before' : ''}.{' '}
            {share.bill.whole !== undefined
              ? `Part of the month’s sales is still held back, so ${usd(share.bill.cents * 10_000)} of it counts for the ones that are here. `
              : ''}
            {share.bill.exact
              ? 'A report names this product, so its part is known.'
              : 'Nobody measured this product’s part. These are the fair ways to split it. We count with the first, and the range covers the others.'}
          </p>
          {share.bill.exact ? null : (
            <ul class="ways">
              {(Object.entries(share.by) as [e.Key, number][]).map(([k, m]) => (
                <li key={k}>
                  <span>{keyWords[k]}</span>
                  <b class="num">{say(m / n)}</b> a sale
                </li>
              ))}
            </ul>
          )}
          <p class="small">
            {share.bill.stays
              ? 'It would have to be paid without this product too.'
              : 'It would get smaller without this product.'}
          </p>
        </>
      ) : part.id === 'goods' ? (
        <>
          <p>The oldest units leave first. This month’s sales came from these deliveries.</p>
          <Maker sku={p.row.sku} />
          <ul class="ways">
            {p.batches.map((b, i) => (
              <li key={i}>
                <span>
                  {b.batch.day === '2000-01-01'
                    ? 'From your cost sheet'
                    : `Arrived ${dayName(b.batch.day)}`}
                </span>
                <b class="num">{b.units.toLocaleString('en-US')}</b> at{' '}
                {usd(b.batch.goods + b.batch.freight + b.batch.duty + b.batch.prep)}
                {b.batch.paid ? (
                  <small>
                    {' '}
                    paid in {b.batch.paid.currency}, at {short(b.batch.paid.rate)} from{' '}
                    {b.batch.paid.on}
                  </small>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : part.id === 'toCome' ? (
        <p>
          {many(p.result.returns.arrived, 'refund')}{' '}
          {p.result.returns.arrived === 1 ? 'has' : 'have'} arrived. From how long returns take in
          this shop, about {short(p.result.returns.toCome)} more will come. In the end{' '}
          {percent(p.rate, 1)} of the sales come back.
        </p>
      ) : (
        <p>
          Returned units that can be sold again keep their value.{' '}
          {p.result.cost.known === 0
            ? ''
            : p.resold.known
              ? `Your returns report says ${percent(p.resold.share)} of them could be. We count with that.`
              : 'Nobody has said how many. We count with half of them, and the range goes from 15% to 85%. A returns report settles it.'}
        </p>
      )}
    </div>
  );
}

function History({ p }: { p: ProductView }): JSX.Element | null {
  const list = nearMonths(p.history);
  if (list.length < 2) return null;
  return (
    <div class="history">
      <h2>Month by month</h2>
      <div class="convoy" role="group" aria-label="Month">
        {list.map((h) => {
          const f = (m: number | null) =>
            m !== null && h.units > 0 && p.row.price > 0 ? m / h.units / p.row.price : 0;
          return (
            <button
              key={h.month}
              type="button"
              aria-pressed={h.month === month.value}
              disabled={h.units === 0}
              onClick={() => void showMonth(h.month)}
              aria-label={`${monthName(h.month)}: ${h.best === null ? 'no cost' : `${usd(h.best / Math.max(1, h.units))} a sale`}`}
            >
              <Mark
                size={44}
                share={f(h.best)}
                low={f(h.low)}
                high={f(h.high)}
                fine={false}
                fog={h.best === null || h.units === 0}
              />
              <span>
                <b>{shortMonth(h.month)}</b>
                <small class="num">
                  {h.units === 0 ? 'no sales' : h.best === null ? 'no cost' : usd(h.best / h.units)}
                </small>
                {h.units > 0 ? <small class="num">{h.units} sold</small> : null}
              </span>
            </button>
          );
        })}
      </div>
      <OtherMonths />
      <p class="small">What one sale left.{p.row.gap ? '' : ` In the month: ${h2(p)}.`}</p>
    </div>
  );
}
const h2 = (p: ProductView): string =>
  p.row.left
    ? `${money(p.row.left.best)}, between ${money(p.row.left.low)} and ${money(p.row.left.high)}`
    : 'not known';
