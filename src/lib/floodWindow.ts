export interface FloodReport {
  ip: string;
  count: number;
  topPaths: string[];
}

interface Entry {
  at: number;
  path: string;
}

interface IpState {
  hits: Entry[];
  paths: Map<string, number>;
  reportedAt: number | null;
}

export class FloodWindow {
  private readonly map = new Map<string, IpState>();

  constructor(
    private readonly opts: { windowMs: number; threshold: number; maxIps: number; reportCooldownMs: number },
  ) {}

  hit(ip: string, path: string, now: number): FloodReport | null {
    const state = this.map.get(ip) ?? { hits: [], paths: new Map<string, number>(), reportedAt: null };
    // Re insert on every hit so the Map's insertion order is the recency order.
    this.map.delete(ip);
    this.map.set(ip, state);
    while (this.map.size > this.opts.maxIps) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }

    const cutoff = now - this.opts.windowMs;
    let drop = 0;
    while (drop < state.hits.length && state.hits[drop].at < cutoff) {
      const left = state.hits[drop].path;
      const remaining = (state.paths.get(left) ?? 0) - 1;
      if (remaining > 0) state.paths.set(left, remaining);
      else state.paths.delete(left);
      drop += 1;
    }
    if (drop > 0) state.hits.splice(0, drop);

    state.hits.push({ at: now, path });
    state.paths.set(path, (state.paths.get(path) ?? 0) + 1);

    if (state.hits.length <= this.opts.threshold) return null;
    if (state.reportedAt !== null && now - state.reportedAt < this.opts.reportCooldownMs) return null;
    state.reportedAt = now;
    // Array.prototype.sort is stable, so ties keep first seen order.
    const topPaths = [...state.paths.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([p]) => p);
    return { ip, count: state.hits.length, topPaths };
  }

  size(): number {
    return this.map.size;
  }
}
