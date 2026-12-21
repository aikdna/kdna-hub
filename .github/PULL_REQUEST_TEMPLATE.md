## KDNA Hub Asset Submission

- **Manifest path**: `registry/<owner>/<slug>.json`
- **Category**: `personal-taste` | `engineering-fde` | `curated-reference`
- **License (SPDX)**:
- **Upstream release URL**:

### Quick Pre-PR Checklist (~40s Zero-Secret CI)

- [ ] `.kdna` file(s) are hosted on an immutable GitHub Release tag or pinned 40-char commit SHA (`<= 16 MiB` each, Container `0.6.0`)
- [ ] Manifest generated with `npx -y @aikdna/kdna-cli@0.47.12 hub-manifest ...` (or verified via `lint --closure --allow-read --json` with `0` errors, `0` system warnings, `clean` closure; single language `en` OR `zh` is sufficient)
- [ ] `license` accurately matches the asset's real license (open-source or non-commercial sharing)
- [ ] If `category` is `curated-reference`, `provenance_sources` attributes the original public materials
- [ ] Local check passed (`npm test && node scripts/verify-registry.mjs --live-only -- registry/<owner>/<slug>.json`)
- [ ] Understood: `Structure Verified · KDNA Hub` verifies container structure, SHA-256, and closure lint only—stance and consequences belong to the original author
