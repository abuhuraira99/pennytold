import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { many, say, usd } from '../words.ts';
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
  return (
    <section class="page looks-page">
      <div class="page-say">
        <h1>
          {total === 0 ? 'No charge looks odd' : `${many(total, 'thing')} worth a second look`}
        </h1>
        <p>
          Each one says what was charged and what we expected. Whether Amazon pays anything back is
          Amazon’s decision, and there are time limits for asking.
        </p>
      </div>
      <div class="sheet slip">
        <h2>Charged for a larger size</h2>
        {g.size.length === 0 ? (
          <p>
            {has('feePreview')
              ? 'Every delivery fee fits the sizes in your Fee Preview file.'
              : 'Add a Fee Preview file, and each delivery fee is compared with the size of the product.'}
          </p>
        ) : (
          <ul class="look-list">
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
                  {say(m(s.difference) / s.units)} more than expected on each delivery since{' '}
                  {dayName(s.since)}
                </span>
                <b class="num">
                  {usd(m(s.difference))} over {many(s.units, 'delivery', 'deliveries')}
                </b>
              </li>
            ))}
          </ul>
        )}
        <p class="small">
          Measure one in its packaging. If your figures are right, you can ask Amazon to measure it
          again.
        </p>
      </div>
      <div class="sheet slip">
        <h2>Refunded, and never came back</h2>
        {g.returns.length === 0 ? (
          <p>
            {has('returns')
              ? 'Every refund older than 60 days has a return.'
              : 'Add the customer returns report, and refunds without a return show up here.'}
          </p>
        ) : (
          <>
            <ul class="look-list">
              {g.returns.slice(0, 40).map((s) => (
                <li key={s.order + s.sku}>
                  <span>{name(s.sku)}</span>
                  <span class="num">
                    Order {s.order}, refunded {dayName(s.refunded)}
                  </span>
                  <b class="num">{usd(m(Math.abs(s.cents)))}</b>
                </li>
              ))}
            </ul>
            {g.returns.length > 40 ? (
              <p class="small">40 of {many(g.returns.length, 'refund')}.</p>
            ) : null}
          </>
        )}
        <p class="small">
          Some customers may keep what they were refunded for. Check the order before you ask.
        </p>
      </div>
      <div class="sheet slip">
        <h2>Lost or damaged at Amazon</h2>
        {g.lost.length === 0 ? (
          <p>
            {has('lost')
              ? 'Everything that was lost has been found or paid for.'
              : 'Add the inventory ledger or adjustments report, and units nobody paid for show up here.'}
          </p>
        ) : (
          <ul class="look-list">
            {g.lost.map((s) => (
              <li key={s.sku}>
                <span>{name(s.sku)}</span>
                <span>
                  {many(s.units, 'unit')} since {dayName(s.since)}, {s.paidFor} paid for
                </span>
                <b class="num">{many(s.units - s.paidFor, 'unit')} open</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
