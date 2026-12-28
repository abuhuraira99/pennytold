import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { phone } from '../harbour/look.ts';
import { calm } from '../harbour/svg.ts';
import shops from './shops.json' with { type: 'json' };
import { Stage, type Places } from './stage.ts';
import { Swatch } from './Swatch.tsx';
import { KINDS, say, STEPS, story, TALES, usd, WHO, type Goods, type Told } from './tales.ts';
import type { Yours as YoursPage } from './Yours.tsx';

/** The fee tables are only needed when somebody tries a product of their own. */
const yours = signal<typeof YoursPage | null>(null);
const loadYours = () =>
  yours.value ? undefined : import('./Yours.tsx').then((m) => (yours.value = m.Yours));
if ('requestIdleCallback' in window) requestIdleCallback(() => void loadYours(), { timeout: 4000 });
else setTimeout(() => void loadYours(), 2000);

/** Some dashboards are right. Two of those stand between the others, so that nobody learns a trick. */
const TURN = [
  'hollow-pine',
  'copper-lane',
  'little-harbour',
  'quiet-fox',
  'blue-ladder',
  'second-kettle',
];
const ALL = [...(shops as readonly Told[])].sort((a, b) => TURN.indexOf(a.id) - TURN.indexOf(b.id));
type Phase = 'choose' | 'telling' | 'told' | 'later' | 'yours';
const PACE = 1750;
/** Cents go by faster than dollars. */
const QUICK: ReadonlySet<string> = new Set(['shelf', 'rent', 'help']);

/** Another shop on every visit, in turn, so that nobody learns a trick. */
function firstShop(): number {
  const asked = new URLSearchParams(location.search).get('shop');
  const at = ALL.findIndex((s) => s.id === asked);
  if (at >= 0) return at;
  try {
    const last = Number(localStorage.getItem('pennytold-shop') ?? -1);
    const next = Number.isInteger(last) && last >= 0 ? (last + 1) % ALL.length : 0;
    localStorage.setItem('pennytold-shop', String(next));
    return next;
  } catch {
    return 0;
  }
}
const whole = (cents: number) =>
  `${cents < 0 ? '−' : ''}$${Math.round(Math.abs(cents) / 100).toLocaleString('en-US')}`;
export function Show(): JSX.Element {
  const [at, setAt] = useState(firstShop);
  const shop = ALL[at] as Told;
  const [phase, setPhase] = useState<Phase>('choose');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [month, setMonth] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [touched, setTouched] = useState<{ sku: string; load: string } | null>(null);
  const [places, setPlaces] = useState<Places | null>(null);
  const room = useRef<HTMLDivElement>(null);
  const stage = useMemo(() => new Stage(), []);
  const small = phone.value;
  const go = shop.products.find((g) => g.sku === shop.go) as Goods;
  const pick = shop.products.find((g) => g.sku === picked) ?? null;
  const right = picked === shop.go;
  // Whoever chose well sees what the dashboard would have led to.
  const other = right
    ? (shop.products.find((g) => g.sku === shop.looksWorst && g.sku !== shop.go) ??
      [...shop.products]
        .filter((g) => g.sku !== shop.go)
        .sort((a, b) => a.dashboard - b.dashboard)[0])
    : go;
  const now = useRef({ phase, step, month });
  now.current = { phase, step, month };

  const draw = () => {
    const el = room.current;
    if (!el) return;
    const { clientWidth: w, clientHeight: h } = el;
    if (now.current.phase === 'later' && pick && other) {
      setPlaces(stage.later(w, h, small, [pick.without, other.without]));
      stage.month([pick.without[now.current.month] ?? 0, other.without[now.current.month] ?? 0]);
      return;
    }
    if (now.current.phase === 'yours') return;
    setPlaces(stage.draw(shop, w, h, small));
    if (now.current.phase === 'choose') stage.cover();
    else {
      stage.open(true);
      stage.to(now.current.phase === 'told' ? STEPS.length : now.current.step);
    }
  };
  const latest = useRef(draw);
  latest.current = draw;
  useLayoutEffect(() => {
    const el = room.current;
    if (!el) return;
    el.append(stage.bay.svg);
    let w = 0;
    const watch = new ResizeObserver(() => {
      // Phones change the height while scrolling. That is no reason to start again.
      if (el.clientWidth === w) return;
      w = el.clientWidth;
      latest.current();
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      stage.bay.stop();
    };
  }, []);
  useLayoutEffect(() => {
    if (phase === 'choose' || phase === 'later') latest.current();
  }, [phase, at]);

  // The telling: one load after another, at a pace that can be stopped.
  useEffect(() => {
    if (phase !== 'telling' || !playing) return;
    const t = setTimeout(
      () => {
        if (step >= STEPS.length) setPhase('told');
        else {
          stage.to(step + 1, true);
          setStep(step + 1);
        }
      },
      step === 0 ? 3400 : QUICK.has(STEPS[step - 1]?.id ?? '') ? 1150 : PACE,
    );
    return () => clearTimeout(t);
  }, [phase, step, playing]);
  useEffect(() => {
    if (phase !== 'later' || month >= 2) return;
    const t = setTimeout(() => setMonth(month + 1), calm() ? 600 : 1700);
    return () => clearTimeout(t);
  }, [phase, month]);
  useEffect(() => {
    if (phase === 'later' && pick && other)
      stage.month([pick.without[month] ?? 0, other.without[month] ?? 0]);
  }, [month, phase]);
  useEffect(() => stage.point(touched?.sku ?? null, touched?.load ?? null), [touched]);

  const drop = (sku: string) => {
    if (phase !== 'choose') return;
    setPicked(sku);
    setStep(0);
    setPlaying(true);
    setPhase('telling');
    stage.open();
  };
  const jump = (to: number) => {
    setPlaying(false);
    const n = Math.max(0, Math.min(STEPS.length, to));
    stage.to(n, n === step + 1);
    setStep(n);
    if (n === STEPS.length) setPhase('told');
  };
  const again = (next: boolean) => {
    if (next) {
      const to = (at + 1) % ALL.length;
      setAt(to);
      // A link that somebody copies now opens the shop they see.
      history.replaceState(null, '', `?shop=${ALL[to]?.id ?? ''}`);
    }
    setPicked(null);
    setStep(0);
    setMonth(0);
    setTouched(null);
    setPhase('choose');
  };
  const onStage = (e: Event) => {
    const t = e.target as Element;
    const ship = t.closest<SVGElement>('.ship')?.dataset.sku;
    const box = t.closest<SVGElement>('.box')?.dataset.load;
    if (phase === 'choose' && ship && e.type === 'click') drop(ship);
    else if (phase === 'told' && ship && box) setTouched({ sku: ship, load: box });
  };

  const s = STEPS[Math.max(0, step - 1)];
  const say1 = ((): { h: string; p: string; quote?: string } => {
    if (phase === 'choose')
      return {
        h: 'One of these three goes tonight.',
        p: `${shop.owner} runs ${shop.shop}, a small shop on Amazon, and has money to order two of these again, not three. This is what ${shop.owner}’s sales dashboard says about September. Which one would you drop?`,
      };
    if (phase === 'telling')
      return step === 0
        ? {
            h: 'Now count along.',
            p: 'One sale of each. Everyone who gets a part of the price loads it on. When the water reaches the round white mark, nothing is left.',
          }
        : { h: s?.title ?? '', p: s?.line ?? '' };
    if (phase === 'told') {
      const nothing = Math.abs(go.left) < 50;
      return {
        h: nothing
          ? `The ${go.name.toLowerCase()} leaves nothing.`
          : `The ${go.name.toLowerCase()} is under water.`,
        p: `${small ? '' : `${right ? 'You were right.' : `You dropped the ${pick?.name.toLowerCase()}, and the dashboard would have agreed.`} `}${nothing ? '' : small ? `It loses ${say(go.left)} on every sale. ` : `${go.name}: ${say(go.left)} lost on every sale. `}${TALES[shop.id]?.why(go) ?? ''}`,
      };
    }
    const a = pick?.without[month] ?? 0;
    const b = other?.without[month] ?? 0;
    const name = ['October', 'November', 'December'][month] ?? '';
    return {
      h: month < 2 ? `${name}.` : 'Three months later',
      p:
        month < 2
          ? `The till at the end of ${name}, with your choice and with the other one.`
          : `Without the ${pick?.name.toLowerCase()}, ${shop.owner} ${a >= 0 ? `has ${whole(a)} in the till` : `is ${whole(-a)} short`}. Without the ${other?.name.toLowerCase()}, ${shop.owner} would ${b >= 0 ? `have ${whole(b)}` : `be ${whole(-b)} short`}.`,
      ...(month === 2
        ? { quote: (right ? TALES[shop.id]?.right : TALES[shop.id]?.wrong) ?? '' }
        : {}),
    };
  })();
  const part = touched
    ? shop.products.find((g) => g.sku === touched.sku)?.parts.find((p) => p.id === touched.load)
    : null;
  const goods = touched ? shop.products.find((g) => g.sku === touched.sku) : null;
  const on = new Set(STEPS.slice(0, phase === 'told' ? STEPS.length : step).map((x) => x.id));
  const leftNow = (g: Goods) =>
    g.price - g.parts.reduce((a, p) => a + (on.has(p.id) ? p.cents : 0), 0);
  const col = (i: number) => (small ? undefined : { left: `${places?.centres[i] ?? 0}px` });
  // A ship without a cent left lies deep, so its name stands lower.
  const tableTop = places
    ? places.water + (small ? 34 : 56) + (phase === 'later' ? (small ? 14 : 30) : 0)
    : 0;

  const Own = yours.value;
  const aside = (
    <p class="aside" aria-live="polite">
      {part && goods ? (
        <>
          {story(goods, part)} <span>{KINDS[part.kind]}</span>
        </>
      ) : phase === 'told' ? (
        <span class="legend">
          <i>
            <Swatch kind="measured" /> printed
          </i>
          <i>
            <Swatch kind="shared" /> shared
          </i>
          <i>
            <Swatch kind="assumed" /> a guess
          </i>
          <em>Touch any of them to hear about it.</em>
        </span>
      ) : phase === 'later' && month === 2 ? (
        <span>
          The till holds what the other two left. The rent and the shop’s adverts stay the same with
          one product less, so those two have to carry them.
        </span>
      ) : phase === 'choose' ? (
        <span>
          Pennytold works this out for your own products, from the payout files Amazon gives you.
          The shops here are invented. The fees are Amazon’s.
        </span>
      ) : null}
    </p>
  );

  return (
    <section class={`show phase-${phase}${leaving ? ' leaving' : ''}`}>
      <div
        class="room"
        ref={room}
        onClick={onStage}
        onPointerOver={onStage}
        role="img"
        aria-label={
          phase === 'later'
            ? 'Two ships in the bay, one for each choice'
            : 'Three ships at the quay, one for each product'
        }
      />
      {phase === 'yours' ? (
        Own && <Own />
      ) : (
        <>
          <div class="say" aria-live="polite">
            <h1>{say1.h}</h1>
            <p>{say1.p}</p>
            {say1.quote ? <p class="quote">“{say1.quote}”</p> : null}
          </div>
          <div class="show-acts">
            {phase === 'telling' ? (
              <div class="ctl">
                <button
                  type="button"
                  class="round"
                  aria-label="One step back"
                  onClick={() => jump(step - 1)}
                  disabled={step === 0}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M14.5 6l-6 6 6 6" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="round play"
                  aria-label={playing ? 'Pause' : 'Go on'}
                  onClick={() => setPlaying(!playing)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {playing ? <path d="M9 7v10M15 7v10" /> : <path d="M9 6.5l8 5.5-8 5.5z" />}
                  </svg>
                </button>
                <button
                  type="button"
                  class="round"
                  aria-label="One step on"
                  onClick={() => jump(step + 1)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9.5 6l6 6-6 6" />
                  </svg>
                </button>
                <button type="button" class="btn quiet" onClick={() => jump(STEPS.length)}>
                  To the end
                </button>
              </div>
            ) : null}
            {phase === 'told' ? (
              <>
                <button
                  type="button"
                  class="btn"
                  disabled={leaving}
                  onClick={() => {
                    setMonth(0);
                    setTouched(null);
                    setLeaving(true);
                    // The one that was dropped sails out before the months begin.
                    void stage.sail(picked).then(() => {
                      setLeaving(false);
                      setPhase('later');
                    });
                  }}
                >
                  See three months pass
                </button>
                <button
                  type="button"
                  class="btn quiet"
                  onClick={() => {
                    setStep(0);
                    setPlaying(true);
                    setTouched(null);
                    setPhase('telling');
                    stage.open();
                  }}
                >
                  Count again
                </button>
              </>
            ) : null}
            {phase === 'later' && month === 2 ? (
              <>
                <button type="button" class="btn" onClick={() => setPhase('yours')}>
                  Now try one of yours
                </button>
                <button type="button" class="btn quiet" onClick={() => again(true)}>
                  Another shop
                </button>
              </>
            ) : null}
          </div>
          <div class="figures" style={{ top: `${tableTop}px` }}>
            {phase === 'later' ? (
              <Later pick={pick} other={other ?? null} month={month} col={col} onMonth={setMonth} />
            ) : (
              <>
                <div class="tr names">
                  <span class="th" />
                  {shop.products.map((g, i) => (
                    <span class="td" key={g.sku} style={col(i)}>
                      <b>{g.name}</b>
                      {phase !== 'choose' && g.sku === picked ? (
                        <i>{small ? 'dropped' : 'you dropped it'}</i>
                      ) : null}
                    </span>
                  ))}
                </div>
                {phase === 'choose' ? (
                  <>
                    <Line
                      label="Profit"
                      cls="big"
                      cells={shop.products.map((g) => whole(g.dashboard))}
                      col={col}
                    />
                    <Line
                      label="Sold"
                      cls="mid"
                      cells={shop.products.map((g) => g.sold.toLocaleString('en-US'))}
                      col={col}
                    />
                    <Line
                      label="Came back so far"
                      cls="mid"
                      cells={shop.products.map((g) => String(g.early))}
                      col={col}
                    />
                    <Line
                      label="Price"
                      cls="mid"
                      cells={shop.products.map((g) => usd(g.price))}
                      col={col}
                    />
                    <div class="tr go">
                      <span class="th" />
                      {shop.products.map((g, i) => (
                        <span class="td" key={g.sku} style={col(i)}>
                          <button
                            type="button"
                            class="btn drop-it"
                            aria-label={`Drop it, the ${g.name.toLowerCase()}`}
                            onClick={() => drop(g.sku)}
                          >
                            Drop it
                          </button>
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    {small && phase === 'told' ? aside : null}
                    <div class="tr big left">
                      <span class="th">What is left</span>
                      {shop.products.map((g, i) => (
                        <span class="td" key={g.sku} style={col(i)}>
                          <b class="num">{usd(leftNow(g))}</b>
                        </span>
                      ))}
                    </div>
                    <Line
                      label="Sold for"
                      cls="sold"
                      cells={shop.products.map((g) => (g.price / 100).toFixed(2))}
                      col={col}
                    />
                    {STEPS.map((x) => {
                      const kind =
                        shop.products[0]?.parts.find((p) => p.id === x.id)?.kind ?? 'measured';
                      const lit = touched?.load === x.id;
                      return (
                        <button
                          type="button"
                          key={x.id}
                          class={`tr part${on.has(x.id) ? ' on' : ''}${lit || (phase === 'telling' && s?.id === x.id && step > 0) ? ' now' : ''}`}
                          disabled={phase !== 'told'}
                          aria-pressed={lit}
                          onClick={(ev) => {
                            // A figure speaks about its own product, the words in front about the one that goes.
                            const sku =
                              (ev.target as Element).closest<HTMLElement>('.td')?.dataset.sku ??
                              go.sku;
                            setTouched(lit && touched?.sku === sku ? null : { sku, load: x.id });
                          }}
                        >
                          <span class="th">
                            <Swatch kind={kind} />
                            {WHO[x.id]}
                          </span>
                          {shop.products.map((g, i) => (
                            <span
                              class={`td num${lit && touched?.sku === g.sku ? ' spoken' : ''}`}
                              key={g.sku}
                              data-sku={g.sku}
                              style={col(i)}
                            >
                              {((g.parts.find((p) => p.id === x.id)?.cents ?? 0) / 100).toFixed(2)}
                            </span>
                          ))}
                        </button>
                      );
                    })}
                  </>
                )}
              </>
            )}
            {small && phase !== 'told' ? aside : null}
          </div>
          {small ? null : aside}
        </>
      )}
    </section>
  );
}

function Line(p: {
  label: string;
  cls: string;
  cells: readonly string[];
  col: (i: number) => { left: string } | undefined;
}): JSX.Element {
  return (
    <div class={`tr ${p.cls}`}>
      <span class="th">{p.label}</span>
      {p.cells.map((c, i) => (
        <span class="td num" key={i} style={p.col(i)}>
          <b>{c}</b>
        </span>
      ))}
    </div>
  );
}

function Later(p: {
  pick: Goods | null;
  other: Goods | null;
  month: number;
  col: (i: number) => { left: string } | undefined;
  onMonth: (m: number) => void;
}): JSX.Element | null {
  if (!p.pick || !p.other) return null;
  const both = [p.pick, p.other];
  return (
    <>
      <div class="tr names two">
        <span class="th">In the till</span>
        <span class="td" style={p.col(0)}>
          <b>Without the {p.pick.name.toLowerCase()}</b>
          <i>your choice</i>
        </span>
        <span class="td" style={p.col(1)}>
          <b>Without the {p.other.name.toLowerCase()}</b>
        </span>
      </div>
      {['October', 'November', 'December'].map((m, k) => (
        <button
          type="button"
          key={m}
          class={`tr month two${k <= p.month ? ' on' : ''}${k === p.month ? ' now' : ''}`}
          disabled={k > p.month}
          onClick={() => p.onMonth(k)}
        >
          <span class="th">{m}</span>
          {both.map((g, i) => (
            <span class="td num" key={g.sku} style={p.col(i)}>
              <b>{k <= p.month ? whole(g.without[k] ?? 0) : ''}</b>
            </span>
          ))}
        </button>
      ))}
    </>
  );
}
