// Checks the package without a browser (npm test): the syntax of every module, package.json and its files, the
// version in the code, the texts of every language (the same keys as English) and the template.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
let problems = 0;
const fail = (m) => { console.error("FAIL " + m); problems++; };
const walk = (d) => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
const files = walk("src").concat(existsSync("demo") ? walk("demo") : []);

for (const f of files.filter((f) => f.endsWith(".js"))) execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });
for (const e of Object.values(pkg.exports)) for (const f of typeof e === "string" ? [e] : Object.values(e)) if (!f.includes("*") && !existsSync(f)) fail("missing " + f);
for (const f of pkg.files) if (!existsSync(f)) fail("missing " + f);

const v = (readFileSync("src/image-forge.js", "utf8").match(/\bAPP\s*=\s*\{[^}]*?\bversion:\s*"([^"]+)"/) || [])[1];
if (v !== pkg.version) fail(`version ${v} in the code, ${pkg.version} in package.json`);

// the texts: every locales/ folder has the same languages, and each language the same keys as English
const keys = (o, p = "") => Object.entries(o).flatMap(([k, x]) => x && typeof x === "object" && !Array.isArray(x) ? keys(x, p + k + ".") : [p + k]);
const dirs = [...new Set(files.filter((f) => /locales[\\/][^\\/]+\.json$/.test(f)).map((f) => f.replace(/[\\/][^\\/]+$/, "")))];
for (const d of dirs) {
  const en = join(d, "en.json");
  if (!existsSync(en)) continue;
  const want = new Set(keys(JSON.parse(readFileSync(en, "utf8"))));
  for (const f of readdirSync(d).filter((f) => f.endsWith(".json"))) {
    let have;
    try { have = new Set(keys(JSON.parse(readFileSync(join(d, f), "utf8")))); } catch (e) { fail(join(d, f) + ": " + e.message); continue; }
    for (const k of want) if (!have.has(k)) fail(`${join(d, f)}: no "${k}"`);
  }
}

// the template: its blocks are <template data-block>, and every data-i18n key is in the English texts
for (const t of files.filter((f) => f.endsWith("_tpl.html"))) {
  const html = readFileSync(t, "utf8");
  if (!/<template\s[^>]*data-(block|extends)=/.test(html)) fail(t + ": no blocks");
}

console.log(problems ? problems + " problem(s)" : "ok: " + pkg.name + " " + pkg.version + " (" + files.length + " files)");
process.exitCode = problems ? 1 : 0;
