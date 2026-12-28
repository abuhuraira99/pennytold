import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import { many, usd } from '../words.ts';
import { Head } from './Head.tsx';
import { Tick } from './Tick.tsx';
import { download, month, open } from './state.ts';
import { ACCOUNT, dayName, gapWords, monthName, PLACE } from './words.ts';

const m = (cents: number) => cents * 10_000;
type Entry = e.Entry & { readonly balanced: boolean };
const OUT = [
  {
    kind: 'quickbooks',
    label: 'QuickBooks',
    says: 'Journal entries as CSV, one per payout and month. Not tried in a live account yet.',
    file: 'quickbooks-journal.csv',
  },
  {
    kind: 'xero',
    label: 'Xero',
    says: 'Manual journals as CSV. Not tried in a live account yet, so load one first and look.',
    file: 'xero-journals.csv',
  },
  {
    kind: 'adLimits',
    label: 'Most to pay for adverts',
    says: 'For each product, what an advert may cost before nothing is left. For Negsift.',
    file: 'ad-limits.csv',
  },
  {
    kind: 'suppliers',
    label: 'What each maker’s goods leave',
    says: 'What one unit left, by maker. For LotSieve. Say who makes a product on its own page, under “Your goods”.',
    file: 'supplier-costs.csv',
  },
] as const;

/** Every payout to the penny, and the entries a bookkeeper needs. */
export function Books(): JSX.Element {
  const o = open.value;
  const entries = useSignal<readonly Entry[]>([]);
  const shown = useSignal<string | null>(null);
  useEffect(() => {
    void o?.room.ask('entries', []).then((r) => (entries.value = r));
  }, [o?.over]);
  if (!o) return <span />;
  const pays = [...o.over.payouts].sort((a, b) => (a.deposit < b.deposit ? 1 : -1));
  const gaps = o.over.gaps.filter((g) => g.what === 'gap');
  const right = pays.filter((p) => p.stated === null || p.stated === p.sum).length;
  const save = async (x: (typeof OUT)[number]) => {
    const journal = x.kind === 'quickbooks' || x.kind === 'xero';
    // One file for each currency, or the bookkeeping would add dollars to pounds.
    for (const c of journal ? o.over.currencies : [o.stored.settings.home])
      download(
        journal && o.over.currencies.length > 1
          ? x.file.replace('.csv', `-${c.toLowerCase()}.csv`)
          : x.file,
        await o.room.ask('file', [x.kind, month.value, c]),
        'text/csv',
      );
  };
  return (
    <section class="page books-page">
      <Head>
        <div class="page-say">
          <h1>
            {right === pays.length
              ? pays.length === 1
                ? 'The payout matches to the penny'
                : gaps.length > 0
                  ? `${pays.length} payouts match to the penny, and ${many(gaps.length, 'payout')} ${gaps.length === 1 ? 'is' : 'are'} missing`
                  : `All ${pays.length} payouts match to the penny`
              : `${many(pays.length - right, 'payout')} of ${pays.length} ${pays.length - right === 1 ? 'doesn’t' : 'don’t'} match`}
          </h1>
          <p>
            {o.over.lines.toLocaleString('en-US')} lines were read. Added up, they have to give what
            the file says was paid.{' '}
            {o.over.unaccounted === 0
              ? 'Not one cent of them is without a place.'
              : `${usd(m(o.over.unaccounted))} has no place yet. That is a mistake on our side.`}{' '}
            {gaps.length > 0 ? `Nothing from ${gapWords(gaps)} is here.` : ''} An entry counts a
            line on the day it was posted. The other pages count a refund in the month of its sale,
            so a single month can differ between the two.
          </p>
        </div>
      </Head>
      <div class="sheet slip wide">
        <ul class="pays">
          {pays.map((p) => {
            const mine = entries.value.filter((x) => x.payout === p.id);
            const on = shown.value === p.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-expanded={on}
                  onClick={() => (shown.value = on ? null : p.id)}
                >
                  <span>
                    <b>
                      {dayName(p.start)} to {dayName(p.end)}
                    </b>
                    <small>
                      {many(p.lines, 'line')}, paid {dayName(p.deposit)}
                    </small>
                  </span>
                  <span class="num">{usd(m(p.sum))}</span>
                  {p.stated === null || p.stated === p.sum ? (
                    <span class="ok">
                      <Tick on={p.stated !== null} />
                      <span class="unseen">
                        {p.stated === null ? 'Nothing to compare with' : 'The same as in the file'}
                      </span>
                    </span>
                  ) : (
                    <span class="bad">
                      {usd(m(p.sum - p.stated))} apart, the file says {usd(m(p.stated))}
                    </span>
                  )}
                  <svg class="chev" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4 6.5l4 4 4-4" />
                  </svg>
                </button>
                {on ? (
                  <>
                    <p class="both num">
                      {usd(m(p.sum))} added up,{' '}
                      {p.stated === null
                        ? 'and the file gives no sum'
                        : `${usd(m(p.stated))} in the file`}
                    </p>
                    <Inside id={p.id} entries={mine} />
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      <div class="sheet slip outs">
        <h2>Take it with you</h2>
        <ul>
          {OUT.map((x) => (
            <li key={x.kind}>
              <span>
                <b>{x.label}</b>
                <small>{x.says}</small>
              </span>
              <button
                type="button"
                class="btn quiet"
                aria-label={`Save the file for ${x.label}`}
                onClick={() => void save(x)}
              >
                Save
              </button>
            </li>
          ))}
        </ul>
        <p class="small">
          The last two are for {monthName(month.value)}. Entries record what happened. Which account
          and which tax code is right is for your bookkeeper.
        </p>
      </div>
    </section>
  );
}
function Inside({ id, entries }: { id: string; entries: readonly Entry[] }): JSX.Element {
  const kinds = useSignal<Awaited<ReturnType<typeof ask>> | null>(null);
  const ask = async () => open.value?.room.ask('payout', [id]);
  useEffect(() => {
    void ask().then((k) => (kinds.value = k));
  }, [id]);
  return (
    <div class="inside">
      <div>
        <h3>Every kind of line and where it went</h3>
        <table class="lines" data-hard="tinted rows, rounded at their ends">
          <tbody>
            {kinds.value?.kinds.map((k) => (
              <tr key={`${k.transaction}${k.type}${k.line}`}>
                <td>
                  {k.transaction}, {k.line || k.type}
                </td>
                <td>{k.place ? PLACE[k.place] : 'Not understood yet'}</td>
                <td class="right num">{k.lines.toLocaleString('en-US')}</td>
                <td class="right num">{usd(m(k.cents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="entries">
        <h3>As entries, debit left and credit right</h3>
        {entries.map((x, i) => (
          <table class="lines" key={i} data-hard="tinted rows, rounded at their ends">
            <caption>
              {x.what === 'bank'
                ? `Deposit, ${dayName(x.day)}`
                : `${monthName(x.month)}, ${dayName(x.day)}`}
              {x.balanced ? '' : ' (not balanced)'}
            </caption>
            <tbody>
              {x.lines.map((l, j) => (
                <tr key={j}>
                  <td>{ACCOUNT[l.account]}</td>
                  <td class="right num">{l.debit ? usd(m(l.debit)) : ''}</td>
                  <td class="right num">{l.credit ? usd(m(l.credit)) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </div>
  );
}
