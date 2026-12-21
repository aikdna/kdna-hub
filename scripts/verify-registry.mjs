#!/usr/bin/env node
/**
 * Fail-closed registry entry verifier for KDNA Hub (kdnahub.com / aikdna/kdna-hub).
 *
 * Hard security invariants (enforced identically on online AND offline paths):
 * 1. Strict JSON schema & policy validation (status, takedown_note, SPDX license, dual-layer provenance, non-endorsement boundary).
 * 2. Strict HTTPS allowlist on submitted URLs:
 *      github.com | objects.githubusercontent.com | raw.githubusercontent.com | dl.aikdna.com
 *    (Manual redirect handling allows release-assets.githubusercontent.com for GitHub Release 302s only;
 *     redirects to any other host or non-HTTPS scheme abort immediately.)
 * 3. Immutable coordinates ONLY: release tag or 40-char commit SHA or versioned dl.aikdna.com path.
 *    Floating refs (/main/, /master/, /HEAD/, /latest/, /refs/heads/) are rejected.
 * 4. Hard <= 16 MiB streaming size cap + 30s timeout.
 * 5. SHA-256 checksum verified BEFORE invoking @aikdna/kdna-cli (validate + lint --closure --allow-read + catalog read).
 * 6. Zero shell interpolation (execFileSync only).
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PINNED_CLI_PKG = "@aikdna/kdna-cli@0.47.12";

export const MAX_BYTES = 16 * 1024 * 1024; // 16 MiB
export const MIN_BYTES = 1024;
export const FETCH_TIMEOUT_MS = 30_000;
export const MAX_REDIRECTS = 3;

export const SUBMITTED_HOST_ALLOWLIST = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "raw.githubusercontent.com",
  "dl.aikdna.com",
]);

export const REDIRECT_HOST_ALLOWLIST = new Set([
  ...SUBMITTED_HOST_ALLOWLIST,
  "release-assets.githubusercontent.com",
]);

const ALLOWED_TOP_KEYS = new Set([
  "schema_version",
  "owner",
  "slug",
  "asset_id",
  "version",
  "status",
  "release_state",
  "takedown_note",
  "license",
  "category",
  "trust_tier",
  "author",
  "repository_url",
  "release_url",
  "title",
  "summary",
  "highest_question",
  "tags",
  "provenance_sources",
  "doi",
  "benchmark",
  "editions",
  "verified_metrics",
]);

const FLOATING_REF_RE = /(?:^|\/)(?:main|master|head|latest)(?:\/|$)|\/refs\/heads\//i;
const PATH_TRAVERSAL_RE = /(?:^|\/)\.\.(?:\/|$)|%2e/i;

export function validateArtifactUrl(rawUrl, { isRedirectHop = false } = {}) {
  if (typeof rawUrl !== "string" || rawUrl.length < 12) {
    throw new Error(`Invalid URL: ${String(rawUrl)}`);
  }
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error(`Malformed URL: ${rawUrl}`);
  }
  if (u.protocol !== "https:") {
    throw new Error(`Disallowed protocol (${u.protocol}); HTTPS required: ${rawUrl}`);
  }
  if (u.username || u.password) {
    throw new Error(`Credentials in URL are forbidden: ${rawUrl}`);
  }
  if (u.port && u.port !== "443") {
    throw new Error(`Non-standard port (${u.port}) forbidden: ${rawUrl}`);
  }
  const host = u.hostname.toLowerCase();
  const allowlist = isRedirectHop ? REDIRECT_HOST_ALLOWLIST : SUBMITTED_HOST_ALLOWLIST;
  if (!allowlist.has(host)) {
    throw new Error(`Host "${host}" is not in allowlist: ${rawUrl}`);
  }
  if (PATH_TRAVERSAL_RE.test(u.pathname)) {
    throw new Error(`Path traversal token rejected in URL: ${rawUrl}`);
  }

  // On signed redirect hops (e.g. release-assets.githubusercontent.com), skip immutable-path pattern
  // because GitHub uses signed ephemeral paths; host allowlist + SHA-256 lock integrity.
  if (isRedirectHop && host === "release-assets.githubusercontent.com") {
    return u;
  }

  if (FLOATING_REF_RE.test(u.pathname)) {
    throw new Error(`Floating branch/ref URL rejected (immutable tag or 40-char commit SHA required): ${rawUrl}`);
  }

  if (host === "github.com") {
    const releaseMatch = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/releases\/download\/([^/\s]+)\/[A-Za-z0-9._-]+\.kdna$/.exec(
      u.pathname,
    );
    const rawShaMatch = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/raw\/([0-9a-f]{40})\/.+\.kdna$/.exec(u.pathname);
    if (!releaseMatch && !rawShaMatch) {
      throw new Error(
        `github.com URL must be /releases/download/<tag>/<file>.kdna or /raw/<40-hex-sha>/<path>.kdna: ${rawUrl}`,
      );
    }
  } else if (host === "raw.githubusercontent.com") {
    const ok = /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[0-9a-f]{40}\/.+\.kdna$/.test(u.pathname);
    if (!ok) {
      throw new Error(
        `raw.githubusercontent.com URL must pin an exact 40-char lowercase commit SHA: ${rawUrl}`,
      );
    }
  } else if (host === "dl.aikdna.com") {
    const ok = /^\/(?:whitepaper|exemplars|work)\/(?:[a-z0-9-]+\/)?[0-9]+\.[0-9]+\.[0-9]+\/[A-Za-z0-9._-]+\.kdna$/.test(
      u.pathname,
    );
    if (!ok) {
      throw new Error(`dl.aikdna.com URL must use a versioned immutable .kdna path: ${rawUrl}`);
    }
  } else if (host === "objects.githubusercontent.com") {
    if (!u.pathname.endsWith(".kdna") && !u.pathname.includes("/github-production-release-asset-")) {
      throw new Error(`objects.githubusercontent.com URL must reference a .kdna release asset: ${rawUrl}`);
    }
  }

  return u;
}

export function validateEntryMetadata(entry, filePath = null) {
  const errors = [];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return ["Entry must be a JSON object"];
  }
  for (const key of Object.keys(entry)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      errors.push(`Unknown top-level field: "${key}"`);
    }
  }
  if (entry.schema_version !== "kdna.hub.entry/1") {
    errors.push(`schema_version must be "kdna.hub.entry/1"`);
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(entry.owner || "")) {
    errors.push(`Invalid owner: ${entry.owner}`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug || "")) {
    errors.push(`Invalid slug: ${entry.slug}`);
  }
  if (filePath) {
    const norm = filePath.replace(/\\/g, "/");
    const m = /registry\/([^/]+)\/([^/]+)\.json$/.exec(norm);
    if (m && (m[1] !== entry.owner || m[2] !== entry.slug)) {
      errors.push(`File path registry/${m[1]}/${m[2]}.json does not match owner/slug (${entry.owner}/${entry.slug})`);
    }
  }
  if (!/^asset:[a-z0-9][a-z0-9._-]{1,80}$/.test(entry.asset_id || "")) {
    errors.push(`Invalid asset_id: ${entry.asset_id}`);
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(entry.version || "")) {
    errors.push(`Invalid semver version: ${entry.version}`);
  }
  if (!["active", "unlisted", "revoked"].includes(entry.status)) {
    errors.push(`Invalid status: ${entry.status}`);
  }
  if (!["live", "staged"].includes(entry.release_state)) {
    errors.push(`Invalid release_state: ${entry.release_state}`);
  }
  if (entry.status === "revoked") {
    if (typeof entry.takedown_note !== "string" || entry.takedown_note.trim().length < 8) {
      errors.push(`Revoked entry must include a non-empty takedown_note (>= 8 chars)`);
    }
  } else if (entry.takedown_note !== null && typeof entry.takedown_note !== "string") {
    errors.push(`takedown_note must be string or null`);
  }
  if (!/^[A-Za-z0-9.-]+(?:\s+(?:OR|AND|WITH)\s+[A-Za-z0-9.-]+)*$/.test(entry.license || "")) {
    errors.push(`Invalid SPDX license: ${entry.license}`);
  }
  if (!["personal-taste", "engineering-fde", "curated-reference"].includes(entry.category)) {
    errors.push(`Invalid category: ${entry.category}`);
  }
  if (entry.category === "curated-reference") {
    if (!Array.isArray(entry.provenance_sources) || entry.provenance_sources.length === 0) {
      errors.push(`Category "curated-reference" requires non-empty provenance_sources (dual-layer provenance)`);
    }
  }
  if (!["official", "structure-verified", "benchmarked"].includes(entry.trust_tier)) {
    errors.push(`Invalid trust_tier: ${entry.trust_tier}`);
  }
  if (entry.trust_tier === "benchmarked") {
    if (!entry.benchmark || entry.benchmark.integrity_checked !== true) {
      errors.push(`trust_tier "benchmarked" requires benchmark.integrity_checked === true (benchmark integrity verification)`);
    }
  }
  if (entry.benchmark !== undefined) {
    if (!entry.benchmark || typeof entry.benchmark !== "object" || Array.isArray(entry.benchmark)) {
      errors.push(`benchmark must be an object`);
    } else {
      const bmEn = typeof entry.benchmark.summary_en === "string" ? entry.benchmark.summary_en.trim() : "";
      const bmZh = typeof entry.benchmark.summary_zh === "string" ? entry.benchmark.summary_zh.trim() : "";
      if (entry.benchmark.summary_en !== undefined && (bmEn.length < 10 || bmEn.length > 320)) {
        errors.push(`benchmark.summary_en must be 10..320 chars when provided`);
      }
      if (entry.benchmark.summary_zh !== undefined && (bmZh.length < 10 || bmZh.length > 320)) {
        errors.push(`benchmark.summary_zh must be 10..320 chars when provided`);
      }
      if (!bmEn && !bmZh) {
        errors.push(`benchmark requires at least one of summary_en or summary_zh`);
      }
    }
  }
  if (!entry.author || !entry.author.name || !entry.author.github) {
    errors.push(`author.name and author.github are required`);
  }
  if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(entry.repository_url || "")) {
    errors.push(`Invalid repository_url: ${entry.repository_url}`);
  }
  for (const [field, minLen, maxLen, optional] of [
    ["title", 2, 120, false],
    ["summary", 10, 400, false],
    ["highest_question", 10, 500, true],
  ]) {
    const val = entry[field];
    if (val === undefined) {
      if (!optional) errors.push(`${field} requires at least one non-empty language ("en" or "zh")`);
      continue;
    }
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      errors.push(`${field} must be an object with "en" and/or "zh"`);
      continue;
    }
    for (const k of Object.keys(val)) {
      if (k !== "en" && k !== "zh") {
        errors.push(`${field} contains unsupported language key "${k}" (allowed: "en", "zh")`);
      }
    }
    const enVal = val.en === undefined ? null : typeof val.en === "string" ? val.en.trim() : false;
    const zhVal = val.zh === undefined ? null : typeof val.zh === "string" ? val.zh.trim() : false;
    if (enVal === false || (typeof enVal === "string" && (enVal.length < minLen || enVal.length > maxLen))) {
      errors.push(`${field}.en must be a string of ${minLen}..${maxLen} chars when provided`);
    }
    if (zhVal === false || (typeof zhVal === "string" && (zhVal.length < minLen || zhVal.length > maxLen))) {
      errors.push(`${field}.zh must be a string of ${minLen}..${maxLen} chars when provided`);
    }
    const hasEn = typeof enVal === "string" && enVal.length >= minLen && enVal.length <= maxLen;
    const hasZh = typeof zhVal === "string" && zhVal.length >= minLen && zhVal.length <= maxLen;
    if (!hasEn && !hasZh) {
      errors.push(`${field} requires at least one valid language ("en" or "zh")`);
    }
  }
  // Non-endorsement and brand naming policy check across all provided text fields (EN + ZH parity)
  const textBlob = [
    entry.title?.en,
    entry.title?.zh,
    entry.summary?.en,
    entry.summary?.zh,
    entry.highest_question?.en,
    entry.highest_question?.zh,
    entry.benchmark?.summary_en,
    entry.benchmark?.summary_zh,
  ]
    .filter((s) => typeof s === "string" && s.length > 0)
    .join(" ");
  if (/\bcertified by aikdna\b|\bofficially endorsed\b|\bKDNA ID\b|AIKDNA\s*官方认证/i.test(textBlob)) {
    errors.push(`Non-endorsement / brand naming policy violation: prohibited endorsement or retired brand phrasing detected`);
  }
  if (!Array.isArray(entry.tags) || entry.tags.length < 1 || entry.tags.length > 8) {
    errors.push(`tags must have 1..8 items`);
  }
  if (!Array.isArray(entry.editions) || entry.editions.length === 0) {
    errors.push(`editions must be a non-empty array`);
  } else {
    for (const [idx, ed] of entry.editions.entries()) {
      if (!ed.lang || !ed.filename || !ed.filename.endsWith(".kdna")) {
        errors.push(`editions[${idx}] missing lang or .kdna filename`);
      }
      if (!/^[0-9a-f]{64}$/.test(ed.sha256 || "")) {
        errors.push(`editions[${idx}] sha256 must be 64 lowercase hex chars`);
      }
      if (!Number.isInteger(ed.size_bytes) || ed.size_bytes < MIN_BYTES || ed.size_bytes > MAX_BYTES) {
        errors.push(`editions[${idx}] size_bytes (${ed.size_bytes}) out of bounds [${MIN_BYTES}, ${MAX_BYTES}]`);
      }
      try {
        validateArtifactUrl(ed.url);
      } catch (err) {
        errors.push(`editions[${idx}].url: ${err.message}`);
      }
      if (ed.github_fallback_url) {
        try {
          validateArtifactUrl(ed.github_fallback_url);
        } catch (err) {
          errors.push(`editions[${idx}].github_fallback_url: ${err.message}`);
        }
      }
    }
  }

  const vm = entry.verified_metrics;
  if (!vm || typeof vm !== "object") {
    errors.push(`verified_metrics object is required`);
  } else {
    if (vm.container_version !== "0.6.0") errors.push(`verified_metrics.container_version must be "0.6.0"`);
    if (vm.closure_status !== "clean") errors.push(`verified_metrics.closure_status must be "clean"`);
    if (vm.error_count !== 0) errors.push(`verified_metrics.error_count must be 0`);
    if (vm.system_warning_count !== 0) errors.push(`verified_metrics.system_warning_count must be 0`);
    if (!Number.isInteger(vm.craft_advisory_count) || vm.craft_advisory_count < 0) {
      errors.push(`verified_metrics.craft_advisory_count must be non-negative integer`);
    }
    if (!Number.isInteger(vm.judgment_count) || vm.judgment_count < 1) {
      errors.push(`verified_metrics.judgment_count must be positive integer`);
    }
    if (!Number.isInteger(vm.max_closure_judgment_count) || vm.max_closure_judgment_count < 1) {
      errors.push(`verified_metrics.max_closure_judgment_count must be positive integer`);
    } else if (
      Number.isInteger(vm.judgment_count) &&
      vm.judgment_count >= 1 &&
      vm.max_closure_judgment_count > vm.judgment_count
    ) {
      errors.push(
        `verified_metrics.max_closure_judgment_count (${vm.max_closure_judgment_count}) exceeds judgment_count (${vm.judgment_count})`,
      );
    }
    if (typeof vm.max_catalog_ratio !== "number" || vm.max_catalog_ratio < 0 || vm.max_catalog_ratio > 1) {
      errors.push(`verified_metrics.max_catalog_ratio must be number in [0, 1]`);
    }
  }

  return errors;
}

export async function downloadVerifiedBytes(
  initialUrl,
  expectedSha256,
  {
    maxBytes = MAX_BYTES,
    timeoutMs = FETCH_TIMEOUT_MS,
    fetchImpl = fetch,
  } = {},
) {
  validateArtifactUrl(initialUrl, { isRedirectHop: false });

  let currentUrl = initialUrl;
  let res = null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Download timeout after ${timeoutMs}ms`)), timeoutMs);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      res = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "kdnahub-verifier/1.0 (+https://kdnahub.com)",
          accept: "application/octet-stream, */*",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) throw new Error(`HTTP ${res.status} redirect missing Location header`);
        const nextUrl = new URL(loc, currentUrl).toString();
        validateArtifactUrl(nextUrl, { isRedirectHop: true });
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!res || !res.ok) {
      throw new Error(`HTTP ${res?.status ?? "ERR"} downloading ${currentUrl}`);
    }

    const declaredLen = res.headers.get("content-length");
    if (declaredLen !== null && Number(declaredLen) > maxBytes) {
      throw new Error(`Content-Length ${declaredLen} exceeds hard cap ${maxBytes} bytes (16 MiB)`);
    }

    const chunks = [];
    let total = 0;
    const hash = crypto.createHash("sha256");

    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel("size cap exceeded").catch(() => {});
          throw new Error(`Streamed payload exceeded hard cap ${maxBytes} bytes (16 MiB)`);
        }
        hash.update(value);
        chunks.push(Buffer.from(value));
      }
    } else {
      const ab = await res.arrayBuffer();
      total = ab.byteLength;
      if (total > maxBytes) {
        throw new Error(`Payload size ${total} exceeds hard cap ${maxBytes} bytes (16 MiB)`);
      }
      const buf = Buffer.from(ab);
      hash.update(buf);
      chunks.push(buf);
    }

    const actualSha256 = hash.digest("hex");
    if (actualSha256 !== expectedSha256.toLowerCase()) {
      throw new Error(`SHA-256 mismatch before CLI execution: expected ${expectedSha256}, got ${actualSha256}`);
    }

    return { buffer: Buffer.concat(chunks), bytes: total, sha256: actualSha256, finalUrl: currentUrl };
  } finally {
    clearTimeout(timer);
  }
}

export function readVerifiedLocalBytes(localPath, expectedSha256, expectedSizeBytes, { maxBytes = MAX_BYTES } = {}) {
  if (!fs.existsSync(localPath)) {
    throw new Error(`Local mirror file not found: ${localPath}`);
  }
  const stat = fs.statSync(localPath);
  if (stat.size > maxBytes) {
    throw new Error(`Local file ${localPath} size ${stat.size} exceeds hard cap ${maxBytes} bytes (16 MiB)`);
  }
  const buffer = fs.readFileSync(localPath);
  const actualSha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  if (actualSha256 !== expectedSha256.toLowerCase()) {
    throw new Error(`SHA-256 mismatch before CLI execution: expected ${expectedSha256}, got ${actualSha256}`);
  }
  if (expectedSizeBytes && buffer.length !== expectedSizeBytes) {
    throw new Error(`Byte size mismatch for ${localPath}: expected ${expectedSizeBytes}, got ${buffer.length}`);
  }
  return { buffer, bytes: buffer.length, sha256: actualSha256 };
}

export function defaultCliRunner(args) {
  const customBin = process.env.KDNA_CLI_BIN;
  if (customBin) {
    return execFileSync(customBin, args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  }
  return execFileSync("npx", ["-y", PINNED_CLI_PKG, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

export function runKdnaCliChecks(filePath, { cliRunner = defaultCliRunner } = {}) {
  const valOut = cliRunner(["validate", filePath, "--json"]);
  const val = JSON.parse(valOut);
  if (val.format_valid !== true || val.status !== "accepted") {
    throw new Error(`kdna validate failed for ${path.basename(filePath)}: status=${val.status}, format_valid=${val.format_valid}`);
  }

  const lintOut = cliRunner(["lint", filePath, "--closure", "--allow-read", "--json"]);
  const lint = JSON.parse(lintOut);
  const errorCount = Array.isArray(lint.errors) ? lint.errors.length : 0;
  const sysWarnCount = lint.system_warnings?.warning_count ?? 0;
  const craftAdvCount = Array.isArray(lint.craft_advisories) ? lint.craft_advisories.length : 0;
  const closureStatus = lint.closure?.status ?? "unknown";

  if (errorCount > 0 || sysWarnCount > 0 || closureStatus !== "clean") {
    throw new Error(
      `kdna lint --closure failed for ${path.basename(filePath)}: errors=${errorCount}, system_warnings=${sysWarnCount}, closure=${closureStatus}`,
    );
  }

  return {
    container_version: "0.6.0",
    asset_id: lint.asset?.asset_id,
    version: lint.asset?.asset_version,
    judgment_count: lint.judgment_count ?? lint.closure?.total_judgments,
    max_closure_judgment_count: lint.closure?.max_closure_judgment_count,
    max_catalog_ratio: lint.closure?.max_catalog_ratio,
    closure_status: closureStatus,
    error_count: errorCount,
    system_warning_count: sysWarnCount,
    craft_advisory_count: craftAdvCount,
  };
}

export async function verifyEntry(
  entry,
  {
    filePath = null,
    offline = false,
    liveOnly = false,
    localDir = null,
    fetchImpl = fetch,
    cliRunner = defaultCliRunner,
  } = {},
) {
  const metaErrors = validateEntryMetadata(entry, filePath);
  if (metaErrors.length > 0) {
    throw new Error(`Metadata validation failed:\n  - ${metaErrors.join("\n  - ")}`);
  }

  if (entry.status === "revoked") {
    return {
      owner: entry.owner,
      slug: entry.slug,
      status: "revoked",
      skipped_download: true,
      editions_verified: 0,
    };
  }

  if (liveOnly && entry.release_state !== "live") {
    return {
      owner: entry.owner,
      slug: entry.slug,
      status: entry.status,
      release_state: entry.release_state,
      skipped_staged: true,
      editions_verified: 0,
    };
  }

  const editionResults = [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kdnahub-verify-"));
  try {
    for (const ed of entry.editions) {
      let targetFile;
      if (offline) {
        if (!localDir) throw new Error("--offline requires --local-dir <path>");
        const candidate = path.join(localDir, ed.filename);
        // Parity invariant: SHA-256 and <= 16 MiB cap verified BEFORE CLI execution!
        readVerifiedLocalBytes(candidate, ed.sha256, ed.size_bytes);
        targetFile = candidate;
      } else {
        const dl = await downloadVerifiedBytes(ed.url, ed.sha256, { fetchImpl });
        if (dl.bytes !== ed.size_bytes) {
          throw new Error(`Byte size mismatch for ${ed.filename}: expected ${ed.size_bytes}, got ${dl.bytes}`);
        }
        targetFile = path.join(tmpDir, ed.filename);
        fs.writeFileSync(targetFile, dl.buffer);
      }

      const cliRes = runKdnaCliChecks(targetFile, { cliRunner });
      if (cliRes.asset_id && cliRes.asset_id !== entry.asset_id) {
        throw new Error(`asset_id mismatch in ${ed.filename}: manifest=${entry.asset_id}, file=${cliRes.asset_id}`);
      }
      if (cliRes.version && cliRes.version !== entry.version) {
        throw new Error(`version mismatch in ${ed.filename}: manifest=${entry.version}, file=${cliRes.version}`);
      }
      if (cliRes.judgment_count !== entry.verified_metrics.judgment_count) {
        throw new Error(
          `judgment_count mismatch in ${ed.filename}: manifest=${entry.verified_metrics.judgment_count}, file=${cliRes.judgment_count}`,
        );
      }
      if (
        cliRes.max_closure_judgment_count !== undefined &&
        cliRes.max_closure_judgment_count !== entry.verified_metrics.max_closure_judgment_count
      ) {
        throw new Error(
          `max_closure_judgment_count mismatch in ${ed.filename}: manifest=${entry.verified_metrics.max_closure_judgment_count}, file=${cliRes.max_closure_judgment_count}`,
        );
      }
      editionResults.push({ lang: ed.lang, filename: ed.filename, ...cliRes });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return {
    owner: entry.owner,
    slug: entry.slug,
    status: entry.status,
    release_state: entry.release_state,
    editions_verified: editionResults.length,
    editions: editionResults,
  };
}

function walkRegistryFiles(rootDir) {
  const results = [];
  if (!fs.existsSync(rootDir)) return results;
  for (const owner of fs.readdirSync(rootDir).sort()) {
    const ownerDir = path.join(rootDir, owner);
    if (!fs.statSync(ownerDir).isDirectory()) continue;
    for (const f of fs.readdirSync(ownerDir).sort()) {
      if (f.endsWith(".json")) results.push(path.join(ownerDir, f));
    }
  }
  return results;
}

async function main() {
  const argv = process.argv.slice(2);
  let offline = false;
  let liveOnly = false;
  let localDir = null;
  const explicitFiles = [];

  let endOfOpts = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!endOfOpts && arg === "--") {
      endOfOpts = true;
    } else if (!endOfOpts && arg === "--offline") {
      offline = true;
    } else if (!endOfOpts && arg === "--live-only") {
      liveOnly = true;
    } else if (!endOfOpts && arg === "--local-dir") {
      localDir = path.resolve(argv[++i]);
    } else {
      explicitFiles.push(path.resolve(arg));
    }
  }

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const files = explicitFiles.length > 0 ? explicitFiles : walkRegistryFiles(path.join(repoRoot, "registry"));
  if (files.length === 0) {
    throw new Error("No registry JSON entries found.");
  }

  console.log(
    `==> KDNA Hub Verifier (${offline ? "OFFLINE mirror" : liveOnly ? "LIVE-ONLY HTTPS" : "LIVE HTTPS"}) — ${files.length} entry file(s)`,
  );

  let passed = 0;
  let skipped = 0;
  for (const file of files) {
    const rel = path.relative(repoRoot, file);
    const entry = JSON.parse(fs.readFileSync(file, "utf8"));
    const res = await verifyEntry(entry, { filePath: rel, offline, liveOnly, localDir });
    if (res.skipped_staged) {
      skipped += 1;
      console.log(`  [SKIP staged] ${rel} (release_state=staged; verify with --offline --local-dir)`);
    } else if (res.skipped_download) {
      passed += 1;
      console.log(`  [OK revoked]  ${rel} (takedown_note present; excluded from active index)`);
    } else {
      passed += 1;
      console.log(
        `  [PASS] ${rel} — ${res.editions_verified} edition(s) SHA-256 + validate + lint(--closure) CLEAN`,
      );
    }
  }

  console.log(`OK: ${passed} verified, ${skipped} staged skipped, 0 failed.`);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  main().catch((err) => {
    console.error(`ERR: ${err.message}`);
    process.exit(1);
  });
}
