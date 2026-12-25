import { createCachedSelector } from "../src/utils/selector-core/create-cached-selector.ts";

type DeepState = { a: { b: { c: { d: number } } } };

const make = (n: number): DeepState => ({ a: { b: { c: { d: n } } } });

const N = 5_000_000;

function run(label: string, fn: () => void) {
  for (let i = 0; i < 500000; i++) fn(); // warm
  const t0 = performance.now();
  for (let i = 0; i < N; i++) fn();
  const t1 = performance.now();
  console.log(label.padEnd(46), ((t1 - t0) / N * 1e6).toFixed(1), "ns/op");
}

// 1. Proxy-based memoized selector (the current design), recompute each call.
const proxySelector = createCachedSelector((s: DeepState) => s.a.b.c.d);

// 2. Reselect-style explicit-dependency selector: re-read a cheap input selector
//    every call, memoize only on its result reference.
let prevDep: unknown;
let prevOut: number;
function explicitDep(state: DeepState): number {
  const dep = state.a.b.c.d; // cheap input selector: 4 property reads
  if (dep !== prevDep) {
    prevDep = dep;
    prevOut = dep;
  }
  return prevOut;
}

let i = 0;
run("proxy selector: recompute (fresh state)", () => {
  i ^= 1;
  proxySelector(make(i));
});

run("explicit-dep selector: recompute (fresh state)", () => {
  i ^= 1;
  explicitDep(make(i));
});

// Memoized-hit comparison: same state, both should hit cache.
const s = make(1);
proxySelector(s);
explicitDep(s);
run("proxy selector: memoized hit", () => proxySelector(s));
run("explicit-dep selector: memoized hit", () => explicitDep(s));
