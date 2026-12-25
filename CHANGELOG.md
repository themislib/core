# Changelog

## 0.4.2 - 2026-12-25

- Optimized selector memoization: selectors now share tracking proxies across a Store (~11x faster recompute when many selectors read shared state) and track accessed paths via a persistent trie instead of per-access string keys.
- Fixed a brittle `collection-utils` test that pinned engine-specific Proxy trap ordering.
- Added a `comparison/` benchmark suite for jotai, zustand, and mobx across 10 scenarios, with generated charts.

## 0.4.1 - 2026-12-23

- Initial standalone release of `@themislib/core`, extracted from `@themislib/themis` 0.4.0.
- Ships the framework-agnostic `StoreRuntime`, the Kefir-based `StreamingStore`, saga utilities, store and collection helpers, shared architecture ESLint rules, and the `core`/`setup`/`streaming` AI skills.
