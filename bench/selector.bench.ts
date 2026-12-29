import { bench, describe } from "vitest";
import { createCachedSelector } from "../src/utils/selector-core/create-cached-selector";

type DeepState = {
  a: { b: { c: { d: number } } };
  untouched: { value: number };
};

const deepSelectorFn = (state: DeepState) => state.a.b.c.d;
const deepSelector = createCachedSelector(deepSelectorFn);

const shallowState = (n: number): DeepState => ({
  a: { b: { c: { d: n } } },
  untouched: { value: 42 },
});

const s0 = shallowState(1);
const s1 = shallowState(1);
deepSelector(s0);
deepSelector(s1);

describe("selector core hot path", () => {
  bench("memoized hit (no recompute)", () => {
    deepSelector(s1);
  });

  bench("recompute (leaf changes)", () => {
    const s = shallowState(Math.random() < 0.5 ? 1 : 2);
    deepSelector(s);
  });
});

describe("argument comparison", () => {
  const argSelector = createCachedSelector((_s: {}, id: number) => id);
  bench("args unchanged (shallowEqual fast path)", () => {
    argSelector(s1, 42);
  });
  bench("args changed (shallowEqual)", () => {
    argSelector(s1, Math.random() < 0.5 ? 1 : 2);
  });
});
