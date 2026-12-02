import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const PORT = 3199;
const ORIGIN = `http://127.0.0.1:${PORT}`;

async function waitForServer(): Promise<void> {
  let lastInfo = "no attempt";
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`${ORIGIN}/robots.txt`);
      lastInfo = `status=${res.status}`;
      if (res.status === 200) {
        return;
      }
    } catch (err) {
      lastInfo = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Production server did not become ready on time (${lastInfo})`);
}

async function run(): Promise<void> {
  const nextCli = require.resolve("next/dist/bin/next");
  const child = spawn(process.execPath, [nextCli, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      DEBUG: "false",
      APP_ORIGIN: ORIGIN,
      ALLOWED_ORIGINS: ORIGIN,
      DATABASE_URL: "postgresql://lycanor_app:probe_placeholder@localhost:5432/lycanor",
      AUTH_SECRET: "probe_only_secret_minimum_32_characters_long_0001",
      MFA_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      EMAIL_PROVIDER: "console",
      EMAIL_FROM: "no-reply@example.com",
      STORAGE_PROVIDER: "s3",
      S3_ENDPOINT: "https://example.r2.cloudflarestorage.com",
      S3_BUCKET: "lycanor-private",
      S3_ACCESS_KEY_ID: "probe_key",
      S3_SECRET_ACCESS_KEY: "probe_secret",
      LYCA_PROVIDER: "mock"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  let stdoutLog = "";
  let stderrLog = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutLog += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderrLog += chunk.toString();
  });

  try {
    await waitForServer();

    // 1. Live security headers and metadata scan across all non-DB public routes
    for (const route of ["/", "/request-project", "/login", "/signup", "/privacy", "/terms"]) {
      const res = await fetch(`${ORIGIN}${route}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      const html = await res.text();
      const csp = res.headers.get("content-security-policy") ?? "";
      assert.ok(csp.includes("default-src 'self'"), `Missing default-src in CSP on ${route}`);
      assert.ok(csp.includes("frame-ancestors 'none'"), `Missing frame-ancestors in CSP on ${route}`);
      assert.ok(!csp.includes("'unsafe-inline'"), `Unexpected unsafe-inline in production CSP on ${route}`);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      assert.ok(res.headers.get("strict-transport-security")?.includes("max-age="));
      assert.ok(res.headers.get("permissions-policy")?.includes("camera=()"));
      assert.equal(res.headers.get("x-powered-by"), null);

      assert.ok(!html.includes("Create Next App"), `Default title leaked on ${route}`);
      assert.ok(!/name=["']generator["']/i.test(html), `Generator tag found on ${route}`);
      assert.ok(!/Made with AI/i.test(html), `AI badge text found on ${route}`);
      assert.ok(html.includes('property="og:title"'), `Missing og:title on ${route}`);
      assert.ok(html.includes("/privacy"), `Privacy link missing on ${route}`);
      assert.ok(html.includes("/terms"), `Terms link missing on ${route}`);
      assert.ok(!html.includes("/ops"), `Restricted /ops path found in HTML on ${route}`);
    }

    // Verify 500 error boundary on DB-backed /services without local Postgres leaks zero internals
    const svcRes = await fetch(`${ORIGIN}/services`);
    assert.ok(svcRes.status === 200 || svcRes.status === 500, `Unexpected /services status ${svcRes.status}`);
    const svcBody = await svcRes.text();
    assert.ok(!svcBody.includes("ECONNREFUSED"));
    assert.ok(!svcBody.includes("postgresql://"));
    assert.ok(!svcBody.includes("probe_placeholder"));

    // 2. Exposed-file & hidden route checks
    const exposedPaths = [
      "/.env",
      "/.env.example",
      "/.git/HEAD",
      "/.git/config",
      "/package.json",
      "/tsconfig.json",
      "/next.config.ts",
      "/scripts/db-roles.sql",
      "/_next/static/chunks/main.js.map",
      "/admin",
      "/wp-admin",
      "/debug",
      "/ops",
      "/nonexistent-route-404"
    ];
    for (const p of exposedPaths) {
      const probe = await fetch(`${ORIGIN}${p}`);
      assert.equal(probe.status, 404, `Expected 404 for ${p}, got ${probe.status}`);
    }

    // 3. Live CORS check from disallowed origin
    const evilCors = await fetch(`${ORIGIN}/api/health`, {
      headers: { Origin: "https://evil.example" }
    });
    assert.equal(evilCors.status, 403);
    assert.equal(evilCors.headers.get("access-control-allow-origin"), null);

    const evilPreflight = await fetch(`${ORIGIN}/api/health`, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" }
    });
    assert.equal(evilPreflight.status, 403);

    // 4. Launch assets: robots.txt, sitemap.xml, favicon.ico, icon.svg, apple-icon.png, manifest.webmanifest
    assert.equal((await fetch(`${ORIGIN}/robots.txt`)).status, 200);
    assert.equal((await fetch(`${ORIGIN}/sitemap.xml`)).status, 200);
    assert.equal((await fetch(`${ORIGIN}/favicon.ico`)).status, 200);
    assert.equal((await fetch(`${ORIGIN}/icon.svg`)).status, 200);
    assert.equal((await fetch(`${ORIGIN}/apple-icon.png`)).status, 200);
    assert.equal((await fetch(`${ORIGIN}/manifest.webmanifest`)).status, 200);

    console.log("LIVE_PROD_PROBE_PASS: 7 public routes, headers, CSP, CORS, 14 exposed-file 404s, robots, sitemap, and icons verified.");
  } catch (err) {
    console.error("Probe stdout:", stdoutLog);
    console.error("Probe stderr:", stderrLog);
    throw err;
  } finally {
    child.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
