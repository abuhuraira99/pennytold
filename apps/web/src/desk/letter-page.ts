import type * as e from '@pennytold/engine';
import { usd, whole as money } from '../words.ts';
import { letterhead, type Drawn } from '../letterhead.ts';
import { monthName } from './words.ts';

const safe = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
const m = (cents: number) => cents * 10_000;
const say = (p: e.Paragraph) =>
  p
    .map((x) =>
      typeof x === 'string'
        ? safe(x)
        : x.strong
          ? `<b>${money(m(x.money))}</b>`
          : money(m(x.money)),
    )
    .join('');
export const STEPS: Readonly<Record<string, string>> = {
  sales: 'Paid by customers, without tax',
  refunds: 'Refunds',
  charges: 'Charged by Amazon',
  goods: 'Cost of the goods',
  goodsBack: 'Returned goods that can be sold again',
  expected: 'Returns still to come',
  carried: 'Loss from earlier months',
};

/** What the agreement leaves out, said next to the fee it changes. */
export const notTaken = (f: e.FeeCalculation, left: number): string =>
  f.notTaken.length === 0
    ? ''
    : `The agreement doesn’t name ${f.notTaken.join(', ')}, so ${f.notTaken.length === 1 ? 'it isn’t' : 'they aren’t'} taken off here. After every cost the month ${left >= 0 ? 'left' : 'lost'} ${money(Math.abs(left))}.`;

/** The coast of the month: how far each product stays out of the water, drawn without a script. */
function shore(list: e.Letter['products'], h: number): string {
  const w = 200;
  const x0 = w / 2;
  const reach = Math.max(200, ...list.flatMap((p) => [Math.abs(p.low), Math.abs(p.high)]));
  const x = (c: number) =>
    x0 + Math.sign(c) * Math.sqrt(Math.abs(c)) * ((x0 - 8) / Math.sqrt(reach));
  const edge = (f: (p: e.Letter['products'][number]) => number) =>
    list
      .map((p, i) => {
        const at = x(f(p)).toFixed(1);
        const y = i * h;
        const next = list[i + 1];
        const nx = next ? x(f(next)).toFixed(1) : at;
        return `${i ? '' : `L${at} 0`}L${at} ${(y + h * 0.72).toFixed(1)}${next ? `C${at} ${y + h} ${nx} ${y + h} ${nx} ${(y + h * 1.28).toFixed(1)}` : `L${at} ${y + h}`}`;
      })
      .join('');
  const H = list.length * h;
  return `<svg class="sea" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" aria-hidden="true"><rect width="${w}" height="${H}" fill="#f8e0dc"/><rect x="${x0}" width="${x0}" height="${H}" fill="#ffd5ca"/><path d="M${w} 0${edge((p) => p.low)}L${w} ${H}z" fill="#1d7682" opacity=".4"/><path d="M${w} 0${edge((p) => p.high)}L${w} ${H}z" fill="#1d7682"/><path d="${edge((p) => p.total).replace('L', 'M')}" fill="none" stroke="#fffaf7" stroke-width="2.5"/><path d="M${x0} 0V${H}" stroke="#06303a" stroke-width="2"/></svg>`;
}

export async function letterPage(
  l: e.Letter,
  o: {
    readonly client: string;
    readonly own: string;
    readonly from: string;
    readonly bill: (id: string) => string;
    readonly product: (sku: string) => string;
    readonly ship: Drawn | null;
    /** What the month left after every cost. */
    readonly left: number;
  },
): Promise<string> {
  const head = await letterhead(o.ship ? [o.ship] : []);
  const H = 42;
  const month = `${monthName(l.month)} ${l.month.slice(0, 4)}`;
  const f = l.fee;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${safe(o.client)}, ${month}</title><style>${head.css}
*{box-sizing:border-box;margin:0}body{font:500 17px/1.55 Livvic,"Trebuchet MS",sans-serif;color:#06303a;background:#f8e0dc}.sky{background:#eeb5b0;padding:48px 24px 0}.in{max-width:860px;margin:0 auto}h1{font-size:44px;line-height:1.1;letter-spacing:-.01em;margin-top:8px}h2{font-size:22px;margin:30px 0 8px}p+p{margin-top:12px}p{max-width:64ch}
.card{background:#fffaf7;border-radius:28px;padding:34px 36px;position:relative;margin:-36px auto 24px;max-width:912px;box-shadow:0 20px 48px -22px rgb(6 48 58/.35)}ul{list-style:none;padding:0}.rows li{display:flex;justify-content:space-between;gap:20px;padding:7px 14px;border-radius:12px;font-variant-numeric:tabular-nums}.rows li:nth-child(odd){background:#f8e0dc}.rows .all{font-weight:700}
.t{display:grid;grid-template-columns:200px 1fr;gap:0 20px;align-items:start}.sea{border-radius:18px;margin-top:38px}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}thead th{height:38px;font-size:14px;color:#33545c;text-align:right}thead th:first-child,tbody th{text-align:left}tbody tr{height:${H}px}tbody th{font-weight:700;line-height:1.2}td{text-align:right;padding-left:12px;white-space:nowrap}.asks li{background:#f8e0dc;border-radius:16px;padding:12px 18px;margin-top:8px}.n{display:none}.how{font-size:15px;color:#33545c;margin-top:26px}
@media(max-width:720px){.bay text{display:none}h1{font-size:32px}.t{grid-template-columns:1fr}.sea,.w{display:none}.n{display:block;font-size:14px;font-weight:500;color:#33545c}td,tbody th{padding-top:8px;padding-bottom:8px}.card{padding:24px 18px}}@media print{.bay{display:none}body{background:#fff}.sky{padding:20px 0}.card{box-shadow:none;margin:0;padding:16px 0}}</style></head><body>
<header class="sky"><div class="in"><p>${safe(o.client)}, ${month}</p><h1>${say(l.headline)}</h1></div></header>${head.picture}<main class="card">${l.paragraphs.map((p) => `<p>${say(p)}</p>`).join('')}${o.own.trim() ? `<p>${safe(o.own)}</p>` : ''}
${l.moved ? `<h2>What was different</h2><p>${say(l.moved.intro)}</p><ul class="rows" style="margin-top:12px">${l.moved.rows.map((r) => `<li><span>${r.what}</span><span>${r.cents > 0 ? '+' : ''}${money(m(r.cents))}</span></li>`).join('')}</ul>` : ''}
<h2>Your products</h2><p>What each one left after all costs.<span class="w"> In the picture, the dark line is zero, the white line is our best figure, and the paler water is where the truth probably lies.</span></p><div class="t">${shore(l.products, H)}<table><thead><tr><th>Product</th><th>Per item sold</th><th>In the month</th><th class="w">Likely range</th></tr></thead><tbody>${l.products.map((p) => `<tr><th scope="row">${safe(p.name)}</th><td>${usd(m(p.perSale))}</td><td><b>${money(m(p.total))}</b><small class="n">${money(m(p.low))} to ${money(m(p.high))}</small></td><td class="w">${money(m(p.low))} to ${money(m(p.high))}</td></tr>`).join('')}</tbody></table></div>
${l.plans.length ? `<h2>What we will do</h2><ul class="asks">${l.plans.map((q) => `<li>${say(q)}</li>`).join('')}</ul>` : ''}
${l.questions.length ? `<h2>What would help us</h2><ul class="asks">${l.questions.map((q) => `<li>${say(q)}</li>`).join('')}</ul>` : ''}
${f ? `<h2>Our fee</h2><ul class="rows">${f.steps.map((s) => `<li><span>${safe(STEPS[s.id] ?? o.bill(s.id.replace('bill:', '')))}</span><span>${usd(m(s.cents))}</span></li>`).join('')}<li class="all"><span>Profit as agreed</span><span>${usd(m(f.profit))}</span></li><li class="all"><span>${f.payoutMissing ? 'The fee waits for a missing payout' : f.waitsFor.length ? 'The fee waits for a missing cost' : `${safe(f.terms.percent)}% of it`}</span><span>${usd(m(f.fee))}</span></li>${f.corrections.map((c) => `<li><span>${monthName(c.month)} changed after its fee was sent</span><span>${c.cents > 0 ? '+' : ''}${usd(m(c.cents))}</span></li>`).join('')}${f.corrections.length ? `<li class="all"><span>To pay</span><span>${usd(m(f.fee + f.corrections.reduce((a, c) => a + c.cents, 0)))}</span></li>` : ''}</ul>${f.leftOut.length ? `<p style="margin-top:12px">Left out, because nobody has told us what it costs: ${safe(f.leftOut.map(o.product).join(', '))}.</p>` : ''}${f.notTaken.length ? `<p style="margin-top:12px">${safe(notTaken(f, o.left))}</p>` : ''}<p class="how">Agreement version ${f.terms.version} from ${f.terms.agreedOn}.</p>` : ''}
${o.from.trim() ? `<p style="margin-top:26px">${safe(o.from)}</p>` : ''}<p class="how">Costs were either read from a line of Amazon’s payouts, split from a bill that several products share, or estimated. The likely range shows what the splitting and the estimates can change. Nine times out of ten the truth lies inside it. If one product should carry more of a shared bill, another carries less, so the range of the whole month is narrower than those of the products. This is a calculation from the figures given. It isn’t tax, accounting or investment advice. Made with Pennytold, which isn’t connected with Amazon. Amazon is a trademark of Amazon.com, Inc. or its affiliates.</p></main></body></html>`;
}
