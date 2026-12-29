import { takeLatestFromSelector } from "@themislib/core/saga";
import { selectReady } from "../todos-selectors";

function* readyWorker() {}

export function* todosSaga() {
  yield* takeLatestFromSelector(selectReady, readyWorker);
}