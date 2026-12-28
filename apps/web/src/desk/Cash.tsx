import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { usd, whole as money } from '../words.ts';
import { Head } from './Head.tsx';
import { change, month, open } from './state.ts';
import { MonthPick } from './Client.tsx';
import { dayName, monthName, step } from './words.ts';

const m = (cents: number) => cents * 10_000;
/** "The product made money. Where is it?" Every dollar between the profit and the bank has a place. */
export function Cash(): JSX.Element {
  const got = useSignal<{ where: e.Where; arrivals: e.Arrival[] } | null>(null);
  const o = open.value;
  const paid = o?.stored.paid[month.value] ?? { stock: 0, bills: 0 };
  useEffect(() => {
    if (month.value) void o?.room.ask('cash', [month.value, paid]).then((r) => (got.value = r));
  }, [month.value, paid.stock, paid.bills, o?.over]);
  const g = got.value;
  if (!g || !o) return <p class="empty-say">Adding it up</p>;
  const w = g.where;
  // Running from the profit down to the bank: each step takes some of it away or brings some back.
  const steps = [...w.steps].filter((s) => s.id !== 'rounding').sort((a, b) => b.cents - a.cents);
  const rounding = w.steps.find((s) => s.id === 'rounding')?.cents ?? 0;
  const rows: {
    id: string;
    label: string;
    says: string;
    from: number;
    to: number;
    cents: number;
    whole?: boolean;
  }[] = [];
  let at = w.profit;
  rows.push({
    id: 'profit',
    label: `What ${monthName(month.value)} left`,
    says: 'After every cost, the ones to come included.',
    from: 0,
    to: at,
    cents: at,
    whole: true,
  });
  for (const s of steps) {
    rows.push({ id: s.id, ...step(s.id, s.cents), from: at, to: at - s.cents, cents: -s.cents });
    at -= s.cents;
  }
  rows.push({
    id: 'bank',
    label: 'What the bank got',
    says: `${usd(m(w.deposits))} of payouts, less ${usd(m(w.paidStock))} for goods and ${usd(m(w.paidBills))} for bills.`,
    from: 0,
    to: w.bank,
    cents: w.bank,
    whole: true,
  });
  const all = rows.flatMap((r) => [r.from, r.to]);
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all);
  const x = (c: number) => ((c - min) / Math.max(1, max - min)) * 100;
  const big = [...steps].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))[0];
  return (
    <section class="page cash">
      <Head>
        <MonthPick />
        <div class="page-say">
          <h1>
            {w.profit >= 0 ? `You made ${money(m(w.profit))}` : `You lost ${money(m(-w.profit))}`},
            and the bank {w.bank >= 0 ? `got ${money(m(w.bank))}` : `is down ${money(m(-w.bank))}`}
          </h1>
          <p>
            {!o.stored.paid[month.value]
              ? `What you paid from the bank in ${monthName(month.value)} isn’t in it. You can say so below. `
              : ''}
            {big
              ? `The largest piece between the two: ${step(big.id, big.cents).label.toLowerCase()}, ${money(Math.abs(m(big.cents)))}.`
              : 'Both are the same.'}
          </p>
        </div>
      </Head>
      <div class="sheet fall">
        <ol>
          {rows.map((r) => (
            <li key={r.id} class={r.whole ? 'whole' : r.cents < 0 ? 'down' : 'up'}>
              <span>
                <b>{r.label}</b>
                <small>{r.says}</small>
              </span>
              <i aria-hidden="true">
                <em style={{ left: `${x(0)}%` }} />
                <b
                  style={{
                    left: `${Math.min(x(r.from), x(r.to))}%`,
                    width: `max(6px, ${Math.abs(x(r.to) - x(r.from))}%)`,
                  }}
                />
              </i>
              <span
                class="num"
                title={
                  r.id === 'bank' && rounding !== 0
                    ? `${usd(Math.abs(m(rounding)))} of it is rounding of shares of a cent`
                    : undefined
                }
              >
                {r.whole ? usd(m(r.cents)) : `${r.cents > 0 ? '+' : ''}${usd(m(r.cents))}`}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <Paid key={month.value} paid={paid} />
      {g.arrivals.length > 0 ? (
        <div class="sheet slip coming">
          <h2>What should arrive next</h2>
          <p class="small">
            Sales that no payout file has shown yet. Amazon holds the money until about a week after
            delivery, so the day is a range.
          </p>
          <ul>
            {g.arrivals.map((a) => (
              <li key={a.from + a.to}>
                <span>
                  Between {dayName(a.from)} and {dayName(a.to)}
                </span>
                <b class="num">about {money(m(a.cents))}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
function Paid({ paid }: { paid: e.Bought }): JSX.Element {
  const stock = useSignal(paid.stock ? String(paid.stock / 100) : '');
  const bills = useSignal(paid.bills ? String(paid.bills / 100) : '');
  const read = (s: string) => {
    const n = Number(s.replace(/[$,\s]/g, ''));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
  };
  const keep = () => {
    const o = open.value;
    if (o)
      void change({
        paid: {
          ...o.stored.paid,
          [month.value]: { stock: read(stock.value), bills: read(bills.value) },
        },
      });
  };
  return (
    <div class="sheet slip">
      <h2>What did you pay in {monthName(month.value)}?</h2>
      <p class="small">No file from Amazon knows this. Look at the bank statement.</p>
      <label class="field">
        <span>To makers, shippers and customs</span>
        <span class="box-in">
          <i>$</i>
          <input
            inputMode="decimal"
            value={stock.value}
            placeholder="0"
            onInput={(ev) => (stock.value = ev.currentTarget.value)}
            onChange={keep}
          />
        </span>
      </label>
      <label class="field">
        <span>For rent, help and other bills</span>
        <span class="box-in">
          <i>$</i>
          <input
            inputMode="decimal"
            value={bills.value}
            placeholder="0"
            onInput={(ev) => (bills.value = ev.currentTarget.value)}
            onChange={keep}
          />
        </span>
      </label>
    </div>
  );
}
