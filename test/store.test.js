import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, counts, initialState, parseSaved, reduce, visible } from '../src/store.js';

const run = (...actions) => actions.reduce(reduce, initialState());
const texts = (state) => state.todos.map((t) => t.text);

test('add trims, collapses whitespace and assigns increasing ids', () => {
  const state = run({ type: 'add', text: '  buy   milk ' }, { type: 'add', text: 'call mum' });
  assert.deepEqual(state.todos, [{ id: 1, text: 'buy milk', done: false }, { id: 2, text: 'call mum', done: false }]);
});

test('empty and whitespace-only text is ignored', () => {
  const before = run({ type: 'add', text: 'x' });
  assert.equal(reduce(before, { type: 'add', text: '   ' }), before);
  assert.equal(reduce(before, { type: 'add', text: undefined }), before);
});

test('ids are never reused after a delete', () => {
  const state = run({ type: 'add', text: 'a' }, { type: 'remove', id: 1 }, { type: 'add', text: 'b' });
  assert.deepEqual(state.todos.map((t) => t.id), [2]);
});

test('reduce never mutates the state it is given', () => {
  const before = run({ type: 'add', text: 'a' }, { type: 'add', text: 'b' });
  const frozen = structuredClone(before);
  Object.freeze(before);
  Object.freeze(before.todos);
  before.todos.forEach(Object.freeze);
  for (const action of [
    { type: 'toggle', id: 1 }, { type: 'edit', id: 1, text: 'z' }, { type: 'remove', id: 2 },
    { type: 'toggleAll' }, { type: 'clearDone' }, { type: 'move', id: 1, by: 1 }, { type: 'add', text: 'c' },
  ]) reduce(before, action);
  assert.deepEqual(before, frozen);
});

test('untouched todos keep their identity, so a renderer can skip them', () => {
  const before = run({ type: 'add', text: 'a' }, { type: 'add', text: 'b' });
  const after = reduce(before, { type: 'toggle', id: 2 });
  assert.equal(after.todos[0], before.todos[0]);
  assert.notEqual(after.todos[1], before.todos[1]);
});

test('actions that change nothing return the same state object', () => {
  const state = run({ type: 'add', text: 'a' });
  for (const action of [
    { type: 'toggle', id: 99 }, { type: 'remove', id: 99 }, { type: 'edit', id: 1, text: ' a ' },
    { type: 'clearDone' }, { type: 'move', id: 1, by: -1 }, { type: 'nonsense' },
  ]) assert.equal(reduce(state, action), state, action.type);
});

test('editing to empty removes the item', () => {
  assert.deepEqual(run({ type: 'add', text: 'a' }, { type: 'edit', id: 1, text: '  ' }).todos, []);
});

test('toggle all ticks everything unless everything is already ticked', () => {
  let state = run({ type: 'add', text: 'a' }, { type: 'add', text: 'b' }, { type: 'toggle', id: 1 });
  state = reduce(state, { type: 'toggleAll' });
  assert.deepEqual(state.todos.map((t) => t.done), [true, true]);
  state = reduce(state, { type: 'toggleAll' });
  assert.deepEqual(state.todos.map((t) => t.done), [false, false]);
});

test('move reorders and stops at the ends', () => {
  let state = run({ type: 'add', text: 'a' }, { type: 'add', text: 'b' }, { type: 'add', text: 'c' });
  state = reduce(state, { type: 'move', id: 1, by: 1 });
  assert.deepEqual(texts(state), ['b', 'a', 'c']);
  state = reduce(state, { type: 'move', id: 1, by: 5 });
  assert.deepEqual(texts(state), ['b', 'c', 'a']);
});

test('filters and counts', () => {
  const state = run({ type: 'add', text: 'a' }, { type: 'add', text: 'b' }, { type: 'toggle', id: 2 });
  assert.deepEqual(visible(state, 'active').map((t) => t.text), ['a']);
  assert.deepEqual(visible(state, 'done').map((t) => t.text), ['b']);
  assert.deepEqual(visible(state, 'anything else').map((t) => t.text), ['a', 'b']);
  assert.deepEqual(counts(state), { total: 2, done: 1, active: 1 });
});

test('undo and redo step through history', () => {
  const history = new History(initialState());
  history.dispatch({ type: 'add', text: 'a' });
  history.dispatch({ type: 'add', text: 'b' });
  history.dispatch({ type: 'remove', id: 1 });
  assert.deepEqual(texts(history.state), ['b']);
  history.undo();
  assert.deepEqual(texts(history.state), ['a', 'b']);
  history.undo();
  assert.deepEqual(texts(history.state), ['a']);
  history.redo();
  history.redo();
  assert.deepEqual(texts(history.state), ['b']);
  assert.equal(history.redo(), false);
});

test('no-ops do not add undo steps, and a new action clears redo', () => {
  const history = new History(initialState());
  history.dispatch({ type: 'add', text: 'a' });
  assert.equal(history.dispatch({ type: 'toggle', id: 42 }), false);
  history.undo();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  history.dispatch({ type: 'add', text: 'b' });
  assert.equal(history.canRedo, false);
});

test('saved data round trips', () => {
  const state = run({ type: 'add', text: 'a' }, { type: 'add', text: 'b' }, { type: 'toggle', id: 2 });
  assert.deepEqual(parseSaved(JSON.stringify(state)), state);
});

test('corrupt or hostile saved data is cleaned, not trusted', () => {
  assert.deepEqual(parseSaved('not json'), initialState());
  assert.deepEqual(parseSaved('null'), initialState());
  assert.deepEqual(parseSaved('{"todos":"nope"}'), initialState());
  const messy = JSON.stringify({ nextId: 1, todos: [
    { id: 3, text: 'keep', done: 'yes' }, { id: 3, text: 'duplicate id' }, { id: 'x', text: 'bad id' },
    { id: 4, text: '   ' }, null, { id: 7, text: 'also keep', done: true },
  ] });
  assert.deepEqual(parseSaved(messy), {
    todos: [{ id: 3, text: 'keep', done: false }, { id: 7, text: 'also keep', done: true }],
    nextId: 8, // recomputed from the data, so a wrong saved nextId cannot cause an id clash
  });
});
