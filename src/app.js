import { FILTERS, History, counts, parseSaved, visible } from './store.js';

const KEY = 'todo:v1';
const $ = (id) => document.getElementById(id);
const list = $('list');

const history = new History(parseSaved(read()));
let filter = currentFilter();
let editing = null; // id of the item being edited, if any

function read() {
  try {
    return localStorage.getItem(KEY) ?? 'null';
  } catch {
    return 'null';
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(history.state));
  } catch {
    // Storage full or unavailable. The list still works for this visit.
  }
}

// The filter lives in the URL hash, so it survives a reload, works with the
// back button, and a filtered view can be bookmarked.
function currentFilter() {
  const name = location.hash.slice(1);
  return FILTERS.includes(name) ? name : 'all';
}

function dispatch(action) {
  if (history.dispatch(action)) commit();
}

function commit() {
  save();
  render();
}

// ---------- rendering ----------

// Existing rows are reused by id. Rebuilding the whole list on every change
// would be simpler, but it throws away keyboard focus and text selection.
const rows = new Map();

function render() {
  const state = history.state;
  const shown = visible(state, filter);
  const keep = new Set(shown.map((todo) => todo.id));

  for (const [id, row] of rows) {
    if (!keep.has(id)) {
      row.remove();
      rows.delete(id);
    }
  }

  shown.forEach((todo, index) => {
    let row = rows.get(todo.id);
    // reduce() gives a changed todo a new object, so an identity check is
    // enough to know whether this row needs redrawing.
    if (!row || row.todo !== todo || row.editing !== (editing === todo.id)) {
      const fresh = buildRow(todo);
      if (row) row.replaceWith(fresh);
      rows.set(todo.id, fresh);
      row = fresh;
    }
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
  });

  const { total, active, done } = counts(state);
  $('summary').textContent = total === 0 ? '' : `${active} left of ${total}`;
  $('clear').disabled = done === 0;
  $('undo').disabled = !history.canUndo;
  $('redo').disabled = !history.canRedo;

  const empty = $('empty');
  empty.hidden = shown.length > 0;
  empty.textContent = total === 0 ? 'Nothing here yet.' : filter === 'active' ? 'All done.' : 'Nothing finished yet.';

  document.querySelectorAll('[data-filter]').forEach((link) => {
    if (link.dataset.filter === filter) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function buildRow(todo) {
  const row = document.createElement('li');
  row.className = `item${todo.done ? ' done' : ''}`;
  row.todo = todo;
  row.editing = editing === todo.id;

  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = todo.done;
  box.setAttribute('aria-label', `Done: ${todo.text}`);
  box.addEventListener('change', () => dispatch({ type: 'toggle', id: todo.id }));
  row.append(box);

  if (row.editing) {
    const input = document.createElement('input');
    input.className = 'edit';
    input.value = todo.text;
    input.maxLength = 200;
    input.setAttribute('aria-label', 'Edit task');
    let finished = false;
    const finish = (keep) => {
      if (finished) return; // Enter triggers blur too. Only act once.
      finished = true;
      editing = null;
      if (keep && history.dispatch({ type: 'edit', id: todo.id, text: input.value })) save();
      render();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    row.append(input);
    queueMicrotask(() => input.focus());
    return row;
  }

  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = todo.text; // textContent, so a task containing <b> shows as text
  text.addEventListener('dblclick', () => startEdit(todo.id));
  row.append(text);

  const tools = document.createElement('span');
  tools.className = 'tools';
  tools.append(
    tool('↑', `Move up: ${todo.text}`, () => dispatch({ type: 'move', id: todo.id, by: -1 })),
    tool('↓', `Move down: ${todo.text}`, () => dispatch({ type: 'move', id: todo.id, by: 1 })),
    tool('Edit', `Edit: ${todo.text}`, () => startEdit(todo.id)),
    tool('Delete', `Delete: ${todo.text}`, () => dispatch({ type: 'remove', id: todo.id })),
  );
  row.append(tools);
  return row;
}

function tool(label, name, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'link';
  button.textContent = label;
  button.setAttribute('aria-label', name);
  button.addEventListener('click', onClick);
  return button;
}

function startEdit(id) {
  editing = id;
  render();
}

// ---------- events ----------

$('add').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('new');
  dispatch({ type: 'add', text: input.value });
  input.value = '';
});

$('clear').addEventListener('click', () => dispatch({ type: 'clearDone' }));
$('undo').addEventListener('click', () => history.undo() && commit());
$('redo').addEventListener('click', () => history.redo() && commit());

window.addEventListener('hashchange', () => {
  filter = currentFilter();
  render();
});

window.addEventListener('keydown', (event) => {
  const typing = event.target.matches('input');
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing) {
    event.preventDefault();
    if (event.shiftKey ? history.redo() : history.undo()) commit();
  }
});

// Another tab changed the list: pick up its version instead of overwriting it.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY || event.newValue === null) return;
  history.state = parseSaved(event.newValue);
  render();
});

render();
