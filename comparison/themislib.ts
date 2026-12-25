// @themislib/core implementations of the 10 scenarios.
// Idiomatic: createAction + createReducer + Store.createSelector.
// NOTE: each reducer domain must be a plain object (Store wraps initialState
// in an object spread), so primitives/lists are nested inside a slice object.
import { StreamingStore } from "../src/streaming-store";
import { createAction } from "../src/utils/store/create-action";
import { createReducer } from "../src/utils/store/create-reducer";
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

const makeStore = (reducers: Record<string, any>): StreamingStore<any, any> => {
  const store = new StreamingStore<any, any>(reducers);
  store.init();
  return store;
};

// 1. Primitive counter
export function counterScenario(): CounterScenario {
  const increment = createAction("counter/increment");
  const decrement = createAction("counter/decrement");
  const store = makeStore({
    counter: createReducer({ count: 0 })
      .with(increment, (s) => ({ count: s.count + 1 }))
      .with(decrement, (s) => ({ count: s.count - 1 })),
  });
  const selectCount = store.createSelector((s) => s.counter.count);
  return {
    increment: () => store.dispatch(increment()),
    decrement: () => store.dispatch(decrement()),
    getCount: () => selectCount.select(store.state),
  };
}

// 2. Derived / computed value (memoized via selectors)
export function derivedScenario(): DerivedScenario {
  const increment = createAction("derived/increment");
  const store = makeStore({
    counter: createReducer({ count: 0 }).with(increment, (s) => ({ count: s.count + 1 })),
  });
  const selectCount = store.createSelector((s) => s.counter.count);
  const selectDouble = store.createSelector((s) => s.counter.count * 2);
  const selectIsEven = store.createSelector((s) => s.counter.count % 2 === 0);
  return {
    increment: () => store.dispatch(increment()),
    getCount: () => selectCount.select(store.state),
    getDouble: () => selectDouble.select(store.state),
    getIsEven: () => selectIsEven.select(store.state),
  };
}

// 3. Parameterized lookup by id
export function itemByIdScenario(): ItemByIdScenario {
  const setItem = createAction("items/set", (item: Item) => item);
  const store = makeStore({
    items: createReducer({ byId: {} as Record<string, Item> }).with(setItem, (s, a) => ({
      byId: { ...s.byId, [a.payload.id]: a.payload },
    })),
  });
  const selectItem = store.createSelector((s, id: string) => s.items.byId[id]);
  return {
    setItem: (item) => store.dispatch(setItem(item)),
    getItem: (id) => selectItem.select(store.state, id),
  };
}

// 4. Collection CRUD + derived aggregates
export function collectionScenario(): CollectionScenario {
  const addTodo = createAction("todos/add", (text: string) => text);
  const removeTodo = createAction("todos/remove", (id: string) => id);
  const toggleTodo = createAction("todos/toggle", (id: string) => id);
  const store = makeStore({
    todos: createReducer({ list: [] as Todo[] })
      .with(addTodo, (s, a) => ({
        list: [...s.list, { id: nextTodoId(), text: a.payload, done: false }],
      }))
      .with(removeTodo, (s, a) => ({ list: s.list.filter((t) => t.id !== a.payload) }))
      .with(toggleTodo, (s, a) => ({
        list: s.list.map((t) => (t.id === a.payload ? { ...t, done: !t.done } : t)),
      })),
  });
  const selectCompletedCount = store.createSelector((s) => s.todos.list.filter((t) => t.done).length);
  const selectActiveTodos = store.createSelector((s) => s.todos.list.filter((t) => !t.done));
  return {
    addTodo: (text) => store.dispatch(addTodo(text)),
    removeTodo: (id) => store.dispatch(removeTodo(id)),
    toggleTodo: (id) => store.dispatch(toggleTodo(id)),
    getCompletedCount: () => selectCompletedCount.select(store.state),
    getActiveTodos: () => selectActiveTodos.select(store.state),
  };
}

// 5. Async fetch (loading/error/data status machine)
export function asyncScenario(): AsyncScenario {
  const fetchStart = createAction("user/fetchStart");
  const fetchSuccess = createAction("user/fetchSuccess", (data: unknown) => data);
  const fetchError = createAction("user/fetchError", (error: string) => error);
  const store = makeStore({
    user: createReducer({ status: "idle", data: null, error: null } as AsyncData)
      .with(fetchStart, () => ({ status: "loading", data: null, error: null }))
      .with(fetchSuccess, (s, a) => ({ status: "success", data: a.payload, error: null }))
      .with(fetchError, (s, a) => ({ status: "error", data: null, error: a.payload })),
  });
  const selectUser = store.createSelector((s) => s.user);
  const load = async () => {
    store.dispatch(fetchStart());
    try {
      const data = await Promise.resolve({ id: 1, name: "Ada" });
      store.dispatch(fetchSuccess(data));
    } catch (e) {
      store.dispatch(fetchError(String(e)));
    }
  };
  return {
    load,
    getStatus: () => selectUser.select(store.state).status,
    getData: () => selectUser.select(store.state).data,
    getError: () => selectUser.select(store.state).error,
  };
}

// 6. Form state + derived flags
export function formScenario(): FormScenario {
  const setField = createAction(
    "form/set",
    (name: keyof FormFields, value: string) => ({ name, value })
  );
  const store = makeStore({
    form: createReducer({ name: "", email: "", age: "" } as FormFields).with(
      setField,
      (s, a) => ({ ...s, [a.payload.name]: a.payload.value })
    ),
  });
  const selectField = (name: keyof FormFields) => store.createSelector((s) => s.form[name]);
  const selectIsDirty = store.createSelector(
    (s) => s.form.name !== "" || s.form.email !== "" || s.form.age !== ""
  );
  const selectIsValid = store.createSelector(
    (s) =>
      s.form.name !== "" &&
      /^\S+@\S+\.\S+$/.test(s.form.email) &&
      Number(s.form.age) > 0
  );
  return {
    setField: (name, value) => store.dispatch(setField(name, value)),
    getField: (name) => selectField(name).select(store.state),
    isDirty: () => selectIsDirty.select(store.state),
    isValid: () => selectIsValid.select(store.state),
  };
}

// 7. Deep nested immutable update
export function deepScenario(): DeepScenario {
  const setDeep = createAction("deep/set", (value: number) => value);
  const store = makeStore({
    deep: createReducer({ a: { b: { c: { value: 0 } } } } as DeepState).with(
      setDeep,
      (_s, a) => ({ a: { b: { c: { value: a.payload } } } })
    ),
  });
  const selectDeepValue = store.createSelector((s) => s.deep.a.b.c.value);
  return {
    setDeepValue: (v) => store.dispatch(setDeep(v)),
    getDeepValue: () => selectDeepValue.select(store.state),
  };
}

// 8. Batch/atomic update (one dispatch = one notification)
export function batchScenario(): BatchScenario {
  const setAll = createAction("batch/set", (a: number, b: number, c: number) => ({ a, b, c }));
  const store = makeStore({
    batch: createReducer({ a: 0, b: 0, c: 0 }).with(setAll, (_s, a) => ({
      a: a.payload.a,
      b: a.payload.b,
      c: a.payload.c,
    })),
  });
  const selectValues = store.createSelector((s) => ({ ...s.batch }));
  return {
    setAll: (a, b, c) => store.dispatch(setAll(a, b, c)),
    getValues: () => selectValues.select(store.state),
  };
}

// 9. Subscription granularity (unrelated subscribers must not fire)
export function granularityScenario(): GranularityScenario {
  const setValue = createAction("gran/value", (v: number) => v);
  const setOther = createAction("gran/other", (v: number) => v);
  const store = makeStore({
    gran: createReducer({ value: 0, other: 0 })
      .with(setValue, (s, a) => ({ ...s, value: a.payload }))
      .with(setOther, (s, a) => ({ ...s, other: a.payload })),
  });
  const selectValue = store.createSelector((s) => s.gran.value);
  const selectOther = store.createSelector((s) => s.gran.other);
  const subscribe = (selector: typeof selectValue, cb: () => void) => {
    const sub = selector().observe({ value: () => cb() });
    return () => sub.unsubscribe();
  };
  return {
    setValue: (v) => store.dispatch(setValue(v)),
    setOther: (v) => store.dispatch(setOther(v)),
    subscribeValue: (cb) => subscribe(selectValue, cb),
    subscribeOther: (cb) => subscribe(selectOther, cb),
  };
}

// 10. Reaction / side-effect with cleanup
export function reactionScenario(): ReactionScenario {
  const setValue = createAction("react/set", (v: number) => v);
  const store = makeStore({
    react: createReducer({ value: 0 }).with(setValue, (_s, a) => ({ value: a.payload })),
  });
  const selectValue = store.createSelector((s) => s.react.value);
  return {
    setValue: (v) => store.dispatch(setValue(v)),
    onValueChange: (cb) => {
      const sub = selectValue().observe({ value: (v) => cb(v) });
      return () => sub.unsubscribe();
    },
  };
}
