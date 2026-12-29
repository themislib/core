import { StreamingStore } from "@themislib/core/streaming-store";

export const appStore = new Store();

class UnrelatedStore {
  createSelector<T>(callback: (state: unknown) => T) {
    return callback;
  }
}

export const unrelatedStore = new UnrelatedStore();