// All of the app's logic, with no DOM in it.
//
// State is a plain object. The only way to change it is reduce(state, action),
// which returns a new state and never edits the old one. That one rule buys
// three things: every change is testable as input and output, undo is just
// "go back to the previous object", and rendering can compare old and new
// state by identity to know whether anything changed.

export const FILTERS = ['all', 'active', 'done'];

export function initialState() {
  return { todos: [], nextId: 1 };
}

const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

export function reduce(state, action) {
  switch (action.type) {
    case 'add': {
      const text = clean(action.text);
      if (!text) return state; // returning the same object signals "nothing changed"
      const todo = { id: state.nextId, text, done: false };
      return { todos: [...state.todos, todo], nextId: state.nextId + 1 };
    }
    case 'toggle':
      return update(state, action.id, (todo) => ({ ...todo, done: !todo.done }));
    case 'edit': {
      const text = clean(action.text);
      // Saving an empty edit deletes the item, the way most to-do apps behave.
      if (!text) return reduce(state, { type: 'remove', id: action.id });
      return update(state, action.id, (todo) => (todo.text === text ? todo : { ...todo, text }));
    }
    case 'remove': {
      const todos = state.todos.filter((todo) => todo.id !== action.id);
      return todos.length === state.todos.length ? state : { ...state, todos };
    }
    case 'clearDone': {
      const todos = state.todos.filter((todo) => !todo.done);
      return todos.length === state.todos.length ? state : { ...state, todos };
    }
    case 'toggleAll': {
      // If everything is done, untick everything. Otherwise tick everything.
      const done = !state.todos.every((todo) => todo.done);
      if (state.todos.length === 0) return state;
      return { ...state, todos: state.todos.map((todo) => (todo.done === done ? todo : { ...todo, done })) };
    }
    case 'move': {
      const from = state.todos.findIndex((todo) => todo.id === action.id);
      const to = Math.max(0, Math.min(state.todos.length - 1, from + action.by));
      if (from < 0 || from === to) return state;
      const todos = [...state.todos];
      todos.splice(to, 0, ...todos.splice(from, 1));
      return { ...state, todos };
    }
    default:
      return state;
  }
}

function update(state, id, change) {
  let changed = false;
  const todos = state.todos.map((todo) => {
    if (todo.id !== id) return todo;
    const next = change(todo);
    if (next !== todo) changed = true;
    return next;
  });
  return changed ? { ...state, todos } : state;
}

export function visible(state, filter) {
  if (filter === 'active') return state.todos.filter((todo) => !todo.done);
  if (filter === 'done') return state.todos.filter((todo) => todo.done);
  return state.todos;
}

export function counts(state) {
  const done = state.todos.filter((todo) => todo.done).length;
  return { total: state.todos.length, done, active: state.todos.length - done };
}

// Undo and redo as two stacks of past states. Because reduce never mutates,
// keeping an old state costs almost nothing: unchanged todos are shared
// between snapshots, not copied.
export class History {
  #past = [];
  #future = [];

  constructor(state, limit = 100) {
    this.state = state;
    this.limit = limit;
  }

  dispatch(action) {
    const next = reduce(this.state, action);
    if (next === this.state) return false; // no-ops do not create undo steps
    this.#past.push(this.state);
    if (this.#past.length > this.limit) this.#past.shift();
    this.#future = [];
    this.state = next;
    return true;
  }

  undo() {
    if (!this.#past.length) return false;
    this.#future.push(this.state);
    this.state = this.#past.pop();
    return true;
  }

  redo() {
    if (!this.#future.length) return false;
    this.#past.push(this.state);
    this.state = this.#future.pop();
    return true;
  }

  get canUndo() {
    return this.#past.length > 0;
  }

  get canRedo() {
    return this.#future.length > 0;
  }
}

// Saved data is untrusted: it may be from an older version, hand edited, or
// corrupt. Anything that does not look right is dropped instead of crashing the page.
export function parseSaved(json) {
  try {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.todos)) return initialState();
    const todos = [];
    const seen = new Set();
    for (const item of data.todos) {
      const text = clean(item?.text);
      if (!Number.isInteger(item?.id) || item.id < 1 || seen.has(item.id) || !text) continue;
      seen.add(item.id);
      todos.push({ id: item.id, text, done: item.done === true });
    }
    const highest = todos.reduce((max, todo) => Math.max(max, todo.id), 0);
    return { todos, nextId: highest + 1 };
  } catch {
    return initialState();
  }
}
