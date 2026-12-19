# To do

**[Live demo](https://surya0901.github.io/todo/)**

A to-do list in plain JavaScript: add, edit, reorder, filter, undo. No framework and no build step.

<img src="docs/todo.png" alt="The list with two of five tasks done" width="560" />

```
npm start        # python3 -m http.server 8080
npm test
```

It follows the feature set of the [Codédex to-do tutorial](https://www.codedex.io/projects/create-a-to-do-list-app-with-html-css-js), which keeps its data in the DOM: to find out what is on the list you read the page. Here the data lives in one state object and the page is drawn from it.

## One state object, one function that changes it

[`src/store.js`](src/store.js) has no DOM in it. State is `{ todos, nextId }`, and the only way to change it is

```js
nextState = reduce(state, { type: 'toggle', id: 3 })
```

`reduce` never edits the state it is given. It returns a new object, reusing every todo that did not change. That one rule gives the rest of the app for free:

- **Undo and redo** are two stacks of earlier states. Nothing has to know how to reverse an action. Unchanged todos are shared between snapshots, so a hundred steps of history is cheap.
- **Rendering can be lazy.** A changed todo is a new object, so the renderer compares by identity and rebuilds only the rows that differ. Rows that stay keep their DOM node, which is why focus is not lost when you tick something else.
- **No-ops are detectable.** If an action changes nothing, `reduce` returns the very same object. Toggling an id that does not exist adds no undo step and writes nothing to storage.
- **It is testable.** Every test is "this state plus this action gives that state". One test deep-freezes a state and runs every action against it to prove nothing mutates.

## Other details

- **The filter is in the URL hash** (`#active`, `#done`), so it survives a reload, the back button works, and a filtered view can be bookmarked.
- **Saved data is treated as untrusted.** `parseSaved` drops items with a bad or duplicate id or empty text, and recomputes the next id from what it kept, so a hand edited or older save cannot crash the page or cause two tasks to share an id.
- **Task text is written with `textContent`.** A task called `<b>Book</b> flights` shows up as exactly that.
- **Two tabs stay in step.** A `storage` event from another tab reloads the list instead of the two overwriting each other.
- **Keyboard and screen reader use.** Every control is a real button, checkbox or link with a label that names its task. Ctrl+Z and Ctrl+Shift+Z undo and redo.

## Limits

The list lives in one browser's localStorage. There is no sync and no account. Reordering is by buttons, not drag and drop.
