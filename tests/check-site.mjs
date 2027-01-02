/* Site checks: node tests/check-site.mjs
   - every local link, image, script and stylesheet exists (exact letter case)
   - every script parses
   - no private key has been committed
   - the price shown on the shop page matches shop.js */

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(root.length + 1).replaceAll("\\", "/"))
    .filter((f) => !/^(\.git|functions|tests)\//.test(f) && !f.includes("node_modules"));
const known = new Set(files);
const read = (f) => readFileSync(join(root, f), "utf8");
const problems = [];

for (const file of files.filter((f) => /\.(html|css)$/.test(f))) {
    const source = read(file).replace(/<!--[\s\S]*?-->/g, "");
    const refs = file.endsWith(".html")
        ? [...source.matchAll(/<(?:a|img|script|link|source)\b[^>]*?\s(?:href|src)="([^"]+)"/g)].map((m) => m[1])
        : [];
    refs.push(...[...source.matchAll(/url\(["']?(\/[^"')]+)/g)].map((m) => m[1]));
    for (const ref of refs) {
        if (/^([a-z][a-z0-9+.-]*:|\/\/|#|\$\{)/i.test(ref)) continue;
        const path = decodeURIComponent(ref.split(/[?#]/)[0]);
        if (!path || path === "/") continue;
        const target = path.startsWith("/") ? path.slice(1) : posix.join(posix.dirname(file), path);
        if (!known.has(target) && !known.has(`${target}.html`)) {
            problems.push(`${file}: missing ${ref}`);
        }
    }
}

for (const file of files.filter((f) => f.endsWith(".js"))) {
    const module = /^\s*(import|export)\s/m.test(read(file));
    try {
        execFileSync(process.execPath, [`--input-type=${module ? "module" : "commonjs"}`, "--check"],
            { input: read(file), stdio: ["pipe", "ignore", "pipe"] });
    } catch (error) {
        problems.push(`${file}: does not parse\n${String(error.stderr).slice(0, 300)}`);
    }
}

for (const file of files.filter((f) => /\.(js|html|json|md|txt)$/.test(f))) {
    if (/-----BEGIN [A-Z ]*PRIVATE KEY|RAZORPAY_KEY_SECRET\s*[:=]\s*["'][^"']+|"private_key"\s*:/.test(read(file))) {
        problems.push(`${file}: looks like it contains a private key`);
    }
}

const jsPrice = /LIST_PRICE = (\d+)/.exec(read("shop.js"));
const pagePrice = /id="checkoutPrice">&#8377;(\d+)</.exec(read("shop.html"));
if (!jsPrice || !pagePrice || Number(jsPrice[1]) !== Number(pagePrice[1]) * 100) {
    problems.push("shop.js and shop.html show different prices");
}

if (!existsSync(join(root, "vercel.json")) || !JSON.parse(read("vercel.json")).headers) {
    problems.push("vercel.json is missing its security headers");
}

console.log(problems.length ? problems.join("\n") : `OK: ${files.length} files checked`);
process.exit(problems.length ? 1 : 0);
