/**
 * Keeps an agency's clients apart, on the agency's own computer.
 *
 * Each client has a database and a random key of its own. There is no shared table with a client
 * column, so no forgotten filter can mix two of them up. The client keys are wrapped with a key made
 * from a passphrase. Forget a client and its key goes first, so what a disk may still hold of the
 * files can't be read any more.
 */
const REGISTRY = 'pennytold';
const CLIENT = 'pennytold-client-';
const ROUNDS = 600_000;

type Store = 'clients' | 'meta';
const wrap = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error ?? new Error('The browser refused to store this'));
  });
const done = (t: IDBTransaction): Promise<void> =>
  new Promise((ok, no) => {
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => no(t.error ?? new Error('The browser refused to store this'));
  });
function open(name: string, stores: readonly string[]): Promise<IDBDatabase> {
  const r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => {
    for (const s of stores) r.result.createObjectStore(s);
  };
  return wrap(r).then((db) => {
    // Another tab deleting this client must not be held up by this one.
    db.onversionchange = () => db.close();
    return db;
  });
}
const put = async (db: IDBDatabase, store: string, key: string, value: unknown) => {
  const t = db.transaction(store, 'readwrite');
  t.objectStore(store).put(value, key);
  await done(t);
};
const get = <T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> =>
  wrap(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const text = new TextEncoder();
const read = new TextDecoder();

interface Sealed {
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly data: ArrayBuffer;
}
/** `about` ties a sealed piece to its place, so that swapping two pieces is noticed. */
async function seal(key: CryptoKey, about: string, data: BufferSource): Promise<Sealed> {
  const iv = bytes(12);
  return {
    iv,
    data: await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: text.encode(about) },
      key,
      data,
    ),
  };
}
const unseal = (key: CryptoKey, about: string, s: Sealed): Promise<ArrayBuffer> =>
  crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: s.iv, additionalData: text.encode(about) },
    key,
    s.data,
  );

const squeeze = async (data: Uint8Array<ArrayBuffer>) =>
  new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
const swell = async (data: ArrayBuffer) =>
  new Uint8Array(
    await new Response(
      new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer(),
  );

async function keyFrom(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  rounds: number,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    text.encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

interface Meta {
  readonly salt: Uint8Array<ArrayBuffer>;
  readonly rounds: number;
  readonly proof: Sealed;
}
interface Row {
  readonly name: Sealed;
  readonly key: Sealed;
  readonly made: string;
}
export interface ClientName {
  readonly id: string;
  readonly name: string;
  readonly made: string;
}
export interface StoredFile {
  readonly id: string;
  readonly name: string;
  readonly added: string;
  readonly size: number;
  /** Files are read again in the order they came, because a newer sheet corrects an older one. */
  readonly at?: number;
}

export class WrongPassphrase extends Error {}

export class Vault {
  private readonly db: IDBDatabase;
  private readonly key: CryptoKey;
  private constructor(db: IDBDatabase, key: CryptoKey) {
    this.db = db;
    this.key = key;
  }

  static async exists(): Promise<boolean> {
    const db = await open(REGISTRY, ['clients', 'meta'] satisfies Store[]);
    const meta = await get<Meta>(db, 'meta', 'lock');
    db.close();
    return meta !== undefined;
  }
  /** Opens the vault, or makes a new one with this passphrase when there is none. */
  static async open(passphrase: string): Promise<Vault> {
    const db = await open(REGISTRY, ['clients', 'meta'] satisfies Store[]);
    const meta = await get<Meta>(db, 'meta', 'lock');
    if (!meta) {
      const salt = bytes(16);
      const key = await keyFrom(passphrase, salt, ROUNDS);
      await put(db, 'meta', 'lock', {
        salt,
        rounds: ROUNDS,
        proof: await seal(key, 'proof', text.encode('pennytold')),
      } satisfies Meta);
      return new Vault(db, key);
    }
    const key = await keyFrom(passphrase, meta.salt, meta.rounds);
    try {
      await unseal(key, 'proof', meta.proof);
    } catch {
      db.close();
      throw new WrongPassphrase('That isn’t the passphrase');
    }
    return new Vault(db, key);
  }

  async clients(): Promise<ClientName[]> {
    const store = this.db.transaction('clients').objectStore('clients');
    const [keys, rows] = await Promise.all([
      wrap(store.getAllKeys()),
      wrap(store.getAll()) as Promise<Row[]>,
    ]);
    const out = await Promise.all(
      rows.map(async (r, i) => ({
        id: String(keys[i]),
        name: read.decode(await unseal(this.key, `name:${String(keys[i])}`, r.name)),
        made: r.made,
      })),
    );
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  async add(name: string, today: string): Promise<string> {
    const id = [...bytes(12)].map((x) => x.toString(16).padStart(2, '0')).join('');
    const own = bytes(32);
    const row: Row = {
      made: today,
      name: await seal(this.key, `name:${id}`, text.encode(name)),
      key: await seal(this.key, `key:${id}`, own),
    };
    await put(this.db, 'clients', id, row);
    own.fill(0);
    return id;
  }
  /** The handle of one client. It knows one database and one key, and no way to another. */
  async client(id: string): Promise<Client> {
    const row = await get<Row>(this.db, 'clients', id);
    if (!row) throw new Error('There is no such client here');
    const raw = await unseal(this.key, `key:${id}`, row.key);
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return new Client(id, await open(CLIENT + id, ['files', 'things']), key);
  }
  /** Key first, then the data. */
  async forget(id: string): Promise<void> {
    const t = this.db.transaction('clients', 'readwrite');
    t.objectStore('clients').delete(id);
    await done(t);
    await wrap(indexedDB.deleteDatabase(CLIENT + id));
  }
  close(): void {
    this.db.close();
  }
}

export class Client {
  readonly id: string;
  private last = 0;
  private readonly db: IDBDatabase;
  private readonly key: CryptoKey;
  constructor(id: string, db: IDBDatabase, key: CryptoKey) {
    this.id = id;
    this.db = db;
    this.key = key;
  }
  /** The same file twice is one file, because its name here is its fingerprint. */
  async addFile(
    name: string,
    data: Uint8Array<ArrayBuffer>,
    today: string,
  ): Promise<{ file: StoredFile; isNew: boolean }> {
    const hash = await crypto.subtle.digest('SHA-256', data);
    const id = [...new Uint8Array(hash)]
      .slice(0, 16)
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('');
    this.last = Math.max(this.last + 1, Date.now());
    const file: StoredFile = { id, name, added: today, size: data.length, at: this.last };
    if (await get(this.db, 'files', id)) return { file, isNew: false };
    const [about, body] = await Promise.all([
      seal(this.key, `about:${id}`, text.encode(JSON.stringify(file))),
      seal(this.key, `file:${id}`, await squeeze(data)),
    ]);
    await put(this.db, 'files', id, { about, body });
    return { file, isNew: true };
  }
  async files(): Promise<StoredFile[]> {
    const store = this.db.transaction('files').objectStore('files');
    const [keys, rows] = await Promise.all([
      wrap(store.getAllKeys()),
      wrap(store.getAll()) as Promise<{ about: Sealed }[]>,
    ]);
    const list = await Promise.all(
      rows.map(
        async (r, i) =>
          JSON.parse(
            read.decode(await unseal(this.key, `about:${String(keys[i])}`, r.about)),
          ) as StoredFile,
      ),
    );
    return list.sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || a.name.localeCompare(b.name));
  }
  async file(id: string): Promise<Uint8Array<ArrayBuffer>> {
    const row = await get<{ body: Sealed }>(this.db, 'files', id);
    if (!row) throw new Error('That file isn’t here any more');
    return swell(await unseal(this.key, `file:${id}`, row.body));
  }
  async removeFile(id: string): Promise<void> {
    const t = this.db.transaction('files', 'readwrite');
    t.objectStore('files').delete(id);
    await done(t);
  }
  /** Costs, bills, decisions, the agreement: whatever a person typed in. */
  async save(name: string, value: unknown): Promise<void> {
    await put(
      this.db,
      'things',
      name,
      await seal(this.key, `thing:${name}`, text.encode(JSON.stringify(value))),
    );
  }
  async load<T>(name: string): Promise<T | null> {
    const row = await get<Sealed>(this.db, 'things', name);
    return row
      ? (JSON.parse(read.decode(await unseal(this.key, `thing:${name}`, row))) as T)
      : null;
  }
  close(): void {
    this.db.close();
  }
}
