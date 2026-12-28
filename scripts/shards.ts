import { spawn } from 'node:child_process';
import { availableParallelism, freemem } from 'node:os';

/**
 * Splits a measurement over a few processes. Every business is still measured exactly once, and the
 * parts are only added up, so the answer is the same as from one long run.
 */
export async function inShards<T>(
  script: string,
  args: readonly string[],
  count: number,
  one: (i: number) => T,
): Promise<T[]> {
  const mine = process.env.SHARD;
  if (mine) {
    const [k = 0, of = 1] = mine.split('/').map(Number);
    const out: [number, T][] = [];
    for (let i = k; i < count; i += of) out.push([i, one(i)]);
    process.stdout.write(JSON.stringify(out));
    process.exit(0);
  }
  // A quarter of the cores, and never more than the free memory carries.
  const shards = Math.max(
    1,
    Math.min(4, Math.floor(availableParallelism() / 3), Math.floor(freemem() / 700_000_000)),
  );
  const parts = await Promise.all(
    Array.from(
      { length: shards },
      (_, k) =>
        new Promise<[number, T][]>((ok, no) => {
          const p = spawn(process.execPath, [script, ...args], {
            env: { ...process.env, SHARD: `${k}/${shards}` },
            stdio: ['ignore', 'pipe', 'inherit'],
          });
          let text = '';
          p.stdout.on('data', (d: Buffer) => (text += d.toString()));
          p.on('close', (code) =>
            code === 0
              ? ok(JSON.parse(text) as [number, T][])
              : no(new Error(`A part of the measurement failed (${code})`)),
          );
        }),
    ),
  );
  const all = parts.flat().sort((a, b) => a[0] - b[0]);
  if (all.length !== count) throw new Error(`${all.length} of ${count} were measured`);
  return all.map(([, x]) => x);
}
