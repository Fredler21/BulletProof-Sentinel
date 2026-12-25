/**
 * In-memory stand-in for the Firebase Admin SDK, used by the test suite and
 * the end-to-end harness (SENTINEL_FAKE_FIREBASE=1). It is never enabled on
 * Vercel (see admin.ts). Supports the subset of the API this app uses:
 * collection/doc get/set/update/delete, where with ==, !=, >, >=, <, <= on dotted paths,
 * orderBy, limit, batches, transactions, set with merge (nested maps merge
 * like Firestore), FieldValue.increment, session cookies and token
 * verification.
 *
 * Fake ID tokens look like  fake:<uid>:<email>:<display name>
 */
type Data = Record<string, unknown>;
type Filter = { field: string; op: string; value: unknown };

const FILTER_OPS = new Set(["==", "!=", ">", ">=", "<", "<="]);

function matches(actual: unknown, op: string, expected: unknown): boolean {
  switch (op) {
    case "==":
      return actual === expected;
    case "!=":
      return actual !== expected;
    case ">":
      return typeof actual === "number" && typeof expected === "number" && actual > expected;
    case ">=":
      return typeof actual === "number" && typeof expected === "number" && actual >= expected;
    case "<":
      return typeof actual === "number" && typeof expected === "number" && actual < expected;
    case "<=":
      return typeof actual === "number" && typeof expected === "number" && actual <= expected;
    default:
      return false;
  }
}

const store = new Map<string, Map<string, Data>>();
const revoked = new Map<string, number>();

function col(name: string): Map<string, Data> {
  let c = store.get(name);
  if (!c) {
    c = new Map();
    store.set(name, c);
  }
  return c;
}

function getPath(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (o, k) => (o && typeof o === "object" ? (o as Data)[k] : undefined),
      obj,
    );
}

function isIncrement(v: unknown): v is { operand: number } {
  return (
    !!v &&
    typeof v === "object" &&
    "operand" in (v as object) &&
    /Increment/i.test((v as object).constructor?.name ?? "")
  );
}

function applyValues(target: Data, patch: Data): Data {
  const out: Data = { ...target };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isIncrement(v)
      ? (typeof out[k] === "number" ? (out[k] as number) : 0) + v.operand
      : v;
  }
  return out;
}

function isPlainObject(v: unknown): v is Data {
  return !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
}

/** set(data, { merge: true }): a nested map merges field by field, as in Firestore. */
function mergeValues(target: Data, patch: Data): Data {
  const out = applyValues(target, patch);
  for (const [k, v] of Object.entries(patch)) {
    if (isPlainObject(v) && isPlainObject(target[k])) out[k] = mergeValues(target[k] as Data, v);
  }
  return out;
}

/** A copy of the plain maps and arrays, so edits before a commit stay local. */
function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as T;
  if (isPlainObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) as T;
  return v;
}

let counter = 0;
function newId(): string {
  return `fake${(++counter).toString(36).padStart(6, "0")}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

class Snap {
  constructor(
    public id: string,
    private d: Data | undefined,
    public ref: DocRef,
  ) {}
  get exists(): boolean {
    return this.d !== undefined;
  }
  data(): Data | undefined {
    return this.d ? { ...this.d } : undefined;
  }
}

class DocRef {
  constructor(
    public colName: string,
    public id: string,
  ) {}
  async get(): Promise<Snap> {
    return new Snap(this.id, col(this.colName).get(this.id), this);
  }
  async set(data: Data, opts?: { merge?: boolean }): Promise<void> {
    const cur = col(this.colName).get(this.id);
    col(this.colName).set(
      this.id,
      opts?.merge && cur ? mergeValues(cur, data) : applyValues({}, data),
    );
  }
  async update(patch: Data): Promise<void> {
    const cur = col(this.colName).get(this.id);
    if (!cur) {
      throw Object.assign(
        new Error(`NOT_FOUND: no document ${this.colName}/${this.id}`),
        { code: 5 },
      );
    }
    col(this.colName).set(this.id, applyValues(cur, patch));
  }
  async delete(): Promise<void> {
    col(this.colName).delete(this.id);
  }
}

class Query {
  constructor(
    protected colName: string,
    private filters: Filter[] = [],
    private order: { field: string; dir: "asc" | "desc" } | null = null,
    private lim: number | null = null,
  ) {}
  where(field: string, op: string, value: unknown): Query {
    if (!FILTER_OPS.has(op)) throw new Error(`fake firestore: unsupported op ${op}`);
    return new Query(
      this.colName,
      [...this.filters, { field, op, value }],
      this.order,
      this.lim,
    );
  }
  orderBy(field: string, dir: "asc" | "desc" = "asc"): Query {
    return new Query(this.colName, this.filters, { field, dir }, this.lim);
  }
  limit(n: number): Query {
    return new Query(this.colName, this.filters, this.order, n);
  }
  async get(): Promise<{ docs: Snap[]; empty: boolean; size: number }> {
    let rows = [...col(this.colName).entries()].filter(([, d]) =>
      this.filters.every((f) => matches(getPath(d, f.field), f.op, f.value)),
    );
    if (this.order) {
      const { field, dir } = this.order;
      rows.sort((a, b) => {
        const x = getPath(a[1], field) as number;
        const y = getPath(b[1], field) as number;
        return dir === "asc" ? x - y : y - x;
      });
    } else {
      rows.sort((a, b) => (a[0] < b[0] ? -1 : 1)); // Firestore default: by document id
    }
    if (this.lim != null) rows = rows.slice(0, this.lim);
    const docs = rows.map(
      ([id, d]) => new Snap(id, d, new DocRef(this.colName, id)),
    );
    return { docs, empty: docs.length === 0, size: docs.length };
  }
  count(): { get(): Promise<{ data(): { count: number } }> } {
    return {
      get: async () => {
        const snap = await this.get();
        return { data: () => ({ count: snap.size }) };
      },
    };
  }
}

class ColRef extends Query {
  doc(id?: string): DocRef {
    return new DocRef(this.colName, id ?? newId());
  }
}

class Batch {
  private ops: Array<() => Promise<void>> = [];
  set(ref: DocRef, data: Data): Batch {
    this.ops.push(() => ref.set(data));
    return this;
  }
  update(ref: DocRef, data: Data): Batch {
    this.ops.push(() => ref.update(data));
    return this;
  }
  delete(ref: DocRef): Batch {
    this.ops.push(() => ref.delete());
    return this;
  }
  async commit(): Promise<void> {
    for (const op of this.ops) await op();
  }
}

/** Reads see the store as it is; writes wait for the callback to resolve. */
class Transaction {
  private ops: Array<() => Promise<void>> = [];
  async get(ref: DocRef): Promise<Snap> {
    return new Snap(ref.id, clone(col(ref.colName).get(ref.id)), ref);
  }
  set(ref: DocRef, data: Data, opts?: { merge?: boolean }): Transaction {
    this.ops.push(() => ref.set(data, opts));
    return this;
  }
  update(ref: DocRef, data: Data): Transaction {
    this.ops.push(() => ref.update(data));
    return this;
  }
  delete(ref: DocRef): Transaction {
    this.ops.push(() => ref.delete());
    return this;
  }
  async commit(): Promise<void> {
    for (const op of this.ops) await op();
  }
}

/**
 * Every transaction waits for the one before it, which is all the isolation
 * the app needs from Firestore here. A callback that throws writes nothing.
 */
let transactions: Promise<unknown> = Promise.resolve();

export const fakeDb = {
  collection(name: string): ColRef {
    return new ColRef(name);
  },
  batch(): Batch {
    return new Batch();
  },
  async getAll(...refs: DocRef[]): Promise<Snap[]> {
    return Promise.all(refs.map((r) => r.get()));
  },
  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    const run = transactions.then(async () => {
      const tx = new Transaction();
      const result = await fn(tx);
      await tx.commit();
      return result;
    });
    transactions = run.catch(() => undefined);
    return run;
  },
};

function decode(token: string): { uid: string; email: string; name: string } {
  const m = /^fake:([^:]+):([^:]*):(.*)$/.exec(token);
  if (!m) throw new Error("fake auth: invalid token");
  return { uid: m[1], email: m[2], name: m[3] };
}

interface Decoded {
  uid: string;
  email: string;
  name: string;
  issuedAt: number;
}

function decodeWithTime(token: string): Decoded {
  const m = /^(.*)@t=(\d+)$/.exec(token);
  const base = decode(m ? m[1] : token);
  return { ...base, issuedAt: m ? Number(m[2]) : 0 };
}

function assertNotRevoked(d: Decoded, check: boolean): void {
  if (!check) return;
  const at = revoked.get(d.uid);
  if (at !== undefined && d.issuedAt <= at) {
    throw Object.assign(new Error("fake auth: session revoked"), {
      code: "auth/session-cookie-revoked",
    });
  }
}

export const fakeAuth = {
  async createSessionCookie(idToken: string): Promise<string> {
    decode(idToken);
    return `sess:${idToken}@t=${Date.now()}`;
  },
  async verifySessionCookie(
    cookie: string,
    checkRevoked = false,
  ): Promise<{ uid: string; email: string; name: string }> {
    if (!cookie.startsWith("sess:")) throw new Error("fake auth: bad session");
    const d = decodeWithTime(cookie.slice(5));
    assertNotRevoked(d, checkRevoked);
    return { uid: d.uid, email: d.email, name: d.name };
  },
  async verifyIdToken(
    idToken: string,
  ): Promise<{ uid: string; email: string; name: string }> {
    return decode(idToken);
  },
  async revokeRefreshTokens(uid: string): Promise<void> {
    revoked.set(uid, Date.now());
  },
};

/** Test helpers. */
export function resetFakeFirebase(): void {
  store.clear();
  revoked.clear();
  transactions = Promise.resolve();
}

export function dumpStore(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of store) out[k] = v.size;
  return out;
}
