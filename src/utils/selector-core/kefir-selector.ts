import Kefir, { type Observable, type Property } from "kefir";
import type { StoreRuntime } from "../../store-runtime";
import type { StoreSelectorCallback, StoreState } from "../../types";
import {
  createCachedSelector,
  createSelectorTrackingContext,
  resetSelector,
} from "./create-cached-selector";
import { areStoreUpdatesLocked } from "./store-update-lock";
import type {
  CachedSelector,
  KefirSelectorProperty,
  SelectorComputationTraceOptions,
  SelectorTrackingContext,
} from "../types";
import { shallowEqual } from "fast-equals";

export type { KefirSelectorProperty } from "../types";

const trackingContextByStore = new WeakMap<object, SelectorTrackingContext>();

const getSelectorTrackingContext = (store: StoreRuntime<any, any>): SelectorTrackingContext => {
  let trackingContext = trackingContextByStore.get(store);
  if (!trackingContext) {
    trackingContext = createSelectorTrackingContext(store.selectorPathCacheSize);
    trackingContextByStore.set(store, trackingContext);
  }
  return trackingContext;
};

const selectorResetsByStore = new WeakMap<object, Set<CachedSelector<any, any, any[]>>>();

const registerSelectorReset = (
  store: object,
  selector: CachedSelector<any, any, any[]>
): void => {
  let selectors = selectorResetsByStore.get(store);
  if (!selectors) {
    selectors = new Set();
    selectorResetsByStore.set(store, selectors);
  }
  selectors.add(selector);
};

const unregisterSelectorReset = (
  store: object,
  selector: CachedSelector<any, any, any[]>
): void => {
  const selectors = selectorResetsByStore.get(store);
  if (selectors) {
    selectors.delete(selector);
  }
};

export const disposeSelectorsForStore = (store: object): void => {
  const selectors = selectorResetsByStore.get(store);
  if (selectors) {
    for (const selector of selectors) {
      resetSelector(selector);
    }
    selectorResetsByStore.delete(store);
  }

  const trackingContext = trackingContextByStore.get(store);
  if (trackingContext) {
    trackingContext.pathCache.primary.clear();
    trackingContext.pathCache.backup.clear();
    trackingContextByStore.delete(store);
  }
};

export const getRegisteredSelectorCountForStore = (store: object): number =>
  selectorResetsByStore.get(store)?.size ?? 0;

export const createKefirPropertyFromSubscribe = <T>(
  getSnapshot: () => T,
  subscribe: (listener: (value: T) => void) => (() => void) | { unsubscribe(): void }
): Property<T, any> => {
  return Kefir.stream<T, any>((emitter) => {
    const unsubscribe = subscribe((value) => emitter.value(value));
    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      } else {
        unsubscribe.unsubscribe();
      }
    };
  }).toProperty(getSnapshot);
};

export const createConstantKefirProperty = <T>(value: T): Property<T, never> => {
  return Kefir.constant(value);
};

export const isKefirObservable = <T = any>(arg: unknown): arg is Observable<T, any> => {
  if (!arg || typeof arg !== "object") {
    return false;
  }

  return "observe" in arg && typeof arg.observe === "function";
};

export const createKefirSelectorProperty = <TStore extends StoreRuntime<any, any>, ARGS extends any[], R>(
  stateSource: TStore,
  selectorFunc: StoreSelectorCallback<R, ARGS, StoreState<TStore>>,
  argProperties: Array<Observable<any, any>>,
  getArgsSnapshot: (() => ARGS) | undefined,
  traceOptions?: SelectorComputationTraceOptions<StoreState<TStore>, R, ARGS>,
  onInactive?: () => void
): KefirSelectorProperty<R> => {
  const cachedSelector = createCachedSelector<StoreState<TStore>, ARGS, R>(selectorFunc, {
    lockUpdatesPredicate: areStoreUpdatesLocked,
    trackingContext: getSelectorTrackingContext(stateSource),
    ...traceOptions,
  });
  const getSnapshot = () => {
    if (!getArgsSnapshot) {
      throw new Error("Cannot synchronously snapshot selector observable arguments.");
    }
    return cachedSelector(stateSource.getStoreStateSnapshot() as StoreState<TStore>, ...getArgsSnapshot());
  };
  const combinedInputs = [stateSource.getStoreStateStream(), ...argProperties] as Array<Observable<any, any>>;
  const selected = (Kefir.combine(combinedInputs as any) as Observable<any[], any>)
    .map(([storeState, ...args]) => {
      return cachedSelector(storeState as StoreState<TStore>, ...(args as ARGS));
    })
    .skipDuplicates((a, b) => {
      return shallowEqual(a, b);
    });
  const selectedProperty = (getArgsSnapshot
    ? selected.toProperty(getSnapshot)
    : selected.toProperty()) as Property<R, any>;

  // Register the cached selector only while the output is actively watched, so a
  // long-lived Store does not retain selectors for outputs that were evicted when
  // their last subscriber left. On deactivation the selector is reset (releasing
  // its retained state/result/args/accessed-paths) and unregistered.
  const property = (Kefir.stream<R, any>((emitter) => {
    const subscription = selectedProperty.observe({
      value: (value) => emitter.value(value),
      error: (error) => emitter.error(error),
      end: () => emitter.end(),
    });
    registerSelectorReset(stateSource, cachedSelector);
    return () => {
      subscription.unsubscribe();
      unregisterSelectorReset(stateSource, cachedSelector);
      resetSelector(cachedSelector);
      onInactive?.();
    };
  }).toProperty(getArgsSnapshot ? getSnapshot : undefined) as Property<R, any>);

  return { property, getSnapshot };
};