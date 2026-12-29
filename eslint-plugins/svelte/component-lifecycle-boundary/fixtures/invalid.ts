import { onMount } from "svelte";
import { getDispatch } from "@themislib/svelte";

onMount(() => {
  const dispatch = getDispatch();
  dispatch({ type: "todos/load" });
});