# KDNA Hub — Open `.kdna` Judgment Asset Registry

[![Verify KDNA Hub Submission](https://github.com/aikdna/kdna-hub/actions/workflows/verify-submission.yml/badge.svg)](https://github.com/aikdna/kdna-hub/actions/workflows/verify-submission.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)

Zero-secret GitOps submission repository for **[https://kdnahub.com](https://kdnahub.com)** ([中文版](https://kdnahub.com/zh/) · [`/index.json`](https://kdnahub.com/index.json) · [`/llms.txt`](https://kdnahub.com/llms.txt)) — the open discovery and structural verification registry for `.kdna` judgment assets in the [AIKDNA](https://aikdna.com) ecosystem.

## 3-Minute First Submission Walkthrough（3 分钟提交你的首个 `.kdna`）

Built for Forward-Deployed Engineering (FDE) design partners and independent authors — zero accounts, zero backend secrets, ~40 seconds from PR to green CI.

### Step 1 — Generate your verified manifest with `kdna hub-manifest` (~30s)

Publish your `.kdna` file (`Container 0.6.0`, `<= 16 MiB`) to a versioned Release tag (or pinned 40-char commit SHA) in your own public GitHub repo, then generate a verified single-language (`en` OR `zh`; second language optional) `kdna.hub.entry/1` manifest in one cross-platform command:

```bash
npx -y @aikdna/kdna-cli@0.47.12 hub-manifest your-asset-1.0.0.en.kdna \
  --owner your-github-handle \
  --slug fde-eval-gate \
  --release-url https://github.com/your-github-handle/fde-eval-gate/releases/download/v1.0.0/your-asset-1.0.0.en.kdna \
  --lang en \
  --category engineering-fde \
  --out registry/your-github-handle/fde-eval-gate.json
```

`kdna hub-manifest` automatically runs closure lint (`0` errors, `0` system warnings, `"closure_status": "clean"`), computes SHA-256 and byte size, and writes a schema-valid manifest ready for PR submission.

### Step 2 — Review the generated manifest at `registry/<owner>/<slug>.json` (~60s)

Use your lowercase GitHub handle for `<owner>` and kebab-case for `<slug>`. Single-language (`en` OR `zh`) manifests are accepted; the second language is optional with automatic UI fallback:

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

Optional quick pre-PR self-test (`Node.js >= 22`):

```bash
npm test && node scripts/verify-registry.mjs --live-only -- registry/<owner>/<slug>.json
```

### Step 3 — Open a Pull Request → Green CI in ~40s (~60s)

Open a PR to `aikdna/kdna-hub` adding `registry/<owner>/<slug>.json`. Read-only, zero-secret GitHub Actions verifies host allowlist, immutable coordinates, `<= 16 MiB` cap, SHA-256 digest, and `@aikdna/kdna-cli@0.47.12` closure lint automatically (~40s to green). Once merged, your asset publishes to **[kdnahub.com](https://kdnahub.com)**, `/index.json`, and `/llms.txt` with its `Structure Verified · KDNA Hub` badge.

> Full field reference & takedown policy: **[CONTRIBUTING.md](./CONTRIBUTING.md)**

---

## Author Sovereignty & Zero Binary Custody

- **You keep full ownership of your `.kdna` files.** Authors publish immutable `.kdna` releases (`Container 0.6.0`, `<= 16 MiB`) inside their own GitHub repositories.
- **This repository stores manifests only** (`registry/<github-owner>/<slug>.json`), the strict JSON Schema, fail-closed verification scripts/tests, and read-only GitHub Actions CI.
- **No central binary hosting, no account lock-in, no backend secrets.**

## Three Peer Categories

All three categories receive equal first-screen placement on `kdnahub.com`:

| Category | ID | Scope |
| :--- | :--- | :--- |
| **Personal & Taste** | `personal-taste` | Individual craft standards, writing voice, communication choices, aesthetic taste, and personal stop-boundaries forged from real experience. |
| **Engineering & FDE** | `engineering-fde` | Code review redlines, release gates, incident containment trade-offs, and Forward-Deployed Engineering (FDE) delivery standards. |
| **Curated Reference** | `curated-reference` | Structured syntheses of public standards, classic literature, or open policies — **requires `provenance_sources`** (dual-layer source attribution separating original public works from curator judgment). |

## Verification Boundary (Non-Endorsement)

- Badge standard: **`Structure Verified · KDNA Hub`**
- **What it attests:** JSON Schema conformance, strict HTTPS host allowlist, immutable release coordinates, `<= 16 MiB` streaming cap, exact SHA-256 match, Container `0.6.0` validity, and clean closure lint via `@aikdna/kdna-cli@0.47.12` (`0` errors, `0` system warnings).
- **What it never means:** It is **never an official stance endorsement**. Worldview, trade-offs, and consequences belong strictly to each asset's original author.
- **Trust tiers:**
  - `structure-verified` — Default tier for community and independent author submissions passing automated checks.
  - `official` — Official AIKDNA reference whitepaper and exemplars.
  - `benchmarked` — Assets shipping an independently reproducible, oracle-leak-free blind evaluation suite matching the exact submitted version.
- **Honest licensing:** Both open-source licenses (`Apache-2.0`, `MIT`, `CC-BY-4.0`, etc.) and free non-commercial sharing licenses (`CC-BY-NC-SA-4.0`, etc.) are welcome. Declare the exact SPDX license expression honestly — never label a non-commercial license as OSI open-source.

## Security Invariants

1. **Read-only, zero-secret CI:** Workflow triggers strictly on `pull_request` (and read-only `push` to `main`), **never** `pull_request_target`, with `permissions: contents: read`, `persist-credentials: false`, SHA-pinned GitHub Actions, and zero mounted secrets.
2. **Strict HTTPS host allowlist:** Submitted URLs may only point to `github.com`, `objects.githubusercontent.com`, `raw.githubusercontent.com`, or `dl.aikdna.com` (with manual redirect handling allowing only GitHub's signed `release-assets.githubusercontent.com` hop).
3. **Immutable coordinates only:** Versioned GitHub Release tags, 40-char commit SHAs, or versioned `dl.aikdna.com` paths. Floating branch/ref URLs (`/main/`, `/master/`, `/HEAD/`, `/latest/`, `/refs/heads/`) are rejected.
4. **SHA-256 verified before CLI execution:** Streamed download enforces `<= 16 MiB` and `30s` timeout and verifies exact SHA-256 before invoking pinned `@aikdna/kdna-cli@0.47.12`.
5. **Lifecycle & takedown fields:** Every manifest declares `status` (`active` | `unlisted` | `revoked`) and `takedown_note` for transparent author withdrawals or compliance actions.

## AIKDNA Ecosystem Links

- **Registry Site:** [https://kdnahub.com](https://kdnahub.com) ([中文](https://kdnahub.com/zh/))
- **Protocol & Core (Star here):** [https://github.com/aikdna/kdna](https://github.com/aikdna/kdna)
- **CLI Toolchain:** [https://github.com/aikdna/kdna-cli](https://github.com/aikdna/kdna-cli)
- **Agent Skills & MCP Server:** [https://github.com/aikdna/kdna-skills](https://github.com/aikdna/kdna-skills)
- **Official Reference Assets:** [https://github.com/aikdna/kdna-assets](https://github.com/aikdna/kdna-assets)
- **Desktop Workstation (`KDNA Work`):** [https://kdnawork.com](https://kdnawork.com) · [https://github.com/aikdna/kdna-work](https://github.com/aikdna/kdna-work)
- **Homebrew Cask Tap:** [https://github.com/aikdna/homebrew-tap](https://github.com/aikdna/homebrew-tap)

## License

The JSON Schema, verification scripts, tests, and workflows in this repository are licensed under the [Apache License 2.0](./LICENSE). Individual `.kdna` judgment assets indexed under `registry/` remain owned by their respective authors and governed by the `license` field declared in each manifest.
