// Shared domain types + uniform scenario interfaces for the library comparison.

export type Todo = { id: string; text: string; done: boolean };
export type Item = { id: string; value: number; label: string };
export type AsyncStatus = "idle" | "loading" | "success" | "error";
export type AsyncData<T = unknown> = {
  status: AsyncStatus;
  data: T | null;
  error: string | null;
};
export type FormFields = { name: string; email: string; age: string };
export type DeepState = { a: { b: { c: { value: number } } } };

// 1. Primitive counter
export interface CounterScenario {
  increment(): void;
  decrement(): void;
  getCount(): number;
}

// 2. Derived/computed value (memoized)
export interface DerivedScenario {
  increment(): void;
  getCount(): number;
  getDouble(): number;
  getIsEven(): boolean;
}

// 3. Parameterized lookup by id
export interface ItemByIdScenario {
  setItem(item: Item): void;
  getItem(id: string): Item | undefined;
}

// 4. Collection CRUD + derived aggregates
export interface CollectionScenario {
  addTodo(text: string): void;
  removeTodo(id: string): void;
  toggleTodo(id: string): void;
  getCompletedCount(): number;
  getActiveTodos(): Todo[];
}

// 5. Async fetch (loading/error/data)
export interface AsyncScenario {
  load(): Promise<void>;
  getStatus(): AsyncStatus;
  getData(): unknown;
  getError(): string | null;
}

// 6. Form state + derived flags
export interface FormScenario {
  setField<K extends keyof FormFields>(name: K, value: FormFields[K]): void;
  getField<K extends keyof FormFields>(name: K): FormFields[K];
  isDirty(): boolean;
  isValid(): boolean;
}

// 7. Deep nested immutable update
export interface DeepScenario {
  setDeepValue(v: number): void;
  getDeepValue(): number;
}

// 8. Batch/atomic update (one notification for several values)
export interface BatchScenario {
  setAll(a: number, b: number, c: number): void;
  getValues(): { a: number; b: number; c: number };
}

// 9. Subscription granularity (skip unrelated subscribers)
export interface GranularityScenario {
  setValue(v: number): void;
  setOther(v: number): void;
  subscribeValue(cb: () => void): () => void;
  subscribeOther(cb: () => void): () => void;
}

// 10. Reaction / side-effect with cleanup
export interface ReactionScenario {
  setValue(v: number): void;
  onValueChange(cb: (v: number) => void): () => void;
}
