import { useSignal } from '@preact/signals';
import type { ComponentChildren, JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import type * as e from '@pennytold/engine';
import type { Micros } from '@pennytold/fees';
import { Mark } from '../harbour/Frame.tsx';
import { ShoreList, type Column } from '../harbour/ShoreList.tsx';
import type { Tide } from '../harbour/shore.ts';
import { cents, many, say, short, usd, whole } from '../words.ts';
import { DropBox } from './DropBox.tsx';
import { sharePage } from './share.ts';
import {
  ads,
  clear,
  client,
  costSheet,
  files,
  isPast,
  isSample,
  opened,
  pile,
  removeFile,
  returns,
  search,
  select,
  selected,
  setCost,
  setDefaults,
  sheet,
  sort,
  strangers,
  tally,
  tried,
  tryPrice,
  view,
  rows as allRows,
  type Pile,
  type Sort,
} from './state.ts';
import { boxSentence, closeSentence, headline, KIND, noteSentence, PILE, signed } from './words.ts';
import type { Row } from './worker.ts';

const SORTS: readonly { by: Sort; label: string; up: boolean }[] = [
  { by: 'first', label: 'Look at these first', up: true },
  { by: 'month', label: 'Costs you most', up: true },
  { by: 'left', label: 'What is left', up: true },
  { by: 'change', label: 'Biggest change', up: true },
  { by: 'box', label: 'Nearly a smaller box', up: true },
  { by: 'name', label: 'Name', up: true },
];
const ORDER: readonly Pile[] = ['nowLosing', 'alreadyLosing', 'thinner', 'fine', 'cantTell'];
/** The strip between the two waterlines is what the tide took. */
const tideOf = (r: Row): Tide | null =>
  r.after === null || r.before === null
    ? null
    : [cents(Math.min(r.after, r.before)), cents(r.after), cents(Math.max(r.after, r.before))];

const COLUMNS: readonly Column<Row>[] = [
  {
    key: 'left',
    label: 'Left',
    width: 88,
    right: true,
    cell: (r) => (r.after === null ? '' : usd(r.after)),
  },
  {
    key: 'change',
    label: 'Change',
    width: 82,
    right: true,
    cell: (r) => (r.change === null ? '' : signed(r.change)),
  },
  {
    key: 'month',
    label: 'Per month',
    width: 88,
    right: true,
    from: 760,
    cell: (r) => (r.perMonth === null ? '' : whole(r.perMonth)),
  },
  {
    key: 'pile',
    label: 'What happens',
    width: 112,
    grows: true,
    cell: (r) => PILE[r.pile].label,
  },
  {
    key: 'price',
    label: 'Price',
    width: 78,
    right: true,
    from: 1060,
    cell: (r) => (r.price === null ? '' : usd(r.price)),
  },
];

export function Result(): JSX.Element {
  const list = view.value;
  const t = tally.value;
  const full = useSignal(false);
  const order = `${sort.value.by}${sort.value.up}|${pile.value}|${search.value}`;
  const open = opened.value;
  return (
    <section class="result">
      <div class="result-top">
        <div class="result-say">
          <h1>{t ? headline(t, isPast) : 'Working it out'}</h1>
          <p>{t ? <Summary t={t} /> : null}</p>
        </div>
        <div class="acts">
          <button type="button" class="btn" onClick={() => void sharePage()}>
            Make a page to send
          </button>
          <button type="button" class="btn quiet" onClick={sheet}>
            Download the sheet
          </button>
        </div>
      </div>
      <Files />
      <div class="tools">
        <div class="pills groups" role="group" aria-label="Show only">
          <button
            type="button"
            aria-pressed={pile.value === null}
            onClick={() => (pile.value = null)}
          >
            All <b class="num">{t?.count.toLocaleString('en-US')}</b>
          </button>
          {ORDER.filter((p) => (t?.piles[p] ?? 0) > 0).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={pile.value === p}
              title={PILE[p].says}
              onClick={() => (pile.value = p)}
            >
              {PILE[p].label} <b class="num">{t?.piles[p].toLocaleString('en-US')}</b>
            </button>
          ))}
        </div>
        <Find />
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
              onClick={() => (sort.value = { by: s.by, up: on ? !sort.value.up : s.up })}
            >
              {s.label}
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 9.5l4-4 4 4" />
              </svg>
            </button>
          );
        })}
      </div>
      <ShoreList
        rows={list}
        id={(r) => r.id}
        name={(r) => r.name}
        note={(r) => PILE[r.pile].label}
        tide={tideOf}
        columns={COLUMNS}
        selected={selected.value}
        onSelect={select}
        onOpen={(id) => {
          select(id);
          full.value = true;
        }}
        label="Products and what is left of one sale"
        order={order}
        empty={
          <p>
            No product fits.{' '}
            <button
              type="button"
              class="link"
              onClick={() => {
                search.value = '';
                pile.value = null;
              }}
            >
              Show all of them
            </button>
          </p>
        }
      />
      <aside class={`sheet detail${full.value ? ' full' : ''}`} aria-label="The selected product">
        <button type="button" class="btn quiet back" onClick={() => (full.value = false)}>
          Back to the list
        </button>
        {open ? <Detail key={open.item.id} c={open} /> : <p class="small">Choose a product.</p>}
      </aside>
    </section>
  );
}

function Summary({ t }: { t: e.Tally }): JSX.Element {
  const known = t.count - t.piles.cantTell;
  const yearly = t.perMonth * 12;
  return (
    <>
      {isSample.value ? 'This is an invented shop. ' : ''}
      {t.withSales > 0
        ? `Together the new fees ${t.perMonth < 0 ? 'take' : 'leave you'} about ${whole(Math.abs(t.perMonth))} ${t.perMonth < 0 ? '' : 'more '}a month, or ${whole(Math.abs(yearly))} a year, if you sell as much as now.`
        : `${many(known, 'product')} checked.`}
      {t.piles.alreadyLosing > 0
        ? ` ${many(t.piles.alreadyLosing, 'product')} lost money before the change too.`
        : ''}
      {t.amazonAgrees + t.amazonDiffers > 0
        ? t.amazonDiffers === 0
          ? ` Every fee agrees with Amazon’s own estimate in your file.`
          : ` ${many(t.amazonAgrees, 'fee')} agree with Amazon’s own estimate in your file, ${t.amazonDiffers.toLocaleString('en-US')} don’t.`
        : ''}
    </>
  );
}

function Find(): JSX.Element {
  return (
    <label class="find">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6" />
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
  );
}

/** What was read, what was odd about it, and the two things nobody measured. */
function Files(): JSX.Element {
  const missing = tally.value?.piles.cantTell ?? 0;
  const noCost = useMemo(
    () => allRows.value.filter((r) => r.missing.includes('cost')).length,
    [allRows.value],
  );
  const notes = files.value.flatMap((f) => f.notes);
  const more = useSignal(false);
  const pc = (s: string) => {
    const n = Number(s.replace(',', '.'));
    return s.trim() === '' || !Number.isFinite(n) || n < 0 ? null : Math.min(100, n) / 100;
  };
  return (
    <div class="filebar">
      <ul class="chips">
        {files.value.map((f) => (
          <li key={f.name} class={f.kind === 'unknown' ? 'odd' : ''}>
            <span>
              {KIND[f.kind]}
              <small> {f.kind === 'unknown' ? f.name : many(f.rows, 'line')}</small>
            </span>
            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              onClick={() => removeFile(f.name)}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
              </svg>
            </button>
          </li>
        ))}
        <li class="plain">
          <button
            type="button"
            onClick={() => (more.value = !more.value)}
            aria-expanded={more.value}
          >
            {more.value ? 'Close' : 'Add files and assumptions'}
          </button>
        </li>
        <li class="plain">
          <button type="button" onClick={clear}>
            Start again
          </button>
        </li>
        {noCost > 0 ? (
          <li class="plain need">
            <span>
              {many(noCost, 'product')} {noCost === 1 ? 'has' : 'have'} no cost.
            </span>
            <button type="button" onClick={costSheet}>
              Get a sheet to fill in
            </button>
          </li>
        ) : null}
      </ul>
      {notes.length > 0 || strangers.value.length > 0 || missing > noCost ? (
        <ul class="notes">
          {notes.map((n) => (
            <li key={n.what}>{noteSentence(n)}</li>
          ))}
          {strangers.value.length > 0 ? (
            <li>
              {many(strangers.value.length, 'line')} of your cost sheet fit no product:{' '}
              {strangers.value.slice(0, 4).join(', ')}.
            </li>
          ) : null}
        </ul>
      ) : null}
      {more.value ? (
        <div class="more">
          <DropBox />
          <div class="sheet assume">
            <h2>Two things nobody measured</h2>
            <p class="small">
              Leave them empty and they aren’t counted. A figure in your own sheet is stronger than
              these.
            </p>
            <label class="field">
              <span>Ads take this much of the price</span>
              <span class="box-in">
                <input
                  inputMode="decimal"
                  value={ads.value === null ? '' : String(short(ads.value * 100))}
                  onChange={(ev) => setDefaults(pc(ev.currentTarget.value), returns.value)}
                />
                <i>%</i>
              </span>
            </label>
            <label class="field">
              <span>This many sales come back</span>
              <span class="box-in">
                <input
                  inputMode="decimal"
                  value={returns.value === null ? '' : String(short(returns.value * 100))}
                  onChange={(ev) => setDefaults(ads.value, pc(ev.currentTarget.value))}
                />
                <i>%</i>
              </span>
            </label>
            <label class="field">
              <span>Name on the page you send</span>
              <span class="box-in">
                <input
                  value={client.value}
                  placeholder="Hollow Pine"
                  onInput={(ev) => (client.value = ev.currentTarget.value)}
                />
              </span>
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Detail({ c }: { c: e.Checked }): JSX.Element {
  const { item, before, today, after } = c;
  const left = after?.left ?? null;
  const share = (m: Micros | null | undefined) =>
    item.price && m !== null && m !== undefined ? m / item.price : 0;
  const priceless = item.price === null || !item.parcel;
  return (
    <div class="detail-in">
      <div class="detail-head">
        <Mark
          size={132}
          share={share(left)}
          low={left === null ? undefined : share(Math.min(left, before?.left ?? left))}
          high={left === null ? undefined : share(Math.max(left, before?.left ?? left))}
          fog={left === null}
        />
        <div>
          <h2>{item.name}</h2>
          <p class="small">
            {item.id}
            {item.asin ? `, ${item.asin}` : ''}
          </p>
          {left === null ? (
            <p class="lead">
              {c.change !== null && c.change < 0
                ? `The new fees take ${say(c.change)} more of each sale.`
                : 'What is left can’t be worked out yet.'}
            </p>
          ) : (
            <p class="lead">
              {left >= 0 ? 'You keep ' : 'You lose '}
              <b class="num">{say(left)}</b> {left >= 0 ? 'of every sale.' : 'on every sale.'}
            </p>
          )}
        </div>
      </div>
      {priceless ? (
        <p>The file has no {c.missing.filter((m) => m !== 'cost').join(' and no ')} for it.</p>
      ) : null}
      {c.missing.includes('cost') && !priceless ? <CostField id={item.id} /> : null}
      <Todo c={c} />
      {!priceless ? <TryPrice c={c} /> : null}
      {before && today && after ? <Three before={before} today={today} after={after} /> : null}
      <p class="small">
        {c.amazon === 'agrees'
          ? 'Both delivery fees agree with Amazon’s own estimate in your file.'
          : c.amazon === 'differs'
            ? `Amazon’s own estimate for today is ${usd(item.amazonNow ?? 0)}, ours is ${usd(today?.delivery.total ?? 0)}. The size in your file may have changed since it was made.`
            : ''}
      </p>
    </div>
  );
}

function CostField({ id }: { id: string }): JSX.Element {
  const text = useSignal('');
  const keep = () => {
    const n = Number(text.value.trim().replace(/^\$/, '').replace(',', '.'));
    if (text.value.trim() !== '' && Number.isFinite(n) && n >= 0)
      setCost(id, Math.round(n * 100) * 10_000);
  };
  return (
    <form
      class="ask"
      onSubmit={(ev) => {
        ev.preventDefault();
        keep();
      }}
    >
      <label class="field">
        <span>What does one cost you, delivered to Amazon?</span>
        <span class="box-in">
          <i>$</i>
          <input
            inputMode="decimal"
            value={text.value}
            onInput={(ev) => (text.value = ev.currentTarget.value)}
          />
        </span>
      </label>
      <button class="btn" type="submit">
        Count it
      </button>
    </form>
  );
}

function Three(p: { before: e.Sale; today: e.Sale; after: e.Sale }): JSX.Element {
  const cols = isPast ? [p.before, p.after] : [p.before, p.today, p.after];
  const line = (label: ComponentChildren, f: (s: e.Sale) => Micros | null, cls = '') => {
    const v = cols.map(f);
    if (v.every((x) => x === 0)) return null;
    return (
      <tr class={cls} data-hard={cls ? 'one rounded row made of cells' : undefined}>
        <th scope="row">{label}</th>
        {v.map((x, i) => (
          <td key={i} class={`num${i === cols.length - 1 && x !== v[0] ? ' moved' : ''}`}>
            {x === null ? '?' : usd(x).replace('$', '')}
          </td>
        ))}
      </tr>
    );
  };
  return (
    <table class="three">
      <thead>
        <tr>
          <td>In dollars</td>
          <th scope="col">Last spring</th>
          {isPast ? null : <th scope="col">Today</th>}
          <th scope="col">{isPast ? 'Now' : '15 Jan'}</th>
        </tr>
      </thead>
      <tbody>
        {line('Price', (s) => s.price)}
        {line('Your goods', (s) => (s.maker === null ? null : -s.maker))}
        {line('Amazon’s commission', (s) => -s.commission)}
        {line('Packing and delivery', (s) => -s.delivery.total)}
        {line(
          <>Shelf{p.after.shelfSurety === 'assumed' ? <small> about</small> : null}</>,
          (s) => -s.shelf,
        )}
        {line('Ads', (s) => -s.adverts)}
        {line(
          <>
            Returns<small> about</small>
          </>,
          (s) => -s.returns,
        )}
        {line('What is left', (s) => s.left, 'sum')}
      </tbody>
    </table>
  );
}

function TryPrice({ c }: { c: e.Checked }): JSX.Element | null {
  const price = c.item.price;
  if (price === null) return null;
  const low = Math.max(1, Math.floor((price * 0.7) / 1e6));
  const high = Math.ceil((price * 1.5) / 1e6) + 1;
  const now = tried.value?.price ?? price;
  const s = tried.value?.sale ?? c.after;
  const left = s?.left ?? null;
  return (
    <div class="try">
      <label>
        <span>Try a price</span>
        <output class="num">{usd(now)}</output>
        <input
          type="range"
          min={low * 100}
          max={high * 100}
          step={1}
          value={Math.round(now / 10_000)}
          aria-valuetext={`${usd(now)}${left === null ? '' : left >= 0 ? `, ${say(left)} left` : `, ${say(left)} lost`}`}
          onInput={(ev) => tryPrice(Number(ev.currentTarget.value) * 10_000)}
        />
      </label>
      <p>
        {left === null
          ? `Before the cost of the goods, ${usd(s?.beforeCost ?? 0)} would be left.`
          : left >= 0
            ? `You would keep ${say(left)}.`
            : `You would lose ${say(left)}.`}
      </p>
    </div>
  );
}

/** What the numbers offer. Each line is worked out with the real fee table for this product. */
function Todo({ c }: { c: e.Checked }): JSX.Element | null {
  const list: { key: string; text: string }[] = [];
  const add = (key: string, text: string) => list.push({ key, text });
  for (const b of c.boxes.slice(0, 2)) add(`box${b.what}${b.to}`, boxSentence(b));
  if (c.breakEven !== null) add('even', `Nothing is lost from ${usd(c.breakEven)} up.`);
  if (c.restore !== null)
    add('restore', `At ${usd(c.restore)} you keep what you kept last spring.`);
  if (c.below)
    add(
      'below',
      `At ${usd(c.below.price)} a fee step falls away and you keep ${say(c.below.more)} more, although the price is lower.`,
    );
  if (c.mostForAds !== null && c.mostForAds > 0)
    add('ads', `Ads can cost up to ${say(c.mostForAds)} a sale before nothing is left.`);
  if (c.pair)
    add(
      'pair',
      `Sold ${c.pair.quantity === 2 ? 'two' : 'three'} at a time with 5% off, you keep ${say(c.pair.perUnit)} more on each.`,
    );
  if (c.oldStock && c.oldStock.after !== c.oldStock.before)
    add(
      'old',
      `${many(c.oldStock.units, 'unit')} ${c.oldStock.units === 1 ? 'has' : 'have'} been there for more than six months. From February they cost ${usd(c.oldStock.after)} a month instead of ${usd(c.oldStock.before)}.`,
    );
  if (c.close) add('close', closeSentence(c.close));
  if (c.wrapping > 0)
    add(
      'wrap',
      `If it can’t travel in its own box, Amazon adds ${usd(c.wrapping)} for wrapping. That isn’t counted here.`,
    );
  if (list.length === 0) return null;
  return (
    <div class="todo">
      <h3>What the numbers offer</h3>
      <ul>
        {list.map((l) => (
          <li key={l.key}>{l.text}</li>
        ))}
      </ul>
    </div>
  );
}
