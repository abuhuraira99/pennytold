import type { History, Sale } from './business.ts';
import type { SampleFile } from './sample.ts';

/**
 * Small things that go wrong in real shops, put into the sample clients so that there is something
 * to find. They are never used in a measurement, because the known truth doesn't include them.
 */
export function odd(id: string, h: History): History {
  if (id !== 'little-harbour') return h;
  // From October on, one product is charged as if it were a size larger.
  const from = 95;
  const sku = h.business.products[1]?.sku;
  return {
    ...h,
    events: h.events.map((e) =>
      e.kind === 'sale' && e.sku === sku && e.day >= from
        ? ({ ...e, delivery: e.delivery + 87 } satisfies Sale)
        : e,
    ),
  };
}
export function oddFiles(id: string, files: SampleFile[]): SampleFile[] {
  if (id === 'copper-lane') {
    // A few customers were refunded and never sent anything back.
    return files.map((f) =>
      f.name === 'customer-returns.csv'
        ? {
            ...f,
            text: f.text
              .split('\n')
              .filter((_, i) => i === 0 || i % 9 !== 4)
              .join('\n'),
          }
        : f,
    );
  }
  if (id === 'second-kettle')
    // Nobody has said yet what the last product costs.
    return files.map((f) => {
      if (f.name !== 'deliveries.csv') return f;
      const rows = f.text.split('\n');
      const last = rows.filter(Boolean).at(-1)?.split(',')[0] ?? '';
      return { ...f, text: rows.filter((r) => !r.startsWith(`${last},`)).join('\n') };
    });
  if (id === 'quiet-fox')
    // One payout was forgotten.
    return files.filter((f) => f.name !== files[6]?.name);
  return files;
}
