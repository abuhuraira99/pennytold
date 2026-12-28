/**
 * Reads the first filled sheet of an Excel file. An xlsx file is a zip of XML, and both browsers
 * and Node can unzip on their own, so this needs no library and no file leaves the computer.
 */
export const isXlsx = (b: Uint8Array): boolean =>
  b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The largest sheet that will be unpacked. A zip can claim to be small and turn out huge. */
const MOST = 300 * 1024 * 1024;

async function unzip(
  b: Uint8Array,
  wanted: (name: string) => boolean,
): Promise<Map<string, string>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This Excel file is cut off');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out = new Map<string, string>();
  const text = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50)
      throw new Error('This Excel file is damaged');
    const method = v.getUint16(at + 10, true);
    const packed = v.getUint32(at + 20, true);
    const size = v.getUint32(at + 24, true);
    const nameLength = v.getUint16(at + 28, true);
    const name = text.decode(b.subarray(at + 46, at + 46 + nameLength));
    const local = v.getUint32(at + 42, true);
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!wanted(name)) continue;
    if (size > MOST) throw new Error('This Excel sheet is too large. Save it as CSV and try again');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = b.subarray(start, start + packed);
    out.set(name, text.decode(method === 0 ? data : await inflate(data)));
  }
  return out;
}

const plain = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
const words = (xml: string): string =>
  [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((m) => plain(m[1] ?? ''))
    .join('');
const column = (ref: string): number => {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0) - 64;
    if (c < 1 || c > 26) break;
    n = n * 26 + c;
  }
  return n - 1;
};

export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzip(bytes, (n) =>
    /^xl\/(?:sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n),
  );
  const shared = [
    ...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g),
  ].map((m) => words(m[1] ?? ''));
  const names = [...files.keys()]
    .filter((n) => n.includes('worksheets/'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const name of names) {
    const rows: string[][] = [];
    for (const r of (files.get(name) ?? '').matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of (r[1] ?? '').matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+)\d+"/.exec(c[1] ?? '')?.[1];
        const type = /t="(\w+)"/.exec(c[1] ?? '')?.[1];
        const raw = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1];
        const value =
          type === 's'
            ? (shared[Number(raw)] ?? '')
            : type === 'inlineStr'
              ? words(c[2] ?? '')
              : type === 'e'
                ? ''
                : plain(raw ?? '');
        cells[ref ? column(ref) : cells.length] = value;
      }
      const filled = Array.from(cells, (x) => x ?? '');
      if (filled.some((x) => x !== '')) rows.push(filled);
    }
    if (rows.length > 1) return rows;
  }
  return [];
}
