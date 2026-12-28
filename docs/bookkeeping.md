# Into the books

One payout becomes one balanced entry for what it consists of, and one for the money that reached the bank. Both go through a clearing account, which ends at zero.

A payout that crosses the end of a month becomes two entries, one per month, each with the lines posted in that month.

```text
30 September   Amazon clearing         1,204.11
               Amazon commission         311.40
               Amazon delivery fees      498.02
               Amazon refunds             84.96
                    Amazon sales                   2,098.49
 7 October     Bank                    1,204.11
                    Amazon clearing                1,204.11
```

(An invented example.)

- An entry counts a line on the day it was posted. The product pages count a refund in the month of its sale. Over a year both come to the same, for a single month they can differ.
- Tax has its own account. Pennytold reports it and gives no advice about it.
- Money that is held, and transfers, have their own accounts and never touch the result.
- Payouts in several currencies become one file each.
- A line that isn't understood goes to an account with that name, so that it can't hide.

The files are made for the import pages of QuickBooks Online (journal entries) and Xero (manual journals). Account names have to match your own chart of accounts. Rename them in the file, or create accounts with these names. The QuickBooks columns follow Intuit's help page. The Xero columns are written from memory of its template and weren't tried on a live account, and neither were the QuickBooks files.
