# ImageForge

**Encode to 100+ formats, decode HEIC, TIFF, PSD and others, generate backgrounds, patterns and gradients, make PDF and SVG. The engine loads on the first call.**

[Live demo](https://openlibs.dev/en/app/image-forge/) · [Documentation](https://openlibs.dev/en/lib/image-forge/) · [npm](https://www.npmjs.com/package/@openlibsdev/image-forge) · [All packages of @openlibsdev](https://www.npmjs.com/org/openlibsdev) · [All OpenLibs libraries](https://openlibs.dev/en/lib/)

An ES module without a UI, the engine of the free [Image forge app](https://openlibs.dev/en/app/image-forge/) on OpenLibs. It runs in the browser; files are processed locally and are not uploaded anywhere. The library has no interface texts, so the language of your UI is up to you.

## Install

```sh
npm install @openlibsdev/image-forge
```

```js
import ImageForge from "@openlibsdev/image-forge";
```

Or straight in a page, without a build step (jsDelivr resolves the dependencies):

```html
<script type="module">
  import ImageForge from "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.0.0/+esm";
</script>
```

### Files loaded at run time

The library loads some files only when they are needed (`@imagemagick/magick-wasm/magick.wasm`, `google-fonts/`, `dejavu-fonts/`). It finds them through the page's import map, so add these entries (or point them at your own copies):

```html
<script type="importmap">
{
  "imports": {
    "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
    "google-fonts/": "https://fonts.googleapis.com/",
    "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/"
  }
}
</script>
```

## Usage

```js
import ImageForge from "@openlibsdev/image-forge";

// a background picture: ImageMagick's brick pattern in two colors
const canvas = await ImageForge.Background.toCanvas({ type: "pattern", pattern: { name: "im-bricks", color: "#adb5bd", background: "#ffffff" } }, 320, 200);
const bytes = await ImageForge.encode(canvas.toDataURL(), "webp", { quality: 80 });   // Uint8Array
console.log(ImageForge.mimeFor("webp"), bytes.length);
```

## API

- `ImageForge.encode(input, format, opts)` — Converts an image (data URL, Blob, bytes) to a format and returns bytes.
- `ImageForge.exportFile(input, format, filename, opts)` — Converts and downloads a file.
- `ImageForge.decodeImage(input)` — Decodes any supported image to a PNG data URL.
- `ImageForge.toPDF(image, width, height, opts)` — Puts an image on a PDF page.
- `ImageForge.toSVG(imageData, opts)` — Traces ImageData into SVG.
- `ImageForge.listExportFormats()` — Formats it can write.
- `ImageForge.mimeFor(format)` — MIME type of a format.
- `ImageForge.isNativeOnly(format)` — Whether a format is better made by the browser (SVG, PDF).
- `ImageForge.ensureMagick()` — Loads the engine in advance.
- `ImageForge.setUrls(o)` — Sets the addresses of the engine files.
- `ImageForge.NAMED_COLORS` — The 141 named colors ImageMagick understands, as [name, #rrggbb].
- `ImageForge.NATIVE_ONLY_FORMATS` — Formats made by the browser instead of ImageMagick (svg, pdf).
- `ImageForge.engine()` — The loaded magick-wasm module itself, for anything not wrapped by this library.
- `ImageForge.findNamedColor(text, lang)` — Finds a named color by its name in the given language ("dark blue" → #00008b).
- `ImageForge.listColorNames()` — Every color name the loaded ImageMagick knows.
- `ImageForge.listNamedColors(lang)` — Lists the named colors with their names in the given language.
- `ImageForge.namedColorTexts(lang)` — Labels of the color field in the given language (the texts of the color picker), English for a missing language.
- `ImageForge.textFontData` — Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values.
- `ImageForge.Background` — Backgrounds as data (transparent, color, gradient, pattern — including ImageMagick's tile patterns and plasma — picture, layers): normalize, paint on a canvas, as SVG and CSS.
- `ImageForge.openImageFile(file)` — Opens a picture file of any format as a data URL (an SVG stays vector).
- `ImageForge.isSvg(file)` — Whether a file is an SVG.
- `ImageForge.IMAGE_ACCEPT` — The accept value for a file input that takes any picture format.
- `ImageForge.saveFile(data, filename, type)` — Saves a file in the browser (a Blob, bytes, text or a data:/blob: URL) under a name.


The full reference, in 29 languages: https://openlibs.dev/en/lib/image-forge/ · TypeScript types: `index.d.ts`.


## Dependencies

| Package | Version | License |
|---|---|---|

| `@imagemagick/magick-wasm` | `^0.0.35` | Apache-2.0 |
| `@openlibsdev/font-forge` | `^1.0.0` | MIT |
| `imagetracerjs` | `^1.2.6` | Unlicense |
| `jspdf` | `^4.2.1` | MIT |


Every third-party component and its license: https://openlibs.dev/en/licenses/


## Browser support

Current Chrome, Edge, Firefox and Safari (desktop and mobile). The library is an ES module and needs a browser or a bundler that resolves bare imports.


## License

MIT © OpenLibsDev. Third-party dependencies keep their own licenses (listed above).
