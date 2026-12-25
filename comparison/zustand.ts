// zustand (vanilla core) implementations of the 10 scenarios.
// Idiomatic: createStore + getState/setState/subscribe.
import { createStore } from "zustand/vanilla";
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
  const store = createStore<{ count: number }>((set) => ({
    count: 0,
  }));
  return {
    increment: () => store.setState((s) => ({ count: s.count + 1 })),
    decrement: () => store.setState((s) => ({ count: s.count - 1 })),
    getCount: () => store.getState().count,
  };
}

// 2. Derived / computed value (inline; zustand has no built-in memoized derived)
export function derivedScenario(): DerivedScenario {
  const store = createStore<{ count: number }>((set) => ({ count: 0 }));
  return {
    increment: () => store.setState((s) => ({ count: s.count + 1 })),
    getCount: () => store.getState().count,
    getDouble: () => store.getState().count * 2,
    getIsEven: () => store.getState().count % 2 === 0,
  };
}

// 3. Parameterized lookup by id
export function itemByIdScenario(): ItemByIdScenario {
  const store = createStore<{ items: Record<string, Item> }>((set) => ({ items: {} }));
  return {
    setItem: (item) => store.setState((s) => ({ items: { ...s.items, [item.id]: item } })),
    getItem: (id) => store.getState().items[id],
  };
}

// 4. Collection CRUD + derived aggregates
export function collectionScenario(): CollectionScenario {
  const store = createStore<{ todos: Todo[] }>((set) => ({ todos: [] }));
  return {
    addTodo: (text) =>
      store.setState((s) => ({ todos: [...s.todos, { id: nextTodoId(), text, done: false }] })),
    removeTodo: (id) => store.setState((s) => ({ todos: s.todos.filter((t) => t.id !== id) })),
    toggleTodo: (id) =>
      store.setState((s) => ({
        todos: s.todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
      })),
    getCompletedCount: () => store.getState().todos.filter((t) => t.done).length,
    getActiveTodos: () => store.getState().todos.filter((t) => !t.done),
  };
}

// 5. Async fetch (loading/error/data status machine)
export function asyncScenario(): AsyncScenario {
  const store = createStore<{ user: AsyncData }>((set) => ({
    user: { status: "idle", data: null, error: null },
  }));
  const load = async () => {
    store.setState({ user: { status: "loading", data: null, error: null } });
    try {
      const data = await Promise.resolve({ id: 1, name: "Ada" });
      store.setState({ user: { status: "success", data, error: null } });
    } catch (e) {
      store.setState({ user: { status: "error", data: null, error: String(e) } });
    }
  };
  return {
    load,
    getStatus: () => store.getState().user.status,
    getData: () => store.getState().user.data,
    getError: () => store.getState().user.error,
  };
}

// 6. Form state + derived flags
export function formScenario(): FormScenario {
  const store = createStore<{ form: FormFields }>((set) => ({
    form: { name: "", email: "", age: "" },
  }));
  return {
    setField: (name, value) =>
      store.setState((s) => ({ form: { ...s.form, [name]: value } })),
    getField: (name) => store.getState().form[name],
    isDirty: () => {
      const f = store.getState().form;
      return f.name !== "" || f.email !== "" || f.age !== "";
    },
    isValid: () => {
      const f = store.getState().form;
      return f.name !== "" && /^\S+@\S+\.\S+$/.test(f.email) && Number(f.age) > 0;
    },
  };
}

// 7. Deep nested immutable update
export function deepScenario(): DeepScenario {
  const store = createStore<{ deep: DeepState }>((set) => ({
    deep: { a: { b: { c: { value: 0 } } } },
  }));
  return {
    setDeepValue: (v) => store.setState({ deep: { a: { b: { c: { value: v } } } } }),
    getDeepValue: () => store.getState().deep.a.b.c.value,
  };
}

// 8. Batch/atomic update (single setState = one notification)
export function batchScenario(): BatchScenario {
  const store = createStore<{ a: number; b: number; c: number }>((set) => ({
    a: 0,
    b: 0,
    c: 0,
  }));
  return {
    setAll: (a, b, c) => store.setState({ a, b, c }),
    getValues: () => {
      const { a, b, c } = store.getState();
      return { a, b, c };
    },
  };
}

// 9. Subscription granularity (store-wide subscribe filtered per field)
export function granularityScenario(): GranularityScenario {
  const store = createStore<{ value: number; other: number }>((set) => ({
    value: 0,
    other: 0,
  }));
  const subscribeField = (pick: (s: { value: number; other: number }) => number, cb: () => void) => {
    let last = pick(store.getState());
    return store.subscribe(() => {
      const next = pick(store.getState());
      if (next !== last) {
        last = next;
        cb();
      }
    });
  };
  return {
    setValue: (v) => store.setState({ value: v }),
    setOther: (v) => store.setState({ other: v }),
    subscribeValue: (cb) => subscribeField((s) => s.value, cb),
    subscribeOther: (cb) => subscribeField((s) => s.other, cb),
  };
}

// 10. Reaction / side-effect with cleanup
export function reactionScenario(): ReactionScenario {
  const store = createStore<{ value: number }>((set) => ({ value: 0 }));
  return {
    setValue: (v) => store.setState({ value: v }),
    onValueChange: (cb) => {
      let last = store.getState().value;
      return store.subscribe(() => {
        const next = store.getState().value;
        if (next !== last) {
          last = next;
          cb(next);
        }
      });
    },
  };
}
