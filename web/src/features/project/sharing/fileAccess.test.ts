// fileAccess.test.ts
// The access to the files by the browser (ADR 129 points 2 and 13): the pickers offered or not, a cancelled picker, the reading of the bytes and of the stamp, the writing through a handle after the stamp read again, each failure named by one fault, the permission, the same entry; the browser doubled by a handle held in memory.

import { PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { FileAccessError, type FileFault, type FileStamp } from './model.ts';
import { fileAccess } from './fileAccess.ts';

/** A file on the disk of the double: its bytes and its date of modification. */
interface Disk {
  bytes: string;
  lastModified: number;
}

/** What a handle of the double is told to do: a failure for one of its gestures, a permission, what it records. */
interface Behaviour {
  getFile?: () => Error | undefined;
  createWritable?: () => Error | undefined;
  write?: () => Error | undefined;
  close?: () => Error | undefined;
  permission?: PermissionState;
  asked?: PermissionState;
}

/** A handle of the browser held in memory: it reads and writes its disk, and records the gestures it is asked. */
function handleOf(disk: Disk, behaviour: Behaviour = {}) {
  const gestures: string[] = [];
  const descriptors: unknown[] = [];
  const handle = {
    kind: 'file',
    name: `ESSAI_Conges${PACKAGE_EXTENSION}`,
    getFile: vi.fn(() => {
      gestures.push('getFile');
      const failure = behaviour.getFile?.();
      if (failure !== undefined) return Promise.reject(failure);
      return Promise.resolve(new File([disk.bytes], `ESSAI_Conges${PACKAGE_EXTENSION}`, { type: 'application/zip', lastModified: disk.lastModified }));
    }),
    createWritable: vi.fn(() => {
      gestures.push('createWritable');
      const failure = behaviour.createWritable?.();
      if (failure !== undefined) return Promise.reject(failure);
      let pending = '';
      return Promise.resolve({
        write: vi.fn(async (data: Blob) => {
          gestures.push('write');
          const broken = behaviour.write?.();
          if (broken !== undefined) throw broken;
          pending = await data.text();
        }),
        close: vi.fn(() => {
          gestures.push('close');
          const broken = behaviour.close?.();
          if (broken !== undefined) return Promise.reject(broken);
          disk.bytes = pending;
          disk.lastModified += 1000;
          return Promise.resolve();
        }),
        abort: vi.fn(() => {
          gestures.push('abort');
          return Promise.resolve();
        }),
      });
    }),
    queryPermission: vi.fn((descriptor: unknown) => {
      descriptors.push(['query', descriptor]);
      return Promise.resolve(behaviour.permission ?? 'granted');
    }),
    requestPermission: vi.fn((descriptor: unknown) => {
      descriptors.push(['request', descriptor]);
      return Promise.resolve(behaviour.asked ?? 'granted');
    }),
    isSameEntry: vi.fn((other: unknown) => Promise.resolve(other === handle)),
  };
  return { handle: handle as unknown as FileSystemFileHandle, gestures, descriptors, double: handle };
}

const failure = (name: string) => new DOMException('The browser refused.', name);

/** The fault a promise is rejected with, or what else it gave. */
async function faultOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'resolved';
  } catch (error) {
    return error instanceof FileAccessError ? error.fault : `thrown ${String(error)}`;
  }
}

afterEach(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
  vi.restoreAllMocks();
});

describe('the pickers', () => {
  it('is available only when the browser offers both pickers', () => {
    expect(fileAccess.available()).toBe(false);
    window.showOpenFilePicker = vi.fn();
    expect(fileAccess.available()).toBe(false);
    window.showSaveFilePicker = vi.fn();
    expect(fileAccess.available()).toBe(true);
    delete window.showOpenFilePicker;
    expect(fileAccess.available()).toBe(false);
  });

  it('a cancelled picker gives nothing, never a fault', async () => {
    window.showOpenFilePicker = vi.fn(() => Promise.reject(failure('AbortError')));
    window.showSaveFilePicker = vi.fn(() => Promise.reject(failure('AbortError')));
    expect(await fileAccess.pickToOpen()).toBeNull();
    expect(await fileAccess.pickToSave(`ESSAI_Conges${PACKAGE_EXTENSION}`)).toBeNull();
  });

  it('offers the files of a package, one at a time, and suggests the name given', async () => {
    const { handle } = handleOf({ bytes: '', lastModified: 0 });
    const open = vi.fn(() => Promise.resolve([handle]));
    const save = vi.fn(() => Promise.resolve(handle));
    window.showOpenFilePicker = open;
    window.showSaveFilePicker = save;
    expect(await fileAccess.pickToOpen()).toBe(handle);
    expect(await fileAccess.pickToSave(`ESSAI_Conges${PACKAGE_EXTENSION}`)).toBe(handle);
    const types = [{ accept: { 'application/zip': [PACKAGE_EXTENSION] } }];
    expect(open.mock.calls).toEqual([[{ types, excludeAcceptAllOption: true, multiple: false, id: 'shared-file' }]]);
    expect(save.mock.calls).toEqual([[{ types, excludeAcceptAllOption: true, id: 'shared-file', suggestedName: `ESSAI_Conges${PACKAGE_EXTENSION}` }]]);
    // A picker that gives no file gives nothing.
    window.showOpenFilePicker = vi.fn(() => Promise.resolve([]));
    expect(await fileAccess.pickToOpen()).toBeNull();
  });

  it('a picker the workstation blocks or the person refuses gives its fault, and a browser without pickers is blocked', async () => {
    window.showOpenFilePicker = vi.fn(() => Promise.reject(failure('SecurityError')));
    window.showSaveFilePicker = vi.fn(() => Promise.reject(failure('NotAllowedError')));
    expect([await faultOf(fileAccess.pickToOpen()), await faultOf(fileAccess.pickToSave(`a${PACKAGE_EXTENSION}`))]).toEqual(['blocked', 'denied']);
    delete window.showOpenFilePicker;
    delete window.showSaveFilePicker;
    expect([await faultOf(fileAccess.pickToOpen()), await faultOf(fileAccess.pickToSave(`a${PACKAGE_EXTENSION}`))]).toEqual(['blocked', 'blocked']);
  });
});

describe('reading and writing', () => {
  it('reads the bytes of the file and its stamp', async () => {
    const disk = { bytes: 'PK package', lastModified: 1_790_000_000_000 };
    const { handle } = handleOf(disk);
    const { file, stamp } = await fileAccess.read(handle);
    expect([await file.text(), file.name, file.type, stamp]).toEqual(['PK package', `ESSAI_Conges${PACKAGE_EXTENSION}`, 'application/zip', { lastModified: 1_790_000_000_000, size: 10 }]);
    // The bytes are those of the reading: a file changed afterwards does not change them.
    disk.bytes = 'changed by a colleague';
    expect(await file.text()).toBe('PK package');
  });

  it('writes through the handle and gives the stamp of the file written', async () => {
    const disk = { bytes: 'old', lastModified: 5000 };
    const { handle, gestures } = handleOf(disk);
    const stamp = await fileAccess.write(handle, new Blob(['new content']), { lastModified: 5000, size: 3 });
    expect([disk.bytes, stamp]).toEqual(['new content', { lastModified: 6000, size: 11 }]);
    expect(gestures).toEqual(['getFile', 'createWritable', 'write', 'close', 'getFile']);
    // Without a stamp expected (a file just chosen), nothing is read before the writing.
    const fresh = handleOf({ bytes: '', lastModified: 0 });
    expect(await fileAccess.write(fresh.handle, new Blob(['first']), null)).toEqual({ lastModified: 1000, size: 5 });
    expect(fresh.gestures).toEqual(['createWritable', 'write', 'close', 'getFile']);
  });

  it('refuses to write when the stamp changed since it was read, and opens no writer', async () => {
    const read: FileStamp = { lastModified: 5000, size: 3 };
    for (const disk of [{ bytes: 'old', lastModified: 7000 }, { bytes: 'older', lastModified: 5000 }]) {
      const { handle, gestures } = handleOf(disk);
      expect(await faultOf(fileAccess.write(handle, new Blob(['mine']), read))).toBe('changed');
      expect(gestures).toEqual(['getFile']);
      expect(disk.bytes).not.toBe('mine');
    }
  });

  it('a stamp that cannot be read after the writing still gives a written file', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(9_000);
    const disk = { bytes: 'old', lastModified: 5000 };
    let reads = 0;
    const { handle, gestures } = handleOf(disk, { getFile: () => (++reads > 1 ? failure('NotReadableError') : undefined) });
    expect(await fileAccess.write(handle, new Blob(['new content']), { lastModified: 5000, size: 3 })).toEqual({ lastModified: 9_000, size: 11 });
    // Read again once after a short wait, then the stamp of the writing itself.
    expect([disk.bytes, gestures]).toEqual(['new content', ['getFile', 'createWritable', 'write', 'close', 'getFile', 'getFile']]);
    // Read again with success the second time: the stamp of the disk.
    reads = 0;
    let after = 0;
    const second = handleOf(disk, { getFile: () => (reads++ === 0 ? undefined : ++after === 1 ? failure('NotReadableError') : undefined) });
    expect(await fileAccess.write(second.handle, new Blob(['again']), { lastModified: 6000, size: 11 })).toEqual({ lastModified: 7000, size: 5 });
  });

  it('a writing that fails leaves the file as it was and gives up its writer', async () => {
    const disk = { bytes: 'old', lastModified: 5000 };
    const { handle, gestures } = handleOf(disk, { write: () => failure('QuotaExceededError') });
    expect(await faultOf(fileAccess.write(handle, new Blob(['big']), null))).toBe('full');
    expect([disk.bytes, gestures]).toEqual(['old', ['createWritable', 'write', 'abort']]);
    const closing = handleOf(disk, { close: () => failure('NoModificationAllowedError') });
    expect(await faultOf(fileAccess.write(closing.handle, new Blob(['big']), null))).toBe('busy');
    expect([disk.bytes, closing.gestures]).toEqual(['old', ['createWritable', 'write', 'close', 'abort']]);
  });
});

describe('the failures of the browser', () => {
  it('names each failure of the browser by one fault', async () => {
    const table: [string, FileFault][] = [
      ['NotFoundError', 'not_found'], ['NoModificationAllowedError', 'busy'], ['InvalidModificationError', 'busy'], ['InvalidStateError', 'busy'],
      ['NotReadableError', 'unreadable'], ['NotAllowedError', 'denied'], ['SecurityError', 'blocked'], ['QuotaExceededError', 'full'],
    ];
    for (const [name, fault] of table) {
      const reading = handleOf({ bytes: 'x', lastModified: 1 }, { getFile: () => failure(name) });
      const writing = handleOf({ bytes: 'x', lastModified: 1 }, { createWritable: () => failure(name) });
      expect([name, await faultOf(fileAccess.read(reading.handle)), await faultOf(fileAccess.write(writing.handle, new Blob(['y']), null))]).toEqual([name, fault, fault]);
    }
    // The cause of the fault is the error of the browser.
    const cause = failure('NotFoundError');
    const error = await fileAccess.read(handleOf({ bytes: '', lastModified: 0 }, { getFile: () => cause }).handle).catch((thrown: unknown) => thrown);
    expect([error instanceof FileAccessError, (error as Error).cause]).toEqual([true, cause]);
  });

  it('an unknown failure is thrown as it came', async () => {
    const unknown = new TypeError('Not a file.');
    const strange = failure('AbortError');
    await expect(fileAccess.read(handleOf({ bytes: '', lastModified: 0 }, { getFile: () => unknown }).handle)).rejects.toBe(unknown);
    await expect(fileAccess.write(handleOf({ bytes: '', lastModified: 0 }, { createWritable: () => strange }).handle, new Blob([]), null)).rejects.toBe(strange);
    window.showOpenFilePicker = vi.fn(() => Promise.reject(unknown));
    await expect(fileAccess.pickToOpen()).rejects.toBe(unknown);
  });
});

describe('the permission and the same entry', () => {
  it('asks the permission only when told to, in read and write', async () => {
    const readwrite = { mode: 'readwrite' };
    const asking = handleOf({ bytes: '', lastModified: 0 }, { permission: 'prompt', asked: 'granted' });
    expect(await fileAccess.permission(asking.handle, false)).toBe('prompt');
    expect(asking.descriptors).toEqual([['query', readwrite]]);
    expect(await fileAccess.permission(asking.handle, true)).toBe('granted');
    expect(asking.descriptors).toEqual([['query', readwrite], ['query', readwrite], ['request', readwrite]]);
    // Granted or denied already: nothing is asked.
    for (const permission of ['granted', 'denied'] as const) {
      const known = handleOf({ bytes: '', lastModified: 0 }, { permission });
      expect(await fileAccess.permission(known.handle, true)).toBe(permission);
      expect(known.descriptors).toEqual([['query', readwrite]]);
    }
    // The person who refuses: denied.
    const refusing = handleOf({ bytes: '', lastModified: 0 }, { permission: 'prompt', asked: 'denied' });
    expect(await fileAccess.permission(refusing.handle, true)).toBe('denied');
  });

  it('a permission asked outside a recent gesture of the person is still to ask, never blocked', async () => {
    // The browser refuses a request made without a recent gesture by a SecurityError: the permission stays to ask, so
    // the screen offers the button that asks it again within a click; nothing says the workstation blocks the files.
    const { handle, double } = handleOf({ bytes: '', lastModified: 0 }, { permission: 'prompt' });
    double.requestPermission.mockImplementation(() => Promise.reject(failure('SecurityError')));
    expect(await faultOf(fileAccess.permission(handle, true))).toBe('resolved');
    expect(await fileAccess.permission(handle, true)).toBe('prompt');
  });

  it('a permission the browser fails to ask for another reason gives its fault, or is thrown as it came', async () => {
    const { handle, double } = handleOf({ bytes: '', lastModified: 0 }, { permission: 'prompt' });
    double.requestPermission.mockImplementation(() => Promise.reject(failure('NotFoundError')));
    expect(await faultOf(fileAccess.permission(handle, true))).toBe('not_found');
    const unknown = new TypeError('Not a handle.');
    double.requestPermission.mockImplementation(() => Promise.reject(unknown));
    await expect(fileAccess.permission(handle, true)).rejects.toBe(unknown);
    // The reading of the permission, which needs no gesture, keeps the table: a workstation that refuses it blocks.
    double.queryPermission.mockImplementation(() => Promise.reject(failure('SecurityError')));
    expect(await faultOf(fileAccess.permission(handle, false))).toBe('blocked');
  });

  it('tells whether two handles are the same file', async () => {
    const one = handleOf({ bytes: '', lastModified: 0 });
    const other = handleOf({ bytes: '', lastModified: 0 });
    expect(await fileAccess.sameEntry(one.handle, one.handle)).toBe(true);
    expect(await fileAccess.sameEntry(one.handle, other.handle)).toBe(false);
    expect(one.double.isSameEntry).toHaveBeenCalledWith(other.handle);
  });
});
