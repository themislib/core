// jotai (vanilla core) implementations of the 10 scenarios.
// Idiomatic: atoms + derived atoms + store.get/set/sub.
import { atom, createStore, type Store } from "jotai/vanilla";
import type {
  AsyncData,
  AsyncScenario,
  BatchScenario,
  CollectionScenario,
  CounterScenario,
  DeepScenario,
  DeepState,
  DerivedScenario,
  FormFields,
  FormScenario,
  GranularityScenario,
  Item,
  ItemByIdScenario,
  ReactionScenario,
  Todo,
} from "./types";

let todoId = 0;
const nextTodoId = () => `t${++todoId}`;

// 1. Primitive counter
export function counterScenario(): CounterScenario {
  const store = createStore();
  const countAtom = atom(0);
  return {
    increment: () => store.set(countAtom, (c) => c + 1),
    decrement: () => store.set(countAtom, (c) => c - 1),
    getCount: () => store.get(countAtom),
  };
}

// 2. Derived / computed value (memoized derived atoms)
export function derivedScenario(): DerivedScenario {
  const store = createStore();
  const countAtom = atom(0);
  const doubleAtom = atom((get) => get(countAtom) * 2);
  const isEvenAtom = atom((get) => get(countAtom) % 2 === 0);
  return {
    increment: () => store.set(countAtom, (c) => c + 1),
    getCount: () => store.get(countAtom),
    getDouble: () => store.get(doubleAtom),
    getIsEven: () => store.get(isEvenAtom),
  };
}

// 3. Parameterized lookup by id
export function itemByIdScenario(): ItemByIdScenario {
  const store = createStore();
  const itemsAtom = atom<Record<string, Item>>({});
  return {
    setItem: (item) => store.set(itemsAtom, (m) => ({ ...m, [item.id]: item })),
    getItem: (id) => store.get(itemsAtom)[id],
  };
}

// 4. Collection CRUD + derived aggregates
export function collectionScenario(): CollectionScenario {
  const store = createStore();
  const todosAtom = atom<Todo[]>([]);
  const completedCountAtom = atom((get) => get(todosAtom).filter((t) => t.done).length);
  const activeTodosAtom = atom((get) => get(todosAtom).filter((t) => !t.done));
  return {
    addTodo: (text) =>
      store.set(todosAtom, (s) => [...s, { id: nextTodoId(), text, done: false }]),
    removeTodo: (id) => store.set(todosAtom, (s) => s.filter((t) => t.id !== id)),
    toggleTodo: (id) =>
      store.set(todosAtom, (s) => s.map((t) => (t.id === id ? { ...t, done: !t.done } : t))),
    getCompletedCount: () => store.get(completedCountAtom),
    getActiveTodos: () => store.get(activeTodosAtom),
  };
}

// 5. Async fetch (loading/error/data status machine)
export function asyncScenario(): AsyncScenario {
  const store = createStore();
  const userAtom = atom<AsyncData>({ status: "idle", data: null, error: null });
  const load = async () => {
    store.set(userAtom, { status: "loading", data: null, error: null });
    try {
      const data = await Promise.resolve({ id: 1, name: "Ada" });
      store.set(userAtom, { status: "success", data, error: null });
    } catch (e) {
      store.set(userAtom, { status: "error", data: null, error: String(e) });
    }
  };
  return {
    load,
    getStatus: () => store.get(userAtom).status,
    getData: () => store.get(userAtom).data,
    getError: () => store.get(userAtom).error,
  };
}

// 6. Form state + derived flags
export function formScenario(): FormScenario {
  const store = createStore();
  const formAtom = atom<FormFields>({ name: "", email: "", age: "" });
  const isDirtyAtom = atom(
    (get) => {
      const f = get(formAtom);
      return f.name !== "" || f.email !== "" || f.age !== "";
    }
  );
  const isValidAtom = atom(
    (get) => {
      const f = get(formAtom);
      return f.name !== "" && /^\S+@\S+\.\S+$/.test(f.email) && Number(f.age) > 0;
    }
  );
  return {
    setField: (name, value) => store.set(formAtom, (f) => ({ ...f, [name]: value })),
    getField: (name) => store.get(formAtom)[name],
    isDirty: () => store.get(isDirtyAtom),
    isValid: () => store.get(isValidAtom),
  };
}

// 7. Deep nested immutable update
export function deepScenario(): DeepScenario {
  const store = createStore();
  const deepAtom = atom<DeepState>({ a: { b: { c: { value: 0 } } } });
  const valueAtom = atom((get) => get(deepAtom).a.b.c.value);
  return {
    setDeepValue: (v) => store.set(deepAtom, { a: { b: { c: { value: v } } } }),
    getDeepValue: () => store.get(valueAtom),
  };
}

// 8. Batch/atomic update (single object atom = one notification)
export function batchScenario(): BatchScenario {
  const store = createStore();
  const batchAtom = atom({ a: 0, b: 0, c: 0 });
  return {
    setAll: (a, b, c) => store.set(batchAtom, { a, b, c }),
    getValues: () => ({ ...store.get(batchAtom) }),
  };
}

// 9. Subscription granularity (unrelated subscribers must not fire)
export function granularityScenario(): GranularityScenario {
  const store = createStore();
  const valueAtom = atom(0);
  const otherAtom = atom(0);
  return {
    setValue: (v) => store.set(valueAtom, v),
    setOther: (v) => store.set(otherAtom, v),
    subscribeValue: (cb) => store.sub(valueAtom, () => cb()),
    subscribeOther: (cb) => store.sub(otherAtom, () => cb()),
  };
}

// 10. Reaction / side-effect with cleanup
export function reactionScenario(): ReactionScenario {
  const store = createStore();
  const valueAtom = atom(0);
  return {
    setValue: (v) => store.set(valueAtom, v),
    onValueChange: (cb) => store.sub(valueAtom, () => cb(store.get(valueAtom))),
  };
}
