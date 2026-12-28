// Type definitions for @openlibsdev/image-forge 1.1.0: the app (src/image-forge_ui.js) - the library and its interface.
// Documentation: https://openlibs.dev/en/lib/image-forge/

import ImageForge from "./index.js";
export * from "./index.js";

/** The running app: App-Kit's object, the same in every OpenLibs app. */
export interface App {
  /** A text of the app in its current language: t("logSaved", { name: "photo.png" }). */
  t(key: string, params?: Record<string, string | number>): string;
  /** A line in the app's Journal; level: "info", "ok", "warn" or "error". */
  log(level: string, text: string | (() => string)): void;
  /** After a finished change of the app's state: one undo step, and the autosave. */
  commit(): void;
  /** Tells the autosave that something changed (an app with its own undo). */
  touch(): void;
  /** Forgets the undo steps: the state as it is now is the first one. */
  reset(): void;
  /** Puts the texts of the current language into the page (or into a part of it) again. */
  applyText(root?: ParentNode): void;
  /** Switches the app to another language, one of the 29 codes ("en", "de", "ar" ...): the same as the app:lang event. */
  setLang(code: string): Promise<void>;
  /** The code of the current language. */
  lang(): string;
  /** The app's texts in the current language: key -> text. */
  texts(): Record<string, string>;
  /** Puts the texts of the current language into the data-i18n... attributes of a part of the page. */
  translate<T extends ParentNode>(root: T): T;
  /** A copy of a block of the template (<template data-block="name">) with its texts in the current language. */
  piece(name: string): Element | DocumentFragment;
  /** The Journal of the app: add(level, text), entries(), clear() ... */
  journal: any;
  /** Saves the project file (what the Export window's "Save project" does). */
  exportProject(): void;
  /** Opens a project file. */
  importProject(file: Blob & { name?: string }): Promise<void>;
  /** Opens a project from its data (the object of a project file); false when it is not this app's project. */
  openProject(data: unknown): Promise<boolean>;
  /** The project as an object (what the project file holds). */
  project(): any;
  /** Saves a file in the browser (a download): a Blob, bytes or text with their type. */
  saveFile(data: Blob | BufferSource | string, filename: string, type?: string): Blob | null;
  /** Whether the app runs in a window of OpenLibs OS. */
  readonly inOs: boolean;
  /** Fills the lists of the template ({name} placeholders) in a part of the page. */
  fill<T extends ParentNode>(root: T, lists?: Record<string, unknown>): T;
  /** Fills one list of the template again. */
  refill<T extends Element>(holder: T, lists?: Record<string, unknown>): T;
  /** Puts an element in one of the states its template gives (data-ol-states). */
  state<T extends Element>(el: T, name: string): T;
  /** Whether the browser can read texts aloud (it has speechSynthesis). */
  canRead(): boolean;
  /** Makes a button read texts aloud with the browser's voices (and the voice chosen in OpenLibs OS); a second press stops it. */
  readAloud(button: HTMLElement, options: ReadOptions): Reader;
  [member: string]: any;
}

/** A piece of text to read aloud; the element, when there is one, is marked while it is read. */
export interface ReadBlock { text: string; el?: Element | null; [field: string]: unknown }

/** What app.readAloud() takes. */
export interface ReadOptions {
  /** The pieces to read, asked for at each press. */
  blocks(): ReadBlock[];
  /** Their language: a code ("de"), "auto" to tell it from the text; the page's language by default. */
  lang?: () => string;
  /** Where to start: the index of a piece, or a test of the pieces (the first that passes). */
  from?: () => number | ((block: ReadBlock, index: number) => boolean);
  /** A piece starts to be read (after it is marked). */
  onBlock?: (block: ReadBlock, index: number) => void;
  /** The reading ended or was stopped. */
  onEnd?: () => void;
  /** A message for the person (no voice for the language, the browser refused ...); "" clears it. */
  message?: (text: string) => void;
}

/** What app.readAloud() returns. */
export interface Reader {
  stop(): void;
  /** Goes on from another piece while reading; false when it is not reading or there is no such piece. */
  seek(to: number | ((block: ReadBlock, index: number) => boolean)): boolean;
  reading(): boolean;
  /** The button's text now: "Read aloud" or "Stop reading". */
  label(): string;
}

/** What init() takes. */
export interface InitOptions {
  /** The language of the app's texts: one of the 29 codes (en, de, ar, zh-Hans ...); "en" by default. */
  lang?: string;
  /** Where the app goes: an element or a CSS selector; by default the element with the data-ol-mount attribute, else the end of <body>. */
  mount?: Element | string;
  /** The address of your own template (a copy of src/image-forge_tpl.html, or one that builds on it with data-extends). */
  template?: string | URL;
  [option: string]: unknown;
}

/** Builds the app in the page (its template, texts, toolbar and windows) on top of the library; resolves with the running app. */
export declare function init(options?: InitOptions): Promise<App>;
/** The formats the saving block lists first. */
export declare const SAVE_POPULAR_FORMATS: readonly any[];
/** Puts the shared "Background" block into a container: none, a color, a gradient or a picture; returns { get(), set(value), setAllowTransparent(on), el }. */
export declare function mountBackground(container?: any, opts?: any): Promise<any>;
/** Puts the shared "Processing and saving" block into a container: format, quality, size and processing of a picture, and its Download button. */
export declare function mountSaveBlock(container?: any, opts?: any): Promise<any>;

/** The library and the app's interface in one object. */
declare const ImageForgeUI: Omit<typeof ImageForge, "SAVE_POPULAR_FORMATS" | "init" | "mountBackground" | "mountSaveBlock"> & { readonly SAVE_POPULAR_FORMATS: typeof SAVE_POPULAR_FORMATS; readonly init: typeof init; readonly mountBackground: typeof mountBackground; readonly mountSaveBlock: typeof mountSaveBlock; };
export default ImageForgeUI;
