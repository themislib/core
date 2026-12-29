// mobx (core) implementations of the 10 scenarios.
// Idiomatic: makeAutoObservable + computed getters + actions + reaction.
import { makeAutoObservable, reaction, runInAction } from "mobx";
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
  class Counter {
    count = 0;
    constructor() {
      makeAutoObservable(this);
    }
    increment() {
      this.count += 1;
    }
    decrement() {
      this.count -= 1;
    }
  }
  const store = new Counter();
  return {
    increment: () => store.increment(),
    decrement: () => store.decrement(),
    getCount: () => store.count,
  };
}

// 2. Derived / computed value (memoized computed getters)
export function derivedScenario(): DerivedScenario {
  class Derived {
    count = 0;
    constructor() {
      makeAutoObservable(this);
    }
    increment() {
      this.count += 1;
    }
    get double() {
      return this.count * 2;
    }
    get isEven() {
      return this.count % 2 === 0;
    }
  }
  const store = new Derived();
  return {
    increment: () => store.increment(),
    getCount: () => store.count,
    getDouble: () => store.double,
    getIsEven: () => store.isEven,
  };
}

// 3. Parameterized lookup by id
export function itemByIdScenario(): ItemByIdScenario {
  class Items {
    items: Record<string, Item> = {};
    constructor() {
      makeAutoObservable(this);
    }
    setItem(item: Item) {
      this.items[item.id] = item;
    }
    getItem(id: string) {
      return this.items[id];
    }
  }
  const store = new Items();
  return {
    setItem: (item) => store.setItem(item),
    getItem: (id) => store.getItem(id),
  };
}

// 4. Collection CRUD + derived aggregates
export function collectionScenario(): CollectionScenario {
  class Todos {
    todos: Todo[] = [];
    constructor() {
      makeAutoObservable(this);
    }
    addTodo(text: string) {
      this.todos.push({ id: nextTodoId(), text, done: false });
    }
    removeTodo(id: string) {
      this.todos = this.todos.filter((t) => t.id !== id);
    }
    toggleTodo(id: string) {
      const t = this.todos.find((x) => x.id === id);
      if (t) t.done = !t.done;
    }
    get completedCount() {
      return this.todos.filter((t) => t.done).length;
    }
    get activeTodos() {
      return this.todos.filter((t) => !t.done);
    }
  }
  const store = new Todos();
  return {
    addTodo: (text) => store.addTodo(text),
    removeTodo: (id) => store.removeTodo(id),
    toggleTodo: (id) => store.toggleTodo(id),
    getCompletedCount: () => store.completedCount,
    getActiveTodos: () => store.activeTodos,
  };
}

// 5. Async fetch (loading/error/data status machine)
export function asyncScenario(): AsyncScenario {
  class User {
    status: AsyncData["status"] = "idle";
    data: unknown = null;
    error: string | null = null;
    constructor() {
      makeAutoObservable(this);
    }
    async load() {
      this.status = "loading";
      this.data = null;
      this.error = null;
      try {
        const data = await Promise.resolve({ id: 1, name: "Ada" });
        runInAction(() => {
          this.status = "success";
          this.data = data;
        });
      } catch (e) {
        runInAction(() => {
          this.status = "error";
          this.error = String(e);
        });
      }
    }
  }
  const store = new User();
  return {
    load: () => store.load(),
    getStatus: () => store.status,
    getData: () => store.data,
    getError: () => store.error,
  };
}

// 6. Form state + derived flags
export function formScenario(): FormScenario {
  class Form {
    form: FormFields = { name: "", email: "", age: "" };
    constructor() {
      makeAutoObservable(this);
    }
    setField<K extends keyof FormFields>(name: K, value: FormFields[K]) {
      this.form[name] = value;
    }
    get isDirty() {
      const f = this.form;
      return f.name !== "" || f.email !== "" || f.age !== "";
    }
    get isValid() {
      const f = this.form;
      return f.name !== "" && /^\S+@\S+\.\S+$/.test(f.email) && Number(f.age) > 0;
    }
  }
  const store = new Form();
  return {
    setField: (name, value) => store.setField(name, value),
    getField: (name) => store.form[name],
    isDirty: () => store.isDirty,
    isValid: () => store.isValid,
  };
}

// 7. Deep nested update (mutable, mobx tracks the leaf)
export function deepScenario(): DeepScenario {
  class Deep {
    deep: DeepState = { a: { b: { c: { value: 0 } } } };
    constructor() {
      makeAutoObservable(this);
    }
    setDeepValue(v: number) {
      this.deep.a.b.c.value = v;
    }
    get value() {
      return this.deep.a.b.c.value;
    }
  }
  const store = new Deep();
  return {
    setDeepValue: (v) => store.setDeepValue(v),
    getDeepValue: () => store.value,
  };
}

// 8. Batch/atomic update (one action = one batched notification)
export function batchScenario(): BatchScenario {
  class Batch {
    a = 0;
    b = 0;
    c = 0;
    constructor() {
      makeAutoObservable(this);
    }
    setAll(a: number, b: number, c: number) {
      this.a = a;
      this.b = b;
      this.c = c;
    }
  }
  const store = new Batch();
  return {
    setAll: (a, b, c) => store.setAll(a, b, c),
    getValues: () => ({ a: store.a, b: store.b, c: store.c }),
  };
}

// 9. Subscription granularity (reaction tracks a single observable)
export function granularityScenario(): GranularityScenario {
  class Gran {
    value = 0;
    other = 0;
    constructor() {
      makeAutoObservable(this);
    }
    setValue(v: number) {
      this.value = v;
    }
    setOther(v: number) {
      this.other = v;
    }
  }
  const store = new Gran();
  return {
    setValue: (v) => store.setValue(v),
    setOther: (v) => store.setOther(v),
    subscribeValue: (cb) => reaction(() => store.value, () => cb()),
    subscribeOther: (cb) => reaction(() => store.other, () => cb()),
  };
}

// 10. Reaction / side-effect with cleanup
export function reactionScenario(): ReactionScenario {
  class ReactStore {
    value = 0;
    constructor() {
      makeAutoObservable(this);
    }
    setValue(v: number) {
      this.value = v;
    }
  }
  const store = new ReactStore();
  return {
    setValue: (v) => store.setValue(v),
    onValueChange: (cb) => reaction(() => store.value, cb),
  };
}
