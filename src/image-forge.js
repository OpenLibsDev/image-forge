/*!
 * image-forge — ESM wrapper around @imagemagick/magick-wasm (real ImageMagick
 * compiled to WebAssembly, Apache-2.0). Loads the engine on demand (first call
 * only), exposes its FULL real API untouched — not a hand-picked subset — so
 * any consumer can reach anything the engine offers, plus a few convenience
 * helpers on top for the tasks every consumer needs anyway.
 *
 * Consumers (chart-maker, Logo Maker, …) import this as a dependency and
 * re-export it from their own public API, rather than re-implementing any
 * of this logic themselves.
 *
 * Font registration (needed wherever the engine draws text — this WASM
 * build ships no system fonts) is font-forge's job, a
 * separate, engine-agnostic module that knows nothing about ImageMagick on
 * its own. image-forge is the one that actually needs ImageMagick to have
 * fonts available, so image-forge is the one that wires itself in as a
 * font-forge "backend" below — once, as a side effect of importing this
 * module — rather than leaving every consumer that happens to import both
 * (chart-maker, Logo Maker, …) to remember to do that wiring itself.
 *
 * It also holds the site's backgrounds (ImageForge.Background: colors, gradients, patterns, pictures, layers; on a
 * canvas, as SVG and CSS), opens any picture (openImageFile) and saves files (saveFile).
 *
 * License: MIT (wraps magick-wasm, Apache-2.0).
 *
 * Live demo:     https://openlibs.dev/en/app/image-forge/
 * Documentation: https://openlibs.dev/en/lib/image-forge/
 * Source:        https://github.com/OpenLibsDev/image-forge
 */
import { addBackend, textFontData } from "@openlibsdev/font-forge";

/* No addresses live in this file. The magick-wasm module is a bare
   specifier resolved by the host page's import map, and so is its .wasm
   binary: it is not a JS module, so it is not imported, but its URL is
   still taken from the same import map, via import.meta.resolve() of the
   key "@imagemagick/magick-wasm/magick.wasm". setUrls() overrides either. */
/* Name, version and creation date shown by the image-forge page (footer, journal). */
const APP = { name: "Image-Forge", version: "1.1.0", created: "2026-11-13" };

let MAGICK_URL = "@imagemagick/magick-wasm";
let MAGICK_WASM_URL = null;

/* URL of a non-module file (a .wasm binary, a worker) from the host page's
   import map, with a clear message when the page has not mapped it. */
function fromImportMap(specifier) {
    try { return import.meta.resolve(specifier); }
    catch (e) { throw new Error('image-forge: add "' + specifier + '" to the page import map (or call setUrls())'); }
}
let magickReady = null;
let MagickMod = null;

/* PDF export (jsPDF) used to be duplicated in chart-maker and Logo Maker -
   same handful of lines each time: wrap one raster image in a PDF page
   sized to its own pixel dimensions. It lives here now instead, for the
   same reason magick-wasm does: one consumer needs it, so it's the one
   that carries the dependency, rather than every page that wants a PDF
   remembering to wire up jsPDF itself. Bare specifier - every consumer's
   *.meta.json "imports" must carry a matching "jspdf" entry. */
let JSPDF_URL = "jspdf";
let jsPDFReady = null;
let JsPDFClass = null;

/* Real vector SVG (bitmap tracing, not a flattened raster wrapped in
   <svg><image>) is also image-forge's job - see toSVG() below - via
   ImageTracer, the one library that actually does this. magick-wasm's own
   "SVG" writer doesn't (see NATIVE_ONLY_FORMATS/isNativeOnly further down),
   so this is a second, separate engine, loaded the same lazy way. Bare
   specifier, same reasoning as MAGICK_URL/JSPDF_URL above. */
let IMAGETRACER_URL = "imagetracerjs";
let imageTracerReady = null;
let ImageTracerLib = null;

function setUrls(o) {
    if (!o) return;
    if (o.magickUrl) MAGICK_URL = o.magickUrl;
    if (o.magickWasmUrl) MAGICK_WASM_URL = o.magickWasmUrl;
    if (o.jsPdfUrl) JSPDF_URL = o.jsPdfUrl;
    if (o.imageTracerUrl) IMAGETRACER_URL = o.imageTracerUrl;
}

/* Loads magick-wasm once (module + .wasm bytes + init) and returns its full,
   untouched module namespace: ImageMagick, MagickFormat, MagickFormatInfo,
   Magick, MagickReadSettings, MagickColors, everything. Anything this file
   hasn't wrapped below is still reachable through the object this resolves
   to — that's the "full API" half of the wrapper. */
function ensureMagick() {
    if (MagickMod) return Promise.resolve(MagickMod);
    if (magickReady) return magickReady;
    magickReady = (async function () {
        const mod = await import(/* @vite-ignore */ MAGICK_URL);
        const resp = await fetch(MAGICK_WASM_URL || fromImportMap("@imagemagick/magick-wasm/magick.wasm"));
        if (!resp.ok) throw new Error("magick.wasm: HTTP " + resp.status);
        const wasmBytes = await resp.arrayBuffer();
        await mod.initializeImageMagick(wasmBytes);
        MagickMod = mod;
        // the fonts font-forge registered before the engine was needed (see the backend below)
        waitingFonts.splice(0).forEach(function (f) { try { mod.Magick.addFont(f[0], f[1]); } catch (e) { console.warn("image-forge: font " + f[0] + " — " + ((e && e.message) || e)); } });
        return mod;
    })();
    return magickReady;
}

/* Loads jsPDF once, on first real use - same lazy, load-on-demand shape as
   ensureMagick() above, just for a plain JS library instead of a WASM one. */
function ensureJsPDF() {
    if (JsPDFClass) return Promise.resolve(JsPDFClass);
    if (jsPDFReady) return jsPDFReady;
    jsPDFReady = import(/* @vite-ignore */ JSPDF_URL).then(function (m) {
        JsPDFClass = (m && m.jsPDF) ? m.jsPDF : ((m && m.default && m.default.jsPDF) ? m.default.jsPDF : (m.default || m));
        return JsPDFClass;
    });
    return jsPDFReady;
}
/* The one PDF helper every consumer actually needs: take a raster image
   (a data URL/blob URL string, or a <canvas>) and wrap it in a PDF page
   sized to exactly its own pixel dimensions - landscape if wider than
   tall, portrait otherwise. width x height are CSS pixels: the page is
   that size at 96 px per inch (1 px = 0.75 pt), as a browser prints it. Returns the jsPDF document itself, not a file
   or blob, since callers want different things from it (chart-maker and
   Logo Maker call .save(name)/.output('blob'); Image-Converter wants a
   smaller file, so it can ask for JPEG + a quality instead of the PNG
   default - opts: { format: "PNG"|"JPEG", quality } ). */
async function toPDF(image, width, height, opts) {
    const JsPDF = await ensureJsPDF();
    opts = opts || {};
    const format = (opts.format || "PNG").toUpperCase();
    /* accepts a data/blob URL string, a <canvas>, or encoded image bytes (Blob / Uint8Array / ArrayBuffer) */
    let src = image;
    if (src instanceof ArrayBuffer) src = new Blob([src], { type: "image/png" });
    else if (ArrayBuffer.isView(src)) src = new Blob([src], { type: "image/png" });
    if (typeof Blob !== "undefined" && src instanceof Blob) {
        src = await new Promise(function (res, rej) {
            const fr = new FileReader();
            fr.onload = function () { res(fr.result); };
            fr.onerror = function () { rej(fr.error || new Error("could not read image")); };
            fr.readAsDataURL(src);
        });
    }
    const dataUrl = (typeof src === "string") ? src
        : (format === "JPEG" ? src.toDataURL("image/jpeg", opts.quality) : src.toDataURL("image/png"));
    // in points: jsPDF's own "px" unit is 96/72 pt, not the 72/96 pt of a CSS pixel (the page came out 1.78 times too large)
    const pw = width * 0.75, ph = height * 0.75;
    const pdf = new JsPDF({ orientation: pw >= ph ? "landscape" : "portrait", unit: "pt", format: [pw, ph], compress: true });
    pdf.addImage(dataUrl, format, 0, 0, pw, ph);
    return pdf;
}

/* Loads ImageTracer once, on first real use - same lazy, load-on-demand
   shape as ensureMagick()/ensureJsPDF() above. */
function ensureImageTracer() {
    if (ImageTracerLib) return Promise.resolve(ImageTracerLib);
    if (imageTracerReady) return imageTracerReady;
    imageTracerReady = import(/* @vite-ignore */ IMAGETRACER_URL).then(function (m) {
        ImageTracerLib = m.default || m;
        return ImageTracerLib;
    });
    return imageTracerReady;
}
/* Traces a raster source into a genuine vector SVG (posterize + path
   trace), unlike encode(input, "SVG") above, which just wraps a flattened
   PNG in <svg><image> - see NATIVE_ONLY_FORMATS/isNativeOnly below for why
   that path is deliberately not used for this. Takes an ImageData (e.g.
   from a canvas' 2D context) and returns the SVG markup as a string. */
async function toSVG(imageData, opts) {
    const Tracer = await ensureImageTracer();
    return Tracer.imagedataToSVG(imageData, opts || { numberofcolors: 24, scale: 1 });
}

/* Registers as a font-forge backend: any font font-forge resolves (Google
   Fonts, Zakon Text, a user upload, …) also gets registered with THIS
   engine instance via Magick.addFont, lazily — ensureMagick() only
   actually runs the first time a font is really resolved, same as any
   other image-forge call. One side effect per page load, regardless of
   how many consumers import image-forge. */
/* font-forge's fonts reach the engine too. A font registered while the engine is not loaded yet waits here and is
   added when the engine loads: a page that only uses fonts (or only imports this module, e.g. for saveFile) never
   downloads ImageMagick. */
const waitingFonts = [];
addBackend("magick-wasm", async function (name, bytes) {
    if (MagickMod) MagickMod.Magick.addFont(name, bytes);
    else waitingFonts.push([name, bytes && typeof bytes.slice === "function" ? bytes.slice(0) : bytes]);   // a copy: the caller may hand its buffer on
});

/* Alias: the raw engine namespace, for anything not wrapped below. */
function engine() { return ensureMagick(); }

/* ===== format discovery ===== */

/* All formats this build can WRITE — read straight from the engine's own
   MagickFormatInfo table (supportsWriting), lower-cased. No hand-curated
   subset baked in here: whatever the engine can actually write, this
   reports, so it never drifts out of sync with the real build.
   "svg" and "pdf" are always appended even if the engine also lists them as
   writable: a consumer that wants real vector SVG or a real multi-page PDF
   should use its own native path for those (see isNativeOnly below), not
   this module's raster encoder — but the names still belong on a menu of
   "formats you can export to".
   Left out: the few the engine names but cannot write as a file of their own
   in a browser (NO_FILE_FORMATS below), so every format on the list gives a
   real file of that format. */
let _formatListCache = null;
/* Formats the engine lists as writable that give no picture file of their own in a browser (each one tried):
     apng flv m2v m4v mkv mov mp4 mpeg mpg webm wmv - written through ffmpeg, which a browser does not have
     c k m y - one plate of a CMYK picture; clip mask matte thumbnail histogram - a part of the picture only
     info json yaml - text about the picture, without the picture; html htm shtml - an image map pointing at other files
     data inline - a data: URL, not a file; mpc - two files (the pixels are in a second one)
     msl mvg - not allowed in this build; pocketmod vid ashlar - need fonts this build lacks
     jpt jpm - JPEG 2000 variants it cannot write; null bayer bayera strimg - give no picture
   Their names are still accepted by encode(): it gives what the engine gives (an error, or that output). */
const NO_FILE_FORMATS = ["apng", "flv", "m2v", "m4v", "mkv", "mov", "mp4", "mpeg", "mpg", "webm", "wmv",
    "c", "k", "m", "y", "clip", "mask", "matte", "thumbnail", "histogram", "info", "json", "yaml", "html", "htm", "shtml",
    "data", "inline", "mpc", "msl", "mvg", "pocketmod", "vid", "ashlar", "jpt", "jpm", "null", "bayer", "bayera", "strimg"];
async function listExportFormats() {
    if (_formatListCache) return _formatListCache.slice();
    const mod = await ensureMagick();
    const infos = mod.MagickFormatInfo.all;
    const writable = {};
    infos.forEach(function (i) { if (i.format && i.supportsWriting) writable[i.format.toLowerCase()] = true; });
    NO_FILE_FORMATS.forEach(function (f) { delete writable[f]; });
    if (typeof CompressionStream !== "function") delete writable.svgz;   // encode() compresses it with the browser's gzip
    const list = Object.keys(writable).sort();
    ["svg", "pdf"].forEach(function (f) {
        const idx = list.indexOf(f);
        if (idx >= 0) list.splice(idx, 1);
        list.push(f);
    });
    _formatListCache = list;
    return list.slice();
}

/* Formats encode()/decodeImage() above deliberately do NOT improve on with
   their magick-wasm path — flagged here once, centrally, instead of
   leaving every integrator to rediscover and re-decide it project by
   project (that's exactly what happened the first time chart-maker was
   wired up: SVG very nearly got routed through encode() too). Both still
   have a real, dedicated path in THIS module, just not through magick-wasm:
     svg — writing "SVG" through ImageMagick from a raster source produces a
           flattened PNG wrapped in an <svg><image>, which LOOKS like vector
           but isn't. toSVG() above (ImageTracer: posterize + path trace)
           produces actual <path> elements instead - use that.
           A consumer building REAL vector from its OWN draw commands (e.g.
           chart-maker's canvas2svg, recording what it drew rather than
           tracing a finished bitmap) is a different job entirely and keeps
           its own path; toSVG() is only for "I have a raster, vectorize it".
     pdf — ImageMagick's PDF writer (where available at all — it usually
           needs a Ghostscript delegate this WASM build doesn't ship with)
           only flattens a raster into one page. toPDF() above (jsPDF) does
           real text/multi-page/vector drawing - use that instead.
   Both names stay in NATIVE_ONLY_FORMATS/isNativeOnly below to mark that
   magick-wasm's OWN raster writer specifically shouldn't be used for them.
   encode() itself still takes 'SVG'/'PDF' like any other format now - it
   just routes internally to toSVG()/toPDF() instead of magick-wasm's
   writer for those two, so every caller (and listExportFormats()'s menu)
   can treat every format the same way, without knowing this distinction
   exists. isNativeOnly() is what encode() checks to make that call. */
const NATIVE_ONLY_FORMATS = ["svg", "pdf"];
function isNativeOnly(format) { return NATIVE_ONLY_FORMATS.indexOf(String(format || "").toLowerCase()) >= 0; }

/* ===== byte coercion ===== */
async function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof Blob !== "undefined" && input instanceof Blob) return new Uint8Array(await input.arrayBuffer());
    if (typeof input === "string" && input.indexOf("data:") === 0) {
        return new Uint8Array(await (await fetch(input)).arrayBuffer());
    }
    return new Uint8Array(input);
}
function bytesToDataUrl(bytes, mime) {
    return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = function () { reject(new Error("FileReader failed")); };
        reader.readAsDataURL(new Blob([bytes], { type: mime || "application/octet-stream" }));
    });
}

/* Confirmed IMagickImage methods (from magick-wasm's own docs/examples) that
   opts.effects can address by name, so a caller doesn't have to reach for
   opts.configure just to rotate or blur. Deliberately a short, VERIFIED
   list - guessing at method names that aren't confirmed to exist (grayscale,
   negate, flip/flop, sepiaTone, ...) would fail silently/confusingly if
   magick-wasm doesn't actually expose them under those names. Anything not
   in this list is still reachable - that's exactly what opts.configure is
   for (it hands you the live image and the whole module namespace). */
function applyEffects(image, mod, effects) {
    (effects || []).forEach(function (fx) {
        switch (fx && fx.type) {
            case "rotate": image.rotate(fx.degrees || 0); break;
            case "blur": image.blur(fx.radius || 0, fx.sigma != null ? fx.sigma : 1); break;
            case "sharpen": image.sharpen(fx.radius || 0, fx.sigma != null ? fx.sigma : 1); break;
            case "modulate": image.modulate(
                new mod.Percentage(fx.brightness != null ? fx.brightness : 100),
                new mod.Percentage(fx.saturation != null ? fx.saturation : 100),
                new mod.Percentage(fx.hue != null ? fx.hue : 100)
            ); break;
            default: throw new Error("image-forge: unknown effect '" + (fx && fx.type) + "' - use opts.configure(image, mod) for anything not in applyEffects()'s confirmed list");
        }
    });
}

/* opts.resize of encode(): { width, height, fit, background } (see encode below). */
/* formats without transparency (the same list as the save block's NO_ALPHA): what is see-through in the picture
   goes on white (or resize.background), never on black */
const NO_ALPHA_FORMATS = [
    "JPEG", "JPG", "JFIF", "JPE", "PJPEG", "JPS", "PPM", "PGM", "PBM", "PNM", "PFM", "PHM", "PGX", "EPS", "EPDF",
    "EPS2", "EPS3", "EPSF", "EPSI", "EPI", "EPT", "EPT2", "EPT3", "PS", "PS2", "PS3", "PCL", "BMP2", "BMP3", "ART",
    "CAL", "CALS", "CIN", "FITS", "FTS", "HDR", "HRZ", "IPL", "MAT", "MTV", "PCD", "PCDS", "PCT", "PICT", "PDB",
    "VICAR", "WPG", "SIX", "SIXEL", "FAX", "G3", "G4", "GROUP4", "MONO", "OTB", "WBMP", "XBM", "BRF", "ISOBRL",
    "ISOBRL6", "UBRL", "UBRL6", "CIP", "RGB", "BGR", "GRAY", "CMYK", "YCBCR", "YUV", "UYVY", "PAL", "R", "G", "B"];
function resizeImage(image, mod, r, upperFmt) {
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    const fit = String(r.fit || "inside").toLowerCase();
    if (fit === "inside") { image.resize(w, h); return; }
    const g = new mod.MagickGeometry(w, h);
    if (fit === "fill") g.ignoreAspectRatio = true;
    else if (fit === "cover") g.fillArea = true;
    else if (fit !== "contain") throw new Error("image-forge: resize.fit is inside, fill, contain or cover, not '" + r.fit + "'");
    image.resize(g);
    if (fit === "fill" || (image.width === w && image.height === h)) return;
    // contain: the margins (white in a format without transparency, unless a background is given); cover: what sticks
    // out. The picture stays in the middle.
    const bg = fit !== "contain" ? mod.MagickColors.Transparent : r.background ? new mod.MagickColor(String(r.background))
        : NO_ALPHA_FORMATS.indexOf(upperFmt) >= 0 ? mod.MagickColors.White : mod.MagickColors.Transparent;
    if (fit === "contain") image.alpha(mod.AlphaAction.Set);
    image.extent(new mod.MagickGeometry(w, h), mod.Gravity.Center, bg);
    image.resetPage();
}

/* ===== core primitive: bytes-in, bytes-out through any writable format =====
   The one entry point every consumer (chart-maker/logo-maker/image-converter)
   calls for EVERY format, including pdf/svg - callers never need to know
   those two don't go through magick-wasm's own raster writer, image-forge
   routes internally to toPDF()/toSVG() for them instead (see NATIVE_ONLY_
   FORMATS/isNativeOnly above for why).
   opts.resize: {width, height, fit, background} - the size before writing.
     fit "inside" (the default): the proportions kept, at most width x height;
     "fill": exactly width x height, the picture stretched to it;
     "contain": exactly width x height, the whole picture fitted in and
     centred, the rest `background` (a CSS color; transparent by default);
     "cover": exactly width x height, filled, what sticks out cut off evenly.
   opts.effects: [{type:'rotate'|'blur'|'sharpen'|'modulate', ...}] - see
   applyEffects() above for the confirmed set; anything else via opts.configure.
   opts.quality: 1-100 (maps to IMagickImage.quality).
   opts.configure(image, mod): escape hatch for anything else magick-wasm
   can do that this file hasn't wired up a named shortcut for - runs on the
   live IMagickImage before it's written, with the full engine namespace
   handed alongside it.
   opts.vector (format 'SVG' only): input is already-generated vector markup
   (e.g. Fabric's canvas.toSVG(), chart-maker's canvas2svg) - passed through
   as-is, not traced. Without it, format 'SVG' traces a raster via toSVG().
   opts.width/opts.height (format 'PDF' only): page size in px - forwarded
   to toPDF(); if omitted and input is a canvas, its own width/height are
   used (see below). opts.format/opts.quality (format 'PDF' only): forwarded
   to toPDF() as the image format wrapped inside the page ("PNG"|"JPEG"). */
/* encode() helpers: the largest side a format holds; formats written through another name of the same format
   (J2C and JPC are JPEG 2000 codestreams, as J2K: written as they are, the engine wraps them in a JP2 file) */
const MAX_SIDE = { ICO: 256, ICON: 256, CUR: 256, RGF: 255 };
/* page formats the engine writes: the page is the picture at 96 px per inch, as toPDF() makes it (1 px = 0.75 pt);
   left to the engine it would be 72 (1 px = 1 pt, a third larger) */
const PAGE_FORMATS = ["EPDF", "PDFA", "AI", "PS", "PS2", "PS3", "EPS", "EPS2", "EPS3", "EPSF", "EPSI", "EPI", "EPT", "EPT2", "EPT3"];
const WRITE_AS = { J2C: "J2K", JPC: "J2K" };
/* The engine writes CUR with an icon's header (type 1): a cursor's is type 2, and each picture's entry holds its hotspot
   (here the top left corner) where an icon's holds planes and bit count. */
function asCursor(b) {
    if (b.length < 6 || b[0] || b[1] || b[2] !== 1 || b[3]) return b;
    b[2] = 2;
    const n = b[4] | (b[5] << 8);
    for (let i = 0, o = 6; i < n && o + 16 <= b.length; i++, o += 16) b[o + 4] = b[o + 5] = b[o + 6] = b[o + 7] = 0;
    return b;
}
async function gzip(bytes) {
    if (typeof CompressionStream !== "function") throw new Error("image-forge: this browser cannot compress SVGZ (no CompressionStream)");
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}
async function encode(input, format, opts) {
    opts = opts || {};
    const upperFmt = String(format).toUpperCase();

    if (isNativeOnly(upperFmt)) {
        if (upperFmt === "PDF") {
            let w = opts.width, h = opts.height;
            if ((w == null || h == null) && input && typeof input === "object" && "width" in input && "height" in input) {
                if (w == null) w = input.width;
                if (h == null) h = input.height;
            }
            const pdf = await toPDF(input, w, h, opts);
            return new Uint8Array(pdf.output("arraybuffer"));
        }
        // isNativeOnly's only other member is "svg"
        const markup = opts.vector
            ? (typeof input === "string" ? input : String(input))
            : await toSVG(input, opts);
        return new TextEncoder().encode(markup);
    }

    const mod = await ensureMagick();
    const inBytes = await toBytes(input);
    return new Promise(function (resolve, reject) {
        try {
            mod.ImageMagick.read(inBytes, function (image) {
                try {
                    if (opts.resize) resizeImage(image, mod, opts.resize, upperFmt);
                    /* ICO / CUR hold at most 256x256 px per picture (RGF 255x255): ImageMagick refuses anything larger
                       (WidthOrHeightExceedsLimit) or writes a broken header, so fit it in, keeping the aspect ratio. */
                    const most = MAX_SIDE[upperFmt];
                    if (most && (image.width > most || image.height > most)) {
                        const k = most / Math.max(image.width, image.height);
                        image.resize(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)));
                    }
                    applyEffects(image, mod, opts.effects);
                    if (NO_ALPHA_FORMATS.indexOf(upperFmt) >= 0 && image.hasAlpha) {
                        // the format keeps no transparency: see-through pixels would come out black (their hidden color)
                        image.backgroundColor = opts.resize && opts.resize.background ? new mod.MagickColor(String(opts.resize.background)) : mod.MagickColors.White;
                        image.alpha(mod.AlphaAction.Remove);
                    }
                    if (opts.quality != null) image.quality = opts.quality;
                    if (PAGE_FORMATS.indexOf(upperFmt) >= 0) image.density = new mod.Density(96, 96, mod.DensityUnit.PixelsPerInch);
                    if (typeof opts.configure === "function") opts.configure(image, mod);
                    image.write(WRITE_AS[upperFmt] || upperFmt, function (data) {
                        const out = new Uint8Array(data);
                        // written to memory the engine leaves SVGZ uncompressed: it is gzip by definition
                        if (upperFmt === "SVGZ") gzip(out).then(resolve, reject); else resolve(upperFmt === "CUR" ? asCursor(out) : out);
                    });
                } catch (e) { reject(e); }
            });
        } catch (e) { reject(e); }
    });
}

/* The correct MIME type for a given encode() format - the ONE place in the
   project that knows it: exportFile() below, logo-maker and image-converter
   all take the Blob type from here instead of keeping their own strings.
   NOT always "image/" + format.toLowerCase(): on Android the saved file's
   extension is derived from the Blob's declared type, not only from the
   `download` attribute's filename. Android's own MIME table
   (frameworks/base, mime/java-res/android.mime.types) maps
   "image/ico" -> "cur" and "image/x-icon" -> "ico" - so a Blob typed
   "image/ico" and saved as "logo.ico" comes back as "logo.ico.cur".
   "image/x-icon" is the type that table ties to ".ico". */
const MIME_OF = {
    SVG: "image/svg+xml", SVGZ: "image/svg+xml", MSVG: "image/svg+xml", PDF: "application/pdf", EPDF: "application/pdf",
    PDFA: "application/pdf", AI: "application/pdf", ICO: "image/x-icon", ICON: "image/x-icon",
    JPEG: "image/jpeg", JPG: "image/jpeg", JPE: "image/jpeg", PJPEG: "image/jpeg", BMP2: "image/bmp", BMP3: "image/bmp",
    PNG8: "image/png", PNG24: "image/png", PNG32: "image/png", PNG48: "image/png", PNG64: "image/png", PNG00: "image/png",
    GIF87: "image/gif", TIF: "image/tiff", PTIF: "image/tiff", TIFF64: "image/tiff",
    PS: "application/postscript", PS2: "application/postscript", PS3: "application/postscript", EPS: "application/postscript",
    EPS2: "application/postscript", EPS3: "application/postscript", EPSF: "application/postscript", EPSI: "application/postscript",
    EPI: "application/postscript", EPT: "application/postscript", EPT2: "application/postscript", EPT3: "application/postscript",
    TXT: "text/plain", FTXT: "text/plain"
};
function mimeFor(format) {
    const upperFmt = String(format).toUpperCase();
    return MIME_OF[upperFmt] || "image/" + upperFmt.toLowerCase();
}

/* Full export pipeline: encode() + trigger a browser download under a given
   name - the "filename" half of what every module's own export dispatcher
   was each wiring up by hand (Blob, URL.createObjectURL, a throwaway <a
   download>). One call for format + resize + effects + filename together. */
async function exportFile(input, format, filename, opts) {
    const bytes = await encode(input, format, opts);
    return saveFile(new Blob([bytes], { type: mimeFor(format) }), filename || ("export." + String(format).toLowerCase()));
}

/* Decodes ANY format magick-wasm reads (tiff, psd, heic, ico, dds, …) into a
   PNG data URL the browser's native <img> can always display. */
async function decodeImage(input) {
    const pngBytes = await encode(input, "PNG");
    return bytesToDataUrl(pngBytes, "image/png");
}

/* Every named color the engine itself knows (MagickColors), sorted by name. */
let _colorNamesCache = null;
async function listColorNames() {
    if (_colorNamesCache) return _colorNamesCache.slice();
    const mod = await ensureMagick();
    const names = Object.getOwnPropertyNames(mod.MagickColors)
        .filter(function (n) { return ["length", "name", "prototype"].indexOf(n) < 0; })
        .sort();
    _colorNamesCache = names;
    return names.slice();
}

/* ===== ImageMagick's named colors, for color pickers =====
   Every named color of this engine build (MagickColors), name -> #rrggbb,
   in the engine's own order. Kept here as a table so a page can list them
   without loading the engine; real_pickr_test checks it against
   MagickColors. "None" and "Transparent" are left out: they are fully
   transparent, and an <input type="color"> holds only #rrggbb.
   The names are ImageMagick's own (what "xc:<name>" accepts); translated
   labels for the site's 29 languages live in locales/colors/<lang>.json
   next to this file ({ ui: {...picker texts}, colors: { Name: label } }). */
const NAMED_COLORS = [
    ["AliceBlue", "#f0f8ff"], ["AntiqueWhite", "#faebd7"], ["Aqua", "#00ffff"], ["Aquamarine", "#7fffd4"],
    ["Azure", "#f0ffff"], ["Beige", "#f5f5dc"], ["Bisque", "#ffe4c4"], ["Black", "#000000"],
    ["BlanchedAlmond", "#ffebcd"], ["Blue", "#0000ff"], ["BlueViolet", "#8a2be2"], ["Brown", "#a52a2a"],
    ["BurlyWood", "#deb887"], ["CadetBlue", "#5f9ea0"], ["Chartreuse", "#7fff00"], ["Chocolate", "#d2691e"],
    ["Coral", "#ff7f50"], ["CornflowerBlue", "#6495ed"], ["Cornsilk", "#fff8dc"], ["Crimson", "#dc143c"],
    ["Cyan", "#00ffff"], ["DarkBlue", "#00008b"], ["DarkCyan", "#008b8b"], ["DarkGoldenrod", "#b8860b"],
    ["DarkGray", "#a9a9a9"], ["DarkGreen", "#006400"], ["DarkKhaki", "#bdb76b"], ["DarkMagenta", "#8b008b"],
    ["DarkOliveGreen", "#556b2f"], ["DarkOrange", "#ff8c00"], ["DarkOrchid", "#9932cc"], ["DarkRed", "#8b0000"],
    ["DarkSalmon", "#e9967a"], ["DarkSeaGreen", "#8fbc8f"], ["DarkSlateBlue", "#483d8b"],
    ["DarkSlateGray", "#2f4f4f"], ["DarkTurquoise", "#00ced1"], ["DarkViolet", "#9400d3"], ["DeepPink", "#ff1493"],
    ["DeepSkyBlue", "#00bfff"], ["DimGray", "#696969"], ["DodgerBlue", "#1e90ff"], ["Firebrick", "#b22222"],
    ["FloralWhite", "#fffaf0"], ["ForestGreen", "#228b22"], ["Fuchsia", "#ff00ff"], ["Gainsboro", "#dcdcdc"],
    ["GhostWhite", "#f8f8ff"], ["Gold", "#ffd700"], ["Goldenrod", "#daa520"], ["Gray", "#808080"],
    ["Green", "#008000"], ["GreenYellow", "#adff2f"], ["Honeydew", "#f0fff0"], ["HotPink", "#ff69b4"],
    ["IndianRed", "#cd5c5c"], ["Indigo", "#4b0082"], ["Ivory", "#fffff0"], ["Khaki", "#f0e68c"],
    ["Lavender", "#e6e6fa"], ["LavenderBlush", "#fff0f5"], ["LawnGreen", "#7cfc00"], ["LemonChiffon", "#fffacd"],
    ["LightBlue", "#add8e6"], ["LightCoral", "#f08080"], ["LightCyan", "#e0ffff"],
    ["LightGoldenrodYellow", "#fafad2"], ["LightGray", "#d3d3d3"], ["LightGreen", "#90ee90"],
    ["LightPink", "#ffb6c1"], ["LightSalmon", "#ffa07a"], ["LightSeaGreen", "#20b2aa"], ["LightSkyBlue", "#87cefa"],
    ["LightSlateGray", "#778899"], ["LightSteelBlue", "#b0c4de"], ["LightYellow", "#ffffe0"], ["Lime", "#00ff00"],
    ["LimeGreen", "#32cd32"], ["Linen", "#faf0e6"], ["Magenta", "#ff00ff"], ["Maroon", "#800000"],
    ["MediumAquamarine", "#66cdaa"], ["MediumBlue", "#0000cd"], ["MediumOrchid", "#ba55d3"],
    ["MediumPurple", "#9370db"], ["MediumSeaGreen", "#3cb371"], ["MediumSlateBlue", "#7b68ee"],
    ["MediumSpringGreen", "#00fa9a"], ["MediumTurquoise", "#48d1cc"], ["MediumVioletRed", "#c71585"],
    ["MidnightBlue", "#191970"], ["MintCream", "#f5fffa"], ["MistyRose", "#ffe4e1"], ["Moccasin", "#ffe4b5"],
    ["NavajoWhite", "#ffdead"], ["Navy", "#000080"], ["OldLace", "#fdf5e6"], ["Olive", "#808000"],
    ["OliveDrab", "#6b8e23"], ["Orange", "#ffa500"], ["OrangeRed", "#ff4500"], ["Orchid", "#da70d6"],
    ["PaleGoldenrod", "#eee8aa"], ["PaleGreen", "#98fb98"], ["PaleTurquoise", "#afeeee"],
    ["PaleVioletRed", "#db7093"], ["PapayaWhip", "#ffefd5"], ["PeachPuff", "#ffdab9"], ["Peru", "#cd853f"],
    ["Pink", "#ffc0cb"], ["Plum", "#dda0dd"], ["PowderBlue", "#b0e0e6"], ["Purple", "#800080"],
    ["RebeccaPurple", "#663399"], ["Red", "#ff0000"], ["RosyBrown", "#bc8f8f"], ["RoyalBlue", "#4169e1"],
    ["SaddleBrown", "#8b4513"], ["Salmon", "#fa8072"], ["SandyBrown", "#f4a460"], ["SeaGreen", "#2e8b57"],
    ["SeaShell", "#fff5ee"], ["Sienna", "#a0522d"], ["Silver", "#c0c0c0"], ["SkyBlue", "#87ceeb"],
    ["SlateBlue", "#6a5acd"], ["SlateGray", "#708090"], ["Snow", "#fffafa"], ["SpringGreen", "#00ff7f"],
    ["SteelBlue", "#4682b4"], ["Tan", "#d2b48c"], ["Teal", "#008080"], ["Thistle", "#d8bfd8"], ["Tomato", "#ff6347"],
    ["Turquoise", "#40e0d0"], ["Violet", "#ee82ee"], ["Wheat", "#f5deb3"], ["White", "#ffffff"],
    ["WhiteSmoke", "#f5f5f5"], ["Yellow", "#ffff00"], ["YellowGreen", "#9acd32"]
];
const COLOR_LOCALES = new URL("./locales/colors/", import.meta.url);
const _colorLocales = {};
function englishColorLabel(name) {
    const s = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
}
function loadColorLocale(lang) {
    lang = lang || "en";
    if (!_colorLocales[lang]) {
        _colorLocales[lang] = fetch(new URL(lang + ".json", COLOR_LOCALES))
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; })
            .then(function (d) {
                if (d || lang === "en") return d || { ui: {}, colors: {} };
                return loadColorLocale("en");   // a language without a file falls back to English
            });
    }
    return _colorLocales[lang];
}
/* [{ name, hex, label }] — name: ImageMagick's own name; hex: "#rrggbb";
   label: the name in `lang` (English when there is no translation). */
async function listNamedColors(lang) {
    const loc = await loadColorLocale(lang);
    const labels = (loc && loc.colors) || {};
    return NAMED_COLORS.map(function (c) { return { name: c[0], hex: c[1], label: labels[c[0]] || englishColorLabel(c[0]) }; });
}
/* The color picker's own texts in `lang`: placeholder, save, toggle, dialog,
   input, palette, hue, noMatch. */
async function namedColorTexts(lang) {
    const loc = await loadColorLocale(lang);
    const en = (await loadColorLocale("en")).ui || {};
    return Object.assign({}, en, (loc && loc.ui) || {});
}
/* The named color matching `text` (ImageMagick name or a label in `lang`,
   case and spaces ignored), or null. */
async function findNamedColor(text, lang) {
    const key = String(text || "").toLowerCase().replace(/[\s_-]+/g, "");
    if (!key) return null;
    const list = await listNamedColors(lang);
    return list.find(function (c) {
        return c.name.toLowerCase() === key || c.label.toLowerCase().replace(/[\s_-]+/g, "") === key
            || englishColorLabel(c.name).toLowerCase().replace(/\s+/g, "") === key;
    }) || null;
}

/* ===================== Background =====================
   Backgrounds as data: transparent, a color, a gradient (linear, radial, conic or mesh, any number of colors),
   a pattern (dots, grid, stripes, honeycomb, waves, brick, …; Logo-Maker's patterns exactly), a picture, or LAYERS of
   these (each with its own opacity, shown or hidden, in any order; the first on top). One description, drawn the same
   way on a canvas, as SVG and as CSS, so every app gives the same background in its preview and in its files.

     const bg = ImageForge.Background.normalize({ type: "gradient", gradient: { kind: "linear", angle: 135, stops: ["#0d6efd", "#d63384"] } });
     const canvas = await ImageForge.Background.toCanvas(bg, 1200, 630);   // the background alone
     const framed = await ImageForge.Background.under(myCanvas, bg);       // the background under a picture
     await ImageForge.Background.ready(bg); ImageForge.Background.paintNow(ctx, bg, w, h);   // drawn at once
     const svg = ImageForge.Background.toSVG(bg, 1200, 630);               // the same as SVG text
     element.style.background = ImageForge.Background.toCSS(bg);           // and as CSS

   Colors: #rgb / #rrggbb / #rrggbbaa / any CSS color name. A picture is a data URL or an address the page may load. */
const Background = (function () {
    const TYPES = ["transparent", "color", "gradient", "pattern", "image", "layers"];
    /* linear and conic follow `angle` (CSS degrees); mesh puts its colors at the corners and the middle */
    const GRADIENT_KINDS = ["linear", "radial", "conic", "mesh"];
    const FITS = ["cover", "contain", "stretch", "tile"];
    /* Patterns: drawn from simple shapes on a tile of `size` px (the same tile on a canvas and in SVG). */
    const SHAPE_PATTERNS = ["dots", "grid", "stripes", "diagonal", "checker", "cross", "zigzag", "triangles", "honeycomb", "waves", "circles", "brick",
                            "diagonal-lines", "zigzag-line", "plus", "triangle-outline"];
    /* ImageMagick's own tile patterns ("im-" + the name ImageMagick knows), drawn in the pattern's two colors; `size`
       is the size of 8 pattern pixels. Their tiles come from the engine, so ready() is needed before paintNow / toSVG. */
    const MAGICK_PATTERNS = ["bricks", "verticalbricks", "checkerboard", "circles", "hexagons", "octagons", "fishscales", "smallfishscales",
                             "crosshatch", "crosshatch30", "crosshatch45", "hs_cross", "hs_diagcross", "hs_bdiagonal", "hs_fdiagonal", "hs_horizontal", "hs_vertical",
                             "horizontal", "horizontal2", "horizontal3", "horizontalsaw", "vertical", "vertical2", "vertical3", "verticalsaw",
                             "left30", "left45", "right30", "right45", "leftshingle", "rightshingle", "verticalleftshingle", "verticalrightshingle",
                             "gray25", "gray50", "gray75"].map(function (n) { return "im-" + n; });
    /* "plasma": ImageMagick's fractal plasma from the pattern color to the background color, over the whole box;
       `seed` picks one of its variants (the same seed always gives the same picture). */
    const PATTERNS = SHAPE_PATTERNS.concat(MAGICK_PATTERNS, ["plasma"]);
    function isMagickPattern(name) { return name === "plasma" || MAGICK_PATTERNS.indexOf(name) >= 0; }
    const DEFAULTS = Object.freeze({
        type: "color", color: "#ffffff", opacity: 1,
        gradient: { kind: "linear", angle: 135, stops: [{ color: "#0d6efd", at: 0 }, { color: "#d63384", at: 1 }] },
        pattern: { name: "dots", color: "#0d6efd", background: "#ffffff", size: 24, thickness: 3, seed: 1 },
        image: { src: "", fit: "cover" }
    });
    /* Ready backgrounds: a few colors, gradients and patterns to start from. */
    const PRESETS = {
        white: { type: "color", color: "#ffffff" },
        black: { type: "color", color: "#000000" },
        transparent: { type: "transparent" },
        sunset: { type: "gradient", gradient: { kind: "linear", angle: 135, stops: ["#ff7e5f", "#feb47b"] } },
        ocean: { type: "gradient", gradient: { kind: "linear", angle: 160, stops: ["#2193b0", "#6dd5ed"] } },
        violet: { type: "gradient", gradient: { kind: "linear", angle: 135, stops: ["#6a11cb", "#2575fc"] } },
        mint: { type: "gradient", gradient: { kind: "linear", angle: 120, stops: ["#00b09b", "#96c93d"] } },
        glow: { type: "gradient", gradient: { kind: "radial", stops: ["#ffffff", "#c3cfe2"] } },
        night: { type: "gradient", gradient: { kind: "linear", angle: 180, stops: ["#0f2027", "#203a43", "#2c5364"] } },
        aurora: { type: "gradient", gradient: { kind: "mesh", stops: ["#0ea5e9", "#8b5cf6", "#22d3ee"] } },
        dots: { type: "pattern", pattern: { name: "dots", color: "#adb5bd", background: "#ffffff", size: 20, thickness: 3 } },
        grid: { type: "pattern", pattern: { name: "grid", color: "#dee2e6", background: "#ffffff", size: 24, thickness: 1 } },
        stripes: { type: "pattern", pattern: { name: "stripes", color: "#f1f3f5", background: "#ffffff", size: 24, thickness: 12 } },
        checker: { type: "pattern", pattern: { name: "checker", color: "#e9ecef", background: "#ffffff", size: 24, thickness: 1 } },
        honeycomb: { type: "pattern", pattern: { name: "honeycomb", color: "#ced4da", background: "#ffffff", size: 30, thickness: 1.8 } },
        bricks: { type: "pattern", pattern: { name: "im-bricks", color: "#ced4da", background: "#ffffff", size: 24 } },
        plasma: { type: "pattern", pattern: { name: "plasma", color: "#6f42c1", background: "#20c997", seed: 7 } }
    };

    /* ===== description ===== */
    function num(v, d, lo, hi) { const n = parseFloat(v); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; }
    function str(v, d) { return typeof v === "string" && v.trim() ? v.trim() : d; }
    function stopsOf(list) {
        const raw = Array.isArray(list) && list.length ? list : DEFAULTS.gradient.stops;
        const out = raw.map(function (s, i, a) {
            if (typeof s === "string") return { color: s, at: a.length > 1 ? i / (a.length - 1) : 0 };
            return { color: str(s && s.color, "#000000"), at: num(s && s.at, a.length > 1 ? i / (a.length - 1) : 0, 0, 1) };
        });
        if (out.length === 1) out.push({ color: out[0].color, at: 1 });
        return out.sort(function (a, b) { return a.at - b.at; });
    }
    function single(bg) {
        const g = bg.gradient || {}, p = bg.pattern || {}, im = bg.image || {};
        const type = bg.type === "none" ? "transparent" : bg.type;   // "none": the name of "transparent" in files saved before
        return {
            type: TYPES.indexOf(type) >= 0 && type !== "layers" ? type : DEFAULTS.type,
            color: str(bg.color, DEFAULTS.color),
            opacity: num(bg.opacity, 1, 0, 1),
            gradient: { kind: GRADIENT_KINDS.indexOf(g.kind) >= 0 ? g.kind : "linear", angle: num(g.angle, DEFAULTS.gradient.angle, -360, 360), stops: stopsOf(g.stops) },
            pattern: { name: PATTERNS.indexOf(p.name) >= 0 ? p.name : DEFAULTS.pattern.name, color: str(p.color, DEFAULTS.pattern.color),
                       background: str(p.background, DEFAULTS.pattern.background), size: num(p.size, DEFAULTS.pattern.size, 4, 400), thickness: num(p.thickness, DEFAULTS.pattern.thickness, 0.5, 200),
                       seed: Math.round(num(p.seed, DEFAULTS.pattern.seed, 1, 999999)) },
            image: { src: typeof im.src === "string" ? im.src : "", fit: FITS.indexOf(im.fit) >= 0 ? im.fit : "cover" }
        };
    }
    /* A full, valid background from any partial description (a preset name works too). A layered background keeps a
       `layers` list (the first on top); every layer is a full background of its own with `on` (shown or not). */
    function normalize(bg) {
        if (typeof bg === "string") bg = PRESETS[bg] || { type: "color", color: bg };
        bg = bg || {};
        if (bg.type !== "layers") return single(bg);
        const out = single(Object.assign({}, bg, { type: "color" }));
        out.type = "layers";
        out.layers = (Array.isArray(bg.layers) ? bg.layers : []).filter(function (l) { return l && typeof l === "object"; }).map(function (l) {
            const one = l.type === "layers" ? single({ type: "transparent" }) : single(l);   // no layers inside layers
            one.on = l.on !== false;
            return one;
        });
        return out;
    }
    /* the layers of a background from the bottom up, only the shown ones (a single background is one layer) */
    function stack(bg) {
        if (bg.type !== "layers") return [bg];
        return bg.layers.filter(function (l) { return l.on; }).slice().reverse();
    }
    /* true when the background covers every pixel (no transparency left). */
    function isOpaque(bg) {
        bg = normalize(bg);
        if (bg.opacity < 1) return false;
        if (bg.type === "layers") return bg.layers.some(function (l) { return l.on && isOpaque(l); });
        if (bg.type === "transparent") return false;
        if (bg.type === "image") return bg.image.fit === "cover" || bg.image.fit === "stretch" || bg.image.fit === "tile";
        if (bg.type === "pattern") return rgbaOf(bg.pattern.background)[3] >= 1 && (bg.pattern.name !== "plasma" || rgbaOf(bg.pattern.color)[3] >= 1);   // a pattern on "transparent" lets through
        return true;
    }
    /* The background for a format that cannot keep transparency (JPEG): "transparent" becomes white; layers that leave pixels
       uncovered get a white layer under them. */
    function opaque(bg, fallback) {
        bg = normalize(bg);
        const base = normalize({ type: "color", color: fallback || "#ffffff" });
        if (bg.type === "transparent") return base;
        if (bg.type === "layers" && !isOpaque(bg)) { base.on = true; bg.layers.push(base); }
        return bg;
    }
    function presetNames() { return Object.keys(PRESETS); }
    function preset(name) { return normalize(PRESETS[name] || PRESETS.white); }

    /* ===== geometry shared by the canvas and the SVG ===== */
    /* The line of a linear gradient across a w×h box at `angle` degrees (CSS convention: 0 = to top, 90 = to right). */
    function gradientLine(angle, w, h) {
        const a = (angle % 360) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
        const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2, cx = w / 2, cy = h / 2;
        return { x1: cx - dx * half, y1: cy - dy * half, x2: cx + dx * half, y2: cy + dy * half };
    }
    /* where the colors of a mesh gradient sit: the corners, then the middle (fractions of the box), and how far each reaches */
    const MESH_POINTS = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]];
    function meshSpots(g, w, h) {
        const r = Math.max(w, h) * 0.75;
        return g.stops.map(function (s, i) { const p = MESH_POINTS[i % MESH_POINTS.length]; return { x: p[0] * w, y: p[1] * h, r: r, color: s.color }; });
    }
    /* a conic gradient's color stops, closed so the circle has no seam (the first color again at the end) */
    function conicStops(g) {
        const st = g.stops.slice();
        if (st[st.length - 1].at < 1) st.push({ color: st[0].color, at: 1 });
        return st;
    }
    /* the tile of a pattern: w×h px (most patterns are square; honeycomb, waves and brick are wider than tall) */
    const TILE_RATIO = { honeycomb: 17 / 30, waves: 0.5, brick: 20 / 32, "zigzag-line": 14 / 24, "triangle-outline": 26 / 28 };
    /* line patterns drawn on a tile of a known size, scaled to `size` (the patterns of Logo-Maker, exactly) */
    const LINE_TILES = {
        "diagonal-lines": [20, "M-5 5 L5 -5 M0 20 L20 0 M15 25 L25 15"],
        "zigzag-line": [24, "M0 12 L6 3 L12 12 L18 3 L24 12"],
        "plus": [24, "M12 5 V19 M5 12 H19"],
        "triangle-outline": [28, "M14 4 L25 22 L3 22 Z"]
    };
    function scalePath(d, k) { return d.replace(/-?\d+(\.\d+)?/g, function (n) { return String(+(parseFloat(n) * k).toFixed(3)); }); }
    function patternBox(p) {
        if (isMagickPattern(p.name)) {
            // an ImageMagick tile: its own pixel size (8×8 until the engine has given it) scaled so 8 pixels are `size` px
            const t = magickTiles.get(magickKey(p)), k = p.size / 8;
            return t ? { w: Math.max(1, Math.round(t.w * k)), h: Math.max(1, Math.round(t.h * k)) } : { w: p.size, h: p.size };
        }
        return { w: p.size, h: p.size * (TILE_RATIO[p.name] || 1) };
    }
    /* The shapes of one pattern tile (patternBox): [{ kind: "rect"|"circle"|"poly"|"line", ... }]; "line" is an SVG
       path drawn with the pattern's thickness. */
    function patternShapes(p) {
        if (isMagickPattern(p.name)) return [];   // a picture from the engine, not shapes
        const s = p.size, t = p.thickness, h = s / 2, b = patternBox(p), H = b.h;
        switch (p.name) {
            case "dots": return [{ kind: "circle", cx: h, cy: h, r: Math.max(0.5, t) }];
            case "grid": return [{ kind: "rect", x: 0, y: 0, w: s, h: t }, { kind: "rect", x: 0, y: 0, w: t, h: s }];
            case "stripes": return [{ kind: "rect", x: 0, y: 0, w: s, h: Math.min(s, t) }];
            case "diagonal": return [{ kind: "poly", pts: [[0, s], [s, 0], [s, Math.min(s, t)], [Math.min(s, t), s]] }, { kind: "poly", pts: [[0, Math.min(s, t)], [Math.min(s, t), 0], [0, 0]] }];
            case "checker": return [{ kind: "rect", x: 0, y: 0, w: h, h: h }, { kind: "rect", x: h, y: h, w: h, h: h }];
            case "cross": return [{ kind: "rect", x: h - t / 2, y: h - s * 0.2, w: t, h: s * 0.4 }, { kind: "rect", x: h - s * 0.2, y: h - t / 2, w: s * 0.4, h: t }];
            case "zigzag": return [{ kind: "poly", pts: [[0, h], [h, 0], [s, h], [s, h + t], [h, t], [0, h + t]] }];
            case "triangles": return [{ kind: "poly", pts: [[0, s], [h, 0], [s, s]] }];
            case "honeycomb": return [{ kind: "line", d: "M0 " + H / 2 + " L" + s * 0.25 + " 0 L" + s * 0.75 + " 0 L" + s + " " + H / 2 + " L" + s * 0.75 + " " + H + " L" + s * 0.25 + " " + H + " Z" }];
            case "waves": return [{ kind: "line", d: "M0 " + H / 2 + " Q" + s / 4 + " 0 " + h + " " + H / 2 + " T" + s + " " + H / 2 }];
            case "circles": { const r = s * 9 / 28; return [{ kind: "line", d: "M" + (h - r) + " " + h + " A" + r + " " + r + " 0 1 0 " + (h + r) + " " + h + " A" + r + " " + r + " 0 1 0 " + (h - r) + " " + h + " Z" }]; }
            case "diagonal-lines": case "zigzag-line": case "plus": case "triangle-outline": {
                const L = LINE_TILES[p.name]; return [{ kind: "line", d: scalePath(L[1], s / L[0]) }];
            }
            case "brick": return [{ kind: "line", d: "M0 0 H" + s + " M0 " + H / 2 + " H" + s + " M" + h + " 0 V" + H / 2 + " M" + s / 4 + " " + H / 2 + " V" + H + " M" + s * 0.75 + " " + H / 2 + " V" + H }];
        }
        return [];
    }

    /* ===== colors (for the conic gradient in SVG, which SVG cannot draw itself) ===== */
    let cctx = null;
    function rgbaOf(color) {
        let m = /^#([0-9a-f]{3,8})$/i.exec(color);
        if (!m && typeof document !== "undefined") {
            cctx = cctx || document.createElement("canvas").getContext("2d");
            cctx.fillStyle = "#000"; cctx.fillStyle = color; color = cctx.fillStyle;
            const r = /^rgba?\(([^)]+)\)$/.exec(color);
            if (r) { const v = r[1].split(",").map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
            m = /^#([0-9a-f]{3,8})$/i.exec(color);
        }
        if (!m) return [0, 0, 0, 1];
        let x = m[1]; if (x.length <= 4) x = x.split("").map(function (c) { return c + c; }).join("");
        return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16), x.length >= 8 ? parseInt(x.slice(6, 8), 16) / 255 : 1];
    }
    function rgbaText(c) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (+c[3].toFixed(3)) + ")"; }
    function colorAt(stops, t) {
        let i = 0; while (i < stops.length - 2 && t > stops[i + 1].at) i++;
        const a = stops[i], b = stops[i + 1], k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 0;
        const ca = rgbaOf(a.color), cb = rgbaOf(b.color);
        return [0, 1, 2, 3].map(function (j) { return ca[j] + (cb[j] - ca[j]) * k; });
    }

    /* ===== canvas ===== */
    function loadImage(src) {
        return new Promise(function (res, rej) {
            const im = new Image(); im.crossOrigin = "anonymous";
            im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("image-forge: the picture could not be loaded")); };
            im.src = src;
        });
    }
    function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
    function patternTile(p) {
        const s = Math.max(1, Math.round(p.size)), q = Object.assign({}, p, { size: s }), b = patternBox(q);
        const c = makeCanvas(b.w, b.h), x = c.getContext("2d");
        x.fillStyle = p.background; x.fillRect(0, 0, c.width, c.height);
        x.fillStyle = p.color; x.strokeStyle = p.color; x.lineWidth = p.thickness;
        patternShapes(q).forEach(function (sh) {
            if (sh.kind === "line") { x.stroke(new Path2D(sh.d)); return; }
            x.beginPath();
            if (sh.kind === "rect") x.rect(sh.x, sh.y, sh.w, sh.h);
            else if (sh.kind === "circle") x.arc(sh.cx, sh.cy, sh.r, 0, Math.PI * 2);
            else { sh.pts.forEach(function (pt, i) { if (i) x.lineTo(pt[0], pt[1]); else x.moveTo(pt[0], pt[1]); }); x.closePath(); }
            x.fill();
        });
        return c;
    }
    /* Pictures already loaded, by address, so a background can be drawn at once (paintNow) after ready(). */
    const loaded = new Map();
    /* ImageMagick patterns and plasma, made once per pattern and colors: { canvas, w, h, url } (url: a PNG data URL for SVG and CSS) */
    const magickTiles = new Map(), magickMaking = new Map();
    const PLASMA_SIZE = 512;
    function magickKey(p) { return p.name === "plasma" ? "plasma|" + p.color + "|" + p.background + "|" + p.seed : p.name + "|" + p.color + "|" + p.background; }
    /* a picture read by the engine from its built-in formats ("pattern:bricks", "plasma:red-blue"), as a canvas */
    async function magickCanvas(read, size, seed) {
        const mod = await ensureMagick();
        const settings = new mod.MagickReadSettings(size ? { width: size, height: size } : {});
        const bytes = await new Promise(function (resolve, reject) {
            try {
                if (seed && mod.Magick.setRandomSeed) mod.Magick.setRandomSeed(seed);
                mod.ImageMagick.read(read, settings, function (image) {
                    try { image.write("PNG", function (data) { resolve(new Uint8Array(data)); }); } catch (e) { reject(e); }
                });
            } catch (e) { reject(e); }
        });
        const im = await loadImage(URL.createObjectURL(new Blob([bytes], { type: "image/png" })));
        URL.revokeObjectURL(im.src);
        const c = makeCanvas(im.naturalWidth, im.naturalHeight); c.getContext("2d").drawImage(im, 0, 0);
        return c;
    }
    async function makeMagickTile(p) {
        let c;
        if (p.name === "plasma") {
            c = await magickCanvas("plasma:" + p.color + "-" + p.background, PLASMA_SIZE, p.seed);
        } else {
            // a black-and-white tile from the engine, then black -> the pattern color, white -> the background
            c = await magickCanvas("pattern:" + p.name.slice(3), 0, 0);
            const x = c.getContext("2d"), d = x.getImageData(0, 0, c.width, c.height), px = d.data;
            const fg = rgbaOf(p.color), bk = rgbaOf(p.background);
            for (let i = 0; i < px.length; i += 4) {
                const k = (px[i] + px[i + 1] + px[i + 2]) / 765;
                px[i] = fg[0] + (bk[0] - fg[0]) * k; px[i + 1] = fg[1] + (bk[1] - fg[1]) * k; px[i + 2] = fg[2] + (bk[2] - fg[2]) * k;
                px[i + 3] = 255 * (fg[3] + (bk[3] - fg[3]) * k);
            }
            x.putImageData(d, 0, 0);
        }
        return { canvas: c, w: c.width, h: c.height, url: c.toDataURL("image/png") };
    }
    function magickTile(p) {
        const key = magickKey(p);
        if (magickTiles.has(key)) return Promise.resolve(magickTiles.get(key));
        if (!magickMaking.has(key)) magickMaking.set(key, makeMagickTile(p).then(function (t) { magickTiles.set(key, t); magickMaking.delete(key); return t; }, function (e) { magickMaking.delete(key); throw e; }));
        return magickMaking.get(key);
    }
    /* Resolves when everything the background needs is loaded (its pictures, ImageMagick patterns); then paintNow() draws it in full. */
    async function ready(bg) {
        bg = normalize(bg);
        for (const l of stack(bg)) {
            if (l.type === "image" && l.image.src && !loaded.has(l.image.src)) loaded.set(l.image.src, await loadImage(l.image.src));
            if (l.type === "pattern" && isMagickPattern(l.pattern.name)) await magickTile(l.pattern);
        }
        return bg;
    }
    function paintGradient(ctx, g, x, y, w, h) {
        if (g.kind === "mesh") {
            ctx.fillStyle = g.stops[0].color; ctx.fillRect(x, y, w, h);
            meshSpots(g, w, h).forEach(function (m) {
                const c = rgbaOf(m.color), gr = ctx.createRadialGradient(x + m.x, y + m.y, 0, x + m.x, y + m.y, m.r);
                gr.addColorStop(0, rgbaText(c)); gr.addColorStop(1, rgbaText([c[0], c[1], c[2], 0]));
                ctx.fillStyle = gr; ctx.fillRect(x, y, w, h);
            });
            return;
        }
        let gr;
        if (g.kind === "radial") gr = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.hypot(w, h) / 2);
        else if (g.kind === "conic" && ctx.createConicGradient) gr = ctx.createConicGradient((g.angle - 90) * Math.PI / 180, x + w / 2, y + h / 2);
        else if (g.kind === "conic") gr = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.hypot(w, h) / 2);
        else { const L = gradientLine(g.angle, w, h); gr = ctx.createLinearGradient(x + L.x1, y + L.y1, x + L.x2, y + L.y2); }
        (g.kind === "conic" ? conicStops(g) : g.stops).forEach(function (s) { gr.addColorStop(s.at, s.color); });
        ctx.fillStyle = gr; ctx.fillRect(x, y, w, h);
    }
    function paintOne(ctx, bg, w, h, x, y) {
        if (bg.type === "transparent" || bg.opacity <= 0) return true;
        const im = bg.type === "image" && bg.image.src ? loaded.get(bg.image.src) : null;
        if (bg.type === "image" && bg.image.src && !im) return false;
        const mt = bg.type === "pattern" && isMagickPattern(bg.pattern.name) ? magickTiles.get(magickKey(bg.pattern)) : null;
        if (bg.type === "pattern" && isMagickPattern(bg.pattern.name) && !mt) { magickTile(bg.pattern).catch(function () {}); return false; }
        ctx.save();
        ctx.globalAlpha *= bg.opacity;
        ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        if (bg.type === "color") { ctx.fillStyle = bg.color; ctx.fillRect(x, y, w, h); }
        else if (bg.type === "gradient") paintGradient(ctx, bg.gradient, x, y, w, h);
        else if (mt && bg.pattern.name === "plasma") ctx.drawImage(mt.canvas, x, y, w, h);
        else if (mt) {
            // the engine's tile scaled with hard pixel edges, then repeated
            const b = patternBox(bg.pattern), c = makeCanvas(b.w, b.h), cx = c.getContext("2d");
            cx.imageSmoothingEnabled = false; cx.drawImage(mt.canvas, 0, 0, b.w, b.h);
            ctx.translate(x, y); ctx.fillStyle = ctx.createPattern(c, "repeat"); ctx.fillRect(0, 0, w, h);
        }
        else if (bg.type === "pattern") {
            const pat = ctx.createPattern(patternTile(bg.pattern), "repeat");
            ctx.translate(x, y); ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h);
        } else if (im) {
            const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, fit = bg.image.fit;
            if (fit === "tile") { ctx.translate(x, y); ctx.fillStyle = ctx.createPattern(im, "repeat"); ctx.fillRect(0, 0, w, h); }
            else if (fit === "stretch") ctx.drawImage(im, x, y, w, h);
            else {
                const k = fit === "contain" ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih), dw = iw * k, dh = ih * k;
                ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
            }
        }
        ctx.restore();
        return true;
    }
    /* Draws the background into a 2D context over the box (x, y, w, h) at once, for a caller that cannot wait (a chart
       plugin, a sync export). Returns false when a picture is not loaded yet (call ready() and draw again). */
    function paintNow(ctx, bg, w, h, x, y) {
        bg = normalize(bg); x = x || 0; y = y || 0;
        if (bg.type !== "layers") return paintOne(ctx, bg, w, h, x, y);
        if (bg.opacity <= 0) return true;
        let all = true;
        ctx.save(); ctx.globalAlpha *= bg.opacity;
        stack(bg).forEach(function (l) { if (!paintOne(ctx, l, w, h, x, y)) all = false; });
        ctx.restore();
        return all;
    }
    /* Draws the background into a 2D context over the box (x, y, w, h); a Promise because a picture has to load. */
    async function paint(ctx, bg, w, h, x, y) { paintNow(ctx, await ready(bg), w, h, x, y); }
    /* The background alone, as a canvas of w×h px. */
    async function toCanvas(bg, w, h) { const c = makeCanvas(w, h); await paint(c.getContext("2d"), bg, c.width, c.height); return c; }
    /* A picture (canvas / image / ImageBitmap / data URL) with the background under it, as a new canvas of its size. */
    async function under(picture, bg) {
        const im = typeof picture === "string" ? await loadImage(picture) : picture;
        const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, c = makeCanvas(w, h), x = c.getContext("2d");
        await paint(x, bg, c.width, c.height);
        x.drawImage(im, 0, 0, c.width, c.height);
        return c;
    }

    /* ===== SVG ===== */
    function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }
    let bgSvgSeq = 0;
    const CONIC_SLICES = 180;
    function svgOne(bg, w, h, id, x, y) {
        const op = bg.opacity < 1 ? ' opacity="' + bg.opacity + '"' : "";
        const rect = function (fill) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '"' + op + "/>"; };
        if (bg.type === "transparent" || bg.opacity <= 0) return { defs: "", shape: "" };
        if (bg.type === "color") return { defs: "", shape: rect(esc(bg.color)) };
        if (bg.type === "pattern" && isMagickPattern(bg.pattern.name)) {
            const p = bg.pattern, mt = magickTiles.get(magickKey(p));
            if (!mt) return { defs: "", shape: rect(esc(rgbaOf(p.background)[3] > 0 ? p.background : p.color)) };   // not made yet (call ready() first)
            if (p.name === "plasma") return { defs: "", shape: '<image x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" preserveAspectRatio="none" href="' + mt.url + '"' + op + "/>" };
            const b = patternBox(p);
            return { defs: '<pattern id="' + id + '" patternUnits="userSpaceOnUse" x="' + x + '" y="' + y + '" width="' + b.w + '" height="' + b.h + '"><image width="' + b.w + '" height="' + b.h + '" preserveAspectRatio="none" image-rendering="pixelated" href="' + mt.url + '"/></pattern>', shape: rect("url(#" + id + ")") };
        }
        if (bg.type === "gradient") {
            const g = bg.gradient, stops = g.stops.map(function (s) { return '<stop offset="' + s.at + '" stop-color="' + esc(s.color) + '"/>'; }).join("");
            if (g.kind === "radial") return { defs: '<radialGradient id="' + id + '" cx="0.5" cy="0.5" r="0.5" gradientUnits="objectBoundingBox">' + stops + "</radialGradient>", shape: rect("url(#" + id + ")") };
            if (g.kind === "mesh") {
                let defs = "", shapes = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + esc(g.stops[0].color) + '"/>';
                meshSpots(g, w, h).forEach(function (m, i) {
                    defs += '<radialGradient id="' + id + "m" + i + '" gradientUnits="userSpaceOnUse" cx="' + (x + m.x) + '" cy="' + (y + m.y) + '" r="' + m.r + '"><stop offset="0" stop-color="' + esc(m.color) + '"/><stop offset="1" stop-color="' + esc(m.color) + '" stop-opacity="0"/></radialGradient>';
                    shapes += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="url(#' + id + "m" + i + ')"/>';
                });
                return { defs: defs, shape: "<g" + op + ">" + shapes + "</g>" };
            }
            if (g.kind === "conic") {
                // SVG has no conic gradient: thin wedges around the middle, each in its own color (clipped to the box)
                const cs = conicStops(g), cx = x + w / 2, cy = y + h / 2, R = Math.hypot(w, h) / 2 + 1, a0 = g.angle * Math.PI / 180;
                let wedges = "";
                for (let i = 0; i < CONIC_SLICES; i++) {
                    const t0 = i / CONIC_SLICES, t1 = (i + 1.6) / CONIC_SLICES, A = a0 + t0 * 2 * Math.PI, B = a0 + Math.min(1, t1) * 2 * Math.PI;
                    const p = function (a) { return (cx + R * Math.sin(a)).toFixed(2) + " " + (cy - R * Math.cos(a)).toFixed(2); };
                    wedges += '<path d="M' + cx + " " + cy + " L" + p(A) + " L" + p(B) + ' Z" fill="' + rgbaText(colorAt(cs, (i + 0.5) / CONIC_SLICES)) + '"/>';
                }
                return { defs: '<clipPath id="' + id + 'c"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"/></clipPath>', shape: '<g clip-path="url(#' + id + 'c)"' + op + ">" + wedges + "</g>" };
            }
            const L = gradientLine(g.angle, w, h);
            return { defs: '<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + (x + L.x1) + '" y1="' + (y + L.y1) + '" x2="' + (x + L.x2) + '" y2="' + (y + L.y2) + '">' + stops + "</linearGradient>", shape: rect("url(#" + id + ")") };
        }
        if (bg.type === "pattern") {
            const p = bg.pattern, b = patternBox(p);
            const shapes = patternShapes(p).map(function (sh) {
                if (sh.kind === "line") return '<path d="' + sh.d + '" fill="none" stroke="' + esc(p.color) + '" stroke-width="' + p.thickness + '"/>';
                if (sh.kind === "rect") return '<rect x="' + sh.x + '" y="' + sh.y + '" width="' + sh.w + '" height="' + sh.h + '"/>';
                if (sh.kind === "circle") return '<circle cx="' + sh.cx + '" cy="' + sh.cy + '" r="' + sh.r + '"/>';
                return '<polygon points="' + sh.pts.map(function (pt) { return pt[0] + "," + pt[1]; }).join(" ") + '"/>';
            }).join("");
            return { defs: '<pattern id="' + id + '" patternUnits="userSpaceOnUse" x="' + x + '" y="' + y + '" width="' + b.w + '" height="' + b.h + '"><rect width="' + b.w + '" height="' + b.h + '" fill="' + esc(p.background) + '"/><g fill="' + esc(p.color) + '">' + shapes + "</g></pattern>", shape: rect("url(#" + id + ")") };
        }
        if (bg.type === "image" && bg.image.src) {
            const fit = bg.image.fit, par = fit === "stretch" ? "none" : fit === "contain" ? "xMidYMid meet" : "xMidYMid slice";
            if (fit === "tile") return { defs: "", shape: rect(esc(bg.color)) };   // a tiled picture needs its size: drawn as the color in SVG
            return { defs: "", shape: '<image x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" preserveAspectRatio="' + par + '" href="' + esc(bg.image.src) + '"' + op + "/>" };
        }
        return { defs: "", shape: "" };
    }
    /* What an app puts into its own SVG: { defs, shape } — defs go inside <defs>, shape is the element that paints the
       background over the box (x, y, w, h). id: a prefix for the ids (unique per call when omitted). */
    function svgParts(bg, w, h, opts) {
        bg = normalize(bg); opts = opts || {};
        const id = opts.id || ("bf" + (++bgSvgSeq)), x = opts.x || 0, y = opts.y || 0;
        if (bg.type !== "layers") return svgOne(bg, w, h, id, x, y);
        if (bg.opacity <= 0) return { defs: "", shape: "" };
        let defs = "", shape = "";
        stack(bg).forEach(function (l, i) { const p = svgOne(l, w, h, id + "l" + i, x, y); defs += p.defs; shape += p.shape; });
        if (shape && bg.opacity < 1) shape = '<g opacity="' + bg.opacity + '">' + shape + "</g>";
        return { defs: defs, shape: shape };
    }
    /* The background alone as a complete SVG document of w×h. */
    function toSVG(bg, w, h) {
        const p = svgParts(bg, w, h, { id: "bg" });
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' + (p.defs ? "<defs>" + p.defs + "</defs>" : "") + p.shape + "</svg>";
    }
    /* An SVG document (text) with the background put under its content (at the root's own width/height or viewBox). */
    function underSVG(svgText, bg) {
        const m = /<svg\b[^>]*>/i.exec(svgText); if (!m) return svgText;
        const head = m[0], num2 = function (a) { const r = new RegExp("\\s" + a + '="([\\d.]+)', "i").exec(head); return r ? parseFloat(r[1]) : null; };
        const vb = /viewBox="\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(head);
        const x = vb ? parseFloat(vb[1]) : 0, y = vb ? parseFloat(vb[2]) : 0, w = vb ? parseFloat(vb[3]) : num2("width") || 100, h = vb ? parseFloat(vb[4]) : num2("height") || 100;
        const p = svgParts(bg, w, h, { x: x, y: y });
        if (!p.shape) return svgText;
        return svgText.slice(0, m.index + head.length) + (p.defs ? "<defs>" + p.defs + "</defs>" : "") + p.shape + svgText.slice(m.index + head.length);
    }

    /* ===== CSS ===== */
    function cssGradient(g) {
        const list = function (st) { return st.map(function (s) { return s.color + " " + Math.round(s.at * 100) + "%"; }).join(", "); };
        if (g.kind === "radial") return "radial-gradient(circle, " + list(g.stops) + ")";
        if (g.kind === "conic") return "conic-gradient(from " + g.angle + "deg, " + list(conicStops(g)) + ")";
        if (g.kind === "mesh") {
            return g.stops.map(function (s, i) {
                const p = MESH_POINTS[i % MESH_POINTS.length], c = rgbaOf(s.color);
                return "radial-gradient(circle farthest-side at " + p[0] * 100 + "% " + p[1] * 100 + "%, " + rgbaText(c) + ", " + rgbaText([c[0], c[1], c[2], 0]) + ")";
            }).reverse().concat([g.stops[0].color]).join(", ");
        }
        return "linear-gradient(" + g.angle + "deg, " + list(g.stops) + ")";
    }
    /* The background as a CSS `background` value (a pattern or layers as an SVG data URL, so it is the same drawing).
       Opacity is not part of CSS `background`: use cssOpacity() on a layer of its own. */
    function toCSS(bg) {
        bg = normalize(bg);
        if (bg.type === "layers") {
            const svg = toSVG(Object.assign({}, bg, { opacity: 1 }), 240, 160);
            return stack(bg).length ? 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") center / 100% 100% no-repeat' : "transparent";
        }
        if (bg.type === "transparent") return "transparent";
        if (bg.type === "color") return bg.color;
        if (bg.type === "pattern" && isMagickPattern(bg.pattern.name)) {
            const p = bg.pattern, mt = magickTiles.get(magickKey(p)), b = patternBox(p);
            if (!mt) return rgbaOf(p.background)[3] > 0 ? p.background : p.color;   // not made yet (call ready() first)
            return p.name === "plasma" ? 'url("' + mt.url + '") center / 100% 100% no-repeat' : 'url("' + mt.url + '") 0 0 / ' + b.w + "px " + b.h + "px repeat";
        }
        if (bg.type === "gradient") return cssGradient(bg.gradient);
        if (bg.type === "pattern") {
            const b = patternBox(bg.pattern), svg = toSVG(Object.assign({}, bg, { opacity: 1 }), b.w, b.h);
            return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") repeat';
        }
        if (bg.type === "image" && bg.image.src) {
            const f = bg.image.fit;
            return 'url("' + bg.image.src.replace(/"/g, "%22") + '") center / ' + (f === "stretch" ? "100% 100%" : f === "tile" ? "auto" : f) + (f === "tile" ? " repeat" : " no-repeat");
        }
        return "transparent";
    }
    function cssOpacity(bg) { return normalize(bg).opacity; }

    return {
        TYPES, GRADIENT_KINDS, FITS, PATTERNS, SHAPE_PATTERNS, MAGICK_PATTERNS, DEFAULTS, PRESETS,
        normalize, isOpaque, opaque, presetNames, preset, gradientLine, patternBox, patternShapes, isMagickPattern,
        ready, paintNow, paint, toCanvas, under, svgParts, toSVG, underSVG, toCSS, cssOpacity
    };
})();

/* ===================== Opening and saving files ===================== */
/* The accept list of the file inputs: every image format ImageMagick reads (the browser itself draws only a few). */
const IMAGE_ACCEPT = "image/*,.heic,.heif,.avif,.jxl,.tif,.tiff,.psd,.xcf,.ico,.cur,.bmp,.dds,.exr,.hdr,.tga,.pcx,.ppm,.pgm,.pbm,.pnm,.jp2,.j2k,.dng,.cr2,.cr3,.nef,.arw,.orf,.rw2,.raf,.svg";
function readAsDataUrl(file) {
    return new Promise(function (res, rej) { const r = new FileReader(); r.onload = function () { res(String(r.result)); }; r.onerror = function () { rej(r.error || new Error("the file could not be read")); }; r.readAsDataURL(file); });
}
/* true for an SVG file (it is kept as it is: the browser draws it exactly, and it stays vector) */
function isSvg(file) { return /svg/i.test((file && file.type) || "") || /\.svgz?$/i.test((file && file.name) || ""); }
/* Opens a picture the person chose, in ANY format ImageMagick reads (HEIC, AVIF, JPEG XL, TIFF, PSD, ICO, DDS, EXR,
   TGA, camera RAW…) -> a PNG data URL; an SVG stays as it is (its own data URL). */
async function openImageFile(file) {
    if (!file) throw new Error("no file");
    if (isSvg(file)) return readAsDataUrl(file);
    return decodeImage(file);
}
/* A file name never ends in two formats: "photo.png.webp" (a name typed with its old extension, or a file's own name
   with the new format added) is saved as "photo.webp". */
const MEDIA_EXT = "png|apng|jpe?g|jfif|jpe|webp|avif|gif|bmp|tiff?|ico|cur|svgz?|jxl|heic|heif|pdf|eps|psd|ppm|pgm|pbm|pnm|tga|dds|exr|hdr|qoi"
    + "|mp4|m4v|webm|mov|mkv|avi|ogv|mp3|wav|ogg|oga|opus|m4a|aac|flac";
const DOUBLE_EXT = new RegExp("\\.(?:" + MEDIA_EXT + ")(\\.(?:" + MEDIA_EXT + "))$", "i");
function oneExtension(name) { return String(name).replace(DOUBLE_EXT, "$1"); }
/* Saves a file in the browser (a download) under the name: the one place of the site that does it. data: a Blob,
   bytes / text with their type, or a ready data: / blob: URL (saved as it is). Returns the Blob (null for a URL). */
function saveFile(data, filename, type) {
    const isUrl = typeof data === "string" && /^(data|blob):/i.test(data);
    const blob = isUrl ? null : data instanceof Blob ? data : new Blob([data], { type: type || "application/octet-stream" });
    const url = isUrl ? data : URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = oneExtension(filename || "download"); a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
    if (!isUrl) setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    return blob;
}

const ImageForge = {
    setUrls: setUrls,
    ensureMagick: ensureMagick,
    toPDF: toPDF,
    toSVG: toSVG,
    engine: engine,
    encode: encode,
    exportFile: exportFile,
    mimeFor: mimeFor,
    decodeImage: decodeImage,
    listExportFormats: listExportFormats,
    isNativeOnly: isNativeOnly,
    NATIVE_ONLY_FORMATS: NATIVE_ONLY_FORMATS,
    listColorNames: listColorNames,
    NAMED_COLORS: NAMED_COLORS,
    listNamedColors: listNamedColors,
    namedColorTexts: namedColorTexts,
    findNamedColor: findNamedColor,
    /* the text + font block's data, from font-forge.js (see font-forge's textFontData) */
    textFontData: textFontData,
    /* backgrounds (see Background above), opening any picture, saving a file */
    Background: Background,
    openImageFile: openImageFile,
    isSvg: isSvg,
    IMAGE_ACCEPT: IMAGE_ACCEPT,
    saveFile: saveFile
};

export default ImageForge;
export {
    setUrls, ensureMagick, toPDF, toSVG, engine, encode, exportFile, mimeFor, decodeImage, listExportFormats,
    isNativeOnly, NATIVE_ONLY_FORMATS, listColorNames,
    NAMED_COLORS, listNamedColors, namedColorTexts, findNamedColor, textFontData,
    Background, openImageFile, isSvg, IMAGE_ACCEPT, saveFile,
    APP
};
