import { take } from "typed-redux-saga";
import { createChannelFromSelector } from "@themislib/core/saga";
import { selectReady } from "../todos-selectors";

export function* todosSaga() {
  const channel = yield* createChannelFromSelector(selectReady);
  while (true) {
    yield* take(channel);
  }
}