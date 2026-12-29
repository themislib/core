import { waitFor } from "@themislib/core/saga";
import { selectReady } from "../todos-selectors";

export function* todosSaga() {
  yield* waitFor(selectReady, [], (ready) => ready === true, 5000);
}