## KDNA Hub Asset Submission

- **Manifest path**: `registry/<owner>/<slug>.json`
- **Category**: `personal-taste` / `engineering-fde` / `curated-reference`
- **License (SPDX)**:
- **Upstream repository / release**:

### Checklist

- [ ] `.kdna` file(s) are hosted on an immutable GitHub Release tag or pinned 40-char commit SHA (`<= 16 MiB` each, Container `0.6.0`)
- [ ] Local `npx -y @aikdna/kdna-cli@0.47.7 validate` and `lint --closure --allow-read` passed (`0` errors, `0` system warnings, `clean` closure)
- [ ] `license` honestly reflects the asset's real license (open-source or non-commercial sharing)
- [ ] If `category` is `curated-reference`, `provenance_sources` clearly attributes original public sources
- [ ] `npm test` and `node scripts/verify-registry.mjs --live-only -- registry/<owner>/<slug>.json` passed locally
- [ ] Understood: `Structure Verified · KDNA Hub` verifies container structure, SHA-256, and closure lint only—stance and consequences remain with the author
