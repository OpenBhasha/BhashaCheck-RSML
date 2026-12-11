import { readFile } from "node:fs/promises";
import path from "node:path";

export function readDoc(name: "api.md" | "openapi.json"): Promise<string> {
  return readFile(path.join(process.cwd(), "../../docs", name), "utf8");
}
