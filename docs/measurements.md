# Measurements

What was measured, how, and what came out, the weak numbers included. Everything was measured on invented businesses, because only there the true profit is known. No figure here comes from a real shop, and none is a promise about yours.

Taken on 28 December 2026. Each one can be repeated with the command beside it.

## The invented businesses

A business is made from a seed: 4 to 14 products, half a year, day by day. Prices, costs, sales, returns and adverts are drawn from wide ranges. Every cost has a known cause. A freight bill grows with the size of what was shipped, the shop's adverts pull some products much more than others, a quarter of the products get none of them. Pennytold only sees what an owner would have: payout files, deliveries, an advert report and the bills.

I wrote both the businesses and the engine, so some of my own assumptions may be in both. A second set, written by someone who didn't see the engine, is scored once and [reported below](#businesses-with-a-sealed-answer).

## To the penny

`npx vitest run packages/engine/test/books.test.ts`

10,000 generated payouts with every known line type, a few that don't exist, five currencies (one without cents) and both decimal signs. The total matched all 10,000 times, and every line was in exactly one place. The order of the lines and reading a file twice changed nothing.

## Fees

`npx vitest run packages/fees`

All 109 figures from Amazon's worked examples come out right, among them 58 fulfilment fees. Every limit of size, weight and price was tried on both sides.

## Do the ranges hold?

`node scripts/measure-ranges.ts fresh 80`

A range should hold the truth nine times out of ten.

| Look at July  | Truth inside | Below | Above | Range as a share of sales | Error of the best estimate | Error of the usual way |
| ------------- | ------------ | ----- | ----- | ------------------------- | -------------------------- | ---------------------- |
| 9 days after  | 89.3%        | 3.2%  | 7.5%  | 31.1%                     | 5.5%                       | 8.7%                   |
| 25 days after | 90.7%        | 2.5%  | 6.8%  | 30.5%                     | 5.2%                       | 8.7%                   |
| 60 days after | 90.3%        | 2.9%  | 6.8%  | 30.5%                     | 5.1%                       | 8.7%                   |

The ranges are wide. Most of the width comes from one question: which products the shop's own adverts really sold. An owner who can answer it gets a much narrower range.

The width was set on a tuning set. A second set showed 86% with a narrower setting, so it was widened, and this third set was used for the figures above.

Of 74 products called "makes money however you count", 1 lost money. Of 221 called "loses money however you count", none made any. 386 were left as "depends".

## Better decisions?

`node scripts/measure-decisions.ts fresh 80`

681 products. 330 of them cost their shop money, counting only the bills that would stop without them. Four ways to decide:

- **Usual**: lines that arrived by the last day of the month, one product cost, shared bills split by sales.
- **Careful**: the same, but it waits a month for refunds and uses the newest product cost.
- **Sure**: Pennytold, dropping a product only when that is better in every fair way of counting.
- **Leaning**: Pennytold, dropping it when that is better in more than half of them.

| Way     | Wrongly dropped | Wrongly kept | Left open | Cost of all mistakes in a month |
| ------- | --------------- | ------------ | --------- | ------------------------------- |
| Usual   | 92              | 41           | 0         | $34,514                         |
| Careful | 106             | 33           | 0         | $40,953                         |
| Sure    | 2               | 2            | 400       | $51,439                         |
| Leaning | 61              | 49           | 0         | $20,034                         |

"Sure" is worse than the usual way when every open question is answered with "keep it": 135 of the 400 open products should have gone. It almost never sends a good product away, and that is all it can promise. "Leaning" made the cheapest mistakes, and still 110 of them.

The careful way does worse than the usual one here, because the newest cost is charged to units that were bought cheaper.

Is the lean honest? Of the products said to be better gone in so many of ten ways, this many really were:

| Said | 0-1      | 1-2      | 2-3      | 3-4     | 4-5      | 5-6      | 6-7     | 7-8      | 8-9      | 9-10       |
| ---- | -------- | -------- | -------- | ------- | -------- | -------- | ------- | -------- | -------- | ---------- |
| Were | 7 of 153 | 12 of 74 | 12 of 50 | 4 of 23 | 14 of 39 | 17 of 33 | 6 of 22 | 17 of 29 | 14 of 25 | 227 of 233 |

Good at both ends, rough in the middle. Between 6 and 9 it says a little more than it should.

## Unfinished months

`node scripts/measure-unfinished.ts fresh 40`

| Days after the month | Refunds that were in | Forecast of all refunds off by | Profit off by (of sales) | Profit off when the month is closed as it is | Called finished |
| -------------------- | -------------------- | ------------------------------ | ------------------------ | -------------------------------------------- | --------------- |
| 0                    | 31.6%                | 9.7%                           | 1.1%                     | 2.7%                                         | 51%             |
| 7                    | 49.9%                | 7.3%                           | 1.1%                     | 1.7%                                         | 71%             |
| 14                   | 67.5%                | 5.8%                           | 0.8%                     | 1.0%                                         | 81%             |
| 28                   | 87.8%                | 2.6%                           | 0.3%                     | 0.4%                                         | 93%             |
| 42                   | 96.0%                | 1.5%                           | 0.1%                     | 0.1%                                         | 97%             |

The forecast helps most in the first two weeks. After four weeks it hardly matters.
