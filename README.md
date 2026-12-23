# @themislib/core

Framework-agnostic Redux + Saga state management runtime, designed for AI
agents. This package is the shared foundation for the `@themislib/svelte` and
`@themislib/react` adapters.

## What's inside

- `StoreRuntime` — the framework-agnostic store base class (Redux store,
  redux-saga middleware, selector tracing, dev tools, store pruning).
- `StreamingStore` — the concrete Kefir/observable store variant for Node,
  workers, CLIs, and non-UI code paths.
- Saga utilities — `waitFor`, `debounceSaga`, `callWithAbort`, `fetchSaga`,
  `retryWithTimeout`, `wrapStreamingGenerator`, and selector-channel helpers.
- Store helpers — `createAction`, `createAsyncAction`, `createReducer`,
  `booleanPreference`, `domainScoped`, and collection utilities.
- Shared architecture ESLint rules (`@themislib/core`, `store`, `streaming`
  configs) and AI skills (`core`, `setup`, `streaming`).

## Install

```sh
npm install @themislib/core
```

## Quick start

```ts
import { StreamingStore } from '@themislib/core';

const counter = (state = 0, action) =>
  action.type === 'counter/set' ? action.payload : state;

const store = new StreamingStore({ counter });
const dispose = store.init();

const selectCount = store.createSelector((state) => state.counter);
selectCount().observe((value) => console.log(value));

store.dispatch({ type: 'counter/set', payload: 42 });
```

See `docs/` for architecture, sagas, selectors, and testing guidance.
