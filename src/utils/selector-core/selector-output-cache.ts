import type {
  SelectorOutputCacheKey,
  SelectorOutputCacheOptions,
  SelectorOutputFactory,
} from "../types";

export type {
  SelectorOutputCacheKey,
  SelectorOutputCacheOptions,
  SelectorOutputFactory,
} from "../types";

type PrimitiveCacheKey = string | number | boolean | bigint | symbol | null | undefined;

type SelectorOutputCacheNode = {
  weakChildren?: WeakMap<object, SelectorOutputCacheNode>;
  primitiveChildren?: Map<PrimitiveCacheKey, SelectorOutputCacheNode>;
  hasValue?: true;
  value?: unknown;
};

type SelectorOutputCacheTraceState = {
  observableCacheRequestCount: number;
  observableCacheCachedCount: number;
  outputCacheHitCount: number;
  outputCacheMissCount: number;
};

const isWeakCacheKey = (key: unknown): key is object =>
  (typeof key === "object" && key !== null) || typeof key === "function";

const getWeakChild = (node: SelectorOutputCacheNode, key: object): SelectorOutputCacheNode => {
  node.weakChildren ??= new WeakMap<object, SelectorOutputCacheNode>();

  const existing = node.weakChildren.get(key);
  if (existing) {
    return existing;
  }

  const child: SelectorOutputCacheNode = {};
  node.weakChildren.set(key, child);
  return child;
};

const getPrimitiveChild = (
  node: SelectorOutputCacheNode,
  key: PrimitiveCacheKey
): SelectorOutputCacheNode => {
  node.primitiveChildren ??= new Map<PrimitiveCacheKey, SelectorOutputCacheNode>();

  const existing = node.primitiveChildren.get(key);
  if (existing) {
    return existing;
  }

  const child: SelectorOutputCacheNode = {};
  node.primitiveChildren.set(key, child);
  return child;
};

const getChild = (node: SelectorOutputCacheNode, key: unknown): SelectorOutputCacheNode => {
  if (isWeakCacheKey(key)) {
    return getWeakChild(node, key);
  }

  return getPrimitiveChild(node, key as PrimitiveCacheKey);
};

const root: SelectorOutputCacheNode = {};
const traceStateByStateSource = new WeakMap<
  object,
  WeakMap<SelectorOutputCacheKey, SelectorOutputCacheTraceState>
>();

export const evictSelectorOutputsForStateSource = (stateSource: object): void => {
  root.weakChildren?.delete(stateSource);
  traceStateByStateSource.delete(stateSource);
};

type SelectorOutputCachePathEntry = {
  node: SelectorOutputCacheNode;
  parent: SelectorOutputCacheNode;
  key: unknown;
  isWeak: boolean;
};

const isCacheNodeEmpty = (node: SelectorOutputCacheNode): boolean =>
  !node.hasValue &&
  (node.weakChildren === undefined || node.weakChildren.size === 0) &&
  (node.primitiveChildren === undefined || node.primitiveChildren.size === 0);

const deleteChildEntry = (entry: SelectorOutputCachePathEntry): void => {
  if (entry.isWeak) {
    const children = entry.parent.weakChildren;
    children?.delete(entry.key as object);
    if (children && children.size === 0) {
      entry.parent.weakChildren = undefined;
    }
  } else {
    const children = entry.parent.primitiveChildren;
    children?.delete(entry.key as PrimitiveCacheKey);
    if (children && children.size === 0) {
      entry.parent.primitiveChildren = undefined;
    }
  }
};

export const evictSelectorOutput = (
  stateSource: object,
  selectorFunc: SelectorOutputCacheKey,
  selectorArgs: readonly unknown[],
  expectedOutput?: unknown
): void => {
  const path: SelectorOutputCachePathEntry[] = [];

  let current = root.weakChildren?.get(stateSource);
  if (!current) return;
  path.push({ node: current, parent: root, key: stateSource, isWeak: true });

  current = current.weakChildren?.get(selectorFunc);
  if (!current) return;
  path.push({ node: current, parent: path[0].node, key: selectorFunc, isWeak: true });

  for (const arg of selectorArgs) {
    const parent = current;
    const isWeak = isWeakCacheKey(arg);
    current = isWeak
      ? current.weakChildren?.get(arg as object)
      : current.primitiveChildren?.get(arg as PrimitiveCacheKey);
    if (!current) return;
    path.push({ node: current, parent, key: arg, isWeak });
  }

  if (!current.hasValue || (expectedOutput !== undefined && current.value !== expectedOutput)) {
    return;
  }

  current.hasValue = undefined;
  current.value = undefined;

  // Prune the now-empty leaf and any empty ancestors so a long-lived Store does
  // not retain a primitive-argument node per distinct selector argument. The root
  // node (path[0]) is never pruned; the stateSource node is reclaimed on disposal.
  for (let i = path.length - 1; i > 0; i -= 1) {
    const entry = path[i];
    if (!isCacheNodeEmpty(entry.node)) {
      break;
    }
    deleteChildEntry(entry);
  }
};

export const getOutputCachePrimitiveNodeCount = (
  stateSource: object,
  selectorFunc: SelectorOutputCacheKey
): number => {
  const selectorNode = root.weakChildren?.get(stateSource)?.weakChildren?.get(selectorFunc);
  if (!selectorNode) return 0;

  let count = 0;
  const visit = (node: SelectorOutputCacheNode): void => {
    if (node.primitiveChildren) {
      node.primitiveChildren.forEach((child) => {
        count += 1;
        visit(child);
      });
    }
  };
  visit(selectorNode);
  return count;
};

const getTraceState = (
  stateSource: object,
  selectorFunc: SelectorOutputCacheKey
): SelectorOutputCacheTraceState => {
  let traceStateBySelector = traceStateByStateSource.get(stateSource);
  if (!traceStateBySelector) {
    traceStateBySelector = new WeakMap();
    traceStateByStateSource.set(stateSource, traceStateBySelector);
  }
  const existing = traceStateBySelector.get(selectorFunc);
  if (existing) {
    return existing;
  }

  const state = {
    observableCacheRequestCount: 0,
    observableCacheCachedCount: 0,
    outputCacheHitCount: 0,
    outputCacheMissCount: 0,
  };
  traceStateBySelector.set(selectorFunc, state);
  return state;
};

const reportCacheTrace = (
  selectorFunc: SelectorOutputCacheKey,
  options: SelectorOutputCacheOptions | undefined,
  traceState: SelectorOutputCacheTraceState | undefined,
  outputCacheStatus: "hit" | "miss"
): void => {
  if (!traceState) return;

  options?.traceReporter?.({
    selectorFunc: selectorFunc as any,
    observableCacheRequestCount: traceState.observableCacheRequestCount,
    observableCacheCachedCount: traceState.observableCacheCachedCount,
    outputCacheStatus,
    outputCacheRequestCount: traceState.observableCacheRequestCount,
    outputCacheHitCount: traceState.outputCacheHitCount,
    outputCacheMissCount: traceState.outputCacheMissCount,
  });
};

export const getOrCreate = <OUTPUT>(
  stateSource: object,
  selectorFunc: SelectorOutputCacheKey,
  selectorArgs: readonly unknown[],
  factory: SelectorOutputFactory<OUTPUT>,
  options?: SelectorOutputCacheOptions
): OUTPUT => {
  const traceState = options?.traceReporter ? getTraceState(stateSource, selectorFunc) : undefined;
  if (traceState) {
    traceState.observableCacheRequestCount += 1;
  }

  let current = getChild(root, stateSource);
  current = getChild(current, selectorFunc);

  for (const arg of selectorArgs) {
    current = getChild(current, arg);
  }

  if (current.hasValue) {
    if (traceState) {
      traceState.outputCacheHitCount += 1;
    }
    reportCacheTrace(selectorFunc, options, traceState, "hit");
    return current.value as OUTPUT;
  }

  let value: OUTPUT;
  const releaseInactiveOutput = () => {
    evictSelectorOutput(stateSource, selectorFunc, selectorArgs, value);
  };
  value = factory(releaseInactiveOutput);
  current.value = value;
  current.hasValue = true;
  if (traceState) {
    traceState.observableCacheCachedCount += 1;
    traceState.outputCacheMissCount += 1;
  }
  reportCacheTrace(selectorFunc, options, traceState, "miss");
  return value;
};