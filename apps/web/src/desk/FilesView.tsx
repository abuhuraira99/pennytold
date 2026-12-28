import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { csvCell } from '@pennytold/engine';
import type * as e from '@pennytold/engine';
import { noteSentence } from '../january/words.ts';
import { Amount, typedCents } from '../Amount.tsx';
import { many, usd } from '../words.ts';
import { Files } from './Door.tsx';
import { Head } from './Head.tsx';
import { addFiles, billsUnknown, download, open, removeFiles, settle } from './state.ts';
import { FILE, keyWords, monthName, PLACE, REFUSED, trouble } from './words.ts';

const m = (cents: number) => cents * 10_000;
/** What the figures stand on: files, costs, bills, and lines nobody understands yet. */
export function FilesView(): JSX.Element {
  const o = open.value;
  if (!o) return <span />;
  const v = o.over;
  if (v.lines === 0) return <NoPayout reports={v.reports} />;
  const missing = v.gaps.length + v.noCost.length + v.unknown.length + Number(billsUnknown.value);
  return (
    <section class="page files-page">
      <Head>
        <div class="page-say">
          <h1>{missing === 0 ? 'Nothing is missing' : 'What is still missing'}</h1>
          <p>
            {many(v.reports.length, 'file')} and {many(v.lines, 'line')}, up to{' '}
            {v.today ? `${Number(v.today.slice(8))} ${monthName(v.today)}` : 'no day yet'}.
            {v.currencies.length > 1
              ? ` Payouts in ${v.currencies.join(' and ')} are kept apart. The products show ${o.stored.settings.home}.`
              : ''}
          </p>
        </div>
      </Head>
      <div class="files-in">
        {v.gaps.length > 0 ? (
          <div class="sheet slip">
            <h2>Days that don’t fit together</h2>
            <ul class="asks">
              {v.gaps.map((g, i) => (
                <li key={i}>{trouble(g)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {v.strangers.length > 0 ? (
          <div class="sheet slip">
            <h2>Adverts for products that aren’t here</h2>
            <p>
              {many(v.strangers.length, 'name')} in the advert report{' '}
              {v.strangers.length === 1 ? 'fits' : 'fit'} no product:{' '}
              {[...new Set(v.strangers.map((s) => s.name))].slice(0, 4).join(', ')}. Their{' '}
              {usd(m(v.strangers.reduce((a, s) => a + s.cents, 0)))} count for the whole shop.
            </p>
          </div>
        ) : null}
        {v.unknown.length > 0 ? (
          <NotUnderstood list={v.unknown} settings={o.stored.settings} />
        ) : null}
        <Costs noCost={v.noCost} settings={o.stored.settings} />
        <Bills settings={o.stored.settings} months={v.months} />
        <FileList reports={v.reports} />
      </div>
    </section>
  );
}
/** Somebody chose a file, and it holds no sales. */
function NoPayout({ reports }: { reports: readonly e.FileReport[] }): JSX.Element {
  const known = reports.filter((r) => r.kind !== 'unknown');
  return (
    <section class="page files-page">
      <Head>
        <div class="page-say">
          <h1>{known.length > 0 ? 'The payouts are still missing' : 'This isn’t a payout file'}</h1>
          <p>
            {known.length > 0
              ? `${known.map((r) => FILE[r.kind]).join(' and ')} ${known.length === 1 ? 'is' : 'are'} here. The sales are in the payout files.`
              : 'It holds none of the columns a payout has.'}
          </p>
        </div>
      </Head>
      <div class="files-in">
        <div class="sheet slip">
          <h2>Where to find it</h2>
          <p>
            In Seller Central open Payments, then “Reports repository” or “All statements”, and
            download the flat file “V2” of each payout. It ends in .txt.
          </p>
          <Files label="Choose another" onFiles={(f) => void addFiles(f)} />
        </div>
        <FileList reports={reports} />
      </div>
    </section>
  );
}
function FileList({ reports }: { reports: readonly e.FileReport[] }): JSX.Element {
  return (
    <div class="sheet slip">
      <h2>{many(reports.length, 'file')}</h2>
      <ul class={`file-list${reports.length > 6 ? ' long' : ''}`}>
        {reports.map((r) => (
          <li key={r.name} class={r.kind === 'unknown' ? 'odd' : ''}>
            <span>
              <b>{FILE[r.kind]}</b>
              <small>
                {r.name}, {many(r.lines, 'line')}
              </small>
              {r.troubles.slice(0, 3).map((x, i) => (
                <small key={i} class="odd-say">
                  {trouble(x)}
                </small>
              ))}
              {r.troubles.length > 3 ? (
                <small class="odd-say">
                  And {many(r.troubles.length - 3, 'more like this', 'more like these')}.
                </small>
              ) : null}
              {r.notes.map((n) => (
                <small key={n.what} class="odd-say">
                  {noteSentence(n)}
                </small>
              ))}
              {r.refused.length > 0 ? (
                <small class="odd-say">
                  Not counted: line{' '}
                  {r.refused
                    .slice(0, 3)
                    .map((x) => `${x.line} (${REFUSED[x.why]})`)
                    .join(', ')}
                  {r.refused.length > 3 ? ` and ${r.refused.length - 3} more` : ''}.
                </small>
              ) : null}
            </span>
            <button
              type="button"
              class="client-off"
              aria-label={`Take out ${r.name}`}
              onClick={() => void removeFiles([r.name])}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.500 4.500l7 7M11.500 4.500l-7 7" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Costs({
  noCost,
  settings,
}: {
  noCost: readonly { sku: string; name: string; units: number }[];
  settings: e.Settings;
}): JSX.Element {
  const sheet = () =>
    download(
      'what-goods-cost.csv',
      `sku,day,units,goods,freight,duty,prep,currency,rate,name\n${noCost.map((p) => `${csvCell(p.sku)},,,,,,,USD,,${csvCell(p.name)}`).join('\n')}\n`,
      'text/csv',
    );
  return (
    <div class="sheet slip">
      <h2>
        {noCost.length === 0
          ? 'Every product has a cost'
          : `${many(noCost.length, 'product')} without a cost`}
      </h2>
      {noCost.length === 0 ? (
        <p>To change one, put in a newer sheet. Deliveries with a day are used oldest first.</p>
      ) : (
        <p>They are left out of every profit until you say what one costs, delivered to Amazon.</p>
      )}
      {Object.keys(settings.costs).length > 0 ? (
        <ul class="file-list">
          {Object.entries(settings.costs).map(([sku, c]) => (
            <li key={sku}>
              <span>
                <b>{sku}</b>
                <small>
                  {c === null ? 'no cost' : usd(c)}, typed by you
                  {c === 0 ? '. Does it really cost nothing?' : ''}
                </small>
              </span>
              <button
                type="button"
                class="client-off"
                aria-label={`Take back the cost of ${sku}`}
                onClick={() =>
                  void settle((settings) => ({
                    costs: Object.fromEntries(
                      Object.entries(settings.costs).filter(([s]) => s !== sku),
                    ),
                  }))
                }
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {noCost.length > 0 ? (
        <ul class="cost-list">
          {noCost.slice(0, 12).map((p) => (
            <li key={p.sku}>
              <label>
                <span>
                  <b>{p.name}</b>
                  <small>{many(p.units, 'sale')}</small>
                </span>
                <CostBox p={p} />
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {noCost.length > 0 ? (
        <button type="button" class="btn quiet" onClick={sheet}>
          Get a sheet to fill in
        </button>
      ) : null}
    </div>
  );
}

function CostBox({ p }: { p: { sku: string; name: string } }): JSX.Element {
  const text = useSignal('');
  return (
    <span>
      <Amount
        text={text.value}
        onText={(x) => (text.value = x)}
        aria-label={`What one ${p.name} costs`}
        onChange={() => {
          const n = typedCents(text.value);
          if (n !== null)
            void settle((settings) => ({ costs: { ...settings.costs, [p.sku]: n * 10_000 } }));
        }}
      />
    </span>
  );
}

const WAYS: readonly { id: string; label: string; keys: readonly e.Key[] }[] = [
  { id: 'freight', label: 'By size of what was sold', keys: ['bulk', 'units'] },
  { id: 'space', label: 'By room on the shelf', keys: ['space', 'bulk', 'equal'] },
  { id: 'units', label: 'By number sold', keys: ['units', 'sales'] },
  { id: 'sales', label: 'By sales', keys: ['sales', 'units'] },
];
function Bills({
  settings,
  months,
}: {
  settings: e.Settings;
  months: readonly string[];
}): JSX.Element {
  const name = useSignal('');
  const amount = useSignal('');
  const way = useSignal('freight');
  const when = useSignal('always');
  const stays = useSignal(false);
  const one = (b: e.OwnBill) => settings.bills.filter((x) => x.id === b.id);
  const shown = settings.bills.filter(
    (b, i) => settings.bills.findIndex((x) => x.id === b.id) === i,
  );
  const add = () => {
    const n = typedCents(amount.value);
    if (!name.value.trim() || n === null) return;
    // Freight that is different every month is one bill with an amount for each month.
    const known = settings.bills.find(
      (x) => x.name.toLowerCase() === name.value.trim().toLowerCase(),
    );
    const clash = settings.bills.some(
      (x) =>
        x.id === known?.id && (when.value === 'always' || x.to === null || x.from === when.value),
    );
    // The id comes from the name. The engine draws the bills in the order of their ids, so a random
    // one would give the same figures another range every time.
    const plain = `own-${encodeURIComponent(name.value.trim().toLowerCase())}`;
    let id = known && !clash ? known.id : plain;
    for (let i = 2; clash && settings.bills.some((x) => x.id === id); i++) id = `${plain}-${i}`;
    const b: e.OwnBill = {
      id,
      name: name.value.trim(),
      cents: n,
      from: when.value === 'always' ? (months[0] ?? '') : when.value,
      to: when.value === 'always' ? null : when.value,
      keys: WAYS.find((w) => w.id === way.value)?.keys ?? ['sales'],
      stays: stays.value,
      trust: 'unsure',
    };
    name.value = '';
    amount.value = '';
    void settle((settings) => ({ bills: [...settings.bills, b] }));
  };
  return (
    <div class="sheet slip">
      <h2>
        {billsUnknown.value
          ? 'Do you pay bills Amazon knows nothing about?'
          : 'Bills you pay yourself'}
      </h2>
      <p>
        Freight, rent, help. Every product carries a part, and the range shows what the way of
        splitting changes.
      </p>
      <ul class="file-list">
        {shown.map((b) => {
          const all = one(b);
          return (
            <li key={b.id}>
              <span>
                <b>{b.name}</b>
                <small>
                  {all.length > 1
                    ? `${all.length} months, ${usd(m(all.reduce((a, x) => a + x.cents, 0)))} together`
                    : `${usd(m(b.cents))} ${b.to === null ? 'every month' : `in ${monthName(b.from)}`}`}
                  , {keyWords[b.keys[0] ?? 'sales']}
                </small>
              </span>
              <button
                type="button"
                class="client-off"
                aria-label={`Take out ${b.name}`}
                onClick={() =>
                  void settle((settings) => ({
                    bills: settings.bills.filter((x) => x.id !== b.id),
                  }))
                }
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.500 4.500l7 7M11.500 4.500l-7 7" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
      <form
        class="bill-form"
        onSubmit={(ev) => {
          ev.preventDefault();
          add();
        }}
      >
        <label class="field">
          <span>What is it?</span>
          <span class="box-in">
            <input
              value={name.value}
              placeholder="Sea freight"
              onInput={(ev) => (name.value = ev.currentTarget.value)}
            />
          </span>
        </label>
        <label class="field">
          <span>How much?</span>
          <Amount text={amount.value} onText={(x) => (amount.value = x)} />
        </label>
        <label class="field">
          <span>When?</span>
          <select value={when.value} onChange={(ev) => (when.value = ev.currentTarget.value)}>
            <option value="always">Every month</option>
            {months.map((x) => (
              <option key={x} value={x}>
                {monthName(x)} {x.slice(0, 4)}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span>Split it</span>
          <select value={way.value} onChange={(ev) => (way.value = ev.currentTarget.value)}>
            {WAYS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={stays.value}
            onChange={(ev) => (stays.value = ev.currentTarget.checked)}
          />
          <span>It has to be paid with one product less, too</span>
        </label>
        <button
          class="btn"
          type="submit"
          disabled={!name.value.trim() || typedCents(amount.value) === null}
        >
          Add it
        </button>
      </form>
    </div>
  );
}

/** Lines the engine hasn't seen before. They wait here in the open until a person places them. */
function NotUnderstood({
  list,
  settings,
}: {
  list: readonly e.Unknown[];
  settings: e.Settings;
}): JSX.Element {
  return (
    <div class="sheet slip">
      <h2>Not understood yet</h2>
      <p>
        Amazon sometimes invents a new kind of line. Say what it is, and it is counted from then on.
        Until then it stands here and in no product.
      </p>
      <ul class="cost-list unknown">
        {list.map((u) => {
          const id = `${u.transaction}|${u.type}|${u.line}`;
          return (
            <li key={id + u.currency}>
              <label>
                <span>
                  <b>{u.line || u.type || u.transaction}</b>
                  <small>
                    {u.transaction}, {many(u.lines, 'line')}, {usd(m(u.cents))}
                  </small>
                </span>
                <select
                  aria-label={`What ${u.line || u.transaction} is`}
                  value={settings.understood[id] ?? ''}
                  onChange={(ev) =>
                    void settle((settings) => ({
                      understood: { ...settings.understood, [id]: ev.currentTarget.value },
                    }))
                  }
                >
                  <option value="">I don’t know</option>
                  {(Object.entries(PLACE) as [e.Place, string][]).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
