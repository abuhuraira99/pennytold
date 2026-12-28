import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import { MOMENTS_2027, sale, type CheckItem } from '@pennytold/engine/january';
import { usFees, type Parcel } from '@pennytold/fees';
import { phone } from '../harbour/look.ts';
import { Water, type Afloat } from '../harbour/Water.tsx';
import { freight } from '../january/freight.ts';
import { cents, say } from '../words.ts';
import { Swatch } from './Swatch.tsx';

/** Three parcels everyone can picture, instead of six fields. */
const PARCELS: readonly { id: string; label: string; like: string; parcel: Parcel }[] = [
  {
    id: 'letter',
    label: 'Flat',
    like: 'like a thick letter',
    parcel: { sides: [9, 6, 0.7], ounces: 6 },
  },
  {
    id: 'shoe',
    label: 'Shoe box',
    like: 'about 2 pounds',
    parcel: { sides: [12, 8, 5], ounces: 30 },
  },
  {
    id: 'chair',
    label: 'Moving box',
    like: 'about 12 pounds',
    parcel: { sides: [20, 16, 12], ounces: 190 },
  },
];
const WHERE: Readonly<Record<string, string>> = {
  maker: 'What it cost you',
  commission: 'Amazon’s commission',
  delivery: 'Packing and delivery',
  shelf: 'The shelf',
};
const number = (s: string): number | null => {
  const n = Number(s.trim().replace(/^\$/, '').replace(',', '.'));
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

/** The last step: one of your own products, in three answers. It leads into the January check. */
export function Yours(p: { onBack: () => void }): JSX.Element {
  const price = useSignal('24.99');
  const cost = useSignal('7.50');
  const size = useSignal('shoe');
  const chosen = PARCELS.find((x) => x.id === size.value) ?? PARCELS[1]!;
  const result = useMemo(() => {
    const a = number(price.value);
    const b = number(cost.value);
    if (!a || !b) return null;
    const item: CheckItem = {
      id: 'yours',
      name: 'Yours',
      price: Math.round(a * 100) * 10_000,
      cost: Math.round(b * 100) * 10_000,
      parcel: chosen.parcel,
      category: 'Home and Kitchen',
      type: 'nonApparel',
      ads: null,
      returnRate: null,
      unitsPerMonth: null,
      stock: null,
    };
    return sale(usFees, item, MOMENTS_2027('2027-01-20').after);
  }, [price.value, cost.value, size.value]);
  const left = result?.left ?? null;
  const ships = useMemo<Afloat[]>(
    () =>
      result && result.left !== null
        ? [
            {
              id: 'yours',
              price: cents(result.price),
              loads: freight(result).loads,
              share: result.left / result.price,
            },
          ]
        : [],
    [result],
  );
  const link = `/january/?price=${encodeURIComponent(price.value)}&cost=${encodeURIComponent(cost.value)}&long=${chosen.parcel.sides[0]}&wide=${chosen.parcel.sides[1]}&thin=${chosen.parcel.sides[2]}&ounces=${chosen.parcel.ounces}`;
  return (
    <div class="yours">
      <Water
        ships={ships}
        water={phone.value ? 0.4 : 0.52}
        from={phone.value ? 0.12 : 0.44}
        to={0.96}
        scale={1.3}
        quay
        label={
          left === null
            ? 'A calm bay'
            : left >= 0
              ? `Your ship floats with ${say(left)} left.`
              : `Your ship is under by ${say(left)}.`
        }
      />
      <div class="say">
        <h1 aria-live="polite">
          {left === null
            ? 'Two amounts are enough.'
            : left >= 0
              ? `You would keep ${say(left)}.`
              : `You would lose ${say(left)}.`}
        </h1>
        <p>
          One sale on Amazon in the US, with the fees from 15 January 2027. Adverts, returns and
          rent come on top.
        </p>
        {result && left !== null ? (
          <ul class="where" aria-label="Where the price goes">
            {freight(result).loads.map((l) => (
              <li key={l.id}>
                <Swatch kind={l.kind} />
                <span>{WHERE[l.id] ?? l.id}</span>
                <b class="num">{(l.cents / 100).toFixed(2)}</b>
              </li>
            ))}
            <li class="all">
              <span>{left >= 0 ? 'Yours' : 'Missing'}</span>
              <b class="num">{(freight(result).left / 100).toFixed(2).replace('-', '−')}</b>
            </li>
          </ul>
        ) : null}
      </div>
      <form class="sheet three-fields" onSubmit={(e) => e.preventDefault()}>
        {(
          [
            ['You sell it for', price],
            ['It costs you', cost],
          ] as const
        ).map(([label, s]) => (
          <label class="field" key={label}>
            <span>{label}</span>
            <span class="box-in">
              <i>$</i>
              <input
                inputMode="decimal"
                autoComplete="off"
                value={s.value}
                onInput={(e) => (s.value = e.currentTarget.value)}
              />
            </span>
          </label>
        ))}
        <fieldset>
          <legend>It is packed in</legend>
          <div class="sizes">
            {PARCELS.map((x) => (
              <label key={x.id} class={size.value === x.id ? 'on' : ''}>
                <input
                  type="radio"
                  name="size"
                  value={x.id}
                  checked={size.value === x.id}
                  onChange={() => (size.value = x.id)}
                />
                <b>{x.label}</b>
                <small>{x.like}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <div class="acts">
          <a class="btn" href={link}>
            See what January does to it
          </a>
          <button type="button" class="btn quiet" onClick={p.onBack}>
            Another shop
          </button>
        </div>
      </form>
    </div>
  );
}
