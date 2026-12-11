import { cpSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { NextConfig } from "next";

// MathJax loads its extensions and fonts by URL, so they have to be served as public files.
function publishMathJax(): void {
  const fromApp = createRequire(path.join(import.meta.dirname, "package.json"));
  const mathjax = path.dirname(fromApp.resolve("mathjax/package.json"));
  const font = path.dirname(
    createRequire(path.join(mathjax, "package.json")).resolve(
      "@mathjax/mathjax-newcm-font/package.json",
    ),
  );
  const target = path.join(import.meta.dirname, "public/mathjax");
  for (const [from, to, entries] of [
    [mathjax, "mathjax", ["tex-svg.js", "input", "a11y", "LICENSE"]],
    [font, "mathjax-newcm-font", ["svg.js", "svg"]],
  ] as const) {
    for (const entry of entries) {
      cpSync(path.join(from, entry), path.join(target, to, entry), { recursive: true });
    }
  }
}

publishMathJax();

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@bhashacheck/contracts", "@bhashacheck/rsml-format"],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default config;
