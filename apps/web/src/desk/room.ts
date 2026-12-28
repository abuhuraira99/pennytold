import type { DeskApi } from './worker.ts';

type Result<K extends keyof DeskApi> = Awaited<ReturnType<DeskApi[K]>>;

/** The client was left before the answer came. */
export class Closed extends Error {}
/** One client's worker. Closing it throws its memory away. */
export class Room {
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private readonly waiting = new Map<
    number,
    { ok: (x: unknown) => void; no: (e: Error) => void }
  >();
  private next = 1;
  closed = false;
  constructor() {
    this.worker.onmessage = ({
      data,
    }: MessageEvent<{ id: number; ok?: unknown; error?: string }>) => {
      const w = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.error !== undefined) w?.no(new Error(data.error));
      else w?.ok(data.ok);
    };
    this.worker.onerror = (e) => {
      for (const w of this.waiting.values())
        w.no(new Error(e.message || 'The figures couldn’t be worked out'));
      this.waiting.clear();
    };
  }
  ask<K extends keyof DeskApi>(
    method: K,
    args: Parameters<DeskApi[K]>,
    move: Transferable[] = [],
  ): Promise<Result<K>> {
    return new Promise((ok, no) => {
      if (this.closed) return no(new Closed('This client is closed'));
      const id = this.next++;
      this.waiting.set(id, { ok: ok as (x: unknown) => void, no });
      this.worker.postMessage({ id, method, args }, move);
    });
  }
  close(): void {
    this.closed = true;
    this.worker.terminate();
    // Whoever still waits is told, or a page would say "Opening" for ever.
    for (const x of this.waiting.values()) x.no(new Closed('This client is closed'));
    this.waiting.clear();
  }
}
