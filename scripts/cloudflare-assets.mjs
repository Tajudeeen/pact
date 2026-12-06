import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};
const assets = {};
function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) collect(path);
    else {
      const type = types[extname(path)];
      if (!type) throw new Error("Unsupported embedded asset: " + path);
      const urlPath = "/" + path.slice("dist/".length).replaceAll("\\", "/");
      const content = readFileSync(path, "utf8");
      // Reserve the Agent Card path until the generated JSON is available.
      if (urlPath === "/.well-known/agent-card.json" && content.trim() === "") continue;
      assets[urlPath] = { content, type };
    }
  }
}
collect("dist");
writeFileSync("cloudflare/assets.generated.json", JSON.stringify(assets));
console.log(
  "Embedded " +
    Object.keys(assets).length +
    " static assets for the testnet Worker.",
);
