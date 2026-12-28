import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { monthAfter, sentences, termsFor } from '@pennytold/engine';
import type * as e from '@pennytold/engine';
import { Amount, typedCents } from '../Amount.tsx';
import { many, usd, whole as money } from '../words.ts';
import { change, download, month, open, today, view } from './state.ts';
import { MonthPick } from './months.tsx';
import { Water } from '../harbour/Water.tsx';
import type { Drawn } from '../letterhead.ts';
import { letterPage, notTaken, STEPS } from './letter-page.ts';
import { monthName, question } from './words.ts';

const m = (cents: number) => cents * 10_000;
const Say = ({ p }: { p: e.Paragraph }): JSX.Element => (
  <>
    {p.map((x, i) =>
      typeof x === 'string' ? (
        x
      ) : x.strong ? (
        <b key={i}>{money(m(x.money))}</b>
      ) : (
        <span key={i}>{money(m(x.money))}</span>
      ),
    )}
  </>
);

/** The month as one ship: what twenty dollars of sales had to carry. */
function carried(m: string): Drawn | null {
  const v = view.value;
  const part = (x: number) => Math.max(0, Math.round((x / (v?.sales || 1)) * 2000));
  const mix = v?.rows
    .filter((x) => x.left !== null)
    .reduce(
      (a, x) => ({
        measured: a.measured + x.mix.measured,
        shared: a.shared + x.mix.shared,
        assumed: a.assumed + x.mix.assumed,
      }),
      { measured: 0, shared: 0, assumed: 0 },
    );
  return v && mix && v.sales > 0
    ? {
        label: `What every $20 of sales in ${monthName(m)} had to carry`,
        price: 2000,
        share: v.total.best / v.sales,
        loads: (['measured', 'shared', 'assumed'] as const).map((kind) => ({
          id: kind,
          kind,
          cents: part(mix[kind]),
        })),
      }
    : null;
}

/** What was written down as decided since the month began, and what the second look found. */
function plansFor(month: string): e.Paragraph[] {
  const o = open.value;
  if (!o) return [];
  const odd = o.over.looks.size + o.over.looks.returns + o.over.looks.lost;
  return [
    ...o.stored.decisions
      .filter((d) => d.day >= `${month}-01`)
      .slice(-6)
      .map((d): e.Paragraph => [`${d.name}: ${d.note.charAt(0).toLowerCase()}${d.note.slice(1)}.`]),
    ...(odd > 0
      ? [
          [
            `We will look into ${many(odd, 'charge')} by Amazon that ${odd === 1 ? 'looks' : 'look'} odd.`,
          ],
        ]
      : []),
  ];
}

/** The letter an agency sends at the end of a month, and the agreement its fee comes from. */
export function LetterView(): JSX.Element {
  const o = open.value;
  const got = useSignal<e.Letter | null>(null);
  const names = useSignal<readonly { id: string; name: string }[]>([]);
  const own = useSignal('');
  const from = useSignal('');
  const plans = useSignal(true);
  const saved = useSignal('');
  useEffect(() => {
    const v = view.value;
    if (!o || !v) return;
    const asks = Object.fromEntries(
      v.rows
        .filter((r) => r.verdict === 'depends' && r.reason && r.reason.id !== 'toCome')
        .map((r) => [r.sku, question(r)]),
    );
    void o.room
      .ask('letter', [v.month, asks, plans.value ? plansFor(v.month) : []])
      .then((l) => (got.value = l));
    void o.room.ask('billNames', []).then((b) => (names.value = b));
    saved.value = '';
  }, [view.value, plans.value, o?.stored.decisions]);
  const l = got.value;
  if (!l || !o) return <p class="empty-say">Writing the letter</p>;
  const left = view.value?.total.best ?? 0;
  const drawn = carried(l.month);
  const ship = drawn ? [{ ...drawn, id: 'month' }] : null;
  const send = async () => {
    const text = await letterPage(l, {
      client: o.name,
      own: own.value,
      from: from.value,
      bill: (id) => names.value.find((b) => b.id === id)?.name ?? id,
      product: (sku) => view.value?.rows.find((r) => r.sku === sku)?.name ?? sku,
      ship: carried(l.month),
      left,
    });
    const file = `${o.name}-${l.month}.html`.toLowerCase().replace(/[^a-z0-9.]+/g, '-');
    download(file, text, 'text/html');
    saved.value = file;
  };
  return (
    <section class="page letter-page">
      <MonthPick />
      <article class="sheet letter">
        {ship ? (
          <div class="letter-sea">
            <Water
              ships={ship}
              water={0.62}
              from={0.02}
              to={0.5}
              scale={0.95}
              label={ship[0]?.label ?? ''}
            />
          </div>
        ) : null}
        <p class="small">
          {o.name}, {monthName(l.month)} {l.month.slice(0, 4)}
        </p>
        <h1>
          <Say p={l.headline} />
        </h1>
        {l.paragraphs.map((p, i) => (
          <p key={i}>
            <Say p={p} />
          </p>
        ))}
        {own.value.trim() ? <p>{own.value}</p> : null}
        {l.moved ? (
          <>
            <p>
              <Say p={l.moved.intro} />
            </p>
            <ul class="plain-rows">
              {l.moved.rows.map((r) => (
                <li key={r.what}>
                  <span>{r.what}</span>
                  <b class="num">
                    {r.cents > 0 ? '+' : ''}
                    {money(m(r.cents))}
                  </b>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <h2>Your products</h2>
        <table class="letter-table">
          <thead>
            <tr>
              <th>Product</th>
              <th class="right">Per item sold</th>
              <th class="right">In the month</th>
              <th class="right">Likely range</th>
            </tr>
          </thead>
          <tbody>
            {l.products.slice(0, 12).map((p) => (
              <tr key={p.sku}>
                <td>{p.name}</td>
                <td class="right num">{usd(m(p.perSale))}</td>
                <td class="right num">{money(m(p.total))}</td>
                <td class="right num small">
                  {money(m(p.low))} to {money(m(p.high))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {l.products.length > 12 ? (
          <p class="small">The page you send has all {l.products.length}.</p>
        ) : null}
        {l.plans.length > 0 ? (
          <>
            <h2>What we will do</h2>
            <ul class="asks">
              {l.plans.map((q, i) => (
                <li key={i}>
                  <Say p={q} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {l.questions.length > 0 ? (
          <>
            <h2>What would help us</h2>
            <ul class="asks">
              {l.questions.map((q, i) => (
                <li key={i}>
                  <Say p={q} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {l.fee ? <Fee f={l.fee} names={names.value} left={left} /> : null}
        {from.value.trim() ? <p>{from.value}</p> : null}
      </article>
      <div class="letter-side">
        <div class="sheet slip">
          <h2>Send it</h2>
          <label class="field">
            <span>Something in your own words</span>
            <textarea
              rows={3}
              value={own.value}
              onInput={(ev) => (own.value = ev.currentTarget.value)}
            />
          </label>
          <label class="field">
            <span>Signed by</span>
            <span class="box-in">
              <input value={from.value} onInput={(ev) => (from.value = ev.currentTarget.value)} />
            </span>
          </label>
          {plansFor(l.month).length > 0 ? (
            <label class="check">
              <input
                type="checkbox"
                checked={plans.value}
                onChange={(ev) => (plans.value = ev.currentTarget.checked)}
              />
              <span>Say what we will do</span>
            </label>
          ) : null}
          {l.fee && l.fee.fee > 0 && left < 0 ? (
            <p class="find-out">
              This letter asks for a fee in a month that lost {money(-left)}. Look at your agreement
              before you send it.
            </p>
          ) : null}
          <button type="button" class="btn" onClick={() => void send()}>
            Save it as a page
          </button>
          <p class="small" role="status">
            {saved.value ? `Saved in your downloads as ${saved.value}.` : ''}
          </p>
          {l.fee ? <Sent f={l.fee} /> : null}
          <p class="small">
            One file that opens in any browser and prints well. Read it first, then send it
            yourself.
          </p>
        </div>
        <Agreement names={names.value} />
      </div>
    </section>
  );
}
/** Remembers the fee that was sent, so that a later change can be settled once. */
function Sent({ f }: { f: e.FeeCalculation }): JSX.Element {
  const o = open.value;
  const b = o?.stored.billed[f.month];
  if (b)
    return (
      <p class="since">
        Sent on {b.on} with a fee of {usd(m(b.fee))}. If {monthName(f.month)} changes, the
        difference goes into the next fee.
      </p>
    );
  return (
    <button
      type="button"
      class="btn quiet"
      onClick={() =>
        void change({
          billed: {
            ...o?.stored.billed,
            [f.month]: {
              fee: f.fee,
              version: f.terms.version,
              on: today(),
              settled: Object.fromEntries(f.corrections.map((c) => [c.month, c.cents])),
            },
          },
        })
      }
    >
      I have sent it
    </button>
  );
}
const leftOut = (f: e.FeeCalculation): string =>
  f.leftOut.length > 0
    ? `Left out, because nobody has told us what it costs: ${f.leftOut.map((s) => view.value?.rows.find((r) => r.sku === s)?.name ?? s).join(', ')}.`
    : '';
function Fee({
  f,
  names,
  left,
}: {
  f: e.FeeCalculation;
  left: number;
  names: readonly { id: string; name: string }[];
}): JSX.Element {
  return (
    <div class="fee">
      <h2>Our fee</h2>
      <ul class="plain-rows">
        {f.steps.map((s) => (
          <li key={s.id}>
            <span>{STEPS[s.id] ?? names.find((b) => `bill:${b.id}` === s.id)?.name ?? s.id}</span>
            <span class="num">{usd(m(s.cents))}</span>
          </li>
        ))}
        <li class="all">
          <span>Profit as agreed</span>
          <span class="num">{usd(m(f.profit))}</span>
        </li>
        <li class="all">
          <span>
            {f.payoutMissing
              ? 'Waits for a missing payout'
              : f.waitsFor.length > 0
                ? `Waits for ${many(f.waitsFor.length, 'cost')}`
                : `${f.terms.percent}% of it`}
          </span>
          <span class="num">{usd(m(f.fee))}</span>
        </li>
        {f.corrections.map((c) => (
          <li key={c.month}>
            <span>{monthName(c.month)} changed after its fee was sent</span>
            <span class="num">
              {c.cents > 0 ? '+' : ''}
              {usd(m(c.cents))}
            </span>
          </li>
        ))}
        {f.corrections.length > 0 ? (
          <li class="all">
            <span>To pay</span>
            <span class="num">
              {usd(m(f.fee + f.corrections.reduce((a, c) => a + c.cents, 0)))}
            </span>
          </li>
        ) : null}
      </ul>
      {leftOut(f) ? <p>{leftOut(f)}</p> : null}
      {f.notTaken.length > 0 ? <p>{notTaken(f, left)}</p> : null}
    </div>
  );
}

/** What both agreed on, once, with a version for every change. */
function Agreement({ names }: { names: readonly { id: string; name: string }[] }): JSX.Element {
  const o = open.value;
  const all = o?.stored.terms ?? [];
  const now = termsFor(all, month.value, o?.stored.billed) ?? undefined;
  const editing = useSignal(false);
  const t = useSignal<e.Terms>(
    now ?? {
      version: 0,
      from: month.value,
      agreedOn: today(),
      agency: '',
      client: o?.name ?? '',
      percent: '10',
      goods: true,
      bills: [],
      expectedReturns: true,
      withoutCost: 'wait',
      carryLoss: false,
      leastProfit: null,
    },
  );
  const set = (p: Partial<e.Terms>) => (t.value = { ...t.value, ...p });
  const least = useSignal(t.value.leastProfit === null ? '' : String(t.value.leastProfit / 100));
  // A month whose fee was sent keeps its agreement, so a new one can only begin after it.
  const sent = Object.keys(o?.stored.billed ?? {})
    .sort()
    .at(-1);
  const months = (o?.over.months ?? []).filter((x) => !sent || x > sent);
  const starts = months.length > 0 ? months : sent ? [monthAfter(sent)] : [];
  const from = starts.includes(month.value) ? month.value : (starts[0] ?? month.value);
  const percentOk = /^\d{1,2}(\.\d{1,3})?$/.test(t.value.percent.trim());
  const save = () => {
    if (!o || !percentOk) return;
    const version = Math.max(0, ...all.map((x) => x.version)) + 1;
    editing.value = false;
    void change({
      terms: [
        ...all,
        {
          ...t.value,
          percent: t.value.percent.trim(),
          version,
          agreedOn: today(),
        },
      ],
    });
  };
  if (!editing.value)
    return (
      <div class="sheet slip">
        <h2>Your agreement</h2>
        {now ? (
          <ol class="terms">
            {sentencesOf(now, names).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        ) : (
          <p>
            If your fee is a share of the profit, write down once what profit means. The letter then
            shows how the fee was worked out, step by step.
          </p>
        )}
        {now ? (
          <p class="small">
            Version {now.version}, agreed on {now.agreedOn}. Months whose fee was sent keep the
            version they had.
          </p>
        ) : null}
        <button
          type="button"
          class="btn quiet"
          onClick={() => (
            (t.value = now
              ? { ...now, from }
              : { ...t.value, from, bills: names.map((b) => b.id) }),
            (editing.value = true)
          )}
        >
          {now ? 'Change it' : 'Write it down'}
        </button>
      </div>
    );
  const yes = (label: string, on: boolean, f: (on: boolean) => void) => (
    <label class="check">
      <input type="checkbox" checked={on} onChange={(ev) => f(ev.currentTarget.checked)} />
      <span>{label}</span>
    </label>
  );
  const v = t.value;
  return (
    <form
      class="sheet slip"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <h2>Your agreement</h2>
      <div class="fields two">
        <label class="field">
          <span>Your agency</span>
          <span class="box-in">
            <input
              value={v.agency}
              required
              onInput={(ev) => set({ agency: ev.currentTarget.value })}
            />
          </span>
        </label>
        <label class="field">
          <span>Share of the profit</span>
          <span class="box-in">
            <input
              inputMode="decimal"
              value={v.percent}
              aria-invalid={!percentOk}
              onInput={(ev) => set({ percent: ev.currentTarget.value })}
            />
            <i>%</i>
          </span>
        </label>
        <label class="field">
          <span>From</span>
          <select value={v.from} onChange={(ev) => set({ from: ev.currentTarget.value })}>
            {starts.map((x) => (
              <option key={x} value={x}>
                {monthName(x)} {x.slice(0, 4)}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span>No fee below</span>
          <Amount
            text={least.value}
            onText={(x) => {
              least.value = x;
              set({ leastProfit: typedCents(x) });
            }}
          />
        </label>
      </div>
      {yes('Take off what the goods cost', v.goods, (goods) => set({ goods }))}
      {yes('Take off returns that will probably still come', v.expectedReturns, (expectedReturns) =>
        set({ expectedReturns }),
      )}
      {yes('A loss lowers the profit of the next months', v.carryLoss, (carryLoss) =>
        set({ carryLoss }),
      )}
      {yes('Wait with the fee while a cost is missing', v.withoutCost === 'wait', (on) =>
        set({ withoutCost: on ? 'wait' : 'leaveOut' }),
      )}
      {names.length > 0 ? <h3>Shared bills to take off</h3> : null}
      {names.map((b) => (
        <span key={b.id}>
          {yes(b.name, v.bills.includes(b.id), (on) =>
            set({ bills: on ? [...v.bills, b.id] : v.bills.filter((x) => x !== b.id) }),
          )}
        </span>
      ))}
      {v.bills.length < names.length ? (
        <p class="find-out">
          {many(names.length - v.bills.length, 'bill')}{' '}
          {names.length - v.bills.length === 1 ? 'isn’t' : 'aren’t'} taken off, so a fee can be due
          in a month that lost money. The letter names{' '}
          {names.length - v.bills.length === 1 ? 'it' : 'them'}.
        </p>
      ) : null}
      <div class="acts">
        <button
          class="btn"
          type="submit"
          disabled={
            !percentOk ||
            v.agency.trim() === '' ||
            (least.value.trim() !== '' && typedCents(least.value) === null)
          }
        >
          We agreed on this
        </button>
        <button type="button" class="btn quiet" onClick={() => (editing.value = false)}>
          Leave it
        </button>
      </div>
    </form>
  );
}
function sentencesOf(t: e.Terms, names: readonly { id: string; name: string }[]): string[] {
  return sentences(
    { ...t, from: `${monthName(t.from)} ${t.from.slice(0, 4)}` },
    (id) => names.find((b) => b.id === id)?.name ?? id,
  );
}
