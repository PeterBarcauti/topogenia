// fakeIndexedDb.ts
// A minimal double of the database of the browser for the tests (ADR 129 point 3), written by hand with no dependency: the opening of a database with its upgrade, a transaction, a store keyed by one path; the values kept by a structured clone as the browser keeps them, its events fired on a later turn as the browser fires them; told to throw at its opening, to fail it, or to refuse its writings.

/** What the double is told to do. */
export interface FakeDatabasesOptions {
  /** The opening throws at once, as a blocked storage does. */
  readonly throwOnOpen?: boolean;
  /** The opening fails by its error event, as a private window may. */
  readonly failOpen?: boolean;
  /** Each writing is refused and its transaction aborted, as a full disk does. */
  readonly refuseWrites?: boolean;
}

/** A store of the double: its key path and its rows by key. */
interface FakeStoreRows {
  readonly keyPath: string;
  readonly rows: Map<string, unknown>;
}

/** A database of the double: its version and its stores. */
interface FakeDatabase {
  version: number;
  readonly stores: Map<string, FakeStoreRows>;
}

type Handler = ((event: { target: unknown }) => void) | null;

const later = (run: () => void) => setTimeout(run, 0);

/** A request of the double: its result or its error, then its event, on a later turn. */
class FakeRequest {
  result: unknown = undefined;
  error: DOMException | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;

  settle(run: () => unknown, after: (failed: boolean) => void): void {
    later(() => {
      try {
        this.result = run();
      } catch (error) {
        this.error = error instanceof DOMException ? error : new DOMException(String(error), 'DataError');
        this.onerror?.({ target: this });
        after(true);
        return;
      }
      this.onsuccess?.({ target: this });
      after(false);
    });
  }
}

/** A transaction of the double on one store: it completes once its requests are done, or aborts on the first one refused. */
class FakeTransaction {
  oncomplete: Handler = null;
  onerror: Handler = null;
  onabort: Handler = null;
  error: DOMException | null = null;
  private readonly store: FakeStoreRows;
  private readonly name: string;
  private readonly refused: DOMException | null;
  private pending = 0;
  private ended = false;

  constructor(store: FakeStoreRows, name: string, refused: DOMException | null) {
    this.store = store;
    this.name = name;
    this.refused = refused;
    later(() => {
      this.finish(false);
    });
  }

  objectStore(name: string) {
    if (name !== this.name) throw new DOMException('No such store.', 'NotFoundError');
    return {
      get: (key: string) => this.request(() => structuredClone(this.store.rows.get(key))),
      put: (value: Record<string, unknown>) => this.request(() => {
        if (this.refused !== null) throw this.refused;
        const key = value[this.store.keyPath];
        if (typeof key !== 'string') throw new DOMException('No key.', 'DataError');
        this.store.rows.set(key, structuredClone(value));
        return key;
      }),
      delete: (key: string) => this.request(() => {
        if (this.refused !== null) throw this.refused;
        this.store.rows.delete(key);
        return undefined;
      }),
    };
  }

  private request(run: () => unknown): FakeRequest {
    const request = new FakeRequest();
    this.pending += 1;
    request.settle(run, (failed) => {
      this.pending -= 1;
      if (failed) {
        this.error = request.error;
        this.onerror?.({ target: request });
      }
      this.finish(failed);
    });
    return request;
  }

  private finish(failed: boolean): void {
    if (this.ended || (!failed && this.pending > 0)) return;
    this.ended = true;
    if (failed) this.onabort?.({ target: this });
    else this.oncomplete?.({ target: this });
  }
}

/** The databases of the double, by name, open to the tests; its `open` stands for the one of the browser. */
export class FakeDatabases {
  readonly databases = new Map<string, FakeDatabase>();
  /** The connections opened and not yet closed. */
  connections = 0;
  private readonly options: FakeDatabasesOptions;

  constructor(options: FakeDatabasesOptions = {}) {
    this.options = options;
  }

  /** The rows of a store, by key, as written. */
  rowsOf(database: string, store: string): Map<string, unknown> {
    return this.databases.get(database)?.stores.get(store)?.rows ?? new Map<string, unknown>();
  }

  open(name: string, version = 1): IDBOpenDBRequest {
    if (this.options.throwOnOpen === true) throw new DOMException('The storage is blocked.', 'SecurityError');
    const request = Object.assign(new FakeRequest(), { onupgradeneeded: null as Handler, onblocked: null as Handler });
    const database = this.databases.get(name) ?? { version: 0, stores: new Map<string, FakeStoreRows>() };
    request.settle(() => {
      if (this.options.failOpen === true) throw new DOMException('No storage here.', 'InvalidStateError');
      const connection = this.connection(database);
      if (database.version < version) {
        this.databases.set(name, database);
        database.version = version;
        request.result = connection;
        request.onupgradeneeded?.({ target: request });
      }
      this.connections += 1;
      return connection;
    }, () => undefined);
    return request as unknown as IDBOpenDBRequest;
  }

  private connection(database: FakeDatabase) {
    const refused = this.options.refuseWrites === true ? new DOMException('The disk is full.', 'QuotaExceededError') : null;
    let closed = false;
    return {
      onversionchange: null as Handler,
      objectStoreNames: { contains: (store: string) => database.stores.has(store) },
      createObjectStore: (store: string, options: { keyPath: string }) => {
        database.stores.set(store, { keyPath: options.keyPath, rows: new Map() });
      },
      transaction: (store: string, mode: IDBTransactionMode = 'readonly') => {
        const rows = database.stores.get(store);
        if (closed) throw new DOMException('The connection is closed.', 'InvalidStateError');
        if (rows === undefined) throw new DOMException('No such store.', 'NotFoundError');
        return new FakeTransaction(rows, store, mode === 'readwrite' ? refused : new DOMException('Read only.', 'ReadOnlyError'));
      },
      close: () => {
        if (!closed) this.connections -= 1;
        closed = true;
      },
    };
  }
}
