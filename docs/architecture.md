# How it is built

```mermaid
flowchart LR
  subgraph Browser
    P[Pages: Preact] -->|asks| W[One worker per open client]
    W --> E[Engine: pure functions]
    E --> F[Fee tables: dated data]
    P --> V[Vault: encrypted IndexedDB]
    V -->|files of one client| W
  end
  Files[Files from Amazon and the owner] --> P
  P --> Out[Letter, sheets, bookkeeping files]
```

There is no server. The pages are plain files, and their security policy forbids every request.

| Part                                  | What it does                                                                           | Licence            |
| ------------------------------------- | -------------------------------------------------------------------------------------- | ------------------ |
| [packages/fees](../packages/fees)     | Amazon's US fees as dated data, and the sums that use them                             | data CC0, code MIT |
| [packages/engine](../packages/engine) | reads files, places every line, splits bills, works out ranges, verdicts and forecasts | AGPL 3.0           |
| [packages/worlds](../packages/worlds) | invented businesses whose true profit is known, and their files in Amazon's layout     | MIT                |
| [apps/web](../apps/web)               | the first page, the January check and the client screens                               | AGPL 3.0           |

The engine knows no clock, no network and no storage. The day is always handed in, so every result can be repeated.

## The life of a sale

```mermaid
sequenceDiagram
  participant C as Customer
  participant A as Amazon
  participant F as Payout file
  participant P as Pennytold
  C->>A: buys on 21 October
  A->>F: price, commission, delivery (about nine days later)
  A->>F: storage of October (first half of November)
  C->>A: sends it back in November
  A->>F: refund, part of the commission kept
  F->>P: every line finds a place
  P->>P: all of it counts in October, the month of the sale
```

## Where a line goes

```mermaid
flowchart TD
  L[A line of the file] --> K{Is this kind of line known?}
  K -->|no| U[Not understood yet, in the open]
  K -->|yes| S{Does it name a product?}
  S -->|yes| M[Measured, in the month of the sale]
  S -->|no| B[A shared bill of its month]
  B --> W1[by room on the shelf]
  B --> W2[by size of what was sold]
  B --> W3[by number sold]
  B --> W4[by sales]
  W1 & W2 & W3 & W4 --> R[Shares that add up to the bill, cent for cent]
```

## The data

```mermaid
erDiagram
  CLIENT ||--o{ FILE : "has, encrypted"
  CLIENT ||--|| SETTINGS : "bills, typed costs"
  CLIENT ||--o{ DECISION : "wrote down"
  CLIENT ||--o{ TERMS : "agreed on, by version"
  CLIENT ||--o{ SNAPSHOT : "saw a month as"
  FILE ||--o{ PAYOUT : contains
  PAYOUT ||--|{ LINE : "adds up from"
  LINE }o--|| KIND : "transaction, type, name"
  KIND }o--o| PLACE : "belongs to"
  LINE }o--o| PRODUCT : names
  PRODUCT ||--o{ DELIVERY : "was bought in"
```

Each client is a database of its own with a key of its own. Opening a client starts a worker that only ever gets that client's files. Closing it ends the worker and its memory.

Lines are kept in columns of numbers instead of a million small objects. That is why a million of them fit into a browser tab.

## Money

Amounts in files are whole cents. Shares of a cent only exist inside the sums, as whole millionths. Amounts are read digit by digit and never pass through a floating point number. A split hands out the pennies that are left over by a fixed rule ([splitting](splitting-bills.md)), and a shown list always adds up to the shown sum.

More decisions and their reasons are in [decisions](decisions).
