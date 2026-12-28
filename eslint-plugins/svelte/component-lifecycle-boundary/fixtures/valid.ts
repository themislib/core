import { onMount } from "svelte";
import { getDispatch } from "@themislib/core/svelte-store";

const dispatch = getDispatch();

onMount(() => {
  dispatch({ type: "todos/load" });
});