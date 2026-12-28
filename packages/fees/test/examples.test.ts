import { describe, expect, test } from 'vitest';
import examples from '../data/us/examples.json' with { type: 'json' };
import * as f from '../src/index.ts';

const book = f.usFees;
const ounces = (w: string) => Number(w.split(' ')[0]) * (w.endsWith('lb') ? 16 : 1);
const parcel = (e: { sidesIn: number[]; weight: string }): f.Parcel => ({
  sides: e.sidesIn as [number, number, number],
  ounces: ounces(e.weight),
});
const dollars = (m: number) => (m / f.DOLLAR).toFixed(2);

/** Every example Amazon prints beside its US fees. */
describe('Amazon’s own worked examples', () => {
  for (const e of examples.fulfilment)
    for (const [day, fee] of Object.entries(e.fees))
      test(`${e.name}, ${day}: $${fee}`, () => {
        const r = f.fulfilment(
          book,
          { parcel: parcel(e), category: e.category, type: e.product as f.ProductType },
          f.micros(e.price),
          day,
        );
        // Two examples on the main page leave out the extra fee for flat items.
        expect(dollars('withoutHandling' in e ? r.fee - r.handling : r.fee)).toBe(fee);
        if ('packagingFee' in e)
          expect(dollars(f.packaging(book, r.size, day))).toBe(e.packagingFee);
      });

  for (const e of examples.sizes)
    test(`size of ${e.name}`, () => {
      const s = f.sizeOf(book, parcel(e), e.day);
      expect(s.tier).toBe(e.tier);
      if ('volumeLb' in e) expect((s.volumeOunces / 16).toFixed(1)).toBe(e.volumeLb);
    });

  for (const e of examples.referral)
    test(`commission on a ${e.name} for $${e.price}`, () => {
      expect(dollars(f.referral(book, e.category, f.micros(e.price), '2026-12-15').fee)).toBe(
        e.fee,
      );
    });

  for (const e of examples.refundAdministration)
    test(`kept after a refund: ${e.name}`, () => {
      const day = '2026-12-15';
      const paid = f.referral(book, e.category, f.micros(e.price), day).fee;
      expect(dollars(f.refundAdministration(book, e.category, paid, day))).toBe(e.fee);
    });

  for (const e of examples.storage)
    test(`storage: ${e.name}`, () => {
      const sum = e.stock.reduce((a, s) => {
        const rate = f.storageRate(
          book,
          {
            group: 'standard',
            category: e.category,
            dangerous: false,
            utilisationWeeks: 'utilisationWeeks' in e ? e.utilisationWeeks : undefined,
          },
          s.ageDays,
          e.day,
        );
        return a + f.storageBill(rate, Number(e.cubicFeet), s.units);
      }, 0);
      expect(dollars(sum)).toBe(e.fee);
    });

  for (const e of examples.agedSurcharge)
    test(`old stock: ${e.units} × ${e.name}, ${e.ageDays} days`, () => {
      const item = { group: 'standard' as const, category: e.category, dangerous: false };
      const cf = Number(e.cubicFeet);
      const all = f.storageBill(f.storageRate(book, item, e.ageDays, e.day), cf, e.units);
      const young = f.storageBill(f.storageRate(book, item, 0, e.day), cf, e.units);
      expect(dollars(all - young)).toBe(e.surcharge);
    });

  for (const e of examples.returnsProcessing)
    test(`return of ${e.name}, ${e.day}`, () => {
      const r = f.returnsProcessing(
        book,
        { parcel: parcel(e), category: e.category, type: 'nonApparel' },
        e.day,
      );
      expect(dollars(r.fee)).toBe(e.fee);
    });

  for (const e of examples.lowInventory)
    test(`running low: ${e.tier}, ${e.units} units`, () => {
      const days = Math.max(e.units / e.perDayBefore, e.units / e.perDayAfter);
      const size = { tier: e.tier, ounces: Number(e.ounces) } as f.Size;
      expect(dollars(f.lowInventory(book, size, days, e.day))).toBe(e.fee);
    });

  for (const e of examples.removal)
    test(`taking back a ${e.name}`, () => {
      const group = e.tier.endsWith('standard') ? 'standard' : 'oversize';
      const size = { tier: e.tier, group, ounces: Number(e.weightLb) * 16 } as f.Size;
      expect(dollars(f.removal(book, size, e.day))).toBe(e.fee);
    });
});
