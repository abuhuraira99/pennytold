# Ranges and verdicts

A result is a best estimate with a lowest and a highest likely value. The truth should lie between them nine times out of ten.

## How the range is made

The month is worked out 400 times. Each time, every shared bill is split in a slightly different fair way, and every guess takes a value within its likely limits: how many returns still come, how many returned goods can be sold again, how far a guessed cost is off. All products are drawn together, because what one product doesn't pay, another one does. The range runs from near the bottom of those 400 results to near the top, with one percent of sales added at both ends for the small things files never tell.

The chance is seeded with the month, so the same files always give the same range.

## Does it hold?

On simulated businesses the true profit is known, so this can be measured. The width was chosen on one set of businesses and judged on another that was never used before:

| When                   | Products | Truth inside the range |
| ---------------------- | -------- | ---------------------- |
| 9 days after the month | 693      | 91.8%                  |
| 25 days after          | 693      | 90.9%                  |
| 60 days after          | 693      | 94.2%                  |

The full record, with the settings that were too narrow, is in [measurements](measurements.md).

A whole shop has a narrower range of its own. How a bill is split doesn't matter for the sum, because all of it is paid either way. What stays open are returns to come, goods that can be sold again, held sales and bills that haven't arrived.

## How a verdict is tested

```mermaid
flowchart TD
  A[Best estimate] --> B[Split every shared bill in every fair way]
  B --> C[Move each guess to both of its limits]
  C --> D{Does the answer turn?}
  D -->|never, and it stays above zero| M[Makes money however you count]
  D -->|never, and it stays below zero| L[Loses money however you count]
  D -->|yes| P[Depends]
  P --> Q[Which question can turn it alone?]
  Q --> R[Name it, with the value at which it turns]
```

All unknowns are pushed in the bad direction together, then in the good one. A verdict has to survive both, and the range as well.

"Depends" is a common answer: 414 of 693 products in the measurement. So it always comes with three more things: how strongly it leans ("loses in 8 of 10 fair ways of counting"), the one question that matters most, and how much money hangs on that question.
