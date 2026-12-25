import { createCachedSelector } from "../src/utils/selector-core/create-cached-selector.ts";

type DeepState = { a: { b: { c: { d: number } } } };
const make = (n: number): DeepState => ({ a: { b: { c: { d: n } } } });

const N = 5_000_000;
function run(label: string, fn: () => void) {
  for (let i = 0; i < 500000; i++) fn();
  const t0 = performance.now();
  for (let i = 0; i < N; i++) fn();
  const t1 = performance.now();
  console.log(label.padEnd(52), ((t1 - t0) / N * 1e6).toFixed(1), "ns/op");
}

const s = make(1);

// 1. Current full memoized selector, hit path (walks accessed-path trie).
const current = createCachedSelector((st: DeepState) => st.a.b.c.d);
current(s); // prime

// 2. Hypothetical reverse-index selector: store marks it dirty only when its
//    path changed; on hit it just returns the cached value (no path walk).
function flaggedSelector() {
  let dirty = true;
  let cached: number;
  return (st: DeepState) => {
    if (!dirty) return cached; // the "skip unchanged" path
    dirty = false;
    cached = st.a.b.c.d;
    return cached;
  };
}
const flagged = flaggedSelector();
flagged(s);

run("current memoized hit (trie path walk)", () => current(s));
run("reverse-index hit (dirty-flag only, no walk)", () => flagged(s));

// --- Many-selector tick scenario ---
// Simulate a cadence tick over K selectors. State is one shared collection-like
// object; most selectors read the same leaf so a reverse index would skip them.
const K = 200;
type S = { count: number; other: number };
const state = { count: 1, other: 0 };
const selectors = Array.from({ length: K }, () => createCachedSelector((st: S) => st.count));
for (const sel of selectors) sel(state); // prime

run(`tick: ${K} selectors, current (each walks path)`, () => {
  for (const sel of selectors) sel(state);
});

run(`tick: ${K} selectors, flag-only (skip unchanged)`, () => {
  // one changed-path scan marks dirty; here nothing changed, all skip
  for (const sel of selectors) void sel; // placeholder: no-op invocation
});
