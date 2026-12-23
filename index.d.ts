// Type definitions for @openlibsdev/image-forge 1.1.0: the library (src/image-forge.js).
// Made from the library's own exports. Documentation: https://openlibs.dev/en/lib/image-forge/

/** Encode to 100+ formats, decode HEIC, TIFF, PSD and others, generate backgrounds, patterns and gradients, make PDF and SVG. The engine loads on the first call. */
declare const ImageForge: {
  /** Backgrounds as data (transparent, color, gradient, pattern — including ImageMagick's tile patterns and plasma — picture, layers): normalize, paint on a canvas, as SVG and CSS. */
  readonly Background: Record<string, any>;
  /** The accept value for a file input that takes any picture format. */
  readonly IMAGE_ACCEPT: string;
  /** The 141 named colors ImageMagick understands, as [name, #rrggbb]. */
  readonly NAMED_COLORS: readonly any[];
  /** Formats made by the browser instead of ImageMagick (svg, pdf). */
  readonly NATIVE_ONLY_FORMATS: readonly any[];
  /** Decodes any supported image to a PNG data URL. */
  readonly decodeImage: (input?: any) => Promise<any>;
  /** Converts an image (data URL, Blob, bytes) to a format and returns bytes. */
  readonly encode: (input?: any, format?: any, opts?: any) => Promise<any>;
  /** The loaded magick-wasm module itself, for anything not wrapped by this library. */
  readonly engine: () => any;
  /** Loads the engine in advance. */
  readonly ensureMagick: () => any;
  /** Converts and downloads a file. */
  readonly exportFile: (input?: any, format?: any, filename?: any, opts?: any) => Promise<any>;
  /** Finds a named color by its name in the given language ("dark blue" → #00008b). */
  readonly findNamedColor: (text?: any, lang?: any) => Promise<any>;
  /** Whether a format is better made by the browser (SVG, PDF). */
  readonly isNativeOnly: (format?: any) => any;
  /** Whether a file is an SVG. */
  readonly isSvg: (file?: any) => any;
  /** Every color name the loaded ImageMagick knows. */
  readonly listColorNames: () => Promise<any>;
  /** Formats it can write. */
  readonly listExportFormats: () => Promise<any>;
  /** Lists the named colors with their names in the given language. */
  readonly listNamedColors: (lang?: any) => Promise<any>;
  /** MIME type of a format. */
  readonly mimeFor: (format?: any) => any;
  /** Labels of the color field in the given language (the texts of the color picker), English for a missing language. */
  readonly namedColorTexts: (lang?: any) => Promise<any>;
  /** Opens a picture file of any format as a data URL (an SVG stays vector). */
  readonly openImageFile: (file?: any) => Promise<any>;
  /** Saves a file in the browser (a Blob, bytes, text or a data:/blob: URL) under a name. */
  readonly saveFile: (data?: any, filename?: any, type?: any) => any;
  /** Sets the addresses of the engine files. */
  readonly setUrls: (o?: any) => any;
  /** Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values. */
  readonly textFontData: Record<string, any>;
  /** Puts an image on a PDF page. */
  readonly toPDF: (image?: any, width?: any, height?: any, opts?: any) => Promise<any>;
  /** Traces ImageData into SVG. */
  readonly toSVG: (imageData?: any, opts?: any) => Promise<any>;
};
export default ImageForge;

export declare const APP: any;
export declare const Background: typeof ImageForge["Background"];
export declare const IMAGE_ACCEPT: typeof ImageForge["IMAGE_ACCEPT"];
export declare const NAMED_COLORS: typeof ImageForge["NAMED_COLORS"];
export declare const NATIVE_ONLY_FORMATS: typeof ImageForge["NATIVE_ONLY_FORMATS"];
export declare const decodeImage: typeof ImageForge["decodeImage"];
export declare const encode: typeof ImageForge["encode"];
export declare const engine: typeof ImageForge["engine"];
export declare const ensureMagick: typeof ImageForge["ensureMagick"];
export declare const exportFile: typeof ImageForge["exportFile"];
export declare const findNamedColor: typeof ImageForge["findNamedColor"];
export declare const isNativeOnly: typeof ImageForge["isNativeOnly"];
export declare const isSvg: typeof ImageForge["isSvg"];
export declare const listColorNames: typeof ImageForge["listColorNames"];
export declare const listExportFormats: typeof ImageForge["listExportFormats"];
export declare const listNamedColors: typeof ImageForge["listNamedColors"];
export declare const mimeFor: typeof ImageForge["mimeFor"];
export declare const namedColorTexts: typeof ImageForge["namedColorTexts"];
export declare const openImageFile: typeof ImageForge["openImageFile"];
export declare const saveFile: typeof ImageForge["saveFile"];
export declare const setUrls: typeof ImageForge["setUrls"];
export declare const textFontData: typeof ImageForge["textFontData"];
export declare const toPDF: typeof ImageForge["toPDF"];
export declare const toSVG: typeof ImageForge["toSVG"];
