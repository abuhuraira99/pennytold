# Contributing

Thank you for looking. The most useful things you can bring are a fee that is wrong, and a line name from a real settlement that Pennytold doesn't know yet.

## Before you start

```bash
npm install
npm run check          # linter, types, unit tests
npx playwright install chromium
npm run build
npm run test:browser   # journeys, accessibility, shapes
```

## Rules that hold for every change

- Money is whole cents or whole millionths. No floating point sums, and amounts from files are read digit by digit.
- A shared bill that is split adds up to the bill again.
- The engine asks nobody for the time, the network or storage.
- An unknown line is shown as unknown. Never guess its place.
- A guess is marked as one wherever it is shown.
- The page sends nothing. A test fails if it does.
- New screens follow [DESIGN.md](DESIGN.md).

## A fee changed

Add a table with its start day, its source and the day you read it to `packages/fees/data/us`. Don't edit an old table: past months need it. Put Amazon's own worked example into `examples.json`, and the tests will use it.

## Never send real figures

Settlement files contain order numbers and money. For a bug, change the amounts and SKUs, or describe the line without them. Issues with real customer data will be deleted.
