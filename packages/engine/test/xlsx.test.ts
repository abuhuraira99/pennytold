import { describe, expect, test } from 'vitest';
import { readXlsx } from '../src/files/xlsx.ts';

/** A zip with the files as they are, and a size it only claims. */
async function zip(files: Record<string, string>, claims?: number): Promise<Uint8Array> {
  const text = new TextEncoder();
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = text.encode(name);
    const data = new Uint8Array(
      await new Response(
        new Blob([content]).stream().pipeThrough(new CompressionStream('deflate-raw')),
      ).arrayBuffer(),
    );
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(8, 8, true);
    head.setUint16(26, n.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(10, 8, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, claims ?? content.length, true);
    entry.setUint16(28, n.length, true);
    entry.setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), n, data);
    list.push(new Uint8Array(entry.buffer), n);
    at += 30 + n.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(16, at, true);
  return new Uint8Array(
    await new Blob([...parts, ...list, new Uint8Array(end.buffer)] as BlobPart[]).arrayBuffer(),
  );
}
const sheet = (rows: string) => ({
  'xl/worksheets/sheet1.xml': `<worksheet><cols><col min="1"/></cols><sheetData>${rows}</sheetData></worksheet>`,
});

describe('Excel files', () => {
  test('shared words, inline words, numbers, gaps and special letters', async () => {
    const b = await zip({
      'xl/sharedStrings.xml':
        '<sst><si><t>sku</t></si><si><r><t xml:space="preserve">co</t></r><r><t>st</t></r></si><si/></sst>',
      ...sheet(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>A &amp; B&#x1F600;</t></is></c><c r="C2"><v>4.5</v></c></row>',
      ),
    });
    expect(await readXlsx(b)).toEqual([
      ['sku', '', 'cost'],
      ['A & B😀', '', '4.5'],
    ]);
  });
  test('a character that doesn’t exist is marked, not a crash', async () => {
    const b = await zip(
      sheet(
        '<row><c r="A1" t="inlineStr"><is><t>x&#x110000;</t></is></c></row><row><c r="A2"><v>1</v></c></row>',
      ),
    );
    expect((await readXlsx(b))[0]).toEqual(['x\ufffd']);
  });
  test('a sheet that lies about its size is stopped while it unpacks', async () => {
    const b = await zip(
      sheet('<row><c r="A1"><v>1</v></c></row>'.padEnd(310 * 1024 * 1024, ' ')),
      100,
    );
    await expect(readXlsx(b)).rejects.toThrow('too large');
  }, 60_000);
  test('a column far beyond Excel’s last one is refused', async () => {
    await expect(
      readXlsx(await zip(sheet('<row><c r="ZZZZZ1"><v>1</v></c></row>'))),
    ).rejects.toThrow('damaged');
  });
  test('parts without an end take no time', async () => {
    const b = await zip({
      'xl/sharedStrings.xml': '<si>'.repeat(500_000),
      ...sheet('<row>'.repeat(200_000)),
    });
    const t = performance.now();
    await readXlsx(b);
    expect(performance.now() - t).toBeLessThan(3000);
  });
  test('a file that was cut off says so', async () => {
    const b = await zip(sheet('<row><c r="A1"><v>1</v></c></row>'));
    await expect(readXlsx(b.subarray(0, 60))).rejects.toThrow('cut off');
  });
});
