// Checks the package without a browser: syntax of the module, package.json, and the types (npm test).
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const fail = (m) => { console.error("FAIL " + m); process.exitCode = 1; };
execFileSync(process.execPath, ["--check", "src/image-forge.js"], { stdio: "inherit" });
for (const f of [pkg.exports["."].import, pkg.exports["."].types, "README.md", "LICENSE"]) if (!existsSync(f)) fail("missing " + f);
const src = readFileSync("src/image-forge.js", "utf8");
if (!/export\s+default\b/.test(src)) fail("no default export");
const v = (src.match(/version:\s*"([\d.]+)"/) || src.slice(0, 600).match(/\bv(\d+\.\d+\.\d+)\b/) || [])[1];
if (v && v !== pkg.version) fail(`version ${v} in the code, ${pkg.version} in package.json`);
console.log(process.exitCode ? "problems found" : "ok: image-forge " + pkg.version);
