import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: "AWS Access Key", regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "GitHub Token", regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g },
  { name: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { name: "Stripe Live Key", regex: /\bsk_live_[A-Za-z0-9]{16,}\b/g },
  { name: "Resend API Key", regex: /\bre_[A-Za-z0-9_]{16,}\b/g },
  { name: "Google API Key", regex: /\bAIza[0-9A-Za-z\-_]{35}\b/g }
];

const IGNORE_FILES = new Set([".env.example", ".gitleaks.toml", "package-lock.json"]);

function scanContent(label: string, content: string): string[] {
  const findings: string[] = [];
  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(content)) {
      findings.push(`${name} matched in ${label}`);
    }
  }
  return findings;
}

function main(): void {
  const findings: string[] = [];

  // 1. Check git tracked files and untracked non-ignored workspace files
  const trackedRaw = execFileSync("git", ["ls-files"], { encoding: "utf8" });
  const otherRaw = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], {
    encoding: "utf8"
  });
  const trackedFiles = Array.from(
    new Set(
      `${trackedRaw}\n${otherRaw}`
        .split(/\r?\n/)
        .map((f) => f.trim())
        .filter(Boolean)
    )
  );

  for (const file of trackedFiles) {
    if (file === ".env" || /^\.env\./.test(path.basename(file)) && file !== ".env.example") {
      findings.push(`Tracked env file in git: ${file}`);
      continue;
    }
    if (IGNORE_FILES.has(file) || file.startsWith("tests/")) {
      continue;
    }
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      findings.push(...scanContent(`tracked:${file}`, fs.readFileSync(file, "utf8")));
    }
  }

  // 2. Check full git commit history if commits exist
  let hasCommits = false;
  try {
    execFileSync("git", ["rev-parse", "--verify", "HEAD"], { stdio: "ignore" });
    hasCommits = true;
  } catch {
    hasCommits = false;
  }

  if (hasCommits) {
    const historyPatch = execFileSync("git", ["log", "-p", "--all"], {
      encoding: "utf8",
      maxBuffer: 50 * 1024 * 1024
    });
    findings.push(...scanContent("git_history", historyPatch));
  }

  if (findings.length > 0) {
    throw new Error(`Secret scan failed:\n${findings.join("\n")}`);
  }

  console.log(
    `Secret pattern scan passed: ${trackedFiles.length} tracked files checked, git commits present=${hasCommits}, 0 secrets found.`
  );
}

main();
