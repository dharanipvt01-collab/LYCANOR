import fs from "node:fs";
import path from "node:path";
import { assertNoPublicSecretExposure, SECRET_ENV_NAMES } from "../src/lib/env";

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile() && /\.(js|mjs|json|html|css|txt|map)$/i.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function main(): void {
  assertNoPublicSecretExposure(process.env);

  const nextStaticDir = path.resolve(process.cwd(), ".next", "static");
  if (!fs.existsSync(nextStaticDir)) {
    console.log("No .next/static directory found; env prefix check passed.");
    return;
  }

  const secretValues: Array<{ name: string; value: string }> = [];
  for (const name of SECRET_ENV_NAMES) {
    const val = process.env[name]?.trim();
    if (val && val.length >= 12) {
      secretValues.push({ name, value: val });
    }
  }

  const forbiddenClientStrings = ["LYCA_INTERNAL_SYSTEM_GUARD_V1", "/api/ops/", "/ops/"];

  const files = walkFiles(nextStaticDir);
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    for (const secret of secretValues) {
      if (content.includes(secret.value)) {
        throw new Error(`Exposed secret value for ${secret.name} found in client bundle: ${file}`);
      }
    }
    for (const marker of forbiddenClientStrings) {
      if (content.includes(marker)) {
        throw new Error(`Restricted server marker (${marker}) leaked into client bundle: ${file}`);
      }
    }
    if (file.endsWith(".map")) {
      throw new Error(`Production client source map detected in .next/static: ${file}`);
    }
  }

  console.log(`Bundle secret scan passed across ${files.length} static client assets.`);
}

main();
