// fileSystemAccess.d.ts
// What the library of the DOM of TypeScript does not declare of the access to the files by the browser (ADR 129): the two pickers, optional since a browser may not offer them, and the permission of a handle; no dependency of types.

/** A type of file a picker offers: its description and its media type with its extensions. */
interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string | string[]>;
}

/** What both pickers take. */
interface FilePickerOptions {
  types?: FilePickerAcceptType[];
  excludeAcceptAllOption?: boolean;
  id?: string;
}

/** The picker of the files to open. */
interface OpenFilePickerOptions extends FilePickerOptions {
  multiple?: boolean;
}

/** The picker of a file to save. */
interface SaveFilePickerOptions extends FilePickerOptions {
  suggestedName?: string;
}

/** The permission asked or read on a handle. */
interface FileSystemHandlePermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

interface FileSystemHandle {
  /** The permission the browser grants now, without asking the person. */
  queryPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
  /** The permission, asked to the person when the browser needs to; only in a gesture of the person. */
  requestPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
}

interface Window {
  /** Absent in a browser without the access to the files; a cancelled picker rejects with an `AbortError`. */
  showOpenFilePicker?: (options?: OpenFilePickerOptions) => Promise<FileSystemFileHandle[]>;
  /** Absent in a browser without the access to the files; a cancelled picker rejects with an `AbortError`. */
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}
