import fs from "node:fs";
import path from "node:path";

interface GateCheck {
  name: string;
  status: "PASS" | "BLOCKED";
  detail: string;
}

function checkLocalCodebase(): GateCheck[] {
  const checks: GateCheck[] = [];

  const requiredFiles = [
    "src/app/favicon.ico",
    "src/app/icon.svg",
    "src/app/apple-icon.png",
    "src/app/manifest.ts",
    "src/app/robots.ts",
    "src/app/sitemap.ts",
    "src/app/not-found.tsx",
    "src/app/error.tsx",
    "src/app/global-error.tsx",
    "src/app/privacy/page.tsx",
    "src/app/terms/page.tsx",
    "docs/BREACH_RESPONSE.md",
    "SECURITY_AUDIT.md"
  ];

  const missingFiles = requiredFiles.filter((f) => !fs.existsSync(path.resolve(process.cwd(), f)));
  checks.push({
    name: "Required launch files and legal/error pages",
    status: missingFiles.length === 0 ? "PASS" : "BLOCKED",
    detail: missingFiles.length === 0 ? `${requiredFiles.length} files present` : `Missing: ${missingFiles.join(", ")}`
  });

  const privacyText = fs.readFileSync(path.resolve(process.cwd(), "src/app/privacy/page.tsx"), "utf8");
  const termsText = fs.readFileSync(path.resolve(process.cwd(), "src/app/terms/page.tsx"), "utf8");
  const hasPlaceholders = privacyText.includes("[PLACEHOLDER") || termsText.includes("[PLACEHOLDER");
  checks.push({
    name: "Legal entity and privacy contact placeholders replaced",
    status: hasPlaceholders ? "BLOCKED" : "PASS",
    detail: hasPlaceholders
      ? "Found [PLACEHOLDER] markers in /privacy or /terms; fill entity and grievance contact details after lawyer review."
      : "No [PLACEHOLDER] markers remaining."
  });

  const appOrigin = process.env.APP_ORIGIN || "";
  const isHttpsDomain =
    appOrigin.startsWith("https://") && !appOrigin.includes("localhost") && !appOrigin.includes("127.0.0.1");
  checks.push({
    name: "Custom HTTPS domain configured (APP_ORIGIN)",
    status: isHttpsDomain ? "PASS" : "BLOCKED",
    detail: isHttpsDomain ? appOrigin : `Current APP_ORIGIN is '${appOrigin || "(unset)"}'`
  });

  const isLiveStorage = process.env.STORAGE_PROVIDER === "s3";
  checks.push({
    name: "Private remote object storage configured (STORAGE_PROVIDER=s3)",
    status: isLiveStorage ? "PASS" : "BLOCKED",
    detail: `STORAGE_PROVIDER=${process.env.STORAGE_PROVIDER || "(unset)"}`
  });

  const isLiveEmail = process.env.EMAIL_PROVIDER === "resend";
  checks.push({
    name: "Production transactional email configured (EMAIL_PROVIDER=resend)",
    status: isLiveEmail ? "PASS" : "BLOCKED",
    detail: `EMAIL_PROVIDER=${process.env.EMAIL_PROVIDER || "(unset)"}`
  });

  const hasBotProtection = Boolean(process.env.TURNSTILE_SECRET_KEY);
  checks.push({
    name: "Turnstile bot protection secret configured",
    status: hasBotProtection ? "PASS" : "BLOCKED",
    detail: hasBotProtection ? "TURNSTILE_SECRET_KEY set" : "TURNSTILE_SECRET_KEY not set"
  });

  const debugOff = process.env.DEBUG !== "true";
  checks.push({
    name: "DEBUG mode disabled",
    status: debugOff ? "PASS" : "BLOCKED",
    detail: `DEBUG=${process.env.DEBUG || "false"}`
  });

  return checks;
}

async function checkRemoteUrl(targetUrl: string): Promise<GateCheck[]> {
  const results: GateCheck[] = [];
  const parsed = new URL(targetUrl);
  if (parsed.protocol !== "https:") {
    results.push({
      name: "Deployed URL uses HTTPS",
      status: "BLOCKED",
      detail: `Target URL must use https:// (got ${parsed.protocol})`
    });
    return results;
  }

  const httpUrl = `http://${parsed.host}/`;
  const redirectRes = await fetch(httpUrl, { redirect: "manual" });
  const redirectsToHttps =
    redirectRes.status >= 301 &&
    redirectRes.status <= 308 &&
    (redirectRes.headers.get("location") || "").startsWith("https://");
  results.push({
    name: "HTTP redirects to HTTPS on custom domain",
    status: redirectsToHttps ? "PASS" : "BLOCKED",
    detail: `Status ${redirectRes.status}, Location=${redirectRes.headers.get("location") || "(none)"}`
  });

  const res = await fetch(targetUrl);
  const csp = res.headers.get("content-security-policy") || "";
  const hsts = res.headers.get("strict-transport-security") || "";
  results.push({
    name: "Remote security headers verified",
    status: res.status === 200 && csp.includes("default-src") && hsts.includes("max-age") ? "PASS" : "BLOCKED",
    detail: `Status ${res.status}, CSP=${Boolean(csp)}, HSTS=${Boolean(hsts)}`
  });

  return results;
}

async function main(): Promise<void> {
  const checks = checkLocalCodebase();
  const targetUrl = process.env.TARGET_URL?.trim();
  if (targetUrl) {
    checks.push(...(await checkRemoteUrl(targetUrl)));
  } else {
    checks.push({
      name: "Live custom domain HTTPS & header scan",
      status: "BLOCKED",
      detail: "Set TARGET_URL=https://your-domain.com to verify live deployment."
    });
  }

  for (const item of checks) {
    console.log(`[${item.status}] ${item.name} -> ${item.detail}`);
  }

  const strict = process.argv.includes("--strict");
  const blocked = checks.filter((c) => c.status === "BLOCKED");
  if (strict && blocked.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
