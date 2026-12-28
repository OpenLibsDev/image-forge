# Image forge

[![npm](https://img.shields.io/npm/v/@openlibsdev/image-forge?label=npm&color=0d6efd)](https://www.npmjs.com/package/@openlibsdev/image-forge) [![CI](https://github.com/OpenLibsDev/image-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/OpenLibsDev/image-forge/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-198754)](https://github.com/OpenLibsDev/image-forge/blob/main/LICENSE) [![Texts in 29 languages](https://img.shields.io/badge/texts-29_languages-6f42c1)](https://openlibs.dev/en/lib/image-forge/)

**Encode to 100+ formats, decode HEIC, TIFF, PSD and others, generate backgrounds, patterns and gradients, make PDF and SVG. The engine loads on the first call.**

[Live app](https://openlibs.dev/en/app/image-forge/) · [Documentation](https://openlibs.dev/en/lib/image-forge/) · [Demo page](demo/index.html) · [npm](https://www.npmjs.com/package/@openlibsdev/image-forge) · [All OpenLibs libraries](https://openlibs.dev/en/lib/)

<a href="https://openlibs.dev/en/app/image-forge/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/OpenLibsDev/image-forge/main/.github/screenshots/dark.png">
    <img src="https://raw.githubusercontent.com/OpenLibsDev/image-forge/main/.github/screenshots/light.png" alt="Image forge: the app" width="880">
  </picture>
</a>

`@openlibsdev/image-forge` is the code of the free [Image forge](https://openlibs.dev/en/app/image-forge/) app on OpenLibs, in two parts:

- **the library** — `import ImageForge from "@openlibsdev/image-forge"`: an ES module with no interface and no texts, for your own UI;
- **the app** — `import { init } from "@openlibsdev/image-forge/ui"`: the same app as on openlibs.dev, with its HTML template, styles, texts in 29 languages and a light and a dark theme, built on [App-Kit](https://github.com/OpenLibsDev/app-kit).

It runs in the browser: files are processed on the device and are not uploaded anywhere. Free, no sign-up.

**Documentation in 29 languages:** [العربية](https://openlibs.dev/ar/lib/image-forge/) · [བོད་ཡིག](https://openlibs.dev/bo/lib/image-forge/) · [Català](https://openlibs.dev/ca/lib/image-forge/) · [Čeština](https://openlibs.dev/cs/lib/image-forge/) · [Deutsch](https://openlibs.dev/de/lib/image-forge/) · [English](https://openlibs.dev/en/lib/image-forge/) · [Español](https://openlibs.dev/es/lib/image-forge/) · [Euskara](https://openlibs.dev/eu/lib/image-forge/) · [فارسی](https://openlibs.dev/fa/lib/image-forge/) · [Français](https://openlibs.dev/fr/lib/image-forge/) · [עברית](https://openlibs.dev/he/lib/image-forge/) · [हिन्दी](https://openlibs.dev/hi/lib/image-forge/) · [Hrvatski](https://openlibs.dev/hr/lib/image-forge/) · [Magyar](https://openlibs.dev/hu/lib/image-forge/) · [Bahasa Indonesia](https://openlibs.dev/id/lib/image-forge/) · [Íslenska](https://openlibs.dev/is/lib/image-forge/) · [Italiano](https://openlibs.dev/it/lib/image-forge/) · [日本語](https://openlibs.dev/ja/lib/image-forge/) · [한국어](https://openlibs.dev/ko/lib/image-forge/) · [Polski](https://openlibs.dev/pl/lib/image-forge/) · [Português](https://openlibs.dev/pt/lib/image-forge/) · [Português (Brasil)](https://openlibs.dev/pt-BR/lib/image-forge/) · [Română](https://openlibs.dev/ro/lib/image-forge/) · [Русский](https://openlibs.dev/ru/lib/image-forge/) · [Shqip](https://openlibs.dev/sq/lib/image-forge/) · [Türkçe](https://openlibs.dev/tr/lib/image-forge/) · [Українська](https://openlibs.dev/uk/lib/image-forge/) · [简体中文](https://openlibs.dev/zh-Hans/lib/image-forge/) · [繁體中文](https://openlibs.dev/zh-Hant/lib/image-forge/)

## Install

```sh
npm install @openlibsdev/image-forge
```

The app also needs `@openlibsdev/app-kit` and `bootstrap`:

```sh
npm install @openlibsdev/app-kit bootstrap
```

Or install nothing: the import maps below load everything from jsDelivr.

## The library

```js
import ImageForge from "@openlibsdev/image-forge";

// a background picture: ImageMagick's brick pattern in two colors
const canvas = await ImageForge.Background.toCanvas({ type: "pattern", pattern: { name: "im-bricks", color: "#adb5bd", background: "#ffffff" } }, 320, 200);
const bytes = await ImageForge.encode(canvas.toDataURL(), "webp", { quality: 80 });   // Uint8Array
console.log(ImageForge.mimeFor("webp"), bytes.length);
```

Without a build step:

```html
<script type="module">
  import ImageForge from "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/+esm";
</script>
```

### Files loaded at run time

Some files are loaded only when they are needed (`@imagemagick/magick-wasm`, `@imagemagick/magick-wasm/magick.wasm`, `dejavu-fonts/`, `google-fonts/`, `imagetracerjs`, `jspdf`). The library finds them through the page's import map, so add these entries (or point them at your own copies):

```html
<script type="importmap">
{
  "imports": {
    "@imagemagick/magick-wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/index.js",
    "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
    "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/",
    "google-fonts/": "https://fonts.googleapis.com/",
    "imagetracerjs": "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/+esm",
    "jspdf": "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm"
  }
}
</script>
```

### API

- `ImageForge.Background` — Backgrounds as data (transparent, color, gradient, pattern — including ImageMagick's tile patterns and plasma — picture, layers): normalize, paint on a canvas, as SVG and CSS.
- `ImageForge.IMAGE_ACCEPT` — The accept value for a file input that takes any picture format.
- `ImageForge.NAMED_COLORS` — The 141 named colors ImageMagick understands, as [name, #rrggbb].
- `ImageForge.NATIVE_ONLY_FORMATS` — Formats made by the browser instead of ImageMagick (svg, pdf).
- `ImageForge.decodeImage(input)` — Decodes any supported image to a PNG data URL.
- `ImageForge.encode(input, format, opts)` — Converts an image (data URL, Blob, bytes) to a format and returns bytes.
- `ImageForge.engine()` — The loaded magick-wasm module itself, for anything not wrapped by this library.
- `ImageForge.ensureMagick()` — Loads the engine in advance.
- `ImageForge.exportFile(input, format, filename, opts)` — Converts and downloads a file.
- `ImageForge.findNamedColor(text, lang)` — Finds a named color by its name in the given language ("dark blue" → #00008b).
- `ImageForge.isNativeOnly(format)` — Whether a format is better made by the browser (SVG, PDF).
- `ImageForge.isSvg(file)` — Whether a file is an SVG.
- `ImageForge.listColorNames()` — Every color name the loaded ImageMagick knows.
- `ImageForge.listExportFormats()` — Formats it can write.
- `ImageForge.listNamedColors(lang)` — Lists the named colors with their names in the given language.
- `ImageForge.mimeFor(format)` — MIME type of a format.
- `ImageForge.namedColorTexts(lang)` — Labels of the color field in the given language (the texts of the color picker), English for a missing language.
- `ImageForge.openImageFile(file)` — Opens a picture file of any format as a data URL (an SVG stays vector).
- `ImageForge.saveFile(data, filename, type)` — Saves a file in the browser (a Blob, bytes, text or a data:/blob: URL) under a name.
- `ImageForge.setUrls(o)` — Sets the addresses of the engine files.
- `ImageForge.textFontData` — Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values.
- `ImageForge.toPDF(image, width, height, opts)` — Puts an image on a PDF page.
- `ImageForge.toSVG(imageData, opts)` — Traces ImageData into SVG.

The full reference, in 29 languages: https://openlibs.dev/en/lib/image-forge/ · TypeScript types: `index.d.ts`.

## React, Vue and Svelte

Ready components, one file each: they draw when they mount, follow new props and clean up when they unmount.

- React 18 and 19: [`examples/react/PatternBackground.jsx`](https://github.com/OpenLibsDev/image-forge/blob/main/examples/react/PatternBackground.jsx)
- Vue 3 (`<script setup>`): [`examples/vue/PatternBackground.vue`](https://github.com/OpenLibsDev/image-forge/blob/main/examples/vue/PatternBackground.vue)
- Svelte 5 (runes): [`examples/svelte/PatternBackground.svelte`](https://github.com/OpenLibsDev/image-forge/blob/main/examples/svelte/PatternBackground.svelte)

Install the library with npm, and give the page the import map of the files it loads at run time (above). With server rendering (Next.js, Nuxt, SvelteKit), show the component only in the browser. On the [documentation page](https://openlibs.dev/en/lib/image-forge/#usage) each one opens as a ready Vite project on StackBlitz.

## The app

The whole app in a page of yours: Bootstrap 5.3 for the look, an import map for the modules, an element where the app goes.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Image forge</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
  <script type="importmap">
  {
    "imports": {
      "@openlibsdev/image-forge": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/src/image-forge.js",
      "@openlibsdev/image-forge/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/src/image-forge_ui.js",
      "@openlibsdev/image-forge/": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/",
      "@openlibsdev/font-forge": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/src/font-forge.js",
      "@openlibsdev/font-forge/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/src/font-forge_ui.js",
      "@openlibsdev/font-forge/": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/",
      "@openlibsdev/app-kit": "https://cdn.jsdelivr.net/npm/@openlibsdev/app-kit@1.0.0/src/app-kit/app-kit.js",
      "@openlibsdev/app-kit/shared/": "https://cdn.jsdelivr.net/npm/@openlibsdev/app-kit@1.0.0/src/shared/",
      "@openlibsdev/text-to-speech": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/src/text-to-speech.js",
      "@openlibsdev/text-to-speech/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/src/text-to-speech_ui.js",
      "@openlibsdev/text-to-speech/": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/",
      "@imagemagick/magick-wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/index.js",
      "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
      "@popperjs/core": "https://cdn.jsdelivr.net/npm/@popperjs/core@2.11.8/+esm",
      "@simonwep/pickr": "https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.10.2/dist/pickr.min.mjs",
      "@simonwep/pickr/dist/themes/classic.min.css": "https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.10.2/dist/themes/classic.min.css",
      "bootstrap": "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.esm.min.js",
      "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/",
      "google-fonts/": "https://fonts.googleapis.com/",
      "harfbuzzjs": "https://cdn.jsdelivr.net/npm/harfbuzzjs@1.6.4/dist/index.mjs",
      "imagetracerjs": "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/+esm",
      "jspdf": "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm"
    }
  }
  </script>
</head>
<body>
  <main class="container py-3">
    <div data-ol-mount></div>
  </main>
  <script type="module">
    import { init } from "@openlibsdev/image-forge/ui";
    const app = await init({ lang: "en" });
  </script>
</body>
</html>
```

`init(options)` builds the app and resolves with it (`App` in `ui.d.ts`):

- `lang` — the language of its texts, one of the 29 below; `"en"` by default;
- `mount` — where it goes: an element or a CSS selector; by default the element with `data-ol-mount`, else the end of `<body>`;
- `template` — the address of your own template (see below).

The running app: `app.setLang("de")`, `app.log("ok", "Done")`, `app.project()` (the project as an object), `app.exportProject()`, `app.openProject(data)`, `app.t(key)` …

### Language and theme

The texts come in 29 languages: `ar`, `bo`, `ca`, `cs`, `de`, `en`, `es`, `eu`, `fa`, `fr`, `he`, `hi`, `hr`, `hu`, `id`, `is`, `it`, `ja`, `ko`, `pl`, `pt`, `pt-BR`, `ro`, `ru`, `sq`, `tr`, `uk`, `zh-Hans`, `zh-Hant`. Switch without a reload with `app.setLang(code)` or with the event the OpenLibs apps listen to:

```js
document.dispatchEvent(new CustomEvent("app:lang", { detail: { code: "de" } }));
```

The app sets `<html lang dir>`: Arabic, Hebrew and Persian go right to left.

The light or dark look is Bootstrap's `data-bs-theme` on `<html>`. After you switch it, tell the app, so that what it draws itself (canvases, previews) follows:

```js
document.documentElement.setAttribute("data-bs-theme", "dark");
document.dispatchEvent(new CustomEvent("app:theme", { detail: { mode: "dark", dark: true } }));
```

### The template

The app's markup is `src/image-forge_tpl.html`: blocks (`<template data-block="name">`) that go into App-Kit's frame — the title bar, the toolbar, the "Settings" and "Result" cards, the windows. Its texts are keys (`data-i18n="key"`), filled from `src/locales/<lang>.json`.

- **One block of your own**: put `<template data-block="name">…</template>` into your page; the app takes it instead of its own.
- **A template of your own**: copy `src/image-forge_tpl.html`, change it, and pass its address: `init({ template: "/my/image-forge_tpl.html" })`.
- **Only some blocks**: a template that builds on this one gives only the blocks it changes: `<template data-extends="@openlibsdev/image-forge/src/image-forge_tpl.html"></template>` and then its blocks (the address is found through the import map).

Keep the `id` and `data-*` attributes the code uses; the classes and the layout are yours. The common styles are `src/shared/layout.css` of App-Kit (linked by the app when the page does not), its own are in `src/image-forge.css`.

### Working offline

The toolbar gets an **Offline** button: it keeps the app and everything it needs on the device, so the app opens and works without the network. It needs one file on your site, App-Kit's service worker: copy `src/app-kit/offline-worker.js` of `@openlibsdev/app-kit` next to your page as `sw.js` and register it there:

```html
<script>
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
</script>
```

Without it there is no button, so a page never shows one that cannot work. The worker serves only the files the button kept (your site's files from the network first, so an update is never mixed with old code; the kept copy only without the network); every other request of your site goes to the network as before. The button's texts come in the 29 languages.

### Demo

`demo/index.html` is a page with the app, a light / dark switch and a language menu. Serve the package folder and open it:

```sh
npx serve .
# then http://localhost:3000/demo/
```

It loads the package's own files from `../src/` and the rest from jsDelivr. Its `sw.js` is App-Kit's worker: the Offline button works there too.

## Dependencies

| Package | Version | License |
|---|---|---|
| [@imagemagick/magick-wasm](https://github.com/dlemstra/magick-wasm) | 0.0.35 | Apache-2.0 |
| [@popperjs/core](https://github.com/floating-ui/floating-ui) | 2.11.8 | MIT |
| [@simonwep/pickr](https://github.com/simonwep/pickr#readme) | 1.10.2 | MIT |
| [bootstrap](https://getbootstrap.com/) | 5.3.9 | MIT |
| [bootstrap-icons](https://icons.getbootstrap.com/) | 1.11.3 | MIT |
| [dejavu-fonts-ttf](https://dejavu-fonts.github.io/) | 2.37.3 | Bitstream-Vera |
| [Google Fonts](https://fonts.google.com/) |  | OFL-1.1 (each font its own) |
| [harfbuzzjs](https://harfbuzz.github.io/harfbuzzjs) | 1.6.4 | MIT |
| [imagetracerjs](https://github.com/jankovicsandras/imagetracerjs#readme) | 1.2.6 | Unlicense |
| [jspdf](https://github.com/parallax/jsPDF) | 4.2.1 | MIT |

Each is loaded from its own address (jsDelivr, esm.sh, unpkg or the import map you give); this package holds none of their files.

## Contributing

Bug reports, ideas and better translations are welcome: see [CONTRIBUTING.md](https://github.com/OpenLibsDev/image-forge/blob/main/CONTRIBUTING.md). A security problem: please report it privately, as [SECURITY.md](https://github.com/OpenLibsDev/image-forge/blob/main/SECURITY.md) says.

## License

MIT © 2026 OpenLibs team · [openlibs.dev](https://openlibs.dev)
