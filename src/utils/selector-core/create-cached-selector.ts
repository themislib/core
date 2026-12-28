import { shallowEqual } from "fast-equals";
import { DEFAULT_PATH_CACHE_SIZE } from "../../store-options";
import type {
  AccessedPath,
  CachedSelector,
  CreateCachedSelectorOptions,
  SelectorArgumentChange,
  SelectorInvalidationReason,
  SelectorResultOutcome,
  SelectorPathCache,
  SelectorTrackingContext,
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
  SelectorPathCache,
  SelectorTrackingContext,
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
// context-free: it reads the currently-executing selector's accessed-paths set
// from a transient module-level pointer (set/restored with try/finally around
// each selector run). Accessed paths are stored in a bounded rotating cache
// (primary + backup generations) so a long-lived session does not accumulate
// distinct path metadata without bound: when the primary generation fills, it
// rotates to backup, the old backup is cleared and becomes the new primary, and
// the oldest paths are evicted. String path metadata is only materialized when a
// trace reporter is configured.
const pathKeySeparator = "\u0001";

let activeAccessedPaths: Set<AccessedPath> | null = null;

const createPathCache = (maxSize: number): SelectorPathCache => ({
  primary: new Map(),
  backup: new Map(),
  maxSize,
});

const rotatePathCache = (cache: SelectorPathCache): void => {
  const oldPrimary = cache.primary;
  const oldBackup = cache.backup;
  oldBackup.clear();
  cache.primary = oldBackup;
  cache.backup = oldPrimary;
};

const buildPathKey = (parentPathKey: string, segment: string | symbol): string => {
  const encoded = typeof segment === "symbol" ? String(segment) : segment;
  const encodedSegment = `${encoded.length}:${encoded}`;
  return parentPathKey === "" ? encodedSegment : parentPathKey + pathKeySeparator + encodedSegment;
};

const getOrCreatePath = (
  cache: SelectorPathCache,
  pathKey: string,
  parentPath: AccessedPath,
  segment: string | symbol
): AccessedPath => {
  const primaryPath = cache.primary.get(pathKey);
  if (primaryPath !== undefined) {
    return primaryPath;
  }

  const backupPath = cache.backup.get(pathKey);
  if (backupPath !== undefined) {
    return backupPath;
  }

  const path = [...parentPath, segment];
  if (cache.primary.size >= cache.maxSize) {
    rotatePathCache(cache);
  }
  cache.primary.set(pathKey, path);
  return path;
};

export const createSelectorTrackingContext = (
  maxSize = DEFAULT_PATH_CACHE_SIZE
): SelectorTrackingContext => ({
  pathCache: createPathCache(maxSize),
  proxyCache: new WeakMap(),
});

export const createTrackingProxy = <T>(
  target: T,
  context: SelectorTrackingContext,
  parentPathKey = "",
  parentPath: AccessedPath = []
): T => {
  if (target === null || target === undefined || typeof target !== "object") {
    return target;
  }

  const rawTarget = getRawValue(target) as object;
  let proxiesByPath = context.proxyCache.get(rawTarget);
  if (proxiesByPath) {
    const cachedProxy = proxiesByPath.get(parentPathKey);
    if (cachedProxy) {
      return cachedProxy as T;
    }
  } else {
    proxiesByPath = new Map();
    context.proxyCache.set(rawTarget, proxiesByPath);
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

      const pathKey = buildPathKey(parentPathKey, prop);
      const path = getOrCreatePath(context.pathCache, pathKey, parentPath, prop);
      const accessed = activeAccessedPaths;
      if (accessed) {
        accessed.add(path);
      }

      if (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        !isCollectionLike(value)
      ) {
        return createTrackingProxy(value, context, pathKey, path);
      }

      return value;
    },
  });

  proxyValuesWeakMap.set(proxy, rawTarget);
  proxiesByPath.set(parentPathKey, proxy);

  return proxy as T;
};

const isPathChanged = <STATE>(
  path: AccessedPath,
  prevState: STATE,
  nextState: STATE
): boolean => {
  let prev: any = prevState;
  let next: any = nextState;

  for (const key of path) {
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
  accessedPaths: Set<AccessedPath>,
  changedPaths?: Set<AccessedPath>
): boolean => {
  let anyChanged = false;

  for (const path of accessedPaths) {
    if (!isPathChanged(path, oldState, newState)) {
      continue;
    }

    if (!changedPaths) {
      return true;
    }

    changedPaths.add(path);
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
  paths: Set<AccessedPath> | undefined,
  argumentPropertyKeys: Set<string | symbol>
): { accessedPaths: Set<string>; parsedPaths: Map<string, AccessedPath> } => {
  const accessedPaths = new Set<string>();
  const parsedPaths = new Map<string, AccessedPath>();
  if (!paths) {
    return { accessedPaths, parsedPaths };
  }

  for (const path of paths) {
    const redactedPath = path.map((segment) =>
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
  const accessedPaths = new Set<AccessedPath>();

  const cachedSelector = (state: STATE, ...args: ARGS): R => {
    const rawValue = getRawValue(state);
    if (options?.lockUpdatesPredicate?.(rawValue) && hasPreviousResult) {
      return previousResult as R;
    }

    const firstExecution = previousArgs === undefined;
    const argsChanged = firstExecution || !shallowEqual(args, previousArgs);
    const changedPaths =
      traceInvalidation && !argsChanged && previousState
        ? new Set<AccessedPath>()
        : undefined;
    const stateChanged =
      !argsChanged && previousState
        ? hasStateChanged(previousState, rawValue, accessedPaths, changedPaths)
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

    accessedPaths.clear();
    const trackedState = createTrackingProxy(state, trackingContext);
    const executionStartedAt = traceExecution ? performance.now() : undefined;
    const previousActive = activeAccessedPaths;
    activeAccessedPaths = accessedPaths;
    let maybeProxyResult: unknown;
    try {
      maybeProxyResult = selectorFunc(trackedState, ...args);
    } finally {
      activeAccessedPaths = previousActive;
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
        ? materializePathMetadata(accessedPaths, argumentPropertyKeys)
        : { accessedPaths: new Set<string>(), parsedPaths: new Map<string, AccessedPath>() };
      const changedMetadata = traceInvalidation
        ? materializePathMetadata(changedPaths, argumentPropertyKeys)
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
              changedAccessedPaths: changedPaths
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
    accessedPaths.clear();
  });

  return cachedSelector;
};
