import { createCachedSelector } from "../src/utils/selector-core/create-cached-selector.ts";

type DeepState = {
  a: { b: { c: { d: number } } };
  untouched: { value: number };
};

const selectorFn = (state: DeepState) => state.a.b.c.d;
const selector = createCachedSelector(selectorFn);

const make = (n: number): DeepState => ({
  a: { b: { c: { d: n } } },
  untouched: { value: 42 },
});

// Warm up so JIT compiles and caches warm.
let s = make(1);
selector(s);
selector(make(2));

const N = 5_000_000;
let acc = 0;
let n = 1;
const t0 = performance.now();
for (let i = 0; i < N; i += 1) {
  // Recompute every call (root + leaf references change).
  n = i % 2;
  s = make(n);
  acc += selector(s) as number;
}
const t1 = performance.now();
console.log("recompute-heavy:", ((t1 - t0) / N * 1e6).toFixed(1), "ns/op", "acc", acc);

// Memoized hit benchmark.
const sSame = make(1);
selector(sSame);
let acc2 = 0;
const t2 = performance.now();
for (let i = 0; i < N; i += 1) {
  acc2 += selector(sSame) as number;
}
const t3 = performance.now();
console.log("memoized-hit:", ((t3 - t2) / N * 1e6).toFixed(1), "ns/op", "acc2", acc2);
