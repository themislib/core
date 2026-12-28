import { onMount } from "svelte";
import { getDispatch } from "@themislib/core/svelte-store";

onMount(() => {
  const dispatch = getDispatch();
  dispatch({ type: "todos/load" });
});