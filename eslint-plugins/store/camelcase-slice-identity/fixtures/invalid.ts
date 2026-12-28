import { StreamingStore } from "@themislib/core/streaming-store";
import { StreamingStore } from "@themislib/core/streaming-store";
import { StreamingStore } from "@themislib/core/streaming-store";
import { createAction, createAsyncAction } from "@themislib/core/utils/store/create-action";
import { todoItemsReducer } from "./todo-items-slice";

export const addTodo = createAction("todo-items/add");
export const loadTodo = createAsyncAction("TodoItems/load", "todo_items/loadSuccess", async () => ({}));

const reducers = { TodoItems: todoItemsReducer };

export const store = new Store({ "todo-items": todoItemsReducer, todo_items: todoItemsReducer });
export const reactStore = new ReactStore(reducers);
export const streamingStore = new StreamingStore({ ["TodoItems"]: todoItemsReducer });