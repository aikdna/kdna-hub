# Contributing a `.kdna` Asset to KDNA Hub

Welcome! KDNA Hub indexes independently authored `.kdna` judgment assets via Pull Requests to this repository. Your `.kdna` binaries stay hosted in your own public GitHub repository — never commit binary `.kdna` files to `aikdna/kdna-hub`.

## 3-Minute First Submission Walkthrough（3 分钟提交你的首个 `.kdna`）

For FDE design partners and independent authors who already have a `.kdna` file (`Container 0.6.0`, `<= 16 MiB`) published on a GitHub Release tag:

```bash
# 1. Generate a verified manifest automatically (~30s, single language en OR zh is sufficient)
npx -y @aikdna/kdna-cli@0.47.12 hub-manifest your-asset-1.0.0.en.kdna \
  --owner your-github-handle \
  --slug fde-eval-gate \
  --release-url https://github.com/your-github-handle/fde-eval-gate/releases/download/v1.0.0/your-asset-1.0.0.en.kdna \
  --lang en \
  --category engineering-fde \
  --out registry/your-github-handle/fde-eval-gate.json

# 2. Verify locally against the registry test & live verifier (~15s):
npm test && node scripts/verify-registry.mjs --live-only -- registry/<owner>/<slug>.json

# 3. Open a Pull Request to aikdna/kdna-hub (~60s)
#    Read-only, zero-secret CI verifies schema, SHA-256, and closure lint in ~40 seconds!
```

<details>
<summary>Minimal <code>registry/&lt;owner&gt;/&lt;slug&gt;.json</code> template (click to copy)</summary>

```json
{
  "schema_version": "kdna.hub.entry/1",
  "owner": "your-github-handle",
  "slug": "fde-eval-gate",
  "asset_id": "asset:fde-eval-gate",
  "version": "1.0.0",
  "status": "active",
  "release_state": "live",
  "takedown_note": null,
  "license": "Apache-2.0",
  "category": "engineering-fde",
  "trust_tier": "structure-verified",
  "author": { "name": "Your Name", "github": "your-github-handle" },
  "repository_url": "https://github.com/your-github-handle/fde-eval-gate",
  "release_url": "https://github.com/your-github-handle/fde-eval-gate/releases/tag/v1.0.0",
  "title": { "en": "FDE Evaluation Gate" },
  "summary": {
    "en": "Deployment stop-brakes, client handoff criteria, and failure-mode boundaries forged from live enterprise rollouts."
  },
  "tags": ["fde", "eval-gates", "engineering"],
  "editions": [
    {
      "lang": "en",
      "filename": "fde-eval-gate-1.0.0.en.kdna",
      "url": "https://github.com/your-github-handle/fde-eval-gate/releases/download/v1.0.0/fde-eval-gate-1.0.0.en.kdna",
      "sha256": "<64-char-lowercase-sha256>",
      "size_bytes": 128000
    }
  ],
  "verified_metrics": {
    "container_version": "0.6.0",
    "judgment_count": 12,
    "max_closure_judgment_count": 3,
    "max_catalog_ratio": 0.25,
    "closure_status": "clean",
    "error_count": 0,
    "system_warning_count": 0,
    "craft_advisory_count": 0,
    "cli_version": "0.47.12",
    "verified_at": "2026-12-20T00:00:00Z"
  }
}
```

</details>

---

## Prerequisites

- Node.js `>= 22`
- A public GitHub repository containing your immutable `.kdna` release (`Container 0.6.0`, `<= 16 MiB` per file)

## Detailed Submission Guide

### 1. Publish an immutable release in your own GitHub repository

Upload your `.kdna` file(s) to a **versioned GitHub Release** (e.g. `v1.0.0`), or pin a **40-character lowercase commit SHA** on `raw.githubusercontent.com`.

- Allowed download hosts: `github.com`, `objects.githubusercontent.com`, `raw.githubusercontent.com`, `dl.aikdna.com`.
- Floating URLs (`/main/`, `/master/`, `/HEAD/`, `/latest/`, `/refs/heads/`) are automatically rejected.

### 2. Run local validation & closure lint

Verify each `.kdna` edition locally with the pinned CLI:

```bash
npx -y @aikdna/kdna-cli@0.47.12 validate your-asset-1.0.0.en.kdna --json
npx -y @aikdna/kdna-cli@0.47.12 lint your-asset-1.0.0.en.kdna --closure --allow-read --json
```

Requirements to pass CI:
- `validate`: `status: "accepted"`, `format_valid: true`
- `lint --closure`: `closure.status: "clean"`, `errors: []` (`0`), `system_warnings.warning_count: 0`

Record the exact byte size and SHA-256 checksum:

```bash
wc -c your-asset-1.0.0.en.kdna
shasum -a 256 your-asset-1.0.0.en.kdna
```

### 3. Create your manifest at `registry/<github-owner>/<slug>.json`

- `<github-owner>` **must be lowercase** (matching the `owner` field in JSON).
- `<slug>` must be lowercase kebab-case (matching the `slug` field in JSON).
- Conforms strictly to [`schema/registry-entry.schema.json`](./schema/registry-entry.schema.json).
- **Single-language allowed**: provide at least one language (`en` OR `zh`) for `title` and `summary` matching your submitted edition(s); the second language is optional with automatic UI fallback on `kdnahub.com`.

#### Choose one of the 3 peer categories

1. `personal-taste` — Personal choices, writing voice, communication systems, aesthetic taste, or personal stop-boundaries.
2. `engineering-fde` — Engineering redlines, code review, release gates, incident response, or Forward-Deployed Engineering playbooks.
3. `curated-reference` — Structured syntheses of public standards, books, or policies. **Must include `provenance_sources`** (dual-layer attribution clearly separating original public materials from curator judgment).

#### Declare license and trust tier honestly

- **`license`**: Use an accurate SPDX identifier (e.g. `Apache-2.0`, `MIT`, `CC-BY-4.0`, `CC-BY-NC-SA-4.0`). Non-commercial sharing licenses are welcome — declare them accurately and do not mislabel them as OSI open-source.
- **`trust_tier`**: Use `"structure-verified"` for independent/community submissions.
  - Do **not** claim `"Certified by AIKDNA"` or official endorsement in titles or summaries — `Structure Verified · KDNA Hub` verifies container structure, SHA-256, and closure lint only; stance and consequences belong to you.
  - Omit `benchmark` unless backed by an independently verifiable, oracle-leak-free blind evaluation suite run on the exact submitted version (never reuse benchmark results from an older version).

### 4. Test locally before opening your PR

```bash
npm test
node scripts/verify-registry.mjs --live-only -- registry/<your-owner>/<your-slug>.json
```

### 5. Open a Pull Request

Open a PR adding `registry/<your-owner>/<your-slug>.json`. GitHub Actions will automatically run (~40s):
1. Unit & negative security tests (`node --test tests/verify-registry.test.mjs`)
2. Fail-closed verification on your manifest (schema, HTTPS host allowlist, immutable URL, `<= 16 MiB` cap, SHA-256 match, and `@aikdna/kdna-cli@0.47.12` `validate` + `lint --closure`)

Once merged, your asset is published to `https://kdnahub.com`, `/index.json`, `/llms.txt`, and its `Structure Verified · KDNA Hub` SVG badge goes live.

## Updating, Unlisting, or Revoking an Asset

- **New version:** Submit a PR updating `version`, `release_url`, `editions` (new immutable URLs, sizes, SHA-256s), and `verified_metrics`.
- **Unlist:** Set `"status": "unlisted"` to hide from browse listings while keeping the direct page with `noindex`.
- **Revoke / Takedown:** Set `"status": "revoked"` with a clear `"takedown_note"` (`>= 8` chars). For urgent copyright, rights, or security concerns, contact `security@aikdna.com` or `hi@aikdna.com`.
