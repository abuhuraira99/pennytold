# Design

One world, one form, two colour schemes. Everything on a screen is either a figure, a sentence, or a part of the harbour that means something.

## The form

A sale is a cargo ship. Everyone who gets a share of the price loads freight on her. What is left is the part of her side that stays dry between the load line and the water. The load line is the round white mark real ships carry.

| What it shows          | How it looks                                                                   |
| ---------------------- | ------------------------------------------------------------------------------ |
| Money is left          | A pale band shows under the mark, and places on deck stay empty                |
| Almost nothing is left | The water touches the mark                                                     |
| A loss                 | The mark is under water, and the ship lies deeper at the stern                 |
| Measured cost          | A steel container                                                              |
| Shared bill            | A load under a net                                                             |
| Assumed cost           | A load in fog, without an edge                                                 |
| How sure it is         | The height of the waves. They reach from the hardest fair count to the kindest |

The same form comes in four sizes:

- **Ship** ([ship.ts](apps/web/src/harbour/ship.ts)): one sale, with its freight. A container is as long as its money.
- **Mark** ([lens.ts](apps/web/src/harbour/lens.ts)): the load line close up. At 40 pixels it is the logo, at 44 a month, at 132 the answer for a product.
- **Shore** ([shore.ts](apps/web/src/harbour/shore.ts)): a whole list. One waterline runs down all products, on a scale that is the square root of the money, with its marks in the header.
- **Bay** ([bay.ts](apps/web/src/harbour/bay.ts)): the place, with sky, sun, cranes and up to four ships.

A loss is told by form, place and words. No colour stands for good or bad.

## Colours

Four families: water, sky, steel and ink. They are tokens in [look.css](apps/web/src/harbour/look.css), and nothing outside that file names a colour, except the pages that are sent as one file.

| Token                | Dusk                          | Dawn                          | Used for                                   |
| -------------------- | ----------------------------- | ----------------------------- | ------------------------------------------ |
| `--sea1` to `--sea3` | `#1d7682` `#0d5160` `#073642` | `#b04a36` `#84301f` `#5a1d13` | water                                      |
| `--sky1`, `--sky2`   | `#eeb5b0` `#fbe7dc`           | `#b9d9d6` `#f3f1e6`           | sky, top of every page                     |
| `--dry`              | `#ffd5ca`                     | `#c4efe9`                     | what is left, the selected row             |
| `--steel`            | `#c8462d`                     | `#147681`                     | containers, cranes                         |
| `--act`              | `#c03f27`                     | `#0f6670`                     | the one main button, the thumb of a slider |
| `--ink`, `--soft`    | `#06303a` `#33545c`           | `#3b1310` `#673b34`           | text                                       |
| `--paper`, `--tint`  | `#fffaf7` `#f8e0dc`           | `#fffdf9` `#e4efec`           | sheets, ground                             |

Dawn is Dusk turned round. The red of ship's primer becomes the water, and the petrol becomes the steel. All text reaches 4.5 to 1 in both.

## Type

Livvic, weights 500, 600 and 700, self-hosted. Its figures are round, open and all equally wide. Headings are sentences that hold the answer: "October left $33". Body text is 17 pixels, small text 15, never below 14.

## Shapes

- Sheets have a radius of 28 pixels (24 on a phone), inner shapes 14 to 18, controls are pills.
- Every filled or outlined shape wider than 24 pixels has a radius of at least 10. [soft.ts](tests/soft.ts) measures this on every screen.
- One shadow recipe, `--shadow`. No borders around sheets, no lines between rows. Long tables tint every other row.
- No capitals, no pure black, no solid bar across the top.

## Layout

- The public pages are the whole harbour with one sheet on it.
- The list screens are calm: sentence, months, filters, list, one panel. The harbour is there as the sky at the top, the shoreline and the marks.
- The other pages of a client begin at the water ([Head.tsx](apps/web/src/desk/Head.tsx)): sky, one sentence with the answer, the quay behind it, and the first sheet reaching into the sea.
- Above every list stand the same three tools ([Tools.tsx](apps/web/src/harbour/Tools.tsx)): groups at the left, the order and the search at the right.
- The costs of a sale are grouped by how they are known. Known ones are open, shared and estimated ones open when asked.
- A figure somebody can't rely on yet says so before it is read, on a sheet of its own (a missing payout) or in the headline ("so far").
- Only one main button on a screen. Everything else is quiet or a link.
- Below 1040 pixels the side panel becomes a page of its own. Below 760 the pages of a client become a row you can push sideways.

## Movement

Things float. They don't fly in, fade in or bounce.

- Freight travels from the quay to the ship it belongs to. A ship sinks a little with every load and comes to rest like a float (a spring, 62 stiff and 6.2 damped).
- When the order of a list changes, the shore flows into its new line in 0.6 seconds.
- A price under your finger, or typed, moves the ship in the same frame.
- A product that is dropped sails out of the picture.
- Buttons press to 97% in 160 milliseconds. What the keyboard starts is never animated.
- With reduced motion everything is in its place at once.
- Small marks come to rest and then use no processor.

## Words

- "You keep 61 cents of every sale." The accountant's word may stand beside it.
- The strength of a word follows the count behind it: "almost surely loses", "probably loses", "too close to call", "probably earns", "almost surely earns". "However you count" is only for a verdict.
- A figure that is compared names what it is compared with.
- Plain sentences with the figure in them. No exclamation, no praise.
- Every uncertain answer says what it turns on, and what would settle it.
- "Worth a look", never "you will get this back".
- Where a decision is made, it says that this isn't tax, accounting or investment advice.

## Not here

Green for profit and red for loss, coins, dollar signs as decoration, piggy banks, rows of boxes with big numbers, doughnuts, glowing lines, grey ribbons. Toys, animals and cartoon faces.

## When the rules disagree

Truth of a figure first, then being able to read and use it, then the world.
