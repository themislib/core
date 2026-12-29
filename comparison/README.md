# State-management library comparison

`@themislib/core` vs `jotai`, `zustand`, and `mobx` across 10 common scenarios.

## Install

The three comparison libraries are installed as throwaway dev deps (not in the
package manifest, to keep `@themislib/core` dependency-free):

```sh
npm install --no-save jotai zustand mobx
```

## Run

```sh
npx vitest run --config comparison/vitest.config.ts          # correctness + quick bench
npx vitest run --config comparison/vitest.config.ts comparison/bench-full.test.ts  # full numbers
```

## Scope

- Uses the **framework-agnostic cores**: `@themislib/core` (`StreamingStore`),
  `jotai/vanilla`, `zustand/vanilla`, and `mobx` (core). React integration
  (`useAtom`, `useSelector`, `mobx-react`) is intentionally out of scope since
  `@themislib/core` is itself framework-agnostic.
- 10 scenarios: counter, derived value, item-by-id, collection CRUD, async
  fetch, form state, deep update, batch/atomic update, subscription granularity,
  and reaction/side-effect.
- Performance measures the synchronous read/update hot paths (ns/op, lower is
  better); async/granularity/reaction scenarios are verified for correctness.

## Results (Node 27, Apple Silicon)

Full table (ns/op unless noted) in the Spec note. Headline:

| operation | themislib | jotai | zustand | mobx |
|---|---|---|---|---|
| read derived value | 4.6 | 117 | 6.2 | 52 |
| read derived count (1k) | 1137 | 117 | 1138 | 39403 |
| write increment | 350 | 561 | 25 | 90 |
| write set item (1k) | 59018 | 59371 | 58345 | 1198 |
| write toggle (1k) | 4675 | 4876 | 4141 | 245 |
| notify latency (µs) | 14894 | 17 | 9 | 20 |

Key: themislib/zustand raw reads are fastest; jotai memoizes derived (O(1));
mobx mutation is O(1) for collection updates; themislib notifications are
async/coalesced (64 FPS) vs synchronous in the others.
