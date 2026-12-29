import { signal, useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { Mark } from '../harbour/Frame.tsx';
import { phone } from '../harbour/look.ts';
import { Water, type Afloat } from '../harbour/Water.tsx';
import { whole as money } from '../words.ts';
import {
  address,
  busy,
  enter,
  follow,
  forget,
  forgetAll,
  isSample,
  listed,
  lock,
  lockUp,
  newClient,
  problem,
  sampleAgency,
  unlock,
  type Listed,
} from './state.ts';
import { monthName, needs, percent } from './words.ts';

export const Files = (p: {
  label: string;
  quiet?: boolean;
  onFiles: (f: FileList) => void;
}): JSX.Element => (
  <label class={`btn${p.quiet ? ' quiet' : ''}`}>
    {p.label}
    <input
      type="file"
      multiple
      class="hide"
      accept=".txt,.csv,.tsv,.xlsx"
      onChange={(ev) => {
        const l = ev.currentTarget.files;
        if (l?.length) p.onFiles(l);
        ev.currentTarget.value = '';
      }}
    />
  </label>
);
export const Problem = (): JSX.Element | null =>
  problem.value ? (
    <p class="problem" role="alert">
      {problem.value}
    </p>
  ) : null;

const come = (id: string) => void enter(id).then(() => history.pushState(null, '', address()));

const SHOWN: readonly Afloat[] = [
  {
    id: 'a',
    price: 2400,
    share: 0.14,
    loads: [
      { id: '1', cents: 1500, kind: 'measured' },
      { id: '2', cents: 420, kind: 'shared' },
      { id: '3', cents: 140, kind: 'assumed' },
    ],
  },
  {
    id: 'b',
    price: 1900,
    share: -0.03,
    loads: [
      { id: '1', cents: 1240, kind: 'measured' },
      { id: '2', cents: 500, kind: 'shared' },
      { id: '3', cents: 210, kind: 'assumed' },
    ],
  },
];

/** Before any client is open. */
export function Door(): JSX.Element {
  return (
    <section class="door">
      <Water
        sun={phone.value ? [0.8, 0.93] : [0.5, 0.36]}
        ships={phone.value ? SHOWN.slice(0, 1) : SHOWN}
        water={0.56}
        from={0.02}
        to={phone.value ? 0.98 : 0.6}
        label="Two cargo ships. What stays above the water is what is left of the sales."
      />
      <div class="door-say">
        <h1>What every Amazon sale really leaves</h1>
        <p>
          Put in the payout files Amazon gives you. Every line finds its place, and every answer
          says how sure it is.
        </p>
      </div>
      <div class="sheet drop">
        {lock.value === 'locked' && !aside.value ? <Unlock /> : <First />}
        {busy.value ? null : <Problem />}
      </div>
    </section>
  );
}
/** Somebody wants to use the page without opening what is kept in it. */
const aside = signal(false);
function First(): JSX.Element {
  return (
    <>
      <h2>Start with one client, or your own shop</h2>
      <ol class="needs">
        <li>
          <b>Payouts</b>
          <span>Seller Central, Payments, Reports. The flat file “V2”, as many as you like.</span>
        </li>
        <li>
          <b>What goods cost</b>
          <span>A sheet with a SKU and a cost. Dates and freight if you have them.</span>
        </li>
        <li>
          <b>Better with</b>
          <span>Fee Preview for the sizes, adverts by product, customer returns.</span>
        </li>
      </ol>
      <div class="acts">
        <Files
          label="Choose files"
          onFiles={(f) =>
            void newClient('New client', f).then(() => history.pushState(null, '', address()))
          }
        />
        <button type="button" class="btn quiet" onClick={() => void sampleAgency()}>
          Look around in a sample agency
        </button>
      </div>
      <p class="small">
        You can also drop them anywhere on this page. Nothing is sent anywhere. The page isn’t
        allowed to connect to anything.
      </p>
    </>
  );
}
function Unlock(): JSX.Element {
  const text = useSignal('');
  const sure = useSignal(false);
  return (
    <form
      class="stack"
      onSubmit={(ev) => {
        ev.preventDefault();
        void unlock(text.value).then((ok) => (ok ? follow() : undefined));
      }}
    >
      <h2>Your clients are locked</h2>
      <p>They are kept in this browser, each with a key of its own.</p>
      <label class="field">
        <span>Passphrase</span>
        <span class="box-in">
          <input
            type="password"
            autocomplete="current-password"
            value={text.value}
            onInput={(ev) => (text.value = ev.currentTarget.value)}
          />
        </span>
      </label>
      <div class="acts">
        <button class="btn" type="submit" disabled={text.value === ''}>
          Open them
        </button>
        <button type="button" class="btn quiet" onClick={() => void sampleAgency()}>
          Look around in a sample agency
        </button>
      </div>
      <p class="small">Nobody can get in without it, and nobody can send you a new one.</p>
      {sure.value ? (
        <div class="find-out">
          <p>
            Everything kept in this browser is deleted, for every client. Your original files on the
            disk stay. This can’t be undone.
          </p>
          <div class="acts">
            <button type="button" class="btn" onClick={() => void forgetAll()}>
              Delete all of it
            </button>
            <button type="button" class="btn quiet" onClick={() => (sure.value = false)}>
              Leave it
            </button>
          </div>
        </div>
      ) : (
        <p class="walk">
          <button type="button" class="link" onClick={() => (aside.value = true)}>
            Use my files without opening them
          </button>
          <button type="button" class="link" onClick={() => (sure.value = true)}>
            I forgot it, start again
          </button>
        </p>
      )}
    </form>
  );
}

const urgency = (c: Listed): number =>
  c.summary
    ? c.summary.gaps * 1000 +
      c.summary.noCost * 100 +
      c.summary.unknown * 50 +
      c.summary.loses * 10 +
      c.summary.looks
    : 1e9;
/** A ship for a client: what a month took of a hundred dollars, and what is left. */
const shipOf = (c: Listed): Afloat | null => {
  const s = c.summary;
  if (!s || s.sales <= 0) return null;
  const part = (m: number) => Math.max(0, Math.round((m / s.sales) * 2000));
  return {
    id: c.id,
    price: 2000,
    share: s.left.best / s.sales,
    loads: [
      { id: 'measured', cents: part(s.mix.measured), kind: 'measured' },
      { id: 'shared', cents: part(s.mix.shared), kind: 'shared' },
      { id: 'assumed', cents: part(s.mix.assumed), kind: 'assumed' },
    ],
  };
};

/** The morning view. It knows a few lines about each client and opens none of them. */
export function Clients(): JSX.Element {
  const list = [...listed.value].sort(
    (a, b) => urgency(b) - urgency(a) || a.name.localeCompare(b.name),
  );
  const coming = busy.value?.startsWith('Making') ?? false;
  const ships = list.slice(0, phone.value ? 2 : 6).flatMap((c) => shipOf(c) ?? []);
  const busyOnes = list.filter((c) => c.summary && needs(c.summary).length > 0).length;
  const naming = useSignal(false);
  const [first, ...rest] = list;
  // One client leads when it needs something. Otherwise all are alike.
  const lead = !coming && first?.summary && needs(first.summary).length > 0 ? first : null;
  return (
    <section class="clients">
      {ships.length > 0 ? (
        <Water
          ships={ships}
          water={0.6}
          from={0.015}
          to={0.985}
          scale={phone.value ? 0.8 : ships.length > 4 ? 0.5 : 0.72}
          label={`${ships.length} clients as ships. The deeper one lies, the less is left.`}
        />
      ) : null}
      <div class="clients-say">
        <h1>
          {coming
            ? 'Six ships are coming in'
            : busyOnes === 0
              ? 'Nothing is waiting for you'
              : `${busyOnes} of ${list.length} clients need a look`}
        </h1>
        <div class="acts">
          <button
            type="button"
            class="btn"
            onClick={() => (naming.value = !naming.value)}
            aria-expanded={naming.value}
          >
            Add a client
          </button>
          {lock.value === 'open' ? (
            <button type="button" class="btn quiet" onClick={() => lockUp()}>
              Lock
            </button>
          ) : null}
        </div>
      </div>
      {ships.length > 0 ? (
        <ol class="ship-names" style={{ '--n': ships.length }}>
          {ships.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => come(s.id)}>
                {list.find((c) => c.id === s.id)?.name}
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <div class="clients-in">
        {naming.value ? <NewClient /> : null}
        <Problem />
        {lead ? <Lead c={lead} /> : null}
        <ul class="sheet client-list">
          {(lead ? rest : list).map((c) => (
            <ClientRow key={c.id} c={c} />
          ))}
        </ul>
        {isSample.value ? (
          <p class="small">
            Demo clients, with files in Amazon’s own layout. Yours look the same once their files
            are in. Close the page and they are gone.
          </p>
        ) : null}
      </div>
    </section>
  );
}
/** The client that needs somebody most, with the reason in a sentence. */
function Lead({ c }: { c: Listed }): JSX.Element {
  const s = c.summary;
  if (!s) return <span />;
  const [one, ...more] = needs(s);
  return (
    <div class="sheet lead-client client">
      <button type="button" onClick={() => come(c.id)}>
        <Mark
          size={84}
          share={markOf(s)}
          low={markOf(s, s.left.low)}
          high={markOf(s, s.left.high)}
        />
        <span class="lead-say">
          <b class="client-title">{c.name}</b>
          <span>
            {one}
            {more.length > 0 ? `, ${more.slice(0, 2).join(', ')}` : ''}. {monthName(s.month)}{' '}
            {s.left.best >= 0 ? 'left' : 'cost'} {money(Math.abs(s.left.best))}
            {s.gap ? ' so far, with a payout missing' : ''}
            {s.versusLast !== null && !s.held && !s.gap
              ? `, ${money(Math.abs(s.versusLast) * 10_000)} ${s.versusLast < 0 ? 'less' : 'more'} than the month before`
              : ''}
            .
          </span>
        </span>
        <span class="lead-money num">{money(s.left.best)}</span>
      </button>
      <Remove c={c} />
    </div>
  );
}
/** A fifth of the sales fills the mark. */
const markOf = (s: NonNullable<Listed['summary']>, x: number = s.left.best): number =>
  s.sales > 0 ? Math.max(-0.4, Math.min(0.5, x / s.sales)) : 0;
function NewClient(): JSX.Element {
  const name = useSignal('');
  return (
    <div class="sheet slip add-client">
      <label class="field">
        <span>What is this client called?</span>
        <span class="box-in">
          <input
            autocomplete="off"
            value={name.value}
            onInput={(ev) => (name.value = ev.currentTarget.value)}
          />
        </span>
      </label>
      <p class="small">
        The payouts, and what the goods cost. Fee Preview, adverts and returns make it better.
      </p>
      <Files
        label="Choose their files"
        onFiles={(f) =>
          void newClient(name.value.trim() || 'New client', f).then(() =>
            history.pushState(null, '', address()),
          )
        }
      />
    </div>
  );
}
function ClientRow({ c }: { c: Listed }): JSX.Element {
  const s = c.summary;
  const todo = s ? needs(s) : [];
  return (
    <li class="client">
      <button type="button" class="client-open" onClick={() => come(c.id)}>
        <Mark
          size={44}
          fine={false}
          share={s ? markOf(s) : 0}
          low={s ? markOf(s, s.left.low) : undefined}
          high={s ? markOf(s, s.left.high) : undefined}
          fog={!s}
        />
        <span class="client-name">
          <b class="client-title">{c.name}</b>
          <small>
            {s
              ? `${monthName(s.month)}, ${s.finished >= 0.99 ? 'finished' : `${percent(s.finished)} finished`}`
              : c.kept
                ? 'Not opened yet'
                : 'Only in this tab'}
          </small>
        </span>
        {s ? (
          <span class="client-left">
            <b class="num">{money(s.left.best)}</b>
            <small class="num">
              between {money(s.left.low)} and {money(s.left.high)}
            </small>
          </span>
        ) : (
          <span />
        )}
        <span class="client-todo">
          {todo.length > 0
            ? todo.slice(0, 3).join(', ')
            : s && s.left.best < 0
              ? 'Lost money, and nothing in the files is missing'
              : 'Nothing to do'}
        </span>
      </button>
      <Remove c={c} />
    </li>
  );
}
function Remove({ c }: { c: Listed }): JSX.Element | null {
  const sure = useSignal(false);
  if (!c.kept && isSample.value) return null;
  return sure.value ? (
    <span class="sure">
      Delete {c.name}, with all files and costs?
      <button type="button" class="link" onClick={() => void forget(c.id)}>
        Delete for good
      </button>
      <button type="button" class="link" onClick={() => (sure.value = false)}>
        Keep it
      </button>
    </span>
  ) : (
    <button
      type="button"
      class="client-off"
      aria-label={`Delete ${c.name}`}
      onClick={() => (sure.value = true)}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
      </svg>
    </button>
  );
}
