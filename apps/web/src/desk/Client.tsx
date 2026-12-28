import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { many } from '../words.ts';
import { Books } from './Books.tsx';
import { Cash } from './Cash.tsx';
import { Files, Problem } from './Door.tsx';
import { FilesView } from './FilesView.tsx';
import { LetterView } from './Letter.tsx';
import { Looks } from './Looks.tsx';
import { Product } from './Product.tsx';
import { Products } from './Products.tsx';
import {
  addFiles,
  busy,
  foreign,
  go,
  isSample,
  keep,
  leave,
  lock,
  month,
  open,
  removeFiles,
  showMonth,
  TABS,
  tab,
  whole,
} from './state.ts';
import { monthName } from './words.ts';

export function MonthPick(): JSX.Element | null {
  const months = open.value?.over.months.slice(-7) ?? [];
  if (months.length < 2) return null;
  return (
    <div class="pills soft months" role="group" aria-label="Month">
      {months.map((x) => (
        <button
          key={x}
          type="button"
          aria-pressed={x === month.value}
          onClick={() => void showMonth(x)}
        >
          {monthName(x)}
        </button>
      ))}
    </div>
  );
}

/** One open client. Its name is always in sight, so nobody reads the wrong one. */
export function ClientView(): JSX.Element {
  const o = open.value;
  if (!o) return <span />;
  const t = tab.value;
  const away = () => {
    leave();
    history.pushState(null, '', location.pathname);
  };
  return (
    <div class="client-view">
      <div class="client-bar">
        <button type="button" class="link" onClick={away}>
          All clients
        </button>
        <b>{o.name}</b>
        <nav class="pills soft" aria-label={`Pages of ${o.name}`}>
          {TABS.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-current={t === x.id ? 'page' : undefined}
              onClick={() => go({ tab: x.id })}
            >
              {x.label}
              {x.id === 'files' &&
              o.over.noCost.length + o.over.unknown.length + o.over.gaps.length > 0 ? (
                <i class="count">
                  {o.over.noCost.length + o.over.unknown.length + o.over.gaps.length}
                </i>
              ) : null}
            </button>
          ))}
        </nav>
        <Files label="Add files" quiet onFiles={(f) => void addFiles(f)} />
      </div>
      <Problem />
      {foreign.value ? <Foreign /> : null}
      {!o.kept && !isSample.value ? <Keep name={o.name} /> : null}
      {t === 'products' ? (
        whole.value ? (
          <Product />
        ) : (
          <Products />
        )
      ) : t === 'cash' ? (
        <Cash />
      ) : t === 'look' ? (
        <Looks />
      ) : t === 'letter' ? (
        <LetterView />
      ) : t === 'books' ? (
        <Books />
      ) : (
        <FilesView />
      )}
    </div>
  );
}
/** A file that shares no product with this client is probably somebody else's. */
function Foreign(): JSX.Element {
  const f = foreign.value;
  if (!f) return <span />;
  return (
    <div class="sheet notice" role="alert">
      <p>
        <b>Is this really {open.value?.name}?</b> {many(f.files.length, 'file')}{' '}
        {f.files.length === 1 ? 'has' : 'have'} no product in common with what was here:{' '}
        {f.files.slice(0, 3).join(', ')}.
      </p>
      <div class="acts">
        <button type="button" class="btn" onClick={() => void removeFiles(f.files)}>
          Take {f.files.length === 1 ? 'it' : 'them'} out again
        </button>
        <button type="button" class="btn quiet" onClick={() => (foreign.value = null)}>
          It’s right, new products
        </button>
      </div>
    </div>
  );
}
function Keep({ name }: { name: string }): JSX.Element {
  const show = useSignal(false);
  const called = useSignal(name === 'New client' ? '' : name);
  const pass = useSignal('');
  const again = useSignal('');
  const ask = lock.value !== 'open';
  const first = lock.value === 'none';
  const good =
    called.value.trim() !== '' &&
    (!ask || (pass.value.length >= (first ? 10 : 1) && (!first || pass.value === again.value)));
  if (!show.value)
    return (
      <div class="notice plain">
        <p>This client is only in this tab. Close it, and everything is gone.</p>
        <button type="button" class="btn quiet" onClick={() => (show.value = true)}>
          Keep it on this computer
        </button>
      </div>
    );
  return (
    <form
      class="sheet notice keep"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (good) void keep(called.value.trim(), ask ? pass.value : null);
      }}
    >
      <label class="field">
        <span>Name of the client</span>
        <span class="box-in">
          <input
            autocomplete="off"
            name="called"
            value={called.value}
            onInput={(ev) => (called.value = ev.currentTarget.value)}
          />
        </span>
      </label>
      {/* Browsers offer to remember what stands before a passphrase. This keeps the client's name out. */}
      <input
        class="hide"
        type="text"
        name="username"
        autocomplete="username"
        value="Pennytold"
        tabIndex={-1}
        aria-hidden="true"
        readOnly
      />
      {ask ? (
        <label class="field">
          <span>{first ? 'A passphrase, 10 letters or more' : 'Your passphrase'}</span>
          <span class="box-in">
            <input
              type="password"
              autocomplete={first ? 'new-password' : 'current-password'}
              value={pass.value}
              onInput={(ev) => (pass.value = ev.currentTarget.value)}
            />
          </span>
        </label>
      ) : null}
      {first ? (
        <label class="field">
          <span>The same again</span>
          <span class="box-in">
            <input
              type="password"
              autocomplete="new-password"
              value={again.value}
              onInput={(ev) => (again.value = ev.currentTarget.value)}
            />
          </span>
        </label>
      ) : null}
      <button class="btn" type="submit" disabled={!good || busy.value !== null}>
        Keep it
      </button>
      <p class="small">
        It is encrypted with a key of its own and never leaves this browser. Forget the passphrase,
        and nobody can open it again.
      </p>
    </form>
  );
}
