/** Reads tables of text: tabs, commas or semicolons, quoted or not, in the encodings sellers' files come in. */

export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(start));
  } catch {
    // Amazon's older reports and files saved by Excel use the Windows alphabet.
    return new TextDecoder('windows-1252').decode(bytes.subarray(start));
  }
}

export function delimiterOf(text: string): string {
  const head = text
    .slice(0, 20_000)
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .slice(0, 5);
  let best = ',';
  let most = 0;
  for (const d of ['\t', ',', ';', '|']) {
    const counts = head.map((l) => l.replace(/"[^"]*"/g, '').split(d).length - 1);
    const least = Math.min(...counts);
    const score = least * 10 + (counts[0] ?? 0);
    if (score > most) {
      most = score;
      best = d;
    }
  }
  return best;
}

/** Calls `row` for each line. Quotes only open at the start of a cell, so 7" stays 7". */
export function eachRow(
  text: string,
  delimiter: string,
  row: (cells: string[], line: number) => void,
): void {
  const n = text.length;
  let i = 0;
  let cells: string[] = [];
  // The line in the file, blank ones included, so that a person can find it again.
  let line = 1;
  while (i < n) {
    if (text[i] === '"') {
      let cell = '';
      let j = i + 1;
      for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) {
          cell += text.slice(j);
          j = n;
          break;
        }
        cell += text.slice(j, q);
        if (text[q + 1] === '"') {
          cell += '"';
          j = q + 2;
          continue;
        }
        j = q + 1;
        break;
      }
      // Anything between the closing quote and the next divider still belongs to the cell.
      while (j < n && text[j] !== delimiter && text[j] !== '\n') {
        if (text[j] !== '\r') cell += text[j];
        j++;
      }
      cells.push(cell);
      i = j;
    } else {
      let j = i;
      while (j < n && text[j] !== delimiter && text[j] !== '\n') j++;
      let end = j;
      if (text[j] !== delimiter && text[end - 1] === '\r' && end > i) end--;
      cells.push(text.slice(i, end));
      i = j;
    }
    if (i >= n) break;
    if (text[i] === delimiter) {
      i++;
      if (i >= n) cells.push('');
    } else {
      i++;
      if (cells.length > 1 || cells[0] !== '') row(cells, line);
      line++;
      cells = [];
    }
  }
  if (cells.length > 1 || (cells.length === 1 && cells[0] !== '')) row(cells, line);
}

export function table(text: string): string[][] {
  const out: string[][] = [];
  eachRow(text, delimiterOf(text), (r) => out.push(r));
  return out;
}

/** "Your Price ($)" and "your-price" are the same column. */
export const key = (header: string): string =>
  header
    .slice(0, 200)
    .toLowerCase()
    .replace(/\([^()]*\)|[$€£%]/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Reads an amount somebody typed. "1,234.56", "1.234,56" and "12,50" mean what they look like, and
 * "1,234" is a thousand. Null for everything else and for less than zero, so that nothing is
 * counted that wasn't meant.
 */
export function typed(text: string): number | null {
  const s = text.trim().replace(/[\s\u00a0\u202f$]/g, '');
  const european = /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s) || /^\d{1,3}(?:\.\d{3}){2,}$/.test(s);
  const n = number(s, european ? 'comma' : 'point');
  return n === null || n < 0 || n > 1e9 ? null : n;
}

/**
 * Reads a number the way a person would: $1,234.50, 1.234,50, (3.20), 12%. Returns null for
 * anything else, so that a word in a price column is never taken for zero.
 */
export function number(
  cell: string | undefined,
  comma: 'point' | 'comma' = 'point',
): number | null {
  if (cell === undefined) return null;
  let s = cell
    .trim()
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(/^(?:USD|US\$|\$|€|£)|(?:USD|\$|€|£|%)$/g, '');
  let sign = 1;
  if (/^\(.*\)$/.test(s)) {
    sign = -1;
    s = s.slice(1, -1);
  }
  if (/^[-−–]/.test(s)) {
    sign = -sign;
    s = s.slice(1);
  }
  s = s.replace(/^\$/, '');
  if (comma === 'comma') s = s.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  else if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? sign * Number(s) : null;
}
