import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script\\s*>/gi)];
let checked = 0;
for (const match of scripts) {
  const source = match[1].trim();
  if (!source) continue;
  new vm.Script(source, { filename: "index.html:inline-script-" + (++checked) });
}
if (!checked) throw new Error("No inline JavaScript found in index.html");
process.stdout.write(`Syntax OK: ${checked} inline script(s) checked.\\n`);
