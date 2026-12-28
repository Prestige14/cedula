import fs from "node:fs";
import path from "node:path";

const src = path.resolve("node_modules", "@zama-fhe", "sdk", "dist", "esm", "encrypt.worker.js");
const dstDir = path.resolve("public");
const dst = path.join(dstDir, "encrypt.worker.js");

if (!fs.existsSync(src)) {
  console.warn(`[copy-worker] Source worker not found at ${src}; skipping.`);
  process.exit(0);
}

fs.mkdirSync(dstDir, { recursive: true });
fs.copyFileSync(src, dst);
console.log(`[copy-worker] Copied encrypt.worker.js -> public/encrypt.worker.js`);
