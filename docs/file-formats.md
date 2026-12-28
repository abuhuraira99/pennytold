# File formats

Pennytold recognises a file by its columns. The name of the file doesn't matter. Files stay on your computer.

## What it reads

| File                       | Where it comes from                                     | What it is for                                        |
| -------------------------- | ------------------------------------------------------- | ----------------------------------------------------- |
| Settlement, flat file V2   | Amazon: Payments, All statements, Download flat file V2 | the payouts                                           |
| Fee Preview                | Amazon: Reports, Fulfilment, Fee preview                | sizes, weights, prices and Amazon's own fee estimates |
| Manage Inventory Health    | Amazon: Reports, Fulfilment, Inventory health           | units sold and the age of the stock                   |
| Customer returns           | Amazon: Reports, Fulfilment, FBA customer returns       | which refunds had a parcel, and in what state it was  |
| Inventory ledger, detailed | Amazon: Reports, Fulfilment, Inventory ledger           | units lost and damaged                                |
| Payment transactions       | Shopify: Finance, Payouts, Export transactions          | the payouts of a Shopify store                        |
| Transaction report         | eBay: Payments, Reports                                 | the payouts of an eBay account                        |
| Reconciliation report      | Walmart: Payments                                       | the payouts of a Walmart account                      |

Amazon's column names come from its [developer documentation](https://developer-docs.amazon/sp-api/docs/report-type-values-fba), read on 28 December 2026. Shopify's come from its [help page](https://help.shopify.com/en/manual/payments/shopify-payments/payouts/view-details), eBay's from a list a seller posted in eBay's forum. For Walmart only some columns could be confirmed. **No reader was tried with a file from a real account.** They were tried with invented files in these layouts.

## Lines nobody has explained

Amazon publishes the columns of a settlement and no list of the line names. Pennytold's list ([`amazon-lines.json`](../packages/engine/data/amazon-lines.json)) was put together from public guides. A line that isn't on it goes to a pile called "not understood yet", with its amount, and stays there until somebody says what it is. Exports from eBay and Shopify are cut by date, so the same row can come twice and a payout can lie in two files. Rows are compared one by one and counted once. Shopify's payouts name no product, so its orders stand together in one row without a cost.

Shopify's "adjustment" goes there too, because Shopify uses that word for fees, credits and loan payments alike.

## Costs

A sheet with a SKU (or ASIN) column and a cost column is enough. CSV and Excel both work, and a title above the header is fine.

| Column                    | Also understood                                      |
| ------------------------- | ---------------------------------------------------- |
| `sku`                     | seller sku, msku, asin                               |
| `cost`                    | unit cost, landed cost, cogs, product cost, buy cost |
| `freight`, `duty`, `prep` | added to the cost                                    |
| `ads`                     | ads per sale, ppc                                    |
| `returns`                 | return rate, as 5% or 0.05                           |
| `units`                   | units per month                                      |

For costs that changed, use one line per delivery:

```csv
sku,day,units,goods,freight,duty,prep,currency,rate
LUNCHBOX,2026-06-20,924,5.20,1.10,0.26,0.00,USD,
LUNCHBOX,2026-07-19,641,46.80,1.10,0.35,0.00,CNY,0.1391
```

`rate` is what one unit of the other currency cost in dollars on that day.

Several files are added together. The same product on the same day is a correction, and the newer file counts. That is said beside the file.

## Advertising by product

Any tool can write this file. Negsift's exports can be brought into it. `sku` may hold a SKU or an ASIN. For the same product and month in two files the newer one counts.

```csv
month,sku,spend
2026-09,LUNCHBOX,1222.40
```

## Buying results, for LotSieve

Pennytold can write what each supplier's products really left. Who makes a product is typed on its page, because no file from Amazon says it:

```csv
month,supplier,sku,units,kept_per_unit,low,high,verdict
2026-09,Merrow,LUNCHBOX,647,-2.35,-3.90,0.42,depends
```

And for Negsift, the most a sale can carry in ads:

```csv
month,sku,most_per_sale,low
2026-09,TEAPOT,5.37,2.10
```

Both files have a fixed header and UTF-8 text. Amounts use a point and no currency sign.
