<p align="center">
  <img src="docs/images/head.webp" alt="Three cargo ships at a quay at dusk, each carrying the costs of one product" width="100%">
</p>

<h1 align="center">Pennytold</h1>

<p align="center">
  Follows every penny of an Amazon sale to where it ended up,<br>
  says how sure each figure is, and calls a product good or bad only when every fair way of counting agrees.
</p>

<p align="center">
  <img alt="Licence: AGPL 3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-0d5160">
  <img alt="Fee tables: CC0" src="https://img.shields.io/badge/fee%20tables-CC0-c03f27">
  <img alt="Node 24 or newer" src="https://img.shields.io/badge/node-24%2B-0d5160">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-0d5160">
</p>

Amazon pays out one sum every two weeks. What a single product left is hidden in thousands of lines, in bills that several products share, and in refunds that arrive weeks later. A dashboard shows one exact-looking number anyway, and people drop the product that was paying for the others.

![Choosing one of three products to drop, then watching the real costs load onto each ship](docs/images/drop-one.gif)

## Try it

Open **[pennytold.pages.dev](https://pennytold.pages.dev)**, or go straight to the [January check](https://pennytold.pages.dev/january/) and the [client screens](https://pennytold.pages.dev/desk/). There is no sign-up, and your files stay on your computer.

To run it yourself you need Node 24. There is no account, no key and no server.

```bash
git clone https://github.com/abuhuraira99/pennytold
cd pennytold
npm install
npm run build
npm run preview
```

Open <http://localhost:5402>. The first page asks you to drop one of three products and then shows what the choice cost.

- `/january/` is the January check.
- `/desk/` holds the client screens. "Look around in a sample agency" opens six demo clients.

## The January check

Amazon's US fees change on 15 January 2027. Drop in the Fee Preview file from Seller Central and a sheet with your costs. For every product you see what a sale leaves under last year's fees, today, and from 15 January: which ones go under, which box is nearly a size smaller, and the price at which nothing is lost.

Amazon has a comparison of its own in Seller Central. It knows the fees. It doesn't know what your goods cost, so it can't say which products stop paying.

![The January check on a demo shop with 400 products](docs/images/january.webp)

## How a penny is followed

1. **Every line finds one place.** The lines of a payout have to add up to what the file says was paid. A line nobody has seen before stays in the open until you say what it is.
2. **Late money goes back to its sale.** A refund in November for a sale in September counts in September.
3. **Shared bills are split so that they add up again**, cent for cent, in each way that is fair for that bill.
4. **Every figure keeps its kind.** Measured is printed on a line. Shared is a real bill with a chosen split. Assumed is an estimate with its reason.
5. **The verdict has to survive.** "Makes money however you count" means that no fair split and no likely value of an unknown turns it round. Otherwise the answer is "depends", with the one question that would settle it.

|                                                                                                   |                                                                               |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![All products of a month along one waterline, with the range of each](docs/images/products.webp) | ![One sale as a cargo ship, with every cost beside it](docs/images/sale.webp) |
| ![From the profit to the bank, step by step](docs/images/cash.webp)                               | ![The monthly letter to a client](docs/images/letter.webp)                    |

More: [three kinds of money](docs/three-kinds-of-money.md), [splitting bills](docs/splitting-bills.md), [ranges and verdicts](docs/ranges-and-verdicts.md), [unfinished months](docs/unfinished-months.md), [before you decide](docs/before-you-decide.md), [where is my profit](docs/where-is-my-profit.md), [how it is built](docs/architecture.md).

## For agencies

Each client has its own encrypted database with its own key, in your browser. The morning view sorts them by what needs a hand. A client's month becomes a letter with the figures, the reasons for the difference to the month before, and the fee as you agreed on it, step by step. Payouts can be saved as journal entries for QuickBooks and Xero.

## What was measured

All on simulated businesses, because only there the true profit is known. [Everything, with the method and the weak figures](docs/measurements.md).

| What                                                        | Result                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 10,000 generated payouts                                    | every total matched to the penny                                                                                                                                                                                                                                                                 |
| 109 figures from Amazon's own fee examples                  | all right                                                                                                                                                                                                                                                                                        |
| 876 sets of files with something broken in them             | none was read quietly wrong                                                                                                                                                                                                                                                                      |
| True profit inside the range, 693 products                  | 91 to 94 times out of 100. The ranges are wide, about 30% of sales                                                                                                                                                                                                                               |
| "However you count" verdicts                                | 4 of 279 were wrong. For 414 more products the answer was "depends"                                                                                                                                                                                                                              |
| Which products to drop, 80 shops, all mistakes a month      | $22,747 when following the lean, $39,635 when splitting bills by sales. The lean was still wrong for 119 of 693 products                                                                                                                                                                         |
| A shop's 1,012,087 lines in the browser                     | shown after 7 seconds on an ordinary laptop, 14 when it is busy                                                                                                                                                                                                                                  |
| 40 businesses made without sight of the engine, scored once | single products inside the range 97 times out of 100. The profit of the whole shop was inside for 34 of 40 finished months and only 23 of 40 newest ones. [The range of running months was widened after that](docs/measurements.md#businesses-with-a-sealed-answer), and not scored there again |

## What it can't do

- **No reader was tried with a file from a real account.** The layouts come from Amazon's documentation and from public guides.
- Only Amazon's US marketplace is complete. Shopify, eBay and Walmart payouts can be read, but not all their columns could be confirmed, and there are no fee tables for them. UK and EU accounts with VAT aren't supported.
- The files for QuickBooks and Xero weren't tried in a live account.
- It can't know which product an advert for the whole shop really sold. That is the widest part of most ranges.
- It works from files. It has no connection to your Amazon account.
- It isn't tax, accounting or investment advice.

## The parts

```text
packages/fees      Amazon's US fees for 2026 and 2027 as open data, with the page and day they were read
packages/engine    reads files, places lines, splits bills, tests verdicts
packages/worlds    simulated businesses with a known truth, and their files
apps/web           the pages
scripts            the measurements
docs               how and why
```

The [fee tables](packages/fees) are free of rights (CC0) and usable without the rest. Next year's fees are a new file, not a new program.

`npm run check` runs the linter, the types and the unit tests, `npm run test:browser` the journeys in a real browser, with a check that nothing leaves the page, that no client sees another, and that every screen is accessible.

## Licence

[AGPL 3.0](LICENSE) for the engine and the pages, MIT for the fee calculation and the simulated businesses, CC0 for the fee tables.

Pennytold isn't connected with Amazon, Shopify, eBay, Walmart, Intuit or Xero. Their names say which files it reads or writes and belong to their owners.
