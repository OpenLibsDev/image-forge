/*!
 * image-forge_ui — the UI of image-forge: the image-forge page and the two blocks every app of the site shares.
 * Re-exports image-forge in full — a consumer only needs to import this one module to get both the data layer and
 * the UI.
 *
 * Every element here carries Bootstrap classes only — no inline styles, no browser/OS-specific styling. Color scheme
 * follows the page's own data-bs-theme (light/dark/auto) automatically through Bootstrap's own CSS variables.
 *
 * What lives here:
 *   init({ lang })                    the image-forge PAGE: binds the markup of image-forge.html to image-forge.js —
 *                                     open any image (decodeImage) or make a background picture (ImageForge.Background),
 *                                     the shared "Processing and saving" block -> Promise<App-Kit app>; texts, intro,
 *                                     help, journal, undo/redo, project, autosave and shortcuts come from App-Kit
 *   mountBackground(container, opts)  the shared "Background" block (markup: image-forge-blocks.html)
 *   mountSaveBlock(container, opts)   the shared "Processing and saving" block (markup: image-forge-blocks.html)
 *
 * License: MIT.
 */
import { createApp } from "@openlibsdev/app-kit";
import { loadBlocks, nearBlocks, render, refill, state as setState } from "@openlibsdev/app-kit/shared/tpl.js";
import ImageForge, { APP } from "./image-forge.js";
import { autoEnhance } from "@openlibsdev/app-kit/shared/color-picker.js";

/* ===================== The image-forge page: init() ===================== */
const $ = (id) => document.getElementById(id);
const DEFAULTS = {
    mode: "file",
    bgSrc: { type: "color", color: "#0d6efd" }, bgW: 1200, bgH: 630,   // the "Background" source mode
    resizeOn: false, resizeW: 800, resizeH: 600, resizeLock: true, resizeFit: "contain", rotate: 0,
    blurOn: false, blurR: 0, blurS: 3, sharpOn: false, sharpR: 0, sharpS: 1,
    modOn: false, modB: 100, modS: 100, modH: 100,
    format: "png", quality: 90, svgColors: 24, svgScale: 1, pdfImg: "PNG", name: "image",
    bg: { type: "transparent" }
};
/* the ready sizes of the "Background" source mode */
const BG_SIZES = { hd: [1920, 1080], square: [1080, 1080], social: [1200, 630], story: [1080, 1920], a4: [2480, 3508] };
let bgSrcBlock = null, bgTimer = null, bgToken = 0;
/* the "Processing and saving" block's own keys (mountSaveBlock keeps them; they stay in this page's state for
   undo / redo, autosave and project files) */
const SAVE_KEYS = ["resizeOn", "resizeW", "resizeH", "resizeLock", "resizeFit", "rotate", "blurOn", "blurR", "blurS", "sharpOn", "sharpR", "sharpS",
                   "modOn", "modB", "modS", "modH", "format", "quality", "svgColors", "svgScale", "pdfImg", "name", "bg"];
let saveBlock = null;
/* keys that change the processed result (preview is redone) */

let state = Object.assign({}, DEFAULTS);
let source = null;            // { name, dataUrl } — always a PNG data URL the browser can show
let srcSize = null;           // its own size { width, height }: the default of "Resize", the proportions it keeps
let processed = null;         // { bytes: Uint8Array (PNG), url, w, h }
let lastOut = null;           // { format, size } of the last download
let app = null;               // App-Kit: texts, intro, help, journal, undo/redo, project, autosave, shortcuts
let previewToken = 0, previewTimer = null, busyCount = 0;

function injectOwnCss() {
    if (document.querySelector('link[href$="image-forge.css"]')) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("./image-forge.css", import.meta.url).href;
    document.head.appendChild(link);
}
function t(key, params) { return app ? app.t(key, params) : key; }
function errText(e) { return (e && e.message) || String(e); }
function fmtBytes(b) {
    if (b == null) return "—";
    if (b < 1024) return b + " B";
    if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
    return (b / 1048576).toFixed(2) + " MB";
}
function busy(on) { busyCount = Math.max(0, busyCount + (on ? 1 : -1)); $("ifBusy").classList.toggle("d-none", busyCount === 0); }

/* ----- journal ----- */
/* the journal window is shared by every module: src/app-kit/app-kit.js (createJournal) (filter, copy, clear, 29 languages) */
function log(type, msg) { if (app) app.log(type, msg); }
function showError(msg) { const el = $("loadError"); el.textContent = msg; el.classList.remove("d-none"); log("error", msg); }
function hideError() { $("loadError").classList.add("d-none"); }

/* ----- state <-> controls ----- */
function normalize(o) {
    const out = Object.assign({}, DEFAULTS);
    o = o || {};
    Object.keys(DEFAULTS).forEach(function (k) {
        if (!(k in o)) return;
        const d = DEFAULTS[k], v = o[k];
        if (typeof d === "boolean") out[k] = !!v;
        else if (typeof d === "number") { const n = parseFloat(v); out[k] = isFinite(n) ? n : d; }
        else if (typeof d === "object") out[k] = v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : d;   // the background (ImageForge.Background)
        else out[k] = v == null ? d : String(v);
    });
    if (["file", "bg"].indexOf(out.mode) < 0) out.mode = "file";
    return out;
}
function readControls() {
    ["bgW", "bgH"].forEach(function (k) { const n = parseFloat($(k === "bgW" ? "ifBgW" : "ifBgH").value); if (isFinite(n)) state[k] = n; });
    const m = document.querySelector('input[name="ifSrcMode"]:checked');
    state.mode = m ? m.value : "file";
    if (saveBlock) Object.assign(state, saveBlock.getState());
}
function saveState() { const o = {}; SAVE_KEYS.forEach(function (k) { o[k] = state[k]; }); return o; }
function syncControls() {
    if (saveBlock) { saveBlock.setState(saveState()); Object.assign(state, saveBlock.getState()); }
    $({ file: "ifModeFile", bg: "ifModeBg" }[state.mode] || "ifModeFile").checked = true;
    $("ifBgW").value = state.bgW; $("ifBgH").value = state.bgH;
    if (bgSrcBlock) bgSrcBlock.set(state.bgSrc);
    syncBgSize();
    syncVisibility();
}
function syncVisibility() {
    $("ifPaneFile").classList.toggle("d-none", state.mode !== "file");
    $("ifPaneBg").classList.toggle("d-none", state.mode !== "bg");
}

/* ----- source ----- */
function setSource(src, push) {
    source = src; srcSize = null;
    // its size is known as soon as the picture loads, not only once the preview is made (that is redone on every change)
    if (src) imgSize(src.dataUrl).then(function (wh) {
        if (source !== src || !wh[0]) return;
        srcSize = { width: wh[0], height: wh[1] };
        $("ifSrcInfo").textContent = (src.name || "") + " · " + wh[0] + "×" + wh[1];
        if (saveBlock) saveBlock.refresh();
    });
    const img = $("ifSrcImg");
    if (source) { img.src = source.dataUrl; img.classList.remove("d-none"); $("ifSrcEmpty").classList.add("d-none"); }
    else { img.removeAttribute("src"); img.classList.add("d-none"); $("ifSrcEmpty").classList.remove("d-none"); $("ifSrcInfo").textContent = ""; }
    if (source && source.name) {
        const base = source.name.replace(/\.[^.]+$/, "");
        if (base) { state.name = base; if (saveBlock) saveBlock.setState({ name: base }); }
    }
    lastOut = null;
    if (push) pushHistory();
    schedulePreview(0);
}
async function openFile(file) {
    busy(true); hideError();
    try {
        const dataUrl = await ImageForge.decodeImage(file);
        setSource({ name: file.name, dataUrl: dataUrl }, true);
        log("action", t("logOpened", { name: file.name, size: fmtBytes(file.size) }));
    } catch (e) { showError(t("errOpen", { name: file.name }) + " — " + errText(e)); }
    finally { busy(false); }
}
/* ----- the "Background" source mode: a background picture of the chosen size (ImageForge.Background) ----- */
async function mountBgSource() {
    bgSrcBlock = await mountBackground($("ifBgSrcBlock"), {
        value: state.bgSrc, layers: true, allowTransparent: false,
        types: ["color", "gradient", "pattern", "image"],
        pictureSize: function () { return { width: state.bgW, height: state.bgH }; },
        onInput: function (v) { state.bgSrc = v; scheduleBg(120, false); },
        onChange: function (v) { state.bgSrc = v; scheduleBg(0, true); }
    });
}
function syncBgSize() {
    const k = Object.keys(BG_SIZES).find(function (n) { return BG_SIZES[n][0] === state.bgW && BG_SIZES[n][1] === state.bgH; });
    $("ifBgSize").value = k || "";
}
function bgSizeTexts() {
    document.querySelectorAll("#ifBgSize [data-size-label]").forEach(function (el) {
        const s = BG_SIZES[el.value]; el.textContent = t(el.dataset.sizeLabel) + " · " + s[0] + " × " + s[1];
    });
}
function scheduleBg(delay, push) {
    clearTimeout(bgTimer);
    bgTimer = setTimeout(function () { makeBackground(push); }, delay);
}
async function makeBackground(push) {
    if (state.mode !== "bg") return;
    const my = ++bgToken;
    const w = Math.max(16, Math.min(8000, Math.round(state.bgW) || 1200)), h = Math.max(16, Math.min(8000, Math.round(state.bgH) || 630));
    try {
        const c = await BackForge.toCanvas(state.bgSrc, w, h);
        if (my !== bgToken) return;
        setSource({ name: "background.png", dataUrl: c.toDataURL("image/png") }, push);
        if (push) log("action", t("logBgMade", { what: w + "×" + h }));
    } catch (e) { showError(errText(e)); }
}

/* ----- processing: resize + effects -> PNG preview (the base of every output) ----- */
function schedulePreview(delay) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(runPreview, delay == null ? 250 : delay);
}
async function runPreview() {
    const my = ++previewToken;
    if (!source) { setProcessed(null); return; }
    busy(true);
    try {
        const opts = saveBlock ? saveBlock.processOptions() : {};
        let bytes = await ImageForge.encode(source.dataUrl, "PNG", opts);
        const bg = BackForge.normalize(state.bg);   // the chosen background under the preview too
        if (bg.type !== "transparent" && bg.opacity > 0) {
            const c = await BackForge.under(URL.createObjectURL(new Blob([bytes], { type: "image/png" })), bg);
            bytes = new Uint8Array(await (await new Promise(function (r) { c.toBlob(r, "image/png"); })).arrayBuffer());
        }
        if (my !== previewToken) return;
        await setProcessed(bytes);
    } catch (e) {
        if (my === previewToken) showError(t("errProcess") + " — " + errText(e));
    } finally { busy(false); }
}
function imgSize(url) {
    return new Promise(function (res) { const i = new Image(); i.onload = function () { res([i.naturalWidth, i.naturalHeight]); }; i.onerror = function () { res([0, 0]); }; i.src = url; });
}
async function setProcessed(bytes) {
    if (processed && processed.url) URL.revokeObjectURL(processed.url);
    processed = null;
    const img = $("ifOutImg");
    if (!bytes) { img.removeAttribute("src"); img.classList.add("d-none"); $("ifOutEmpty").classList.remove("d-none"); $("ifOutInfo").textContent = ""; syncVisibility(); return; }
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    const wh = await imgSize(url);
    processed = { bytes: bytes, url: url, w: wh[0], h: wh[1] };
    img.src = url; img.classList.remove("d-none"); $("ifOutEmpty").classList.add("d-none");
    if (source && srcSize && saveBlock) saveBlock.refresh();
    renderOutInfo();
    syncVisibility();
}
function renderOutInfo() {
    if (!processed) { $("ifOutInfo").textContent = ""; return; }
    let s = processed.w + "×" + processed.h + " · " + t("pngPreview");
    if (lastOut) s += " · " + t("lastSaved", { format: lastOut.format.toUpperCase(), size: fmtBytes(lastOut.size) });
    $("ifOutInfo").textContent = s;
}

/* ----- output: the shared "Processing and saving" block (mountSaveBlock below) writes every format ----- */
async function download() {
    if (!source) { log("hint", t("logNoSource")); return; }
    if (saveBlock) await saveBlock.save();
}
async function mountSave() {
    saveBlock = await mountSaveBlock($("ifSaveBlock"), {
        render: function () { if (!source) throw new Error(t("logNoSource")); return source.dataUrl; },
        naturalSize: function () { return srcSize; },
        name: function () { return state.name || "image"; },
        onInput: function (k) { if (k === "bg" || saveBlock.PROC_KEYS.indexOf(k) >= 0) { readControls(); schedulePreview(); } },
        onChange: function () { readControls(); schedulePreview(); pushHistory(); },
        onSaved: function (r) { lastOut = { format: r.format, size: r.size }; renderOutInfo(); },
        log: function (level, msg) { log(level, msg); }
    });
}

/* ----- state = the settings + the source picture (App-Kit keeps the undo history, the project file, the autosave) ----- */
function snapshot() { readControls(); return { state: Object.assign({}, state), source: source }; }
function pushHistory() { if (app) app.commit(); }
function applySnapshot(snap) {
    state = normalize(snap.state);
    syncControls();
    if (snap.source !== source) setSource(snap.source || null, false); else schedulePreview(0);
}
/* the autosave and the project files keep { state, source } side by side (the form this page always used) */
function getWork() { readControls(); return { state: Object.assign({}, state), source: source }; }
function restoreWork(saved) {
    if (!saved || !saved.state) return;
    applySnapshot({ state: saved.state, source: saved.source && saved.source.dataUrl ? saved.source : null });
}
function parseProject(d) { return d && d.app === "image-forge" && d.state && !d.state.state ? { state: d.state, source: d.source && d.source.dataUrl ? d.source : null } : null; }

/* ----- what the engine writes ----- */
async function fillEngineLists() {
    const all = await ImageForge.listExportFormats();
    $("ifEngine").textContent = t("engineInfo", { n: all.length });
}

/* ----- texts the page sets itself ----- */
function ownTexts() { syncVisibility(); renderOutInfo(); bgSizeTexts(); }

/* ----- wiring ----- */
function wire() {
    document.querySelectorAll('input[name="ifSrcMode"]').forEach(function (r) {
        // choosing "Background" makes the picture at once (that is the history step)
        r.addEventListener("change", function () { readControls(); syncVisibility(); if (state.mode === "bg") scheduleBg(0, true); else pushHistory(); });
    });
    $("ifFile").addEventListener("change", function () { const f = $("ifFile").files[0]; $("ifFile").value = ""; if (f) openFile(f); });
    // the "Background" source mode: a size change makes the picture again (choosing the mode does it too, above)
    ["ifBgW", "ifBgH"].forEach(function (id) {
        $(id).addEventListener("change", function () { readControls(); syncBgSize(); scheduleBg(0, true); });
    });
    $("ifBgSize").addEventListener("change", function () {
        const s = BG_SIZES[this.value]; if (!s) return;
        state.bgW = s[0]; state.bgH = s[1]; $("ifBgW").value = s[0]; $("ifBgH").value = s[1];
        scheduleBg(0, true);
    });
    $("exportResultBtn").addEventListener("click", download);
    // this app's own shortcut (the common ones come from App-Kit): Ctrl+O opens a picture
    document.addEventListener("keydown", function (e) {
        const tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
        if (document.querySelector(".modal.show")) return;
        if ((e.ctrlKey || e.metaKey) && e.code === "KeyO") { e.preventDefault(); $("ifFile").click(); }
    });
}

let started = null;
function init(options) {
    if (started) return started;
    const o = options || {};
    started = (async function () {
        injectOwnCss();
        state = Object.assign({}, DEFAULTS);
        app = await createApp({
            slug: "image-forge", name: APP.name, version: APP.version, base: new URL("./", import.meta.url), lang: o.lang || "en",
            template: o.template || new URL("./image-forge_tpl.html", import.meta.url), mount: o.mount,
            state: { get: snapshot, set: applySnapshot },
            project: { name: "image-forge-project.json", parse: parseProject,
                       build: function () { const w = getWork(); return { app: "image-forge", version: APP.version, state: w.state, source: w.source }; } },
            work: { get: getWork, restore: restoreWork },
            ownKeys: ["KeyO"],
            onText: ownTexts
        });
        await mountBgSource();
        await mountSave();
        // every color input: Pickr + ImageMagick's named colors (this module's own data)
        autoEnhance({ colors: ImageForge.listNamedColors, texts: ImageForge.namedColorTexts });
        wire();
        ownTexts();
        busy(true);
        try { await fillEngineLists(); }
        catch (e) { showError(t("errEngine") + " — " + errText(e)); }
        finally { busy(false); }
        syncControls();
        app.reset();
        return app;
    })();
    return started;
}

/* ============================================================================================================
 * The shared blocks of the site — every app that saves pictures or has a background mounts THE SAME block, so a
 * change here (a format, an effect, a text) appears in every app. Markup: image-forge-blocks.html (the blocks
 * "image-forge-save" and "image-forge-background"; a page or an app template may bring its own block of the same
 * name, e.g. a format list of its own: <option>{popular}</option><option>{png}</option>); texts: image-forge's locales; the swatches of the
 * ready backgrounds: .bf-swatch in src/shared/layout.css (painted through a CSS variable, no style attribute).
 *
 * mountBackground(container, opts) — the "Background" block; the background is an ImageForge.Background description:
 *   const bgBlock = await mountBackground(el, {
 *       value: { type: "color", color: "#ffffff" },   // the starting background
 *       allowTransparent: true,                      // false: no "Transparent" (a format without transparency, e.g. JPEG)
 *       types: ["transparent", "color", "gradient", "pattern", "image"],   // which kinds this app offers
 *       layers: false,                               // true: a list of layers (on/off, order, add, remove); get() gives
 *                                                    // { type: "layers", layers: [...] } (the first on top)
 *       onInput: (bg) => {}, onChange: (bg) => {}    // live while a control moves / a final change
 *   });
 *   bgBlock.get();  bgBlock.set(bg);  bgBlock.setAllowTransparent(false);
 *   Patterns: the block's own shapes, ImageMagick's tile patterns and plasma (ImageForge.Background.PATTERNS).
 *   Pictures are opened through ImageMagick (ImageForge.openImageFile), so any image format works.
 *
 * mountSaveBlock(container, opts) — the "Processing and saving" block:
 *   const save = await mountSaveBlock(el, {
 *       render: async (size) => canvas,          // the picture as a raster; size = {width, height, fit} wanted, or null:
 *                                                // drawn at that size, or at the scale fit suits ("contain" / "inside":
 *                                                // the one that fits, otherwise the one that covers); the block then
 *                                                // makes it exactly that size
 *       naturalSize: () => ({ width, height }),  // the picture's own size: the default of "Resize", and the
 *                                                // proportions "Keep proportions" keeps
 *       vector: { svg: async () => "<svg…>",      // optional: the app's own vector SVG ("svg (vector)"; the block sizes it)
 *                 pdf: async (size) => blobOrBytes, // optional: the app's own PDF (size: as render's, or null)
 *                 pdfSized: true,                 // optional: pdf(size) makes it at that size (without it, a size asked
 *                                                 // for gives the picture's PDF)
 *                 when: { svg: () => true } },    // optional: the app's own one only while this says so (e.g. not
 *                                                 // while the picture holds a photo); else the raster is traced
 *       name: () => "chart",                     // default file name (without extension)
 *       background: { get: () => bg,             // optional: the app's own background, the one its picture is drawn on:
 *                     set: (bg, final) => {},    // the block's "Background" then shows and changes it (one background,
 *                     types: [...], layers,      // the same in the settings and here), instead of a second one put under;
 *                     presets: false },          // a format without transparency (JPEG) gets the color shown put under
 *       surface: () => "#212529",                // optional: the color the picture is seen on where it is transparent,
 *                                                // when its own colors follow it (the page's light / dark theme): a format
 *                                                // without transparency, and a PDF (seen on paper), gets it under the
 *                                                // picture instead of white, so the file is the picture as it is seen
 *       hide: ["ico"],                           // optional: formats this app does not offer
 *       onChange: (state) => {}, onInput: (key, state) => {}, onSaved: ({ format, filename, size }) => {},
 *       log: (level, text) => {},
 *       download: (state) => {}                  // optional: takes over Download (e.g. a batch -> one ZIP);
 *                                                // returning false leaves this download to the block
 *   });
 *   save.save();  save.getState();  save.setState(s);  save.refresh();  save.effects();  save.processOptions();
 *   save.encode(input, { quality }) -> { blob, format, ext }: the same file without saving it.
 *   Formats: "Popular" (avif, bmp, gif, ico, jpeg, jxl, pdf, png, svg (vector), svg (raster), tiff, webp), then every
 *   format this ImageMagick build writes; svg (vector) = the app's own vector or the raster traced (ImageTracer);
 *   pdf = the app's own PDF or one page holding the image (jsPDF). Processing is ImageMagick's, on the raster.
 *   The Background block sits inside it and is put under the processed picture; a format without transparency
 *   offers no "Transparent". Files are saved by ImageForge.saveFile — the one place the site saves files.
 * ============================================================================================================ */
const BackForge = ImageForge.Background;
/* The swatches of the ready backgrounds that ImageMagick draws, as the engine itself drew them (a plasma: a 64-pixel copy):
   with them, a page that offers the backgrounds neither loads the engine (13.6 MB) nor reads pictures back from a canvas
   (what browsers count as fingerprinting) when it opens. Made by _inc/tools/magick_swatches.cjs; again after a change of
   such a preset (image-forge.js, PRESETS). */
const MAGICK_SWATCHES = {
    bricks: "url(\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAATklEQVR4AexSqREAIAzLdRcUiv13AAMGhgEikCCIbe9iml6fNDaFyLVPgxjeANA1KG3gF3ygpRhwAwtu3MnrJ3CKAt9gG+nlAYr74sktAAAA///4Ew4AAAAABklEQVQDALZFkdFhpGwaAAAAAElFTkSuQmCC\") 0 0 / 48px 48px repeat",
    plasma: "url(\"data:image/webp;base64,UklGRsgFAABXRUJQVlA4WAoAAAAgAAAAPwAAPwAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDgg2gMAAPAVAJ0BKkAAQAA+RRiKQ6KhoRr8XmQoBES2AE6ZQjwn0v8h/YEqX9V1y4jUI/887zLzZebR6Xv71vuu9N2aLu8xLszLh9pqfaHoBBwIf6xrNXD0J71f2PDyhyb3EtfYGZykhUyrEvqj6LqtRHD7cc3KqVCyMzTAgqJnvg3vrs5ynj1r7Y2BMKeJEDL56Bh0s+LRgKfymIxZhN0EjMbeT+8i4antk6+RecdPewj3kZgpEzxck05+gAAA/uw4FL1tORnMMIP/UEx17eW8k4QFfeGxFBGabdMv3/55htm68dfJXqfqyJFSFnUcIV5UFWs41GAEBnFduCrPxVo4nnfGBYRwQ31kbF6Q3hYUp/92V7DO20VAwnurmtJKPMIdlhz5ik1eh25eM3lSLNGJZ7FDq398OMhxrc4+/7JZ6spcxxRyAqWiysUxRGqaxCxwbxJCqUSzWuSErpw4icWZL0hSZ+mCQDexBUPgDBG61UvHa1Jnz2yR3OXWz5v7hnbKvNelSXXO80xcCegqk0q2S73ZgJFsc6LA5N+g9IaGc4cA1CJgtYNi4Y3sCbtR3yH91aDH3wtD3Yy3yEtvc3ZMm9qxXB9gFj8q1KN2oFnlkoYCvsy/OqaWKFLdAac8w/9G+01acNBBPatqlqU6z9yXh/NnH0H9Qu0Crrw/5E5IZflOcWHQkrsbo7SUPn11Fr8DsxzL2LYrkFgwCS9qNTdnDAE6nyXJk6WykSuKsWC1lmsaVgC1FX3vjwllRia40ZcqGwf3+7E+X2clLazkuuAdgA/N346CtOoBlpF4teKJ7nNk9I2ADOek03QWf4l0D0q4F2w1JKZpEZqulYN/5Hxd6VIa0/7Jfzr627bzGaLdM+mnhIqHXS/4jSgut+LEqd7IT6N+LUmBeBn+mHE48BEgqQL1xp8nFZ7JCfBQ65crYvBnpfGL4L5mDAq9QByW2Ln0mdDTJSx0sp7NyMj3ZE6VWKOWh9myokVnRZwM9vzHhCAEq5pEkMWvFUt/ZdoPKbcRHcrNTjeqcxYu0LV++BKlu2taH7hMfVLNRVnY/TcTAYEJ3COOpleEWMI5uqG0by5VXYvGpa0PwN6iUn+iEtupqBmoiiPNpBGca9R3Yg8XjUF5vj645SoyrB41fTAfAxJcWnK87DnKJLhfOPjSydrueyVR9tkN3ZPOnbKKBzwwjhc905IVoXZBCzxsLYEyOJzlZwRm6NGx9Zk+z0El16oBFQyS/F5yZJo3eKKaucBIZA+QB4N+3kFQIuFU/W6XLN9C5ax9Ye3JmPmPeDDNPGZ4wEJLz7PMcC9LJthykAAA\") center / 100% 100% no-repeat"
};
const HERE = new URL("./", import.meta.url);
const blockCache = {};
function loadTexts(lang) {
    if (!blockCache[lang]) {
        blockCache[lang] = fetch(new URL("locales/" + lang + ".json", HERE))
            .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
            .then(function (d) { return d || (lang === "en" ? {} : loadTexts("en")); });
    }
    return blockCache[lang];
}
function pageLang() { return document.documentElement.getAttribute("lang") || "en"; }
/* the markup of a shared block, "image-forge-save" | "image-forge-background": the block of that name the page or the
   app's template brings (App-Kit keeps the blocks no slot used in the app, as inert templates), else the one of
   image-forge-blocks.html; through the template engine, as every template (its lists wait hidden until filled) */
async function blockMarkup(name, near) {
    const box = document.createElement("div");
    box.append(render(name, [nearBlocks(near), await loadBlocks(new URL("image-forge-blocks.html", HERE))], {}, { pieces: false }));
    return box.innerHTML.trim();
}

const mountBackground = (function () {
let seq = 0;
function getPath(o, path) { return path.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
function setPath(o, path, v) { const ks = path.split("."), last = ks.pop(); const t = ks.reduce(function (a, k) { return a[k] = a[k] || {}; }, o); t[last] = v; }

async function mountBackground(container, opts) {
    const o = Object.assign({ value: null, allowTransparent: true, types: BackForge.TYPES.slice(), onInput: null, onChange: null, presets: true, layers: false }, opts || {});
    if (o.types) o.types = o.types.map(function (x) { return x === "none" ? "transparent" : x; });
    const p = "bf" + (++seq) + "-";
    const html = (await blockMarkup("image-forge-background", container)).split("{p}").join(p);
    container.innerHTML = html;
    const root = container.querySelector(".bf-block");
    const q = function (sel) { return root.querySelector(sel); }, qa = function (sel) { return [].slice.call(root.querySelectorAll(sel)); };
    let tx = {}, langNow = null, allowClear = !!o.allowTransparent && !o.layers;
    // layers mode: `layers` is the list (the first on top) and `bg` the chosen layer; otherwise `bg` is the background
    let layers = [], cur = 0, bg = null;
    function load(v) {
        v = BackForge.normalize(v);
        if (!o.layers) { bg = v; return; }
        layers = v.type === "layers" ? v.layers : (v.type === "transparent" ? [] : [Object.assign(v, { on: true })]);
        // no layers is a transparent background: the list shows one white layer, switched off (switch it on for white);
        // where a background must be opaque (allowTransparent: false), switched on
        if (!layers.length) layers.push(Object.assign(BackForge.normalize({ type: "color", color: "#ffffff" }), { on: !o.allowTransparent }));
        cur = Math.min(cur, layers.length - 1); bg = layers[cur];
    }
    load(o.value);

    function t(k) { return tx["bf." + k] != null ? String(tx["bf." + k]) : k; }
    function emit(final) { const v = get(); const fn = final ? o.onChange : o.onInput; if (fn) try { fn(v); } catch (_) {} }

    /* ----- controls <- background ----- */
    let patternsIn = false;   // the list filled once: before that, the select holds the template's pattern
    function fillPatterns() {   // the template's list {patterns}
        const sel = q('[data-bf-key="pattern.name"]'), v = (patternsIn && sel.value) || bg.pattern.name;
        patternsIn = true;
        refill(sel, { patterns: BackForge.PATTERNS.map(function (n) { return { value: n, text: t("p." + n) }; }) });
        sel.value = v;
    }
    /* the colors of the gradient: the rows stay while their number does, so that a slider or a color in use keeps its
       focus when the app gives the background back after each change; a color added or removed builds them anew */
    function renderStops() {
        const box = q("[data-bf-stops]"), st = bg.gradient.stops;
        if (box.children.length !== st.length) {
            const tpl = q("[data-bf-stop-tpl]"); box.replaceChildren();
            st.forEach(function (s, i) { box.appendChild(stopRow(tpl, i)); });
        }
        const mesh = bg.gradient.kind === "mesh";   // a mesh puts its colors at the corners and the middle: no places
        Array.prototype.forEach.call(box.children, function (row, i) {
            const s = st[i], c = row.querySelector("[data-bf-stop-color]"), a = row.querySelector("[data-bf-stop-at]"), d = row.querySelector("[data-bf-stop-del]");
            // its words, its % and the line around the slider are the template's choice (a template may leave them out)
            const word = row.querySelector("[data-bf-stop-word]"), out = row.querySelector("[data-bf-stop-out]"), place = row.querySelector("[data-bf-stop-place]") || a;
            const hex = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#000000", at = Math.round(s.at * 100);
            if (c.value.toLowerCase() !== hex.toLowerCase()) c.value = hex;
            c.id = p + "stop" + i; c.setAttribute("aria-label", t("colors") + " " + (i + 1));
            if (+a.value !== at) a.value = at;
            a.id = p + "stopat" + i; a.setAttribute("aria-label", t("position") + " " + (i + 1));
            if (out) out.textContent = a.value + "%";
            if (word) { word.textContent = t("position"); word.htmlFor = a.id; }
            place.classList.toggle("d-none", mesh);
            d.disabled = st.length <= 2; d.title = t("removeColor"); d.setAttribute("aria-label", t("removeColor"));
        });
        paintStops();
        q("[data-bf-add]").disabled = st.length >= 6;
    }
    /* one color's row from the template, wired to the i-th color of whatever background is being edited */
    function stopRow(tpl, i) {
        const row = tpl.content.firstElementChild.cloneNode(true);
        const c = row.querySelector("[data-bf-stop-color]"), a = row.querySelector("[data-bf-stop-at]"), d = row.querySelector("[data-bf-stop-del]");
        const out = row.querySelector("[data-bf-stop-out]");
        const color = function (final) { bg.gradient.stops[i].color = c.value; paintStops(); emit(final); };
        const place = function (final) { bg.gradient.stops[i].at = a.value / 100; if (out) out.textContent = a.value + "%"; paintStops(); emit(final); };
        c.addEventListener("input", function () { color(false); });
        c.addEventListener("change", function () { color(true); });
        a.addEventListener("input", function () { place(false); });
        a.addEventListener("change", function () { place(true); });
        d.addEventListener("click", function () { if (bg.gradient.stops.length > 2) { bg.gradient.stops.splice(i, 1); renderStops(); emit(true); } });
        return row;
    }
    /* the place sliders of the colors: the track is the gradient itself (start to end, as the slider runs: from the
       right in a right-to-left page), the knob the color whose place it is */
    function paintStops() {
        const box = q("[data-bf-stops]"), st = bg.gradient.stops;
        const parts = st.slice().sort(function (x, y) { return x.at - y.at; }).map(function (s) { return s.color + " " + Math.round(s.at * 100) + "%"; });
        box.style.setProperty("--bf-track", "linear-gradient(" + (getComputedStyle(box).direction === "rtl" ? "to left" : "to right") + ", " + parts.join(", ") + ")");
        box.querySelectorAll("[data-bf-stop-at]").forEach(function (a, i) { if (st[i]) a.style.setProperty("--bf-thumb", st[i].color); });
    }
    function layerName(l) {
        let s = t(l.type);
        if (l.type === "gradient") s += " · " + t(l.gradient.kind);
        else if (l.type === "pattern") s += " · " + t("p." + l.pattern.name);
        return s + (l.opacity < 1 ? " · " + Math.round(l.opacity * 100) + "%" : "");
    }
    function renderLayers() {
        q("[data-bf-layers-wrap]").classList.toggle("d-none", !o.layers);
        if (!o.layers) return;
        const box = q("[data-bf-layers]"), tpl = q("[data-bf-layer-tpl]"); box.replaceChildren();
        layers.forEach(function (l, i) {
            const row = tpl.content.firstElementChild.cloneNode(true), on = row.querySelector("[data-bf-layer-on]"), pick = row.querySelector("[data-bf-layer-pick]");
            row.classList.toggle("list-group-item-primary", i === cur); pick.classList.toggle("fw-semibold", i === cur);
            on.checked = l.on; on.setAttribute("aria-label", t("layerOn")); on.title = t("layerOn");
            pick.textContent = layerName(l); pick.setAttribute("aria-pressed", i === cur ? "true" : "false");
            const up = row.querySelector("[data-bf-layer-up]"), down = row.querySelector("[data-bf-layer-down]"), del = row.querySelector("[data-bf-layer-del]");
            [[up, "up"], [down, "down"], [del, "removeLayer"]].forEach(function (x) { x[0].title = t(x[1]); x[0].setAttribute("aria-label", t(x[1])); });
            up.disabled = i === 0; down.disabled = i === layers.length - 1; del.disabled = layers.length <= 1;
            on.addEventListener("change", function () { l.on = on.checked; emit(true); });
            pick.addEventListener("click", function () { cur = i; bg = layers[cur]; write(); });
            up.addEventListener("click", function () { layers.splice(i - 1, 0, layers.splice(i, 1)[0]); cur = i - 1; bg = layers[cur]; write(); emit(true); });
            down.addEventListener("click", function () { layers.splice(i + 1, 0, layers.splice(i, 1)[0]); cur = i + 1; bg = layers[cur]; write(); emit(true); });
            del.addEventListener("click", function () { layers.splice(i, 1); cur = Math.max(0, Math.min(cur, layers.length - 1)); bg = layers[cur]; write(); emit(true); });
            box.appendChild(row);
        });
    }
    function write() {
        if (!allowClear && bg.type === "transparent") { const keep = bg.on; Object.assign(bg, BackForge.opaque(bg)); if (o.layers) bg.on = keep !== false; }
        qa('input[name="' + p + 'type"]').forEach(function (r) {
            const off = o.types.indexOf(r.value) < 0 || (r.value === "transparent" && !allowClear);
            r.checked = r.value === bg.type; r.disabled = off;
            r.classList.toggle("d-none", off); root.querySelector('label[for="' + r.id + '"]').classList.toggle("d-none", off);
        });
        qa("[data-bf-key]").forEach(function (el) {
            const k = el.dataset.bfKey; let v = getPath(bg, k);
            if (k === "opacity") v = Math.round(v * 100);
            if (el.type === "color") el.value = /^#[0-9a-f]{6}$/i.test(v) ? v : "#000000"; else el.value = v;
        });
        qa("[data-bf-out]").forEach(function (el) { const k = el.dataset.bfOut; const v = getPath(bg, k); el.textContent = k === "opacity" ? Math.round(v * 100) : v; });
        qa("[data-bf-pane]").forEach(function (el) { el.classList.toggle("d-none", el.dataset.bfPane !== bg.type); });
        q("[data-bf-angle]").classList.toggle("d-none", bg.gradient.kind === "radial" || bg.gradient.kind === "mesh");
        q("[data-bf-opacity]").classList.toggle("d-none", bg.type === "transparent");
        const cb = q("[data-bf-pbg-clear]"), pbg = q('[data-bf-key="pattern.background"]'), clear = /^transparent$|^#[0-9a-f]{6}00$/i.test(bg.pattern.background);
        cb.checked = clear; pbg.disabled = clear;
        // ImageMagick patterns have no line thickness; plasma covers the whole box (no tile size) and has variants
        const pn = bg.pattern.name, magick = BackForge.isMagickPattern(pn);
        q("[data-bf-pthick-wrap]").classList.toggle("d-none", magick);
        q("[data-bf-psize-wrap]").classList.toggle("d-none", pn === "plasma");
        q("[data-bf-reseed-wrap]").classList.toggle("d-none", pn !== "plasma");
        renderStops(); renderLayers();
    }
    function readKey(el) {
        const k = el.dataset.bfKey; let v = el.value;
        if (el.type === "range" || el.type === "number") v = parseFloat(v);
        if (k === "opacity") v = v / 100;
        setPath(bg, k, v);
        const out = root.querySelector('[data-bf-out="' + k + '"]'); if (out) out.textContent = k === "opacity" ? Math.round(v * 100) : v;
    }

    /* ----- texts (follow <html lang>) and the ready backgrounds ----- */
    function renderPresets() {
        const box = q("[data-bf-presets]"), tpl = q("[data-bf-preset-tpl]"); box.replaceChildren();
        BackForge.presetNames().forEach(function (n) {
            const pr = BackForge.preset(n);
            if (o.types.indexOf(pr.type) < 0 || (pr.type === "transparent" && !allowClear)) return;
            const b = tpl.content.firstElementChild.cloneNode(true); b.dataset.bfPreset = n;   // the template's swatch
            setState(b, pr.type === "transparent" ? "clear" : "paint");
            if (pr.type !== "transparent") b.style.setProperty("--bf-swatch", BackForge.toCSS(pr));
            // an ImageMagick pattern or plasma: its swatch is a picture the engine made once (MAGICK_SWATCHES), so that
            // the page neither loads the engine nor reads pictures back from a canvas when it opens; one without such a
            // picture is drawn by the engine when it is made
            if (pr.type === "pattern" && BackForge.isMagickPattern(pr.pattern.name)) {
                if (MAGICK_SWATCHES[n]) b.style.setProperty("--bf-swatch", MAGICK_SWATCHES[n]);
                else BackForge.ready(pr).then(function () { b.style.setProperty("--bf-swatch", BackForge.toCSS(pr)); }, function () {});
            }
            b.title = t("pre." + n); b.setAttribute("aria-label", t("pre." + n));
            b.addEventListener("click", function () { Object.assign(bg, BackForge.preset(n), { opacity: bg.opacity }); write(); emit(true); });
            box.appendChild(b);
        });
        q("[data-bf-presets-wrap]").classList.toggle("d-none", !o.presets || !box.children.length);
    }
    function applyTexts() {
        qa("[data-bf]").forEach(function (el) { el.textContent = t(el.dataset.bf); });
        qa("[data-bf-label]").forEach(function (el) { el.setAttribute("aria-label", t(el.dataset.bfLabel)); });
        fillPatterns(); renderPresets(); write();
    }
    function relang() {
        const lang = pageLang(); if (lang === langNow) return; langNow = lang;
        loadTexts(lang).then(function (d) { if (lang !== langNow) return; tx = d || {}; applyTexts(); });
    }

    /* ----- wiring ----- */
    qa('input[name="' + p + 'type"]').forEach(function (r) {
        r.addEventListener("change", function () { if (r.checked) { bg.type = r.value; write(); emit(true); } });
    });
    qa("[data-bf-key]").forEach(function (el) {
        el.addEventListener("input", function () { readKey(el); if (el.dataset.bfKey === "gradient.kind") write(); emit(false); });
        el.addEventListener("change", function () { readKey(el); write(); emit(true); });
    });
    q("[data-bf-reseed]").addEventListener("click", function () { bg.pattern.seed = 1 + Math.floor(Math.random() * 999998); write(); emit(true); });
    q("[data-bf-pbg-clear]").addEventListener("change", function () { bg.pattern.background = this.checked ? "transparent" : "#ffffff"; write(); emit(true); });
    q("[data-bf-layer-add]").addEventListener("click", function () {
        const l = Object.assign(BackForge.normalize({ type: "pattern", pattern: { background: "transparent" } }), { on: true });
        layers.unshift(l); cur = 0; bg = l; write(); emit(true);
    });
    q("[data-bf-add]").addEventListener("click", function () {
        const st = bg.gradient.stops; if (st.length >= 6) return;
        st.push({ color: st[st.length - 1].color, at: 1 }); st.forEach(function (s, i) { s.at = i / (st.length - 1); });
        renderStops(); emit(true);
    });
    q("[data-bf-file]").addEventListener("change", async function () {
        const f = this.files && this.files[0]; this.value = ""; if (!f) return;
        try { bg.image.src = await ImageForge.openImageFile(f); bg.type = "image"; write(); emit(true); }
        catch (e) { this.classList.add("is-invalid"); this.title = (e && e.message) || String(e); }
    });
    new MutationObserver(relang).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    tx = await loadTexts(pageLang()); langNow = pageLang();
    applyTexts();

    function get() { return BackForge.normalize(JSON.parse(JSON.stringify(o.layers ? { type: "layers", layers: layers } : bg))); }
    function set(v) { load(v); write(); }
    return { get: get, set: set, setAllowTransparent: function (on) { allowClear = !!on; renderPresets(); write(); }, el: root };
}
    return mountBackground;
})();

const POPULAR_FORMATS = ["avif", "bmp", "gif", "ico", "jpeg", "jxl", "pdf", "png", "svg", "svg-raster", "tiff", "webp"];
const mountSaveBlock = (function () {
const POPULAR = ["avif", "bmp", "gif", "ico", "jpeg", "jxl", "pdf", "png", "svg", "svg-raster", "tiff", "webp"];
const DEFAULTS = {
    resizeOn: false, resizeW: 800, resizeH: 600, resizeLock: true, resizeFit: "contain", rotate: 0,
    blurOn: false, blurR: 0, blurS: 3, sharpOn: false, sharpR: 0, sharpS: 1,
    modOn: false, modB: 100, modS: 100, modH: 100,
    format: "png", quality: 90, svgColors: 24, svgScale: 1, pdfImg: "PNG", name: "image"
};
/* state key -> [element id, kind]: "v" value, "n" number, "c" checkbox */
const BIND = {
    resizeOn: ["ifResizeOn", "c"], resizeW: ["ifResizeW", "n"], resizeH: ["ifResizeH", "n"], rotate: ["ifRotate", "n"],
    resizeLock: ["ifResizeLock", "c"], resizeFit: ["ifResizeFit", "v"],
    blurOn: ["ifBlurOn", "c"], blurR: ["ifBlurR", "n"], blurS: ["ifBlurS", "n"],
    sharpOn: ["ifSharpOn", "c"], sharpR: ["ifSharpR", "n"], sharpS: ["ifSharpS", "n"],
    modOn: ["ifModOn", "c"], modB: ["ifModB", "n"], modS: ["ifModS", "n"], modH: ["ifModH", "n"],
    format: ["ifFormat", "v"], quality: ["ifQuality", "n"], svgColors: ["ifSvgColors", "n"], svgScale: ["ifSvgScale", "n"],
    pdfImg: ["ifPdfImg", "v"], name: ["ifName", "v"]
};
/* keys that change the processed raster */
const PROC_KEYS = ["resizeOn", "resizeW", "resizeH", "resizeLock", "resizeFit", "rotate", "blurOn", "blurR", "blurS", "sharpOn", "sharpR", "sharpS", "modOn", "modB", "modS", "modH"];
const QUALITY_FORMATS = ["jpeg", "jpg", "webp", "avif", "jxl", "heic", "jp2", "pdf"];
/* how a picture of another shape takes the size asked for, when "Keep proportions" is off */
const FITS = ["contain", "cover", "fill"];
/* a picture / document format at the end of a name typed in "File name" */
const NAME_EXT = /\.(?:png|apng|jpe?g|jfif|jpe|webp|avif|gif|bmp|tiff?|ico|cur|svgz?|jxl|heic|heif|pdf|eps|psd|ppm|pgm|pbm|pnm|tga|dds|exr|hdr|qoi)$/i;
/* formats that cannot keep transparency (each one tried): the background block offers no "Transparent" (white by
   default), so nothing see-through comes out black */
const NO_ALPHA = [
    "jpeg", "jpg", "jfif", "jpe", "pjpeg", "jps", "ppm", "pgm", "pbm", "pnm", "pfm", "phm", "pgx", "eps", "epdf",
    "eps2", "eps3", "epsf", "epsi", "epi", "ept", "ept2", "ept3", "ps", "ps2", "ps3", "pcl", "bmp2", "bmp3", "art",
    "cal", "cals", "cin", "fits", "fts", "hdr", "hrz", "ipl", "mat", "mtv", "pcd", "pcds", "pct", "pict", "pdb",
    "vicar", "wpg", "six", "sixel", "fax", "g3", "g4", "group4", "mono", "otb", "wbmp", "xbm", "brf", "isobrl",
    "isobrl6", "ubrl", "ubrl6", "cip", "rgb", "bgr", "gray", "cmyk", "ycbcr", "yuv", "uyvy", "pal", "r", "g", "b"];
/* the file's extension: the usual one of its format (a variant of a format keeps that format's extension) */
const EXT_OF = { jpeg: "jpg", pjpeg: "jpg", "svg-raster": "svg", msvg: "svg", bmp2: "bmp", bmp3: "bmp", png8: "png", png24: "png",
                 png32: "png", png48: "png", png64: "png", png00: "png", gif87: "gif", ptif: "tif", tiff64: "tif", dxt1: "dds",
                 dxt5: "dds", epdf: "pdf", pdfa: "pdf", eps2: "eps", eps3: "eps", ept: "eps", ept2: "eps", ept3: "eps",
                 ps2: "ps", ps3: "ps", icon: "ico", farbfeld: "ff", pcds: "pcd" };
function extOf(fmt) { return EXT_OF[fmt] || fmt; }
/* SVGZ is a gzip-compressed SVG */
async function gzipText(text) {
    if (typeof CompressionStream !== "function") throw new Error("this browser cannot compress SVGZ");
    return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
}
function errText(e) { return (e && e.message) || String(e); }
function fmtBytes(b) { return b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(1) + " KB" : (b / 1048576).toFixed(2) + " MB"; }
function b64(bytes) {
    let s = ""; const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
}
function pngSize(bytes) {   // width/height from the PNG header (IHDR)
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: v.getUint32(16), height: v.getUint32(20) };
}
function canvasFromPng(bytes) {
    return new Promise(function (res, rej) {
        const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" })), i = new Image();
        i.onload = function () { const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); URL.revokeObjectURL(url); res(c); };
        i.onerror = function () { URL.revokeObjectURL(url); rej(new Error("the processed image could not be read")); };
        i.src = url;
    });
}
function shapeOf(x) { return x && typeof x === "object" && x.width > 0 && x.height > 0 ? { width: x.width, height: x.height } : null; }
function r4(v) { return Math.round(v * 10000) / 10000; }
/* An SVG of the size asked for (w x h), the picture taking it as fit says (see fitNow): with "contain" its box grows to
   that shape, so the margins are part of the picture (a background put under it covers them too). */
function sizedSvg(svg, w, h, fit) {
    return svg.replace(/<svg\b([^>]*)>/i, function (m, a) {
        const attr = function (n) { const x = new RegExp("\\s" + n + "\\s*=\\s*([\"'])([^\"']*)\\1", "i").exec(a); return x ? x[2] : null; };
        let vb = String(attr("viewBox") || "").trim().split(/[\s,]+/).map(parseFloat);
        if (vb.length !== 4 || !vb.every(isFinite) || vb[2] <= 0 || vb[3] <= 0) {
            const ow = parseFloat(attr("width")), oh = parseFloat(attr("height"));
            vb = ow > 0 && oh > 0 ? [0, 0, ow, oh] : null;
        }
        if (vb && fit === "inside") { const k = Math.min(w / vb[2], h / vb[3]); w = Math.max(1, Math.round(vb[2] * k)); h = Math.max(1, Math.round(vb[3] * k)); }
        if (vb && fit === "contain") {
            const k = w / h;
            if (vb[2] / vb[3] < k) { const nw = vb[3] * k; vb = [vb[0] - (nw - vb[2]) / 2, vb[1], nw, vb[3]]; }
            else { const nh = vb[2] / k; vb = [vb[0], vb[1] - (nh - vb[3]) / 2, vb[2], nh]; }
        }
        const rest = a.replace(/\s(?:width|height|viewBox|preserveAspectRatio)\s*=\s*(["'])[^"']*\1/gi, "");
        return "<svg" + rest + ' width="' + w + '" height="' + h + '"' + (vb ? ' viewBox="' + vb.map(r4).join(" ") + '"' : "")
            + ' preserveAspectRatio="' + (fit === "cover" ? "xMidYMid slice" : fit === "contain" ? "xMidYMid meet" : "none") + '">';
    });
}
function onWhite(c) {   // a format without transparency (JPEG): transparent pixels become white, not black
    const o = document.createElement("canvas"); o.width = c.width; o.height = c.height;
    const x = o.getContext("2d"); x.fillStyle = "#ffffff"; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
    return o;
}
async function canvasPng(c) { return new Uint8Array(await (await new Promise(function (res) { c.toBlob(res, "image/png"); })).arrayBuffer()); }
async function asInput(r) {   // canvas / Blob / bytes / data URL -> something encode() reads
    if (r && typeof r.toBlob === "function") return new Uint8Array(await (await new Promise(function (res) { r.toBlob(res, "image/png"); })).arrayBuffer());
    return r;
}

async function mountSaveBlock(container, opts) {
    const o = Object.assign({ render: null, naturalSize: null, vector: {}, name: "image", hide: [], background: null, surface: null, onChange: null, onInput: null, onSaved: null, log: null, download: null }, opts || {});
    // the app's own background (opts.background): the block's Background is that one, not a second one under the picture
    const appBg = o.background && typeof o.background.get === "function" ? o.background : null;
    function appBgNow() { try { return BackForge.normalize(appBg.get()); } catch (_) { return BackForge.normalize({ type: "transparent" }); } }
    // the color the picture is seen on where it is transparent (opts.surface), or null: white then
    function surfaceNow() { try { const c = typeof o.surface === "function" ? o.surface() : o.surface; return /^#[0-9a-f]{6}$/i.test(c) ? c : null; } catch (_) { return null; } }
    container.innerHTML = await blockMarkup("image-forge-save", container);
    const $ = function (id) { return container.querySelector("#" + id); };
    let state = Object.assign({}, DEFAULTS), tx = {}, langNow = null, all = [];
    let bg = BackForge.normalize({ type: "transparent" }), bgBlock = null, bgAuto = false;   // what is put under the picture (ImageForge.Background)
    const vector = o.vector || {};
    // the app's own vector file for this format (svg / pdf), when it has one and says it is a vector now
    // (a size asked for: the app's PDF only when it can make it at that size, vector.pdfSized; otherwise the picture's)
    function ownVector(f) {
        return typeof vector[f] === "function" && !(vector.when && typeof vector.when[f] === "function" && !vector.when[f]())
            && !(f === "pdf" && state.resizeOn && !vector.pdfSized);
    }
    function t(k, p) { let s = tx[k] != null ? String(tx[k]) : k; if (p) Object.keys(p).forEach(function (n) { s = s.split("{" + n + "}").join(p[n]); }); return s; }
    function log(level, msg) { if (o.log) try { o.log(level, msg); } catch (_) {} }
    function defName() { return typeof o.name === "function" ? (o.name() || "image") : (o.name || "image"); }
    let lastAutoName = null;   // the name the block itself last put in "File name"
    /* the app's picture's own size (its proportions), when the app tells it */
    function natural() {
        if (typeof o.naturalSize !== "function") return null;
        let n = null; try { n = o.naturalSize(); } catch (_) {}
        return n && n.width > 0 && n.height > 0 ? n : null;
    }
    /* "Keep proportions": the other number follows the one typed (which: "w" or "h") */
    function follow(which) {
        const n = natural(); if (!state.resizeLock || !n) return;
        const w = $("ifResizeW"), h = $("ifResizeH");
        if (which === "h") { const v = parseFloat(h.value); if (v > 0) w.value = Math.max(1, Math.round(v * n.width / n.height)); }
        else { const v = parseFloat(w.value); if (v > 0) h.value = Math.max(1, Math.round(v * n.height / n.width)); }
    }

    /* ----- state <-> controls ----- */
    function read() {
        Object.keys(BIND).forEach(function (k) {
            const el = $(BIND[k][0]); if (!el) return;
            const kind = BIND[k][1];
            if (kind === "c") state[k] = el.checked;
            else if (kind === "n") { const n = parseFloat(el.value); if (isFinite(n)) state[k] = n; }
            else state[k] = el.value;
        });
    }
    function write() {
        Object.keys(BIND).forEach(function (k) {
            const el = $(BIND[k][0]); if (!el) return;
            const kind = BIND[k][1];
            if (kind === "c") el.checked = !!state[k];
            else if (el.tagName === "SELECT") { if ([].some.call(el.options, function (x) { return x.value === String(state[k]); })) el.value = String(state[k]); }
            else el.value = state[k];
        });
        if ($("ifFormat").value) state.format = $("ifFormat").value;
        visibility();
    }
    function normalize(s) {
        const out = Object.assign({}, DEFAULTS); s = s || {};
        Object.keys(DEFAULTS).forEach(function (k) {
            if (!(k in s)) return;
            const d = DEFAULTS[k], v = s[k];
            if (typeof d === "boolean") out[k] = !!v;
            else if (typeof d === "number") { const n = parseFloat(v); out[k] = isFinite(n) ? n : d; }
            else out[k] = v == null ? d : String(v);
        });
        if (String(out.format).toLowerCase() === "svg-vector") out.format = "svg";
        return out;
    }
    function visibility() {
        $("ifResizeW").disabled = $("ifResizeH").disabled = $("ifResizeLock").disabled = !state.resizeOn;
        $("ifFitWrap").classList.toggle("d-none", !state.resizeOn || state.resizeLock);
        $("ifResizeHint").textContent = !state.resizeLock ? t("resizeHintFree") : natural() ? t("resizeHintLocked") : t("resizeHint");
        $("ifBlurR").disabled = $("ifBlurS").disabled = !state.blurOn;
        $("ifSharpR").disabled = $("ifSharpS").disabled = !state.sharpOn;
        $("ifModB").disabled = $("ifModS").disabled = $("ifModH").disabled = !state.modOn;
        $("ifRotateOut").textContent = state.rotate;
        $("ifQualityOut").textContent = state.quality;
        const f = String(state.format).toLowerCase();
        const ownSvg = f === "svg" && ownVector("svg"), ownPdf = f === "pdf" && ownVector("pdf");
        $("ifSvgOpts").classList.toggle("d-none", f !== "svg" || ownSvg);
        $("ifPdfOpts").classList.toggle("d-none", f !== "pdf" || ownPdf);
        $("ifQualityWrap").classList.toggle("d-none", QUALITY_FORMATS.indexOf(f) < 0 || ownPdf || (f === "pdf" && state.pdfImg !== "JPEG"));
        if (bgBlock) {
            // a format without transparency does not offer "Transparent": the block then shows a color; when the format allows
            // transparency again and the person has not chosen a background meanwhile, "Transparent" comes back.
            // With the app's own background the color shown is only put under this file: the app's background stays as it is.
            // That color is the surface the picture is seen on (opts.surface: its colors read on it), else white; with a
            // surface a PDF gets it too (a PDF is seen on paper, not on the page the picture was seen on).
            const surface = surfaceNow();
            const noAlpha = NO_ALPHA.indexOf(f) >= 0 || (f === "pdf" && !ownPdf && (state.pdfImg === "JPEG" || !!surface));
            const clear = appBg ? !BackForge.isOpaque(appBgNow()) : bg.type === "transparent";
            bgBlock.setAllowTransparent(!noAlpha);
            if (noAlpha && clear && !bgAuto) {
                if (surface) bgBlock.set(BackForge.opaque(appBg ? appBgNow() : bg, surface));
                bg = bgBlock.get(); bgAuto = true;
            }
            else if (!noAlpha && bgAuto) { bg = appBg ? appBgNow() : BackForge.normalize({ type: "transparent" }); bgBlock.set(bg); bgAuto = false; }
        }
        $("ifFormatNote").textContent = ownSvg ? t("noteVectorOwn") : ownPdf ? t("notePdfOwn")
            : f === "svg" ? t("noteSvg") : f === "svg-raster" ? t("noteSvgRaster") : f === "pdf" ? t("notePdf") : f === "ico" || f === "icon" || f === "cur" ? t("noteIco") : "";
    }
    function emit() { if (o.onChange) try { o.onChange(getState()); } catch (_) {} }

    /* ----- texts (follow <html lang>) and the format list: the template's lists ----- */
    // {popular}: the popular formats (a group); {all}: every format this ImageMagick build writes (a group); {png},
    // {avif}, {svg_vector}, {svg_raster}…: one format each, where the template puts it. A format the app hides is in none.
    function label(f) { return f === "svg" ? t("fmtSvgVector") : f === "svg-raster" ? t("fmtSvgRaster") : f; }
    let formatsIn = false;   // the list filled once: before that, the select holds the template's pattern
    function fillFormats() {
        const sel = $("ifFormat"), keep = (formatsIn && sel.value) || state.format;
        formatsIn = true;
        const hide = (o.hide || []).map(function (x) { return String(x).toLowerCase(); });
        // until the engine's own list has arrived, the popular formats are offered as they are
        const popular = POPULAR.filter(function (f) { return hide.indexOf(f) < 0 && (!all.length || f === "svg" || f === "svg-raster" || f === "pdf" || all.indexOf(f) >= 0); });
        const rest = all.filter(function (f) { return f !== "svg" && f !== "pdf" && hide.indexOf(f) < 0; });
        const item = function (f, group) { return { value: f, text: label(f), group: group }; };
        const lists = { popular: popular.map(function (f) { return item(f, t("fmtPopular")); }), all: rest.map(function (f) { return item(f, t("fmtAll", { n: rest.length })); }) };
        popular.concat(rest).forEach(function (f) { lists[f] = [item(f)]; });
        lists.svg_vector = lists.svg || []; lists.svg_raster = lists["svg-raster"] || [];
        // a single format the engine has not named yet: none for now (its list comes with the engine's)
        refill(sel, all.length ? lists : new Proxy(lists, { get: function (l, k) { return k in l ? l[k] : []; } }));
        if ([].some.call(sel.options, function (x) { return x.value === keep; })) sel.value = keep;
        state.format = sel.value;
    }
    function applyTexts() {
        container.querySelectorAll("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
        container.querySelectorAll("[data-i18n-title]").forEach(function (el) { el.setAttribute("title", t(el.getAttribute("data-i18n-title"))); });
        fillFormats(); visibility();
    }
    function relang() {
        const lang = pageLang(); if (lang === langNow) return; langNow = lang;
        loadTexts(lang).then(function (d) { if (lang !== langNow) return; tx = d || {}; applyTexts(); });
    }

    /* ----- processing ----- */
    function effects() {
        const fx = [];
        if (state.rotate) fx.push({ type: "rotate", degrees: state.rotate });
        if (state.blurOn) fx.push({ type: "blur", radius: state.blurR, sigma: state.blurS });
        if (state.sharpOn) fx.push({ type: "sharpen", radius: state.sharpR, sigma: state.sharpS });
        if (state.modOn) fx.push({ type: "modulate", brightness: state.modB, saturation: state.modS, hue: state.modH });
        return fx;
    }
    /* How the picture takes the size asked for. "Keep proportions" on: the app's own picture is exactly that size (its two
       numbers follow each other); pictures of other shapes (a batch, many files) keep theirs inside it. Off: exactly that
       size, the picture fitted in (contain), cut to fill it (cover) or stretched (fill), as chosen. */
    function fitNow(own, size) {
        if (!state.resizeLock) return FITS.indexOf(state.resizeFit) >= 0 ? state.resizeFit : "contain";
        const n = own ? natural() : size, w = Math.max(1, Math.round(state.resizeW)), h = Math.max(1, Math.round(state.resizeH));
        return n && Math.abs(Math.round(w * n.height / n.width) - h) <= 1 ? "fill" : "inside";   // its own shape: exactly that size
    }
    function processOptions(own, size) {
        const p = { effects: effects() };
        if (state.resizeOn) p.resize = { width: Math.max(1, Math.round(state.resizeW)), height: Math.max(1, Math.round(state.resizeH)), fit: fitNow(own !== false, size) };
        return p;
    }
    /* The app draws its picture for the size asked for: { width, height, fit } (an app that can lay it out again at
       that size, like a chart, gives it exactly; the others give it at the scale that suits fit, and the block makes it
       exactly that size). */
    async function raster(input) {
        if (input != null) return asInput(input);
        if (typeof o.render !== "function") throw new Error("nothing to save");
        const want = state.resizeOn ? { width: Math.max(1, Math.round(state.resizeW)), height: Math.max(1, Math.round(state.resizeH)), fit: fitNow(true) } : null;
        return asInput(await o.render(want));
    }

    /* The file in the chosen format, from the app's picture (or from `input`: a canvas / Blob / bytes / data URL, for
       an app that converts many pictures), without saving it. over.quality: another quality (1-100) for this file. */
    async function produce(input, over) {
        read();
        const fmt = String(state.format).toLowerCase();
        const quality = Math.round(over && over.quality != null ? over.quality : state.quality);
        const own = input == null;   // the app's own vector SVG / PDF only for the app's own picture
        // with the app's own background the picture already has it: only a format without transparency gets the color shown
        const bgOn = (!appBg || bgAuto) && bg.type !== "transparent" && bg.opacity > 0;
        const fit = state.resizeOn ? fitNow(own, own ? null : shapeOf(input)) : null;
        // "Fit in" leaves margins: the app's own background (when it covers everything) goes under them as well
        const margins = fit === "contain" && !bgOn && appBg && BackForge.isOpaque(appBgNow()) ? appBgNow() : null;
        const under = bgOn ? bg : margins;
        const proc = function () { const p = processOptions(own); if (p.resize) p.resize.fit = fit; return p; };
        // the processed picture (resize + effects), then the background under it (after processing: it is not blurred / rotated)
        const png = async function () {
            const p = await ImageForge.encode(await raster(input), "PNG", proc());
            return under ? canvasPng(await BackForge.under(await canvasFromPng(p), under)) : p;
        };
        let blob;
        if (own && (fmt === "svg" || fmt === "svgz") && ownVector("svg")) {
            // the size asked for (without one: the app's own SVG at its own size); SVGZ: the same, compressed
            let svg = String(await vector.svg());
            if (state.resizeOn) svg = sizedSvg(svg, Math.max(1, Math.round(state.resizeW)), Math.max(1, Math.round(state.resizeH)), fit);
            if (under) svg = BackForge.underSVG(svg, under);
            blob = new Blob([fmt === "svgz" ? await gzipText(svg) : svg], { type: "image/svg+xml" });
        } else if (own && fmt === "pdf" && ownVector("pdf")) {
            const r = await vector.pdf(state.resizeOn ? { width: Math.max(1, Math.round(state.resizeW)), height: Math.max(1, Math.round(state.resizeH)), fit: fit } : null);
            blob = r instanceof Blob ? r : new Blob([r], { type: "application/pdf" });
        } else if (fmt === "svg") {
            const c = await canvasFromPng(await png());
            const data = c.getContext("2d").getImageData(0, 0, c.width, c.height);
            blob = new Blob([await ImageForge.encode(data, "SVG", { numberofcolors: Math.round(state.svgColors), scale: state.svgScale })], { type: "image/svg+xml" });
        } else if (fmt === "svg-raster") {
            const p = await png(), wh = pngSize(p);
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + wh.width + '" height="' + wh.height + '" viewBox="0 0 ' + wh.width + " " + wh.height + '">'
                + '<image width="' + wh.width + '" height="' + wh.height + '" href="data:image/png;base64,' + b64(p) + '"/></svg>';
            blob = new Blob([svg], { type: "image/svg+xml" });
        } else if (fmt === "pdf") {
            let c = await canvasFromPng(await png());
            if (state.pdfImg === "JPEG") c = onWhite(c);
            blob = new Blob([await ImageForge.encode(c, "PDF", { format: state.pdfImg, quality: quality / 100 })], { type: "application/pdf" });
        } else if (fmt === "jpeg" || fmt === "jpg") {
            const flat = await canvasPng(onWhite(await canvasFromPng(await png())));
            blob = new Blob([await ImageForge.encode(flat, "JPEG", { quality: quality })], { type: ImageForge.mimeFor("jpeg") });
        } else {
            const q = Object.assign(proc(), { quality: quality });
            blob = new Blob([under ? await ImageForge.encode(await png(), fmt.toUpperCase(), { quality: quality })
                                   : await ImageForge.encode(await raster(input), fmt.toUpperCase(), q)], { type: ImageForge.mimeFor(fmt) });
        }
        return { blob: blob, format: fmt, ext: extOf(fmt) };
    }
    function busy(on) { $("ifDownload").disabled = on; $("ifSaveBusy").classList.toggle("d-none", !on); }
    function showErr(msg) { const err = $("ifSaveError"); if (msg) { err.textContent = msg; err.classList.remove("d-none"); } else err.classList.add("d-none"); }

    /* ----- saving: the Download button (an app may take it over with opts.download, e.g. a batch of files) ----- */
    async function save() {
        read();
        const fmt = String(state.format).toLowerCase();
        showErr(""); busy(true);
        try {
            if (typeof o.download === "function") { const r = await o.download(getState()); if (r !== false) return null; }   // false: save as usual
            const r = await produce(null);
            // the name without a format of its own at the end ("photo.png" + webp -> "photo.webp", not "photo.png.webp")
            const filename = (String(state.name).trim() || defName()).replace(NAME_EXT, "") + "." + r.ext;
            ImageForge.saveFile(r.blob, filename);
            log("ok", t("logSaved", { name: filename, size: fmtBytes(r.blob.size) }));
            if (o.onSaved) try { o.onSaved({ format: fmt, filename: filename, size: r.blob.size, blob: r.blob }); } catch (_) {}
            return r.blob;
        } catch (e) {
            const msg = t("errSave", { format: fmt.toUpperCase() }) + " — " + errText(e);
            showErr(msg); log("error", msg);
            return null;
        } finally { busy(false); }
    }

    /* ----- size: "Resize" starts at the picture's own size ----- */
    function refresh() {
        const n = natural();
        if (n && !state.resizeOn) { state.resizeW = Math.round(n.width); state.resizeH = Math.round(n.height); }
        else if (n && state.resizeLock) state.resizeH = Math.max(1, Math.round(state.resizeW * n.height / n.width));   // the picture changed its shape
        // "File name" follows the app (a barcode's value, an opened file's name) until the person types a name of their own
        const auto = defName(), cur = String(state.name).trim();
        if (!cur || cur === DEFAULTS.name || cur === lastAutoName) state.name = auto;
        lastAutoName = auto;
        if (appBg && bgBlock) { bg = appBgNow(); bgAuto = false; bgBlock.set(bg); }   // the app's background as it is now
        write();
    }
    function getState() { read(); return Object.assign({}, state, { bg: BackForge.normalize(bg) }); }
    function setState(s) {
        s = s || {};
        if (s.bg && !appBg) { bg = BackForge.normalize(s.bg); bgAuto = false; if (bgBlock) bgBlock.set(bg); }
        state = normalize(Object.assign({}, state, s)); write();
    }

    /* ----- wiring ----- */
    $("ifResizeW").addEventListener("input", function () { follow("w"); });
    $("ifResizeH").addEventListener("input", function () { follow("h"); });
    $("ifResizeLock").addEventListener("change", function () { if ($("ifResizeLock").checked) { state.resizeLock = true; follow("w"); } });
    Object.keys(BIND).forEach(function (k) {
        const el = $(BIND[k][0]); if (!el) return;
        el.addEventListener("input", function () { read(); visibility(); if (o.onInput) try { o.onInput(k, getState()); } catch (_) {} });
        el.addEventListener("change", function () { read(); visibility(); emit(); });
    });
    $("ifDownload").addEventListener("click", save);
    new MutationObserver(relang).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    if (appBg) bg = appBgNow();
    bgBlock = await mountBackground($("ifBgBlock"), Object.assign({
        value: bg,
        onInput: function (v) { bg = v; bgAuto = false; if (appBg) try { appBg.set(v, false); } catch (_) {} if (o.onInput) try { o.onInput("bg", getState()); } catch (_) {} },
        onChange: function (v) { bg = v; bgAuto = false; if (appBg) try { appBg.set(v, true); } catch (_) {} emit(); }
    }, appBg && appBg.types ? { types: appBg.types } : {}, appBg && appBg.layers ? { layers: true } : {}, appBg && appBg.presets === false ? { presets: false } : {}));
    tx = await loadTexts(pageLang()); langNow = pageLang();
    applyTexts();
    refresh();
    // the engine's full list (loads ImageMagick, so it is not awaited: the popular formats work at once)
    const listed = ImageForge.listExportFormats().then(function (l) { all = l; fillFormats(); visibility(); }).catch(function () {});

    return { save: save, encode: function (input, over) { return produce(input == null ? null : input, over); },
             getState: getState, setState: setState, refresh: refresh, effects: effects, processOptions: processOptions, PROC_KEYS: PROC_KEYS.slice(), el: container, listed: listed,
             formats: function () { return [].map.call($("ifFormat").options, function (x) { return x.value; }); } };
}
    return mountSaveBlock;
})();

const ImageForgeUI = Object.assign({ init: init, mountSaveBlock: mountSaveBlock, mountBackground: mountBackground, SAVE_POPULAR_FORMATS: POPULAR_FORMATS }, ImageForge);

export default ImageForgeUI;
export { init, mountSaveBlock, mountBackground, POPULAR_FORMATS as SAVE_POPULAR_FORMATS };
export {
    setUrls, ensureMagick, toPDF, toSVG, engine, encode, exportFile, mimeFor, decodeImage, listExportFormats,
    isNativeOnly, NATIVE_ONLY_FORMATS, listColorNames, APP,
    NAMED_COLORS, listNamedColors, namedColorTexts, findNamedColor, textFontData,
    Background, openImageFile, isSvg, IMAGE_ACCEPT, saveFile
} from "./image-forge.js";
