# Open US fee tables for Amazon FBA, 2026 and 2027

Every fee a US seller pays Amazon for a normal sale, as data: what it is, when it starts, when it ends, which Amazon page it was read from and on which day. The tables cover the changes of 15 January, 1 February and 17 February 2027.

Use them in your own tool. The data is free of rights ([CC0](data/LICENSE)), the code beside it is [MIT](LICENSE).

## What is in it

| File                                             | What it holds                                        |
| ------------------------------------------------ | ---------------------------------------------------- |
| [`data/us/2026.json`](data/us/2026.json)         | 38 tables that began before 2027                     |
| [`data/us/2027.json`](data/us/2027.json)         | 23 tables that begin in 2027                         |
| [`data/us/examples.json`](data/us/examples.json) | every worked example Amazon prints beside these fees |

The tables: size tiers, fulfilment fees for ordinary goods, clothing and dangerous goods in normal and holiday months, the fuel surcharge, commission by category, storage by age and month, old stock, low stock, returns, handling of awkward shapes, wrapping, discounts for several units, placement, removal and liquidation.

A row looks like this:

```json
{
  "tier": "Small standard",
  "weight": "4+ to 6 oz",
  "upToOz": "6",
  "under10": "2.80",
  "from10to50": "3.92",
  "over50": "4.47"
}
```

Money and measurements are text, so that no program rounds them on the way in. `weight` is Amazon's own wording. A `step` says what each further interval adds: `{"add":"0.08","everyOz":"4","aboveOz":"48"}` is eight cents for every four ounces above three pounds.

## Use the calculation

```ts
import { DOLLAR, fulfilment, micros, usFees } from '@pennytold/fees';

const fee = fulfilment(
  usFees,
  {
    parcel: { sides: [13.8, 9, 0.7], ounces: 2.88 },
    category: 'Electronics Accessories',
    type: 'nonApparel',
  },
  micros('9.00'),
  '2027-01-20',
);
console.log(fee.size.tier, fee.fee / DOLLAR, fee.surcharge / DOLLAR);
// Small standard 2.72 0.1
```

Amounts are whole millionths of a dollar, because storage for one small item is a fraction of a cent.

## How it was checked

- All 855 fulfilment fees were compared, cell by cell, with a second, independent reading of Amazon's page. There was no difference.
- All of Amazon's worked examples come out right: 109 figures for fees, sizes, commission, storage, old stock, returns, low stock and removals.
- Every size and weight limit is tested on both sides, as are the price limits at $10 and $50 and each day on which a rate changes.

`npm test` runs all of it.

## Things worth knowing

- The low fees for items under $10 end on 15 January 2027 for five categories, books and computers among them. Such an item jumps to the $10 to $50 rate.
- Until 14 January the holiday rate applies. Many large items therefore get cheaper on 15 January compared with the day before, and dearer compared with last spring.
- Small and medium oversize items have a lower rate until 16 February 2027 and a much higher one after it.
- Amazon's T-shirt example on the main fee page shows the fee for ordinary goods. As clothing the same shirt costs more. The example is kept as printed, with a note.
- Two of Amazon's examples (the monitor and the closet organizer) leave out the fee for flat items, which their own measurements would bring. The calculation adds it.
- A parcel can weigh less than 150 lb on the scale and more than 150 lb by volume. Amazon's page doesn't say which row of the table is for it. The calculation takes the dearer one, "150+ lb", and adds the overmax fee where its measurements call for it. A random test found this gap.
- A heavier parcel can cost less. At 50, 70 and 150 lb the next row of Amazon's table starts lower than the row before it ended, for example $51.57 at 70 lb and $51.32 just above it.
- Amazon prints no rule for rounding the 3.5% surcharge. It is rounded to the cent here.

## Next year

1. Read the new pages and write a new file, `data/us/2028.json`, in the same shape.
2. Add it to the list in `src/book.ts`.
3. Add Amazon's new examples to `examples.json` and run the tests.

Old files stay as they are. When two tables of one kind cover a day, the one that began later counts.

## Limits

US only, and only the fees above. Amazon has published no fulfilment fees for days after 14 October 2027; the calculation keeps the last known ones and says so in `beyond`. Amazon can change a fee at any time. If you find a mistake, please open an issue with the page and the date.

Not made or endorsed by Amazon. Amazon and FBA are trademarks of Amazon.com, Inc. or its affiliates.
