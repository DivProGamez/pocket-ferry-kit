---
inclusion: always
---

# Tech steering — Pocket Ferry Kit

## Stack

| Concern | Choice | Version / notes |
|---------|--------|-----------------|
| Monorepo | npm workspaces | Built into npm; no extra tool needed |
| Language | TypeScript | Strict mode; `"module": "ESNext"` |
| Build | Vite | 6.x; per-app vite config |
| Tests | Vitest | Workspace mode; `--run` for CI |
| Property tests | fast-check | 4.10.2 |
| QR encode | `qr` (paulmillr) | 0.7.2; zero dependencies |
| QR decode | `barcode-detector` → `zxing-wasm` | 3.2.3 → 3.1.6; **must be self-hosted** |
| QR decode fallback | Pure-JS from `qr` library | Only if WASM fails to load |
| Fountain codes | `luby-transform` | 0.3.0; wraps `pako` for compression |
| Storage | `idb` | 8.0.4 |
| PWA | `vite-plugin-pwa` | 2.0.0 |
| Linting | ESLint | Flat config |

## Critical library constraints

- `zxing-wasm` WASM **must never be fetched from a CDN** at runtime. Self-host in `public/` and precache.
- Do not add runtime dependencies not listed here without updating this file and noting the reason.
- Pinned versions are in `package.json` with an exact version prefix (no `^` for the key transport and core libs).

## Encoding

Frames must be text-safe: either Base45 (QR alphanumeric mode) or Base64. Never raw binary in QR text. Kill Test A5 confirms which encoding to use as the default.

## TypeScript rules

- `strict: true` in every `tsconfig.json`.
- No `any` casts without a `// eslint-disable-next-line` comment explaining why.
- `ferry-core` and `ferry-transport-qr` have zero DOM imports. They run in any JS environment.
- `ferry-ui` may import DOM APIs. Apps may import DOM APIs.

## Module boundary

`ferry-core` and `ferry-transport-qr` **never import each other**. Their only shared contract is `Uint8Array`. `ferry-ui` wires them together.
