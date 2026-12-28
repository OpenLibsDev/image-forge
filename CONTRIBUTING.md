# Contributing to Image forge

Thank you for helping! `@openlibsdev/image-forge` is a part of [OpenLibs](https://openlibs.dev): free apps and libraries that run in the browser.

## A bug or an idea

Open an [issue](https://github.com/OpenLibsDev/image-forge/issues/new/choose). For a bug, say which version, which browser and device, and what you did. Every OpenLibs app has a Journal in its toolbar: its Copy button copies what happened, ready to paste into the issue.

## A better translation

The texts are in `src/locales/`: one JSON file per language, with `help/` (the Instructions window) and `intro/` (the heading of the app). Change the file of your language and open a pull request — or write the better words in an issue.

## A change in the code

The code here is made from the OpenLibs source, the same code that runs on [openlibs.dev](https://openlibs.dev). Pull requests are welcome: an accepted change is carried into that source and comes back here with the next version.

- Plain ES modules for the browser: no build step, no bundler, nothing to compile (the types are in `index.d.ts`).
- Nothing leaves the device: no network requests besides the files the code loads by name through the page's import map.
- Every text of the interface comes from the `locales/` files, in all 29 languages. A new text needs at least its English line; we add the other languages.
- Run `npm test` before you send it: it checks the syntax of every module, `package.json`, the texts of every language and the template.

## License

By sending a change you agree that it is published under the [MIT license](LICENSE).
