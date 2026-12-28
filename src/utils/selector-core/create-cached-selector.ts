import { shallowEqual } from "fast-equals";
import type {
  AccessedPath,
  CachedSelector,
  CreateCachedSelectorOptions,
  SelectorArgumentChange,
  SelectorInvalidationReason,
  SelectorResultOutcome,
  SelectorTrackingContext,
  SelectorTrackingPathNode,
} from "../types";

export type {
  AccessedPath,
  CachedSelector,
  CreateCachedSelectorOptions,
  SelectorAccessTrace,
  SelectorArgumentChange,
  SelectorComputationTraceOptions,
  SelectorInvalidationReason,
  SelectorOutputCacheTrace,
  SelectorResultOutcome,
  SelectorTrace,
  SelectorTraceReporter,
  SelectorTrackingContext,
  SelectorTrackingPathNode,
} from "../types";

const proxyValuesWeakMap = new WeakMap<object, unknown>();
const collectionFieldsSet = new Set(["idField", "ids", "map", "refsCount"]);
const safePropertyNameRegex = /^[A-Za-z_$][0-9A-Za-z_$]*$/;
const redactedArgumentPathSegment = "<selector-argument>";

const renderAccessedPathSegment = (segment: string | symbol, index: number): string => {
  if (typeof segment === "symbol") {
    return `[${String(segment)}]`;
  }

  if (index === 0 && safePropertyNameRegex.test(segment)) {
    return segment;
  }

  if (safePropertyNameRegex.test(segment)) {
    return `.${segment}`;
  }

  return `[${JSON.stringify(segment)}]`;
};

export const renderAccessedPath = (path: AccessedPath): string =>
  path.map(renderAccessedPathSegment).join("");

export const renderAccessedPaths = (
  accessedPaths: Set<string>,
  parsedPaths: Map<string, AccessedPath>
): string[] =>
  Array.from(accessedPaths)
    .map((pathString) => parsedPaths.get(pathString))
    .filter((path): path is AccessedPath => Boolean(path))
    .map(renderAccessedPath)
    .sort();

const getArgumentPropertyKeys = (args: readonly unknown[]): Set<string | symbol> => {
  const keys = new Set<string | symbol>();
  for (const arg of args) {
    if (typeof arg === "symbol") {
      keys.add(arg);
    } else if (arg === null || typeof arg !== "object" && typeof arg !== "function") {
      keys.add(String(arg));
    }
  }
  return keys;
};

export const getRawValue = <R>(maybeProxy: R): R => {
  if (maybeProxy === null || (typeof maybeProxy !== "object" && typeof maybeProxy !== "function")) {
    return maybeProxy;
  }

  return (proxyValuesWeakMap.get(maybeProxy as object) as R | undefined) ?? maybeProxy;
};

const isCollectionLike = (item: object): boolean => {
  const record = item as Record<string, unknown>;

  if (typeof record.idField !== "string") return false;
  if (!Array.isArray(record.ids)) return false;
  if (typeof record.map !== "object" || record.map === null || Array.isArray(record.map)) {
    return false;
  }
  if (
    typeof record.refsCount !== "object" ||
    record.refsCount === null ||
    Array.isArray(record.refsCount)
  ) {
    return false;
  }

  for (const itemKey of Object.keys(item)) {
    if (!collectionFieldsSet.has(itemKey)) {
      return false;
    }
  }

  return true;
};

// Selectors share a single Proxy per (state object, path) via a shared tracking
// context, instead of each selector building its own Proxy tree. The get trap is
// context-free: it reads the currently-executing selector's accessed-nodes set
// from a transient module-level pointer (set/restored with try/finally around
// each selector run). Accessed paths are a persistent trie whose nodes carry a
// precomputed path array, so string path metadata is only materialized when a
// trace reporter is configured.
let activeAccessedNodes: Set<SelectorTrackingPathNode> | null = null;

const createPathNode = (
  key: string | symbol,
  parent: SelectorTrackingPathNode | null,
  path: AccessedPath
): SelectorTrackingPathNode => ({
  key,
  parent,
  children: null,
  path,
});

export const createSelectorTrackingContext = (): SelectorTrackingContext => ({
  root: createPathNode("", null, []),
  proxyCache: new WeakMap(),
});

const getOrCreateChild = (
  parent: SelectorTrackingPathNode,
  key: string | symbol
): SelectorTrackingPathNode => {
  let children = parent.children;
  if (children === null) {
    children = new Map();
    parent.children = children;
  }

  const existing = children.get(key);
  if (existing !== undefined) {
    return existing;
  }

  const child = createPathNode(key, parent, [...parent.path, key]);
  children.set(key, child);
  return child;
};

export const createTrackingProxy = <T>(
  target: T,
  context: SelectorTrackingContext,
  parentNode: SelectorTrackingPathNode = context.root
): T => {
  if (target === null || target === undefined || typeof target !== "object") {
    return target;
  }

  const rawTarget = getRawValue(target) as object;
  let proxiesByNode = context.proxyCache.get(rawTarget);
  if (proxiesByNode) {
    const cachedProxy = proxiesByNode.get(parentNode);
    if (cachedProxy) {
      return cachedProxy as T;
    }
  } else {
    proxiesByNode = new Map();
    context.proxyCache.set(rawTarget, proxiesByNode);
  }

  const proxy = new Proxy(rawTarget, {
    get(obj, prop) {
      const value = Reflect.get(obj, prop);
      if (!prop) {
        return value;
      }

      if (typeof prop === "string" && collectionFieldsSet.has(prop) && isCollectionLike(obj)) {
        return value;
      }

      const node = getOrCreateChild(parentNode, prop);
      const accessed = activeAccessedNodes;
      if (accessed) {
        accessed.add(node);
      }

      if (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        !isCollectionLike(value)
      ) {
        return createTrackingProxy(value, context, node);
      }

      return value;
    },
  });

  proxyValuesWeakMap.set(proxy, rawTarget);
  proxiesByNode.set(parentNode, proxy);

  return proxy as T;
};

const isNodeChanged = <STATE>(
  node: SelectorTrackingPathNode,
  prevState: STATE,
  nextState: STATE
): boolean => {
  let prev: any = prevState;
  let next: any = nextState;

  for (const key of node.path) {
    prev = prev ? prev[key] : undefined;
    next = next ? next[key] : undefined;
    if (prev === next) {
      return false;
    }
  }

  return true;
};

export const hasStateChanged = <STATE>(
  oldState: STATE,
  newState: STATE,
  accessedNodes: Set<SelectorTrackingPathNode>,
  changedNodes?: Set<SelectorTrackingPathNode>
): boolean => {
  let anyChanged = false;

  for (const node of accessedNodes) {
    if (!isNodeChanged(node, oldState, newState)) {
      continue;
    }

    if (!changedNodes) {
      return true;
    }

    changedNodes.add(node);
    anyChanged = true;
  }

  return anyChanged;
};

const getArgumentType = (args: readonly unknown[], position: number): string => {
  if (position >= args.length) return "missing";
  const argument = args[position];
  if (argument === null) return "null";
  if (Array.isArray(argument)) return "array";
  return typeof argument;
};

const getChangedArguments = (
  previousArgs: readonly unknown[],
  currentArgs: readonly unknown[]
): SelectorArgumentChange[] => {
  const changes: SelectorArgumentChange[] = [];
  const argumentCount = Math.max(previousArgs.length, currentArgs.length);
  for (let position = 0; position < argumentCount; position += 1) {
    if (
      position < previousArgs.length &&
      position < currentArgs.length &&
      Object.is(previousArgs[position], currentArgs[position])
    ) {
      continue;
    }
    changes.push({
      position,
      previousType: getArgumentType(previousArgs, position),
      currentType: getArgumentType(currentArgs, position),
    });
  }
  return changes;
};

const materializePathMetadata = (
  nodes: Set<SelectorTrackingPathNode> | undefined,
  argumentPropertyKeys: Set<string | symbol>
): { accessedPaths: Set<string>; parsedPaths: Map<string, AccessedPath> } => {
  const accessedPaths = new Set<string>();
  const parsedPaths = new Map<string, AccessedPath>();
  if (!nodes) {
    return { accessedPaths, parsedPaths };
  }

  for (const node of nodes) {
    const redactedPath = node.path.map((segment) =>
      argumentPropertyKeys.has(segment) ? redactedArgumentPathSegment : segment
    );
    const pathString = JSON.stringify(redactedPath);
    accessedPaths.add(pathString);
    parsedPaths.set(pathString, redactedPath);
  }

  return { accessedPaths, parsedPaths };
};

// Selector instances register a reset so a Store can release their retained
// metadata (previous state/result, accessed paths) on disposal instead of
// holding the last state tree in memory after the Store is gone.
const selectorResets = new WeakMap<CachedSelector<any, any, any[]>, () => void>();

export const resetSelector = (selector: CachedSelector<any, any, any[]>): void => {
  selectorResets.get(selector)?.();
};

export const createCachedSelector = <STATE, ARGS extends unknown[] = [], R = undefined>(
  selectorFunc: CachedSelector<STATE, R, ARGS>,
  options?: CreateCachedSelectorOptions<STATE, R, ARGS>
): CachedSelector<STATE, R, ARGS> => {
  const traceReporter = options?.traceReporter;
  const hasExplicitTraceCategories =
    options?.traceExecution !== undefined ||
    options?.traceInvalidation !== undefined ||
    options?.traceArguments !== undefined ||
    options?.traceResults !== undefined;
  const traceExecution = Boolean(
    traceReporter && (options?.traceExecution ?? !hasExplicitTraceCategories)
  );
  const traceInvalidation = Boolean(traceReporter && options?.traceInvalidation);
  const traceArguments = Boolean(traceReporter && options?.traceArguments);
  const traceResults = Boolean(traceReporter && options?.traceResults);
  const traceState = traceReporter ? { recomputationCount: 0 } : undefined;
  let previousResult: R | undefined = undefined;
  let hasPreviousResult = false;
  let previousArgs: ARGS | undefined = undefined;
  let previousState: STATE | undefined = undefined;
  const trackingContext = options?.trackingContext ?? createSelectorTrackingContext();
  const accessedNodes = new Set<SelectorTrackingPathNode>();

  const cachedSelector = (state: STATE, ...args: ARGS): R => {
    const rawValue = getRawValue(state);
    if (options?.lockUpdatesPredicate?.(rawValue) && hasPreviousResult) {
      return previousResult as R;
    }

    const firstExecution = previousArgs === undefined;
    const argsChanged = firstExecution || !shallowEqual(args, previousArgs);
    const changedNodes =
      traceInvalidation && !argsChanged && previousState
        ? new Set<SelectorTrackingPathNode>()
        : undefined;
    const stateChanged =
      !argsChanged && previousState
        ? hasStateChanged(previousState, rawValue, accessedNodes, changedNodes)
        : true;

    if (!argsChanged && !stateChanged && hasPreviousResult) {
      previousState = rawValue;
      return previousResult as R;
    }

    if (rawValue !== state) {
      const result = selectorFunc(state, ...args);
      previousArgs = args;
      previousResult = result;
      hasPreviousResult = true;
      return result;
    }

    accessedNodes.clear();
    const trackedState = createTrackingProxy(state, trackingContext);
    const executionStartedAt = traceExecution ? performance.now() : undefined;
    const previousActive = activeAccessedNodes;
    activeAccessedNodes = accessedNodes;
    let maybeProxyResult: unknown;
    try {
      maybeProxyResult = selectorFunc(trackedState, ...args);
    } finally {
      activeAccessedNodes = previousActive;
    }
    const result = getRawValue(maybeProxyResult);
    const executionDurationMs =
      executionStartedAt === undefined ? undefined : performance.now() - executionStartedAt;
    const retainedPreviousReference =
      hasPreviousResult && shallowEqual(previousResult, result);
    const finalResult: R = retainedPreviousReference ? (previousResult as R) : result;

    if (traceState) {
      traceState.recomputationCount += 1;
      const invalidationReason: SelectorInvalidationReason | undefined = traceInvalidation
        ? firstExecution
          ? "first-execution"
          : argsChanged
            ? "selector-arguments-changed"
            : stateChanged
              ? "accessed-state-paths-changed"
              : "previous-result-unavailable"
        : undefined;
      const resultOutcome: SelectorResultOutcome | undefined = traceResults
        ? firstExecution
          ? "initial"
          : retainedPreviousReference
            ? "retained-reference"
            : "changed"
        : undefined;
      const argumentPropertyKeys = getArgumentPropertyKeys(args);
      const accessedMetadata = traceExecution
        ? materializePathMetadata(accessedNodes, argumentPropertyKeys)
        : { accessedPaths: new Set<string>(), parsedPaths: new Map<string, AccessedPath>() };
      const changedMetadata = traceInvalidation
        ? materializePathMetadata(changedNodes, argumentPropertyKeys)
        : { accessedPaths: new Set<string>(), parsedPaths: new Map<string, AccessedPath>() };
      const traceParsedPaths = new Map([
        ...accessedMetadata.parsedPaths,
        ...changedMetadata.parsedPaths,
      ]);
      traceReporter?.({
        selectorFunc,
        recomputationCount: traceState.recomputationCount,
        ...(traceExecution
          ? {
              accessedPathCount: accessedMetadata.accessedPaths.size,
              accessedPaths: accessedMetadata.accessedPaths,
              parsedPaths: traceParsedPaths,
              executionDurationMs,
            }
          : {}),
        ...(traceInvalidation
          ? {
              invalidationReason,
              changedAccessedPaths: changedNodes
                ? changedMetadata.accessedPaths
                : undefined,
              parsedPaths: traceParsedPaths,
            }
          : {}),
        ...(traceArguments
          ? {
              argumentsChanged: !firstExecution && argsChanged,
              changedArguments:
                !firstExecution && argsChanged && previousArgs
                  ? getChangedArguments(previousArgs, args)
                  : [],
            }
          : {}),
        ...(traceResults ? { resultOutcome } : {}),
      });
    }

    previousResult = finalResult;
    hasPreviousResult = true;
    previousArgs = args;
    previousState = rawValue;

    return finalResult;
  };

  selectorResets.set(cachedSelector, () => {
    previousResult = undefined;
    hasPreviousResult = false;
    previousArgs = undefined;
    previousState = undefined;
    accessedNodes.clear();
  });

  return cachedSelector;
};
