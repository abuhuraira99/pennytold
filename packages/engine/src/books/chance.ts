/** Repeatable chance for drawing possible outcomes. The same question always gets the same answer. */
export interface Chance {
  next(): number;
  bell(): number;
  gamma(shape: number): number;
  poisson(mean: number): number;
}
export function chance(seed: string): Chance {
  let a = 2166136261;
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 16777619);
  a = a >>> 0 || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare: number | null = null;
  const bell = () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    const r = Math.sqrt(-2 * Math.log(1 - next()));
    const angle = 2 * Math.PI * next();
    spare = r * Math.sin(angle);
    return r * Math.cos(angle);
  };
  const gamma = (shape: number): number => {
    if (shape < 1) return gamma(shape + 1) * Math.pow(1 - next(), 1 / shape);
    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      const x = bell();
      const v = (1 + c * x) ** 3;
      if (v <= 0) continue;
      const u = 1 - next();
      if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
    }
  };
  return {
    next,
    bell,
    gamma,
    poisson(mean) {
      if (mean <= 0) return 0;
      if (mean > 40) return Math.max(0, Math.round(mean + Math.sqrt(mean) * bell()));
      const limit = Math.exp(-mean);
      let k = 0;
      for (let p = 1 - next(); p > limit; p *= 1 - next()) k++;
      return k;
    },
  };
}
export function quantile(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const at = Math.min(n - 1, Math.max(0, q * (n - 1)));
  const i = Math.floor(at);
  const a = sorted[i] ?? 0;
  return a + ((sorted[Math.min(n - 1, i + 1)] ?? a) - a) * (at - i);
}
