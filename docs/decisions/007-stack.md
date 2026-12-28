# 7. The stack

TypeScript everywhere. The engine is plain functions that know no clock, no network and no storage; the linter enforces this. Node 24 runs the TypeScript files as they are, so there is no build step for tools and measurements.

The pages use Preact and signals, about 6 kB together, because the first page has to be usable within 2.5 seconds on a slow phone line. Vite builds three separate pages, so the January check doesn't load the agency desk.

Files are read in a web worker. A million lines are kept in columns of numbers instead of objects, which takes about a tenth of the memory.
