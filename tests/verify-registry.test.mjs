import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  MAX_BYTES,
  PINNED_CLI_PKG,
  downloadVerifiedBytes,
  validateArtifactUrl,
  validateEntryMetadata,
  verifyEntry,
} from "../scripts/verify-registry.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadGenesis(slug) {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "registry", "aikdna", `${slug}.json`), "utf8"));
}

test("accepts valid immutable HTTPS URLs on allowlisted hosts", () => {
  assert.doesNotThrow(() =>
    validateArtifactUrl("https://dl.aikdna.com/whitepaper/2.1.0/kdna-whitepaper-2.1.0.en.kdna"),
  );
  assert.doesNotThrow(() =>
    validateArtifactUrl(
      "https://github.com/aikdna/kdna-assets/releases/download/kdna-whitepaper-2.1.0/kdna-whitepaper-2.1.0.en.kdna",
    ),
  );
  assert.doesNotThrow(() =>
    validateArtifactUrl(
      "https://raw.githubusercontent.com/alice/my-kdna/0123456789abcdef0123456789abcdef01234567/dist/taste.kdna",
    ),
  );
  assert.doesNotThrow(() =>
    validateArtifactUrl("https://objects.githubusercontent.com/github-production-release-asset-123/asset.kdna"),
  );
});

test("rejects floating branch refs (main, master, HEAD, latest, refs/heads)", () => {
  const floatingUrls = [
    "https://raw.githubusercontent.com/alice/repo/main/taste.kdna",
    "https://raw.githubusercontent.com/alice/repo/master/taste.kdna",
    "https://raw.githubusercontent.com/alice/repo/HEAD/taste.kdna",
    "https://raw.githubusercontent.com/alice/repo/refs/heads/main/taste.kdna",
    "https://github.com/alice/repo/releases/download/latest/taste.kdna",
    "https://github.com/alice/repo/raw/main/taste.kdna",
    "https://dl.aikdna.com/exemplars/code-review/latest/file.kdna",
  ];
  for (const url of floatingUrls) {
    assert.throws(() => validateArtifactUrl(url), /Floating branch\/ref|commit SHA|versioned immutable/i, url);
  }
});

test("rejects untrusted hosts, plain HTTP, credentials, non-443 ports, and path traversal", () => {
  const badUrls = [
    "http://dl.aikdna.com/whitepaper/2.1.0/kdna-whitepaper-2.1.0.en.kdna",
    "https://evil.example.com/whitepaper/2.1.0/a.kdna",
    "https://127.0.0.1/whitepaper/2.1.0/a.kdna",
    "https://release-assets.githubusercontent.com/direct-submit.kdna", // redirect-only, forbidden as submitted URL
    "https://user:pass@dl.aikdna.com/whitepaper/2.1.0/a.kdna",
    "https://dl.aikdna.com:8443/whitepaper/2.1.0/a.kdna",
    "https://dl.aikdna.com/whitepaper/2.1.0/../../etc/passwd.kdna",
  ];
  for (const url of badUrls) {
    assert.throws(() => validateArtifactUrl(url), url);
  }
});

test("rejects redirect to untrusted host during download", async () => {
  const fakeFetch = async () =>
    new Response(null, {
      status: 302,
      headers: { location: "https://evil.example.com/payload.kdna" },
    });

  await assert.rejects(
    () =>
      downloadVerifiedBytes(
        "https://github.com/aikdna/kdna-assets/releases/download/v1.0.0/demo.kdna",
        "0".repeat(64),
        { fetchImpl: fakeFetch },
      ),
    /not in allowlist/i,
  );
});

test("allows GitHub 302 redirect to release-assets.githubusercontent.com and verifies SHA-256", async () => {
  const payload = Buffer.alloc(2048, 0x41);
  const sha = crypto.createHash("sha256").update(payload).digest("hex");
  let hop = 0;
  const fakeFetch = async (url) => {
    hop += 1;
    if (hop === 1) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://release-assets.githubusercontent.com/github-production-release-asset/1/2?sig=abc",
        },
      });
    }
    assert.match(url, /^https:\/\/release-assets\.githubusercontent\.com\//);
    return new Response(payload, { status: 200, headers: { "content-length": String(payload.length) } });
  };

  const res = await downloadVerifiedBytes(
    "https://github.com/aikdna/kdna-assets/releases/download/v1.0.0/demo.kdna",
    sha,
    { fetchImpl: fakeFetch },
  );
  assert.equal(res.bytes, 2048);
  assert.equal(res.sha256, sha);
});

test("aborts download exceeding hard 16 MiB cap (both Content-Length and streamed chunks)", async () => {
  const headerBombFetch = async () =>
    new Response(new Uint8Array(16), {
      status: 200,
      headers: { "content-length": String(MAX_BYTES + 1) },
    });
  await assert.rejects(
    () =>
      downloadVerifiedBytes(
        "https://dl.aikdna.com/exemplars/demo/1.0.0/demo.kdna",
        "0".repeat(64),
        { fetchImpl: headerBombFetch },
      ),
    /exceeds hard cap/i,
  );

  // Streamed chunk bomb without Content-Length header
  const streamBombFetch = async () => {
    let sent = 0;
    const stream = new ReadableStream({
      pull(controller) {
        if (sent > MAX_BYTES + 1024 * 1024) {
          controller.close();
          return;
        }
        const chunk = new Uint8Array(1024 * 1024);
        sent += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    return new Response(stream, { status: 200 });
  };
  await assert.rejects(
    () =>
      downloadVerifiedBytes(
        "https://dl.aikdna.com/exemplars/demo/1.0.0/demo.kdna",
        "0".repeat(64),
        { fetchImpl: streamBombFetch },
      ),
    /exceeded hard cap/i,
  );
});

test("SHA-256 mismatch aborts BEFORE kdna-cli is ever invoked (security parity)", async () => {
  const entry = loadGenesis("kdna-whitepaper");
  entry.editions = [entry.editions[0]];
  let cliCalled = false;
  const fakeFetch = async () => new Response(Buffer.alloc(2048, 0x42), { status: 200 });
  const fakeCli = () => {
    cliCalled = true;
    throw new Error("CLI must NEVER be invoked on SHA-256 mismatch");
  };

  await assert.rejects(
    () => verifyEntry(entry, { fetchImpl: fakeFetch, cliRunner: fakeCli }),
    /SHA-256 mismatch before CLI execution/i,
  );
  assert.equal(cliCalled, false);
});

test("enforces compliance takedown, dual-layer provenance, and non-endorsement boundary rules", () => {
  const revokedNoNote = loadGenesis("kdna-whitepaper");
  revokedNoNote.status = "revoked";
  revokedNoNote.takedown_note = null;
  assert.ok(validateEntryMetadata(revokedNoNote).some((e) => /takedown_note/i.test(e)));

  const revokedValid = loadGenesis("kdna-whitepaper");
  revokedValid.status = "revoked";
  revokedValid.takedown_note = "Removed at author request on 2026-12-08.";
  assert.deepEqual(validateEntryMetadata(revokedValid), []);

  const curatedMissingProv = loadGenesis("kdna-whitepaper");
  curatedMissingProv.category = "curated-reference";
  assert.ok(validateEntryMetadata(curatedMissingProv).some((e) => /provenance_sources/i.test(e)));

  const endorsementViolation = loadGenesis("kdna-whitepaper");
  endorsementViolation.summary.en = "This system is Certified by AIKDNA as the one true answer.";
  assert.ok(validateEntryMetadata(endorsementViolation).some((e) => /Non-endorsement/i.test(e)));
});

test("all registry manifests pass strict metadata & path validation (including external author namespaces)", () => {
  const registryRoot = path.join(REPO_ROOT, "registry");
  const found = [];
  for (const owner of fs.readdirSync(registryRoot).sort()) {
    const ownerDir = path.join(registryRoot, owner);
    if (!fs.statSync(ownerDir).isDirectory()) continue;
    for (const file of fs.readdirSync(ownerDir).sort()) {
      if (!file.endsWith(".json")) continue;
      const rel = `registry/${owner}/${file}`;
      const entry = JSON.parse(fs.readFileSync(path.join(ownerDir, file), "utf8"));
      const errs = validateEntryMetadata(entry, rel);
      assert.deepEqual(errs, [], `Unexpected errors in ${rel}: ${errs.join("; ")}`);
      found.push(`${owner}/${file.replace(/\.json$/, "")}`);
    }
  }
  assert.ok(found.length >= 6, `Expected at least 6 registry manifests, found ${found.length}`);
  assert.ok(
    found.includes("atomspeak/minimalist-communication-system"),
    "Expected atomspeak/minimalist-communication-system to be registered",
  );
});

test("accepts honest non-commercial Creative Commons SPDX licenses such as CC-BY-NC-SA-4.0", () => {
  const entry = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "registry", "atomspeak", "minimalist-communication-system.json"), "utf8"),
  );
  assert.equal(entry.license, "CC-BY-NC-SA-4.0");
  assert.equal(entry.trust_tier, "structure-verified");
  assert.equal(entry.benchmark, undefined);
  assert.deepEqual(validateEntryMetadata(entry, "registry/atomspeak/minimalist-communication-system.json"), []);
});

test("pins @aikdna/kdna-cli@0.47.12 and allows single-language (en OR zh) manifests with clean validation", () => {
  assert.equal(PINNED_CLI_PKG, "@aikdna/kdna-cli@0.47.12");

  const enOnly = loadGenesis("kdna-whitepaper");
  enOnly.title = { en: "English Only Standard" };
  enOnly.summary = { en: "A verified English-only judgment system with explicit conflict brakes." };
  enOnly.highest_question = { en: "How should autonomous agents resolve conflicting goals?" };
  enOnly.editions = [enOnly.editions.find((ed) => ed.lang === "en")];
  assert.deepEqual(validateEntryMetadata(enOnly, "registry/aikdna/kdna-whitepaper.json"), []);

  const zhOnly = loadGenesis("kdna-whitepaper");
  zhOnly.title = { zh: "纯中文判断系统" };
  zhOnly.summary = { zh: "面向多步自主工作、仅提供中文版本的判断资产与冲突刹车规范。" };
  zhOnly.highest_question = { zh: "当两个同样正确的目标正面相撞时，应如何拍板取舍？" };
  zhOnly.editions = [zhOnly.editions.find((ed) => ed.lang === "zh-CN")];
  assert.deepEqual(validateEntryMetadata(zhOnly, "registry/aikdna/kdna-whitepaper.json"), []);

  const emptyTitle = loadGenesis("kdna-whitepaper");
  emptyTitle.title = {};
  assert.ok(validateEntryMetadata(emptyTitle).some((e) => /title.*en.*zh/i.test(e)));

  const zhEndorsement = loadGenesis("kdna-whitepaper");
  zhEndorsement.title = { zh: "AIKDNA 官方认证标准" };
  zhEndorsement.summary = { zh: "这是一个号称由官方认证背书的唯一正确答案判断系统。" };
  zhEndorsement.editions = [zhEndorsement.editions.find((ed) => ed.lang === "zh-CN")];
  assert.ok(validateEntryMetadata(zhEndorsement).some((e) => /Non-endorsement/i.test(e)));

  const badLangKey = loadGenesis("kdna-whitepaper");
  badLangKey.title = { fr: "Norme en français" };
  assert.ok(validateEntryMetadata(badLangKey).some((e) => /unsupported language key/i.test(e)));
});
