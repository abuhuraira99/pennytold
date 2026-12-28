/**
 * Reads the first filled sheet of an Excel file. An xlsx file is a zip of XML, and both browsers
 * and Node can unzip on their own, so this needs no library and no file leaves the computer.
 *
 * A file can lie about its size or be built to take forever. So the bytes are counted while they
 * come out, and the XML is walked from mark to mark, each part once.
 */
export const isXlsx = (b: Uint8Array): boolean =>
  b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

/** The most that is unpacked from one file, all sheets together. */
const MOST = 300 * 1024 * 1024;
const TOO_LARGE = 'This Excel sheet is too large. Save it as CSV and try again';
/** Excel's own last column is XFD. */
const COLUMNS = 16_384;

async function inflate(data: Uint8Array, room: number): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > room) {
      await reader.cancel();
      throw new Error(TOO_LARGE);
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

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
  let room = MOST;
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50)
      throw new Error('This Excel file is damaged');
    const method = v.getUint16(at + 10, true);
    const packed = v.getUint32(at + 20, true);
    const nameLength = v.getUint16(at + 28, true);
    const name = text.decode(b.subarray(at + 46, at + 46 + nameLength));
    const local = v.getUint32(at + 42, true);
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!wanted(name)) continue;
    if (local + 30 > b.length) throw new Error('This Excel file is damaged');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = b.subarray(start, start + packed);
    const plainBytes = method === 0 ? data : await inflate(data, room);
    room -= plainBytes.length;
    if (room < 0) throw new Error(TOO_LARGE);
    out.set(name, text.decode(plainBytes));
  }
  return out;
}

/** A character by its number. A number that is none becomes the mark for "unreadable". */
const letter = (n: number): string =>
  n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
const plain = (s: string): string =>
  s.includes('&')
    ? s
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#x([0-9a-f]{1,8});/gi, (_, h: string) => letter(parseInt(h, 16)))
        .replace(/&#(\d{1,9});/g, (_, d: string) => letter(Number(d)))
        .replace(/&amp;/g, '&')
    : s;

/**
 * Every `<name …>…</name>` in a piece of XML, one after the other. A part without an end is the
 * last one, so that a damaged file is never searched twice.
 */
function* parts(xml: string, name: string): Generator<{ head: string; body: string }> {
  const open = `<${name}`;
  const close = `</${name}>`;
  let at = 0;
  for (;;) {
    at = xml.indexOf(open, at);
    if (at < 0) return;
    const after = xml.charCodeAt(at + open.length);
    // "<c" must not find "<cols".
    if (
      after !== 62 &&
      after !== 47 &&
      after !== 32 &&
      after !== 10 &&
      after !== 13 &&
      after !== 9
    ) {
      at += open.length;
      continue;
    }
    const end = xml.indexOf('>', at);
    if (end < 0) return;
    const head = xml.slice(at + open.length, end);
    if (head.endsWith('/')) {
      yield { head: head.slice(0, -1), body: '' };
      at = end + 1;
      continue;
    }
    const stop = xml.indexOf(close, end);
    if (stop < 0) return;
    yield { head, body: xml.slice(end + 1, stop) };
    at = stop + close.length;
  }
}
/** The text of a cell, without the small reading aids some languages put above it. */
function words(xml: string): string {
  let s = xml;
  for (let a = s.indexOf('<rPh'); a >= 0; a = s.indexOf('<rPh', a)) {
    const z = s.indexOf('</rPh>', a);
    if (z < 0) break;
    s = s.slice(0, a) + s.slice(z + 6);
  }
  let out = '';
  for (const t of parts(s, 't')) out += plain(t.body);
  return out;
}
const column = (ref: string): number => {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0) - 64;
    if (c < 1 || c > 26) break;
    n = n * 26 + c;
    if (n > COLUMNS) return -1;
  }
  return n - 1;
};

export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzip(bytes, (n) =>
    /^xl\/(?:sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n),
  );
  const shared: string[] = [];
  for (const s of parts(files.get('xl/sharedStrings.xml') ?? '', 'si')) shared.push(words(s.body));
  const names = [...files.keys()]
    .filter((n) => n.includes('worksheets/'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const name of names) {
    const rows: string[][] = [];
    for (const r of parts(files.get(name) ?? '', 'row')) {
      const cells: string[] = [];
      for (const c of parts(r.body, 'c')) {
        const ref = /\br="([A-Z]{1,8})\d+"/.exec(c.head)?.[1];
        const type = /\bt="(\w+)"/.exec(c.head)?.[1];
        let raw = '';
        for (const v of parts(c.body, 'v')) {
          raw = v.body;
          break;
        }
        const value =
          type === 's'
            ? (shared[Number(raw)] ?? '')
            : type === 'inlineStr'
              ? words(c.body)
              : type === 'e'
                ? ''
                : plain(raw);
        const at = ref ? column(ref) : cells.length;
        if (at < 0) throw new Error('This Excel file is damaged');
        cells[at] = value;
      }
      const filled = Array.from(cells, (x) => x ?? '');
      if (filled.some((x) => x !== '')) rows.push(filled);
    }
    if (rows.length > 1) return rows;
  }
  return [];
}
