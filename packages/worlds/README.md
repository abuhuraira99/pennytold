# Simulated businesses with a known truth

Shops made from a seed, day by day: sales, returns, deliveries, adverts, storage. Every cost has a cause, so the true profit of each product is known. The package also writes the files an owner would have, in Amazon's layout.

Use it to test any tool that claims to know a product's profit. The licence is [MIT](LICENSE).

```ts
import { daysBetween, live, makeBusiness, sampleFiles, trulyLeft } from '@pennytold/worlds';

const shop = makeBusiness('any-seed');
const history = live(shop);
const files = sampleFiles(history, daysBetween(shop.start, '2026-08-20'));
for (const [sku, truth] of history.truth.get('2026-07')!) console.log(sku, trulyLeft(truth) / 100);
```

The same seed always gives the same shop. `SHOPS` holds six smaller ones with a story, used on the first page. Names of owners and shops are made up.

What it simplifies: payouts come every fourteen days, sales are held for nine days, a sale is one unit, and there is one marketplace.
