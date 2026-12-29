# Measurements

What was measured, how, and what came out, the weak numbers included. Everything was measured on simulated businesses, because only there the true profit is known. No figure here comes from a real shop, and none is a promise about yours.

Taken on 28 December 2026. Each one can be repeated with the command beside it.

## The simulated businesses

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

Four payout files of a simulated shop, one of them broken in one of nine ways, a hundred times each.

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
| 9 days after  | 93.5%        | 4.2%  | 2.3%  | 31.0%                     | 6.1%                       | 8.2%                   | 78 of 80          |
| 25 days after | 90.9%        | 3.8%  | 5.3%  | 29.3%                     | 5.9%                       | 8.2%                   | 79 of 80          |
| 60 days after | 94.2%        | 2.5%  | 3.3%  | 29.0%                     | 5.7%                       | 8.2%                   | 79 of 80          |

The ranges are wide. Most of the width comes from one question: which products the shop's own adverts really sold. An owner who can answer it gets a much narrower range.

Of 79 products called "makes money however you count", 2 lost money. Of 200 called "loses money however you count", 2 made some. 414 were left as "depends".

### What went wrong before

The width was set on a tuning set. A second set showed 86%, so it was widened, and a third showed 90%. Then the first trial with whole payout files, as a seller really has them, showed a flaw all three had missed: the test had cut payouts in the middle and so could see sales that Amazon was still holding. With real files a shop's newest month came out far too low, because all of its rent and adverts lay on two thirds of its sales. Two rules were added ([unfinished months](unfinished-months.md)), the test was changed to whole files, and the table above is from a fourth set. It was measured again after the [review](#what-a-review-found) and after the [sealed test](#businesses-with-a-sealed-answer) below changed the engine, and not used to tune anything.

### Months that are still running

`node scripts/measure-running.ts mole 60`

A bill for rent covers the whole month, and on the 20th only a part of the sales is in a file. Each bill is cut to that part, and how large it should be hangs on sales nobody has seen yet.

| Looked at                                     | Sales in a file | Single products inside | Whole shop inside | Range of the shop, as a share of sales | Error of the best estimate |
| --------------------------------------------- | --------------- | ---------------------- | ----------------- | -------------------------------------- | -------------------------- |
| 24 June                                       | 46.7%           | 93.5%                  | 60 of 60          | 13.9%                                  | 1.2%                       |
| 23 July                                       | 38.9%           | 92.7%                  | 60 of 60          | 15.3%                                  | 1.4%                       |
| 19 August                                     | 29.3%           | 93.4%                  | 60 of 60          | 16.7%                                  | 1.1%                       |
| 31 July, with a payout that ended on the 22nd | 38.9%           | 84.1%                  | 60 of 60          | 16.8%                                  | 3.6%                       |

For the whole shop the range is wider than it had to be here. The sealed test shows why it was made so. The last row is weaker because the advert report was made nine days after the last payout, so it holds adverts for sales that aren't in a file. Download both on the same day.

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
| Sure    | 0               | 2            | 444       | $67,425                         |
| Leaning | 57              | 62           | 0         | $22,747                         |

"Sure" is worse than the usual way when every open question is answered with "keep it": 166 of the 444 open products should have gone. It sent no good product away here, and that is all it can promise. "Leaning" made the cheapest mistakes, and still 119 of them.

Is the lean honest? Of the products said to be better gone in so many of ten ways, this many really were:

| Said | 0-1       | 1-2      | 2-3      | 3-4      | 4-5      | 5-6      | 6-7      | 7-8      | 8-9      | 9-10       |
| ---- | --------- | -------- | -------- | -------- | -------- | -------- | -------- | -------- | -------- | ---------- |
| Were | 10 of 174 | 13 of 74 | 10 of 49 | 18 of 50 | 11 of 29 | 11 of 27 | 14 of 35 | 25 of 34 | 25 of 32 | 185 of 189 |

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

Forty businesses were made separately, without sight of the engine, with their own rules for costs, seasons and bills. The answers stayed closed while the engine was built, and a program scored them once. For each shop it looked at one month that was over and at the newest one, which in most cases was still running.

|                               | Month that is over | Newest month |
| ----------------------------- | ------------------ | ------------ |
| Single products, truth inside | 97.5% of 478       | 96.8% of 441 |
| Range as a share of sales     | 29.3%              | 34.7%        |
| Error of the best estimate    | 3.8%               | 5.0%         |
| **Whole shop, truth inside**  | 34 of 40           | **23 of 40** |

All 582 payouts matched to the penny, no line was unknown, and all 38,082 units were read right. Of 214 products called "makes money however you count", 3 didn't. Of 84 called "loses", 4 made some. Dropping by the lean was right for 807 of 919 products, and its mistakes cost $3,859 a month, against $31,712 for keeping everything.

23 of 40 is bad. The page says "nine times out of ten" there. The newest months were seen in the middle of November, with sales growing towards the holidays, and the engine took the pace so far for the pace of the whole month. The best estimate can't know better, but the range has to say so. Nothing in my own tests had looked at a running month, so nothing had shown it.

Since then the range grows with the part of the month that nobody has seen, for single products and for the shop. The size was chosen on my tuning set, and the table for running months above is from a set used for nothing else. The sealed businesses were not scored again, because a test that has been seen isn't one any more. So the 23 stands, and that the new range would hold there isn't proven.

## What a review found

`npx vitest run packages/engine/test/penny.test.ts`

Before the first release a reviewer was asked to find a lost or doubled penny. They proved 22 cases, although every payout matched and no line was without a place. The worst: a fee that named no product and wasn't one of seven known bills was in the payout and in nobody's profit, a month without sales lost its rent, and an advert report that used ASINs made the adverts disappear. All 22 are fixed, and the test above holds the ones that touch a sum. "Every line has a place" had been checked. "Every place reaches a result" hadn't.

## Speed

`node scripts/measure-million.ts` with the built site running

| What                                                           | Result                                       |
| -------------------------------------------------------------- | -------------------------------------------- |
| 1,012,087 settlement lines in 252 files, from drop to the list | 7.0 s, the page never stood still over 67 ms |
| The January check with 20,000 products                         | 4.6 s, longest pause 117 ms                  |
| First page usable on a 1 Mbit/s line, nothing cached           | 1.1 s                                        |
| January check usable on the same line                          | 1.0 s                                        |

Measured on an ordinary 16 GB Windows laptop. The first line was measured on 29 December with the computer at rest. While it was busy with other work the same took 14.1 s. The other three were measured while it was busy.

Lighthouse on a simulated phone gave all three pages 100 for speed on 29 December, with the computer at rest and the graphics emulator of the test browser switched off. While the computer was busy it was 96 to 98, and with the emulator it jumped between 70 and 93. Accessibility and good practice were 100 on all three. Search readiness is 91: the page forbids every outgoing request, so the tool can't fetch `robots.txt` from inside it.
