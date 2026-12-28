# Measurements

What was measured, how, and what came out, the weak numbers included. Everything was measured on invented businesses, because only there the true profit is known. No figure here comes from a real shop, and none is a promise about yours.

Taken on 28 December 2026. Each one can be repeated with the command beside it.

## The invented businesses

A business is made from a seed: 4 to 14 products, half a year, day by day. Prices, costs, sales, returns and adverts are drawn from wide ranges. Every cost has a known cause. A freight bill grows with the size of what was shipped, the shop's adverts pull some products much more than others, a quarter of the products get none of them. Pennytold only sees what an owner would have: the payout files that exist on that day, deliveries, an advert report and the bills.

I wrote both the businesses and the engine, so some of my own assumptions may be in both. A second set, made separately without sight of the engine, is scored once and [reported below](#businesses-with-a-sealed-answer).

## To the penny

`npx vitest run packages/engine/test/books.test.ts`

10,000 generated payouts with every known line type, a few that don't exist, five currencies (one without cents) and both decimal signs. The total matched all 10,000 times, and every line was in exactly one place. The order of the lines and reading a file twice changed nothing.

## Fees

`npx vitest run packages/fees`

All 109 figures from Amazon's worked examples come out right, 63 of them fulfilment fees. Every limit of size, weight and price was tried on both sides.

## Damaged files

`node scripts/measure-damaged.ts 100`

Four payout files of an invented shop, one of them broken in one of nine ways, a hundred times each.

| What was broken                  | Noticed | Read right all the same | Quietly wrong |
| -------------------------------- | ------- | ----------------------- | ------------- |
| A line is missing                | 100     | 0                       | 0             |
| Lines came twice                 | 100     | 0                       | 0             |
| The download was cut off         | 100     | 0                       | 0             |
| A column has another name        | 77      | 23                      | 0             |
| One amount has a wrong digit     | 100     | 0                       | 0             |
| An amount is a word              | 100     | 0                       | 0             |
| A whole payout is missing        | 100     | 0                       | 0             |
| One file is in another currency  | 100     | 0                       | 0             |
| A fee nobody has seen (76 files) | 76      | 0                       | 0             |

The 23 are the date column, which Amazon writes twice, so the other one is used. A first run found that a file without any date column was read as if everything had been sold in 1970. That is refused now. The hundred files that weren't broken gave no false alarm.

## Do the ranges hold?

`node scripts/measure-ranges.ts quay 80`

A range should hold the truth nine times out of ten. Sales that Amazon still holds back are in no file, so nine days after the month the answer is about the 84% that are.

| Look at July  | Truth inside | Below | Above | Range as a share of sales | Error of the best estimate | Error of the usual way | Whole shop inside |
| ------------- | ------------ | ----- | ----- | ------------------------- | -------------------------- | ---------------------- | ----------------- |
| 9 days after  | 91.8%        | 4.9%  | 3.3%  | 29.4%                     | 6.1%                       | 8.2%                   | 76 of 80          |
| 25 days after | 90.9%        | 3.8%  | 5.3%  | 29.3%                     | 5.9%                       | 8.2%                   | 79 of 80          |
| 60 days after | 94.2%        | 2.5%  | 3.3%  | 29.0%                     | 5.7%                       | 8.2%                   | 79 of 80          |

The ranges are wide. Most of the width comes from one question: which products the shop's own adverts really sold. An owner who can answer it gets a much narrower range.

Of 79 products called "makes money however you count", 2 lost money. Of 200 called "loses money however you count", 2 made some. 414 were left as "depends".

### What went wrong before

The width was set on a tuning set. A second set showed 86%, so it was widened, and a third showed 90%. Then the first trial with whole payout files, as a seller really has them, showed a flaw all three had missed: the test had cut payouts in the middle and so could see sales that Amazon was still holding. With real files a shop's newest month came out far too low, because all of its rent and adverts lay on two thirds of its sales. Two rules were added ([unfinished months](unfinished-months.md)), the test was changed to whole files, and the table above is from a fourth set. It was measured again after the [review](#what-a-review-found) below changed the engine, and not used to tune anything.

## Better decisions?

`node scripts/measure-decisions.ts quay 80`

693 products. 322 of them cost their shop money, counting only the bills that would stop without them. Four ways to decide:

- **Usual**: lines that arrived by the last day of the month, one product cost, shared bills split by sales.
- **Careful**: the same, but it waits a month for refunds and uses the newest product cost.
- **Sure**: Pennytold, dropping a product only when that is better in every fair way of counting.
- **Leaning**: Pennytold, dropping it when that is better in more than half of them.

| Way     | Wrongly dropped | Wrongly kept | Left open | Cost of all mistakes in a month |
| ------- | --------------- | ------------ | --------- | ------------------------------- |
| Usual   | 103             | 47           | 0         | $39,635                         |
| Careful | 114             | 34           | 0         | $35,457                         |
| Sure    | 1               | 3            | 427       | $59,909                         |
| Leaning | 55              | 63           | 0         | $22,804                         |

"Sure" is worse than the usual way when every open question is answered with "keep it": 155 of the 427 open products should have gone. It almost never sends a good product away, and that is all it can promise. "Leaning" made the cheapest mistakes, and still 118 of them.

Is the lean honest? Of the products said to be better gone in so many of ten ways, this many really were:

| Said | 0-1       | 1-2      | 2-3      | 3-4      | 4-5      | 5-6      | 6-7      | 7-8      | 8-9      | 9-10       |
| ---- | --------- | -------- | -------- | -------- | -------- | -------- | -------- | -------- | -------- | ---------- |
| Were | 11 of 182 | 13 of 71 | 12 of 54 | 17 of 45 | 10 of 27 | 13 of 27 | 10 of 31 | 22 of 30 | 22 of 29 | 192 of 197 |

Good at both ends, rough in the middle.

## Unfinished months

`node scripts/measure-unfinished.ts quay 40`

| Days after the month | Sales in a file | Refunds that were in | Forecast of all refunds off by | Profit off by (of sales) | Profit off when the month is closed as it is | Called finished |
| -------------------- | --------------- | -------------------- | ------------------------------ | ------------------------ | -------------------------------------------- | --------------- |
| 0                    | 38.7%           | 23.5%                | 12.9%                          | 2.2%                     | 4.1%                                         | 17%             |
| 7                    | 83.8%           | 44.5%                | 8.6%                           | 1.6%                     | 4.4%                                         | 43%             |
| 14                   | 83.8%           | 44.5%                | 8.6%                           | 1.6%                     | 4.4%                                         | 43%             |
| 28                   | 100.0%          | 72.0%                | 5.4%                           | 0.4%                     | 1.8%                                         | 82%             |
| 42                   | 100.0%          | 90.6%                | 2.0%                           | 0.2%                     | 0.6%                                         | 94%             |

Payouts come every two weeks, so day 7 and day 14 look at the same files here.

## Businesses with a sealed answer

@@SEALED@@

## What a review found

`npx vitest run packages/engine/test/penny.test.ts`

Before the first release a reviewer was asked to find a lost or doubled penny. They proved 22 cases, although every payout matched and no line was without a place. The worst: a fee that named no product and wasn't one of seven known bills was in the payout and in nobody's profit, a month without sales lost its rent, and an advert report that used ASINs made the adverts disappear. All 22 are fixed, and the test above holds the ones that touch a sum. "Every line has a place" had been checked. "Every place reaches a result" hadn't.

## Speed

`node scripts/measure-million.ts` with the built site running

| What                                                           | Result                                         |
| -------------------------------------------------------------- | ---------------------------------------------- |
| 1,012,087 settlement lines in 252 files, from drop to the list | 14.1 s, the page never stood still over 147 ms |
| The January check with 20,000 products                         | 4.6 s, longest pause 117 ms                    |
| First page usable on a 1 Mbit/s line, nothing cached           | 1.1 s                                          |
| January check usable on the same line                          | 1.0 s                                          |

Measured on an ordinary 16 GB Windows laptop that was busy with other work, so your computer may be faster.

Lighthouse on a simulated phone gave the first page 96, the January check 96 and the client screens 98 for speed, with the graphics emulator of the test browser switched off. With it, on the same busy computer, the speed figure jumped between 70 and 93. Accessibility and good practice were 100 on all three. Search readiness is 91: the page forbids every outgoing request, so the tool can't fetch `robots.txt` from inside it.
