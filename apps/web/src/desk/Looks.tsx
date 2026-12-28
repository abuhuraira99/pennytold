import { useSignal } from '@preact/signals';
import type { ComponentChildren, JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { many, say, usd } from '../words.ts';
import { Head } from './Head.tsx';
import { Tick } from './Tick.tsx';
import { go, open, view } from './state.ts';
import { dayName } from './words.ts';

const m = (cents: number) => cents * 10_000;
/** Charges that look odd. It points and explains. It doesn't promise that money comes back. */
export function Looks(): JSX.Element {
  const got = useSignal<Awaited<ReturnType<e.ClientBook['looks']>> | null>(null);
  const o = open.value;
  useEffect(() => {
    void o?.room.ask('looks', []).then((r) => (got.value = r));
  }, [o?.over]);
  const g = got.value;
  if (!g) return <p class="empty-say">Looking through the charges</p>;
  const name = (sku: string) => view.value?.rows.find((r) => r.sku === sku)?.name ?? sku;
  const total = g.size.length + g.returns.length + g.lost.length;
  const has = (k: e.Recognised) => o?.over.reports.some((r) => r.kind === k) ?? false;
  const all = has('feePreview') && has('returns') && has('lost');
  return (
    <section class="page looks-page">
      <Head>
        <div class="page-say">
          <h1>
            {total === 0 ? 'No charge looks odd' : `${many(total, 'thing')} worth a second look`}
          </h1>
          <p>
            {total === 0
              ? all
                ? 'Delivery fees, refunds and lost stock were compared with your reports.'
                : 'Not everything could be checked. Below is what was, and which report is missing.'
              : 'Whether Amazon pays anything back is Amazon’s decision, and there are time limits for asking.'}
          </p>
        </div>
      </Head>
      {g.size.length > 0 ? (
        <Found
          title="Charged for a larger size"
          money={usd(m(g.size.reduce((a, s) => a + s.difference, 0)))}
          what={`more than expected, for ${many(g.size.length, 'product')}`}
          then="Measure one in its packaging. If your figures are right, you can ask Amazon to measure it again."
        >
          {g.size.map((s) => (
            <li key={s.sku}>
              <button
                type="button"
                class="link"
                onClick={() => go({ tab: 'products', sku: s.sku })}
              >
                {name(s.sku)}
              </button>
              <span>
                {say(m(s.difference) / s.units)} too much on each delivery since {dayName(s.since)}
              </span>
              <b class="num">
                {usd(m(s.difference))} over {many(s.units, 'delivery', 'deliveries')}
              </b>
            </li>
          ))}
        </Found>
      ) : null}
      {g.returns.length > 0 ? (
        <Found
          title="Refunded, and never came back"
          money={usd(m(g.returns.reduce((a, s) => a + Math.abs(s.cents), 0)))}
          what={`given back for ${many(g.returns.length, 'parcel')} nobody has seen again`}
          then="Some customers may keep what they were refunded for. Check the order before you ask."
        >
          {g.returns.slice(0, 40).map((s) => (
            <li key={s.order + s.sku}>
              <span>{name(s.sku)}</span>
              <span class="num">
                Order {s.order}, refunded {dayName(s.refunded)}
              </span>
              <b class="num">{usd(m(Math.abs(s.cents)))}</b>
            </li>
          ))}
        </Found>
      ) : null}
      {g.lost.length > 0 ? (
        <Found
          title="Lost or damaged at Amazon"
          money={many(
            g.lost.reduce((a, s) => a + s.units - s.paidFor, 0),
            'unit',
          )}
          what="that nobody has paid for"
          then="Amazon sometimes finds them again. Look once more before you ask."
        >
          {g.lost.map((s) => (
            <li key={s.sku}>
              <span>{name(s.sku)}</span>
              <span>
                {many(s.units, 'unit')} since {dayName(s.since)}, {s.paidFor} paid for
              </span>
              <b class="num">{many(s.units - s.paidFor, 'unit')} open</b>
            </li>
          ))}
        </Found>
      ) : null}
      {g.size.length === 0 || g.returns.length === 0 || g.lost.length === 0 ? (
        <div class="sheet slip">
          <h2>What was checked</h2>
          <ul class="checked">
            {g.size.length === 0 ? (
              <Checked
                done={has('feePreview')}
                yes="Every delivery fee for a single item fits the size of its product. Orders of several items aren’t compared."
                no="Not checked: delivery fees against sizes. It needs your Fee Preview file."
              />
            ) : null}
            {g.returns.length === 0 ? (
              <Checked
                done={has('returns')}
                yes="Every refund older than 60 days has a parcel that came back."
                no="Not checked: refunds without a return. It needs the customer returns report."
              />
            ) : null}
            {g.lost.length === 0 ? (
              <Checked
                done={has('lost')}
                yes="Everything that was lost has been found or paid for."
                no="Not checked: lost and damaged stock. It needs the inventory ledger."
              />
            ) : null}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

const Found = (p: {
  title: string;
  money: string;
  what: string;
  then: string;
  children: ComponentChildren;
}): JSX.Element => (
  <div class="sheet slip found">
    <h2>{p.title}</h2>
    <p class="lead">
      <b class="num">{p.money}</b> {p.what}
    </p>
    <ul class="look-list">{p.children}</ul>
    <p class="small">{p.then}</p>
  </div>
);
const Checked = (p: { done: boolean; yes: string; no: string }): JSX.Element => (
  <li class={p.done ? 'done' : 'wants'}>
    <Tick on={p.done} />
    <span>{p.done ? p.yes : p.no}</span>
  </li>
);
