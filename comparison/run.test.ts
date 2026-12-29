import { describe, expect, it } from "vitest";
import * as themislib from "./themislib";
import * as jotai from "./jotai";
import * as zustand from "./zustand";
import * as mobx from "./mobx";
import type { Item, Todo } from "./types";

const libs = { themislib, jotai, zustand, mobx } as const;
type LibName = keyof typeof libs;

// ---------- correctness (scenarios 1-8 are synchronous) ----------
for (const [name, lib] of Object.entries(libs)) {
  describe(`${name} correctness`, () => {
    it("1 counter", () => {
      const s = lib.counterScenario();
      s.increment();
      s.increment();
      s.decrement();
      expect(s.getCount()).toBe(1);
    });

    it("2 derived", () => {
      const s = lib.derivedScenario();
      s.increment();
      s.increment();
      expect(s.getDouble()).toBe(4);
      expect(s.getIsEven()).toBe(true);
    });

    it("3 item by id", () => {
      const s = lib.itemByIdScenario();
      const item: Item = { id: "a", value: 1, label: "A" };
      s.setItem(item);
      s.setItem({ id: "b", value: 2, label: "B" });
      expect(s.getItem("a")).toEqual(item);
      expect(s.getItem("missing")).toBeUndefined();
    });

    it("4 collection", () => {
      const s = lib.collectionScenario();
      s.addTodo("one");
      s.addTodo("two");
      const active = s.getActiveTodos();
      s.toggleTodo(active[0].id);
      expect(s.getCompletedCount()).toBe(1);
      expect(s.getActiveTodos().length).toBe(1);
      s.removeTodo(active[1].id);
      expect(s.getActiveTodos().length).toBe(0);
    });

    it("5 async", async () => {
      const s = lib.asyncScenario();
      expect(s.getStatus()).toBe("idle");
      await s.load();
      expect(s.getStatus()).toBe("success");
      expect(s.getError()).toBeNull();
      expect((s.getData() as { name: string }).name).toBe("Ada");
    });

    it("6 form", () => {
      const s = lib.formScenario();
      expect(s.isDirty()).toBe(false);
      s.setField("name", "Ada");
      s.setField("email", "ada@example.com");
      s.setField("age", "36");
      expect(s.getField("name")).toBe("Ada");
      expect(s.isDirty()).toBe(true);
      expect(s.isValid()).toBe(true);
    });

    it("7 deep", () => {
      const s = lib.deepScenario();
      s.setDeepValue(42);
      expect(s.getDeepValue()).toBe(42);
    });

    it("8 batch", () => {
      const s = lib.batchScenario();
      s.setAll(1, 2, 3);
      expect(s.getValues()).toEqual({ a: 1, b: 2, c: 3 });
    });

    it("9 granularity (unrelated update does not fire)", async () => {
      const s = lib.granularityScenario();
      let valueFired = 0;
      let otherFired = 0;
      s.subscribeValue(() => valueFired++);
      s.subscribeOther(() => otherFired++);
      // settle any initial emission, then reset counters
      await settle();
      valueFired = 0;
      otherFired = 0;
      s.setOther(9);
      await settle();
      expect(otherFired).toBeGreaterThan(0);
      expect(valueFired).toBe(0);
    });

    it("10 reaction fires on change and unsubscribes", async () => {
      const s = lib.reactionScenario();
      let seen: number[] = [];
      const dispose = s.onValueChange((v) => seen.push(v));
      await settle();
      seen.length = 0;
      s.setValue(1);
      await settle();
      s.setValue(2);
      await settle();
      expect(seen).toContain(2);
      dispose();
      seen.length = 0;
      s.setValue(3);
      await settle();
      expect(seen).toEqual([]);
    });
  });
}

const settle = () => new Promise((r) => setTimeout(r, 80));

// ---------- benchmark ----------
it("performance comparison", () => {
  const NS = { counter: 300_000, derived: 2_000_000, item: 2_000_000, toggle: 200_000, deep: 300_000, batch: 300_000 } as const;

  const measure = (fn: () => void, n: number) => {
    for (let i = 0; i < 20000; i++) fn();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) fn();
    const t1 = performance.now();
    return ((t1 - t0) / n) * 1e6; // ns/op
  };

  const buildCollection = (lib: typeof libs[LibName], n: number) => {
    const s = lib.collectionScenario();
    for (let i = 0; i < n; i++) s.addTodo(`todo ${i}`);
    return s;
  };

  const buildItems = (lib: typeof libs[LibName], n: number) => {
    const s = lib.itemByIdScenario();
    for (let i = 0; i < n; i++) s.setItem({ id: `id-${i}`, value: i, label: `L${i}` });
    return s;
  };

  type Row = Record<string, number>;
  const results: Record<string, Row> = {};
  const ops = ["counter increment", "derived read (memoized)", "item-by-id read", "collection toggle (1k)", "deep update", "batch update (3 values)"];

  for (const name of Object.keys(libs) as LibName[]) {
    const lib = libs[name];
    const row: Row = {};
    results[name] = row;

    const counter = lib.counterScenario();
    row["counter increment"] = measure(() => counter.increment(), NS.counter);

    const derived = lib.derivedScenario();
    derived.increment();
    row["derived read (memoized)"] = measure(() => derived.getDouble(), NS.derived);

    const items = buildItems(lib, 1000);
    row["item-by-id read"] = measure(() => items.getItem("id-500"), NS.item);

    const coll = buildCollection(lib, 1000);
    const targetId = coll.getActiveTodos()[500].id;
    row["collection toggle (1k)"] = measure(() => coll.toggleTodo(targetId), NS.toggle);

    const deep = lib.deepScenario();
    row["deep update"] = measure(() => deep.setDeepValue(1), NS.deep);

    const batch = lib.batchScenario();
    row["batch update (3 values)"] = measure(() => batch.setAll(1, 2, 3), NS.batch);
  }

  // print table
  const header = ["operation", ...Object.keys(libs)];
  console.log("\n=== Performance (ns/op, lower is better) ===");
  console.log(header.map((h) => h.padEnd(26)).join(""));
  for (const op of ops) {
    console.log(
      op.padEnd(26) +
        (Object.keys(libs) as LibName[])
          .map((n) => results[n][op].toFixed(1).padEnd(26))
          .join("")
    );
  }
  console.log("");
});
