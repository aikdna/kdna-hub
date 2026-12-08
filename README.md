# KDNA Hub — Open `.kdna` Judgment Asset Registry

[![Verify KDNA Hub Submission](https://github.com/aikdna/kdna-hub/actions/workflows/verify-submission.yml/badge.svg)](https://github.com/aikdna/kdna-hub/actions/workflows/verify-submission.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)

Zero-secret GitOps submission repository for **[https://kdnahub.com](https://kdnahub.com)** ([中文版](https://kdnahub.com/zh/) · [`/index.json`](https://kdnahub.com/index.json) · [`/llms.txt`](https://kdnahub.com/llms.txt)) — the open discovery and structural verification registry for `.kdna` judgment assets in the [AIKDNA](https://aikdna.com) ecosystem.

## Author Sovereignty & Zero Binary Custody

- **You keep full ownership of your `.kdna` files.** Authors publish immutable `.kdna` releases (`Container 0.6.0`, `<= 16 MiB`) inside their own GitHub repositories.
- **This repository stores manifests only** (`registry/<github-owner>/<slug>.json`), the strict JSON Schema, fail-closed verification scripts/tests, and read-only GitHub Actions CI.
- **No central binary hosting, no account lock-in, no backend secrets.**

## Three Peer Categories

All three categories receive equal first-screen placement on `kdnahub.com`:

| Category | ID | Scope |
| :--- | :--- | :--- |
| **Personal & Taste** | `personal-taste` | Individual craft standards, writing voice, communication choices, aesthetic taste, and personal stop-boundaries distilled from real experience. |
| **Engineering & FDE** | `engineering-fde` | Code review redlines, release gates, incident containment trade-offs, and Forward-Deployed Engineering (FDE) delivery standards. |
| **Curated Reference** | `curated-reference` | Structured distillations of public standards, classic literature, or open policies — **requires `provenance_sources`** (dual-layer source attribution separating original public works from curator judgment). |

## Verification Boundary (Non-Endorsement)

- Badge standard: **`Structure Verified · KDNA Hub`**
- **What it attests:** JSON Schema conformance, strict HTTPS host allowlist, immutable release coordinates, `<= 16 MiB` streaming cap, exact SHA-256 match, Container `0.6.0` validity, and clean closure lint via `@aikdna/kdna-cli@0.47.7` (`0` errors, `0` system warnings).
- **What it never means:** It is **never an official stance endorsement**. Worldview, trade-offs, and consequences belong strictly to each asset's original author.
- **Trust tiers:**
  - `structure-verified` — Default tier for community and independent author submissions passing automated checks.
  - `official` — Official AIKDNA reference whitepaper and exemplars.
  - `benchmarked` — Assets shipping an independently reproducible, oracle-leak-free blind evaluation suite matching the exact submitted version.
- **Honest licensing:** Both open-source licenses (`Apache-2.0`, `MIT`, `CC-BY-4.0`, etc.) and free non-commercial sharing licenses (`CC-BY-NC-SA-4.0`, etc.) are welcome. Declare the exact SPDX license expression honestly — never label a non-commercial license as OSI open-source.

## Submit Your `.kdna` Asset

See **[CONTRIBUTING.md](./CONTRIBUTING.md)** for the full step-by-step Pull Request guide.

Quick local verification before opening a PR:

```bash
# 1. Run unit & negative security tests
npm test

# 2. Verify a single entry over live HTTPS (SHA-256 first, then @aikdna/kdna-cli@0.47.7)
node scripts/verify-registry.mjs --live-only -- registry/<your-owner>/<your-slug>.json

# 3. Verify all live entries
npm run verify:live
```

## Security Invariants

1. **Read-only, zero-secret CI:** Workflow triggers strictly on `pull_request` (and read-only `push` to `main`), **never** `pull_request_target`, with `permissions: contents: read`, `persist-credentials: false`, SHA-pinned GitHub Actions, and zero mounted secrets.
2. **Strict HTTPS host allowlist:** Submitted URLs may only point to `github.com`, `objects.githubusercontent.com`, `raw.githubusercontent.com`, or `dl.aikdna.com` (with manual redirect handling allowing only GitHub's signed `release-assets.githubusercontent.com` hop).
3. **Immutable coordinates only:** Versioned GitHub Release tags, 40-char commit SHAs, or versioned `dl.aikdna.com` paths. Floating branch/ref URLs (`/main/`, `/master/`, `/HEAD/`, `/latest/`, `/refs/heads/`) are rejected.
4. **SHA-256 verified before CLI execution:** Streamed download enforces `<= 16 MiB` and `30s` timeout and verifies exact SHA-256 before invoking pinned `@aikdna/kdna-cli@0.47.7`.
5. **Lifecycle & takedown fields:** Every manifest declares `status` (`active` | `unlisted` | `revoked`) and `takedown_note` for transparent author withdrawals or compliance actions.

## AIKDNA Ecosystem Links

- **Registry Site:** [https://kdnahub.com](https://kdnahub.com) ([中文](https://kdnahub.com/zh/))
- **Protocol & Core:** [https://github.com/aikdna/kdna](https://github.com/aikdna/kdna)
- **CLI Toolchain:** [https://github.com/aikdna/kdna-cli](https://github.com/aikdna/kdna-cli)
- **Agent Skills & MCP Server:** [https://github.com/aikdna/kdna-skills](https://github.com/aikdna/kdna-skills)
- **Official Reference Assets:** [https://github.com/aikdna/kdna-assets](https://github.com/aikdna/kdna-assets)
- **Desktop Workstation (`KDNA Work`):** [https://kdnawork.com](https://kdnawork.com) · [https://github.com/aikdna/kdna-work](https://github.com/aikdna/kdna-work)
- **Homebrew Cask Tap:** [https://github.com/aikdna/homebrew-tap](https://github.com/aikdna/homebrew-tap)

## License

The JSON Schema, verification scripts, tests, and workflows in this repository are licensed under the [Apache License 2.0](./LICENSE). Individual `.kdna` judgment assets indexed under `registry/` remain owned by their respective authors and governed by the `license` field declared in each manifest.
