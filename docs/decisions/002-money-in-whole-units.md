# 2. Money in whole units

Two units are used. Lines of a payout are whole cents (or the smallest unit of the currency), and their sums are exact. Amounts per sale and shares of a bill are whole micros, millionths of a unit, because a month of storage for one small item is a fraction of a cent.

Nothing in the ledger ever passes through a decimal fraction. Amounts are read from the file digit by digit.

Sizes and weights are ordinary decimal numbers with a tolerance far below what a ruler shows. They are measurements, and a parcel of exactly 0.75 inches has to count as 0.75.
