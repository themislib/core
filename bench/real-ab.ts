import {
  createCachedSelector,
  createSelectorTrackingContext,
} from "../src/utils/selector-core/create-cached-selector.ts";

type DeepState = { a: { b: { c: { d: number } } } };
const make = (n: number): DeepState => ({ a: { b: { c: { d: n } } } });

const fn = (s: DeepState) => s.a.b.c.d;
const K = 100;

// OLD behavior: each selector owns its own tracking context (per-selector proxy).
const perSelector = Array.from({ length: K }, () => createCachedSelector(fn));

// NEW behavior: all selectors share one tracking context (shared proxy).
const sharedCtx = createSelectorTrackingContext();
const shared = Array.from({ length: K }, () =>
  createCachedSelector(fn, { trackingContext: sharedCtx })
);

function bench(label: string, sels: ((s: DeepState) => number)[], rounds: number, freshEach: boolean) {
  let i = 0;
  const s0 = make(1);
  for (const s of sels) s(s0);
  for (let r = 0; r < 2000; r++) { i ^= 1; const st = freshEach ? make(i) : s0; for (const s of sels) s(st); }
  const t0 = performance.now();
  for (let r = 0; r < rounds; r++) { i ^= 1; const st = freshEach ? make(i) : s0; for (const s of sels) s(st); }
  const t1 = performance.now();
  const per = (t1 - t0) / rounds / K * 1e6;
  console.log(label.padEnd(48), per.toFixed(1), "ns per selector-call");
}

const R = 5000;
bench("RECOMPUTE (fresh state): per-selector proxy", perSelector, R, true);
bench("RECOMPUTE (fresh state): shared proxy", shared, R, true);
bench("HIT (same state):        per-selector proxy", perSelector, R, false);
bench("HIT (same state):        shared proxy", shared, R, false);
