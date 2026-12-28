import type { Micros } from '@pennytold/fees';
import { usFees } from '@pennytold/fees';
import { many, short, usd, whole } from '../words.ts';
import { effect } from '@preact/signals';
import type * as e from '@pennytold/engine';
import { letterhead } from '../letterhead.ts';
import { freight } from './freight.ts';
import { client, download, isPast, isSample, opened, rows, select, tally, today } from './state.ts';
import { compared, headline, PILE, signed } from './words.ts';
import type { Row } from './worker.ts';

const safe = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const dayWords = (d: string) =>
  `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/** One waterline for the products of the page, drawn as a picture that needs no script. */
function shoreline(list: readonly Row[], h: number): string {
  const w = 220;
  const x0 = w / 2;
  const reach = Math.max(
    200,
    ...list
      .flatMap((r) => [Math.abs(r.after ?? 0), Math.abs(r.before ?? 0)])
      .map((m) => m / 10_000),
  );
  const x = (m: Micros) =>
    x0 + Math.sign(m) * Math.sqrt(Math.abs(m) / 10_000) * ((x0 - 8) / Math.sqrt(reach));
  const edge = (f: (r: Row) => Micros) => {
    let d = '';
    list.forEach((r, i) => {
      const y = i * h;
      const at = x(f(r)).toFixed(1);
      const next = list[i + 1];
      d += `${i ? '' : `L${at} 0`}L${at} ${(y + h * 0.72).toFixed(1)}`;
      if (next)
        d += `C${at} ${y + h} ${x(f(next)).toFixed(1)} ${y + h} ${x(f(next)).toFixed(1)} ${(y + h * 1.28).toFixed(1)}`;
      else d += `L${at} ${y + h}`;
    });
    return d;
  };
  const H = list.length * h;
  return `<svg class="sea" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" aria-hidden="true"><rect width="${w}" height="${H}" fill="#f8e0dc"/><rect x="${x0}" width="${x0}" height="${H}" fill="#ffd5ca"/><path d="M${w} 0${edge((r) => Math.min(r.after ?? 0, r.before ?? 0))}L${w} ${H}z" fill="#1d7682" opacity=".45"/><path d="M${w} 0${edge((r) => r.before ?? 0)}L${w} ${H}z" fill="#1d7682"/><path d="M${x0} 0V${H}" stroke="#06303a" stroke-width="2"/></svg>`;
}

/** Everything about one product, as the panel beside the list shows it. */
const theWhole = (id: string): Promise<e.Checked> =>
  new Promise((ok) => {
    select(id);
    let stop = (): void => undefined;
    stop = effect(() => {
      const c = opened.value;
      if (c?.item.id === id) {
        ok(c);
        queueMicrotask(() => stop());
      }
    });
  });

/**
 * A page for a client or a colleague: one file, no script, nothing to log in to. It holds the
 * products that matter most and says how it was worked out.
 */
export async function pageText(): Promise<string> {
  const t = tally.value;
  if (!t) return '';
  const known = rows.value.filter((r) => r.after !== null && r.before !== null);
  const by = (r: Row) => r.perMonth ?? r.change ?? 0;
  const losing = known.filter((r) => r.pile === 'nowLosing').sort((a, b) => by(a) - by(b));
  const others = known.filter((r) => r.pile === 'thinner').sort((a, b) => by(a) - by(b));
  const top = [...losing, ...others].slice(0, 24);
  const boxes = known
    .filter((r) => r.box && r.perMonth !== null)
    .sort((a, b) => (b.box?.saves ?? 0) * (b.units ?? 0) - (a.box?.saves ?? 0) * (a.units ?? 0))
    .slice(0, 8);
  const first = top[0] ? await theWhole(top[0].id) : null;
  const ship = (label: string, s: e.Sale) => ({
    label,
    price: Math.round(s.price / 10_000),
    share: (s.left ?? 0) / s.price,
    loads: freight(s).loads,
  });
  const head = await letterhead(
    first?.before && first.after
      ? [
          ship(`${first.item.name}, normal fees of 2026`, first.before),
          ship(isPast ? 'Now' : 'From 15 January', first.after),
        ]
      : [],
  );
  const name =
    client.value.trim() || (isSample.value ? 'Hollow Pine (an invented shop)' : 'Your shop');
  const side = { shortest: 'thick', median: 'wide', longest: 'long', weight: 'oz' } as const;
  const H = 46;
  const row = (r: Row) =>
    `<tr><th scope="row">${safe(r.name)}<small>${safe(r.id)}</small></th><td>${usd(r.before ?? 0)}</td><td><b>${usd(r.after ?? 0)}</b></td><td>${signed(r.change ?? 0)}</td><td>${r.perMonth === null ? '' : whole(r.perMonth)}</td><td class="w">${PILE[r.pile].label}</td></tr>`;
  const pile = (n: number, label: string, says: string) =>
    n ? `<li><b>${n.toLocaleString('en-US')}</b> ${label}<span>${says}</span></li>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>January fees, ${safe(name)}</title><style>${head.css}
*{box-sizing:border-box;margin:0}body{font:500 17px/1.5 Livvic,"Trebuchet MS",sans-serif;color:#06303a;background:#f8e0dc}
.sky{background:#eeb5b0;padding:48px 24px 0}.in{max-width:920px;margin:0 auto}h1{font-size:40px;line-height:1.12;letter-spacing:-.01em;margin:10px 0 14px;text-wrap:balance}h2{font-size:24px;margin:0 0 6px}p{max-width:62ch}
.card{background:#fffaf7;border-radius:28px;padding:30px 32px;margin:0 auto 22px;max-width:968px;box-shadow:0 20px 48px -22px rgb(6 48 58/.35)}.first{margin-top:-36px;position:relative}
ul.p{list-style:none;padding:0;display:grid;gap:10px;margin-top:14px}ul.p li{background:#f8e0dc;border-radius:16px;padding:12px 18px}.five{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}ul.p b{font-size:24px;margin-right:4px}ul.p span{display:block;font-size:15px;color:#33545c}
.t{display:grid;grid-template-columns:220px 1fr;gap:0 18px;margin-top:18px;align-items:start}.sea{border-radius:18px;margin-top:40px}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}thead th{height:40px;font-size:14px;color:#33545c;text-align:right;font-weight:700}thead th:first-child,tbody th,.w{text-align:left;padding-left:18px}tbody tr{height:${H}px}tbody th{font-weight:700;line-height:1.2}small{display:block;font-size:13px;color:#33545c;font-weight:500}td{text-align:right;padding-left:12px;white-space:nowrap}
.how p{font-size:15px;color:#33545c;margin-top:8px}a{color:#9d2f1b}@media(max-width:720px){h1{font-size:30px}.t{grid-template-columns:1fr}.sea{display:none}.w,thead th:last-child{display:none}.card{padding:22px 18px}}@media print{.bay{display:none}body{background:#fff}.card{box-shadow:none;break-inside:avoid}.sky{padding:20px}}
</style></head><body><header class="sky"><div class="in"><p>${safe(name)}, ${dayWords(today)}</p><h1>${headline(t, isPast)}</h1><p>${t.withSales > 0 ? `If as much is sold as now, the new Amazon fees ${t.perMonth < 0 ? 'take' : 'leave'} about ${whole(Math.abs(t.perMonth))} ${t.perMonth < 0 ? '' : 'more '}a month compared with last year’s normal fees.` : 'The comparison is with last year’s normal fees.'} ${compared(t, isPast)}</p></div></header>${head.picture}
<main><section class="card first"><h2>${many(t.count, 'product')}</h2><ul class="p five">${pile(t.piles.nowLosing, isPast ? 'now under' : 'go under', PILE.nowLosing.says)}${pile(t.piles.alreadyLosing, 'under already', PILE.alreadyLosing.says)}${pile(t.piles.thinner, 'thinner', PILE.thinner.says)}${pile(t.piles.fine, 'fine', PILE.fine.says)}${pile(t.piles.cantTell, 'without a cost', PILE.cantTell.says)}</ul></section>
${top.length ? `<section class="card"><h2>Look at these first</h2><p>What is left of one sale. The dark line in the picture is zero. The pale strip is what the new fees take.</p><div class="t">${shoreline(top, H)}<table><thead><tr><th>Product</th><th>Normal 2026</th><th>${isPast ? 'Now' : 'From 15 January'}</th><th>Change</th><th>A month</th><th class="w">What happens</th></tr></thead><tbody>${top.map(row).join('')}</tbody></table></div></section>` : ''}
${boxes.length ? `<section class="card"><h2>Boxes that are nearly a size smaller</h2><ul class="p">${boxes.map((r) => (r.box ? `<li>${safe(r.name)}: ${short(r.box.from)} ${r.box.what === 'weight' ? 'oz' : `in ${side[r.box.what]}`} now. At ${short(r.box.to)} ${r.box.what === 'weight' ? 'oz' : 'in'} each one costs ${usd(r.box.saves)} less to ship.</li>` : '')).join('')}</ul></section>` : ''}
<section class="card how"><h2>How this was worked out</h2><p>Sizes, weights and prices come from Amazon’s Fee Preview file, costs from the shop. The fees were read from Amazon’s own pages on ${dayWords(usFees.readOn)}: fulfilment from 15 January 2027, storage from 1 February 2027, large items from 17 February 2027, with the 3.5% fuel surcharge. ${t.amazonAgrees > 0 ? `${t.amazonAgrees.toLocaleString('en-US')} of ${(t.amazonAgrees + t.amazonDiffers).toLocaleString('en-US')} delivery fees agree with Amazon’s own estimate in the file.` : ''}</p><p>These are calculations from the figures given. They are not tax, accounting or investment advice, and they don’t promise a result. Made with Pennytold, which isn’t connected with Amazon. Amazon is a trademark of Amazon.com, Inc. or its affiliates.</p></section></main></body></html>`;
}
export async function sharePage(): Promise<void> {
  const name = (client.value.trim() || 'january-fees')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  download(`${name || 'january-fees'}.html`, await pageText(), 'text/html');
}
