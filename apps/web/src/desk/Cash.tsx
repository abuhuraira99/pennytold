import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { usd, whole as money } from '../words.ts';
import { Amount, typedCents } from '../Amount.tsx';
import { Head } from './Head.tsx';
import { BillsSay, GapSay } from './Products.tsx';
import { change, month, open, today, view } from './state.ts';
import { MonthPick } from './months.tsx';
import { dayName, monthName, PART, step } from './words.ts';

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
  const told = o.stored.paid[month.value] !== undefined;
  const call = (s: e.Step) =>
    s.id === 'billsLater' && !told
      ? {
          label: 'Bills with no payment day known',
          says: 'They belong to this month. Say below what you paid.',
        }
      : s.id === 'stock' && !told
        ? {
            label: 'Cost of the goods that were sold',
            says: 'It is in the profit. When you paid for them, only you know.',
          }
        : step(s.id, s.cents);
  // Running from the profit down to the bank: each step takes some of it away or brings some back.
  const steps = [...w.steps].filter((s) => s.id !== 'rounding').sort((a, b) => b.cents - a.cents);
  // What the rows on the screen can't show, because each was rounded by itself.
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
  if (rounding !== 0) steps.push({ id: 'rounding', cents: rounding });
  for (const s of steps) {
    rows.push({ id: s.id, ...call(s), from: at, to: at - s.cents, cents: -s.cents });
    at -= s.cents;
  }
  rows.push({
    id: 'bank',
    label: !told ? 'Amazon paid out' : w.bank >= 0 ? 'Stayed in the bank' : 'Taken out of the bank',
    says: told
      ? `${usd(m(w.deposits))} of payouts, less ${usd(m(w.paidStock))} for goods and ${usd(m(w.paidBills))} for bills.`
      : `What reached the bank in ${monthName(month.value)}.`,
    from: 0,
    to: w.bank,
    cents: w.bank,
    whole: true,
  });
  const all = rows.flatMap((r) => [r.from, r.to]);
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all);
  const x = (c: number) => ((c - min) / Math.max(1, max - min)) * 100;
  const big = [...steps]
    .filter((s) => told || s.id !== 'billsLater')
    .sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))[0];
  const gaps = view.value?.month === month.value ? view.value.finished.missing : [];
  const snap = view.value?.month === month.value ? view.value.snapshot : null;
  return (
    <section class="page cash">
      <Head>
        <MonthPick />
        <div class="page-say">
          {gaps.length > 0 ? <GapSay gaps={gaps} /> : null}
          <BillsSay />
          <h1>
            {w.profit >= 0 ? `You made ${money(m(w.profit))}` : `You lost ${money(m(-w.profit))}`},{' '}
            {told
              ? w.bank >= 0
                ? `and ${money(m(w.bank))} stayed in the bank`
                : `and the bank is down ${money(m(-w.bank))}`
              : `and Amazon paid out ${money(m(w.bank))}`}
          </h1>
          <p>
            {!o.stored.paid[month.value]
              ? `What you paid from the bank in ${monthName(month.value)} isn’t in it. You can say so below. `
              : ''}
            {big
              ? `The largest piece between the two: ${call(big).label.toLowerCase()}, ${money(Math.abs(m(big.cents)))}.`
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
              <span class="num">
                {r.whole ? usd(m(r.cents)) : `${r.cents > 0 ? '+' : ''}${usd(m(r.cents))}`}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {snap ? (
        <div class="sheet slip">
          <h2>
            {snap.profit >= 0
              ? `How ${money(m(snap.parts.sales ?? 0))} became ${money(m(snap.profit))}`
              : `How ${money(m(snap.parts.sales ?? 0))} became a loss of ${money(m(-snap.profit))}`}
          </h2>
          <ul class="plain-rows">
            {Object.entries(snap.parts)
              .filter(([, c]) => c !== 0)
              .map(([id, c]) => (
                <li key={id}>
                  <span>{PART[id] ?? snap.names[id] ?? id}</span>
                  <span class="num">{usd(m(c))}</span>
                </li>
              ))}
            <li class="all">
              <span>What {monthName(month.value)} left</span>
              <span class="num">{usd(m(snap.profit))}</span>
            </li>
          </ul>
        </div>
      ) : null}
      <div class="cash-side">
        <Paid key={month.value} paid={paid} />
        {g.arrivals.length > 0 ? (
          <div class="sheet slip coming">
            <h2>What should arrive next</h2>
            <p class="small">
              Sales that no payout file has shown yet, after commission and delivery. Adverts,
              storage and refunds still go off, so less will arrive. Amazon holds the money until
              about a week after delivery, so the day is a range.
            </p>
            {g.arrivals.some((a) => a.to < today()) ? (
              <p class="find-out">
                Some of these days have passed. The money is probably there, and the next payout
                file shows it.
              </p>
            ) : null}
            <ul>
              {g.arrivals.map((a) => (
                <li key={a.from + a.to}>
                  <span>
                    Between {dayName(a.from)} and {dayName(a.to)}
                  </span>
                  <b class="num">less than {money(m(a.cents))}</b>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
function Paid({ paid }: { paid: e.Bought }): JSX.Element {
  const stock = useSignal(paid.stock ? String(paid.stock / 100) : '');
  const bills = useSignal(paid.bills ? String(paid.bills / 100) : '');
  const keep = () => {
    const o = open.value;
    const read = (s: string) => (s.trim() === '' ? 0 : typedCents(s));
    const [a, b] = [read(stock.value), read(bills.value)];
    // What can't be read isn't kept as nothing.
    if (o && a !== null && b !== null)
      void change({
        paid: {
          ...o.stored.paid,
          [month.value]: { stock: a, bills: b },
        },
      });
  };
  return (
    <div class="sheet slip">
      <h2>What did you pay in {monthName(month.value)}?</h2>
      <p class="small">No file from Amazon knows this. Look at the bank statement.</p>
      <label class="field">
        <span>To makers, shippers and customs</span>
        <Amount
          text={stock.value}
          onText={(x) => (stock.value = x)}
          placeholder="0"
          onChange={keep}
        />
      </label>
      <label class="field">
        <span>For rent, help and other bills</span>
        <Amount
          text={bills.value}
          onText={(x) => (bills.value = x)}
          placeholder="0"
          onChange={keep}
        />
      </label>
    </div>
  );
}
