# Changelog

## 1.1.0

- Saving gives a real file for every format on the list, at the size asked for; formats without transparency get white or the background under see-through parts; a file name never ends with two formats. In the app, the background choice shows the ImageMagick backgrounds as ready pictures: the engine (13.6 MB) loads only when one of them is chosen.
- The app in the package: its interface (`src/image-forge_ui.js`, `import { init } from "@openlibsdev/image-forge/ui"`), its HTML template (`src/image-forge_tpl.html`), styles and texts in 29 languages, a demo page (`demo/index.html`) and types (`ui.d.ts`). `init({ template })` takes a template of your own. The app is built on [`@openlibsdev/app-kit`](https://github.com/OpenLibsDev/app-kit).
- Release notes: https://openlibs.dev/en/blog/library-updates-1-1-0/#image-forge

## 1.0.1

- jsPDF updated from 2.5.2 to 4.2.1: the older version and its DOMPurify have known vulnerabilities (npm audit). The browser API is the same, nothing changes in your code.

## 1.0.0

First release as a separate package (ES module) on npm and GitHub.

Documentation: https://openlibs.dev/en/lib/image-forge/
