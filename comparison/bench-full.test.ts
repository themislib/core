import { it } from "vitest";
import * as themislib from "./themislib";
import * as jotai from "./jotai";
import * as zustand from "./zustand";
import * as mobx from "./mobx";

const libs = { themislib, jotai, zustand, mobx } as const;
type LibName = keyof typeof libs;

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function nsPerOp(fn: () => void, n: number): number {
  for (let i = 0; i < 10000; i++) fn();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) fn();
  return ((performance.now() - t0) / n) * 1e6;
}

// Average notify latency (µs); returns -1 if a notification never fires in time.
async function notifyLatencyUs(
  subscribe: (cb: () => void) => () => void,
  trigger: () => void,
  iterations = 12
): Promise<number> {
  let armed = false;
  let resolveFn: (() => void) | null = null;
  const unsub = subscribe(() => {
    if (armed && resolveFn) resolveFn();
  });
  await delay(50);
  armed = true;
  const lat: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const p = new Promise<void>((r) => (resolveFn = r));
    const t0 = performance.now();
    trigger();
    const result = await Promise.race([
      p.then(() => (performance.now() - t0) * 1000),
      delay(600).then(() => -1),
    ]);
    lat.push(result);
  }
  unsub();
  const valid = lat.filter((v) => v >= 0);
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : -1;
}

async function asyncLoadLatencyUs(load: () => Promise<void>, iterations = 20): Promise<number> {
  const lat: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await Promise.race([load().then(() => {}), delay(5000)]);
    lat.push((performance.now() - t0) * 1000);
  }
  return lat.reduce((a, b) => a + b, 0) / lat.length;
}

it("full performance comparison", async () => {
  const R = { read: 500_000, write: 100_000, toggle: 50_000 } as const;

  const buildCollection = (lib: typeof libs[LibName], n: number) => {
    const s = lib.collectionScenario();
    for (let i = 0; i < n; i++) s.addTodo(`todo ${i}`);
    const active = s.getActiveTodos();
    for (let i = 0; i < active.length; i += 2) s.toggleTodo(active[i].id);
    return s;
  };
  const buildItems = (lib: typeof libs[LibName], n: number) => {
    const s = lib.itemByIdScenario();
    for (let i = 0; i < n; i++) s.setItem({ id: `id-${i}`, value: i, label: `L${i}` });
    return s;
  };

  type Row = Record<string, string>;
  const table: Record<string, Row> = {};

  for (const name of Object.keys(libs) as LibName[]) {
    const lib = libs[name];
    const row: Row = {};
    table[name] = row;
    console.log(`\n[bench] ${name}: reads/writes`);

    const counter = lib.counterScenario();
    counter.increment();
    row["read counter"] = nsPerOp(() => counter.getCount(), R.read).toFixed(1);

    const derived = lib.derivedScenario();
    derived.increment();
    row["read derived value"] = nsPerOp(() => derived.getDouble(), R.read).toFixed(1);

    const items = buildItems(lib, 1000);
    row["read item-by-id"] = nsPerOp(() => items.getItem("id-500"), R.read).toFixed(1);

    const coll = buildCollection(lib, 1000);
    row["read derived count (1k)"] = nsPerOp(() => coll.getCompletedCount(), R.read).toFixed(1);

    const async = lib.asyncScenario();
    row["read async status"] = nsPerOp(() => async.getStatus(), R.read).toFixed(1);

    const form = lib.formScenario();
    form.setField("name", "Ada");
    form.setField("email", "ada@example.com");
    form.setField("age", "36");
    row["read derived isValid"] = nsPerOp(() => form.isValid(), R.read).toFixed(1);

    const deep = lib.deepScenario();
    row["read deep value"] = nsPerOp(() => deep.getDeepValue(), R.read).toFixed(1);

    const batch = lib.batchScenario();
    row["read batch values"] = nsPerOp(() => batch.getValues(), R.read).toFixed(1);

    row["write increment"] = nsPerOp(() => counter.increment(), R.write).toFixed(1);
    row["write set item"] = nsPerOp(
      () => items.setItem({ id: "id-500", value: 1, label: "X" }),
      R.write
    ).toFixed(1);

    const targetId = coll.getActiveTodos()[0]?.id ?? "";
    row["write toggle (1k)"] = nsPerOp(() => coll.toggleTodo(targetId), R.toggle).toFixed(1);

    row["write set field"] = nsPerOp(() => form.setField("name", "Bob"), R.write).toFixed(1);
    row["write set deep"] = nsPerOp(() => deep.setDeepValue(1), R.write).toFixed(1);
    row["write set all (batch)"] = nsPerOp(() => batch.setAll(1, 2, 3), R.write).toFixed(1);

    console.log(`[bench] ${name}: latency`);
    row["async load latency (µs)"] = (await asyncLoadLatencyUs(() => async.load())).toFixed(1);

    let granVal = 0;
    const gran = lib.granularityScenario();
    row["notify granularity (µs)"] = (
      await notifyLatencyUs((cb) => gran.subscribeValue(cb), () => {
        granVal ^= 1;
        gran.setValue(granVal);
      })
    ).toFixed(1);

    let reactVal = 0;
    const react = lib.reactionScenario();
    row["notify reaction (µs)"] = (
      await notifyLatencyUs(
        (cb) => react.onValueChange(() => cb()),
        () => {
          reactVal ^= 1;
          react.setValue(reactVal);
        }
      )
    ).toFixed(1);
  }

  const ops = Object.keys(table.themislib);
  const col = (n: LibName) => n.padEnd(11);
  const header = "operation".padEnd(28) + (Object.keys(libs) as LibName[]).map(col).join("");
  console.log("\n=== Full performance (ns/op unless noted; -1 = no fire) ===");
  console.log(header);
  for (const op of ops) {
    console.log(
      op.padEnd(28) +
        (Object.keys(libs) as LibName[]).map((n) => table[n][op].padEnd(11)).join("")
    );
  }
  console.log("");
}, 180000);
