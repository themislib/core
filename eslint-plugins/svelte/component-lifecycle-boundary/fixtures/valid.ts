import { onMount } from "svelte";
import { getDispatch } from "@themislib/svelte";

const dispatch = getDispatch();

onMount(() => {
  dispatch({ type: "todos/load" });
});