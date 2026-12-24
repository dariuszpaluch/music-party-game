# Code style

These rules apply to all code in this repo. The formatter and the linter check the layout and a few patterns; this doc has the rules a tool cannot check. Read "When you plan" before you write a plan, and "When you review" during a review. The examples are in TypeScript; the rules apply to any language.

## This repo

- TypeScript with `strict`. No `any`: derive types from the code, so they follow a change.
- Arrow functions (regular methods in classes). `const` by default, never `var`.
- Early returns instead of deep nesting. Small functions with one job. Prefer pure functions, and pass time and random in, so tests can control them.
- The linter checks braces on every `if`, `for` and `while`, and blank lines around blocks and before `return` and `throw`. It also rejects a ternary inside a ternary, and an assignment to an argument or to a field of an argument (it does not catch `push`, `Set.add` or `Object.assign` on an argument). The formatter checks the rest of the layout (`.editorconfig`).
- CSS Modules for styles. Icons come from `lucide.json` (`pnpm icons:lucide`) or are drawn by hand.
- Run `pnpm check` before you commit. It runs the name check, format, lint, typecheck and Jest.

## Names

- A name is a full word, also in a callback: `index` and `player`, not `i` and `p`. The wider the scope, the more exact the name. `t`, the texts of the UI, is the one exception.
- A name says what the value is, or what the function gives - not where it was first used. TypeScript: `elapsedDays`, `retryDelayMs`, not `data`, `result`, `info`.
- A word has one meaning. TypeScript: `isCorrect`, not `isRight` (right is also a side).
- A local name looks different from the fields around it. TypeScript: `guest` next to `session.user` when they are two different users.
- A yes/no value starts with `is`, `has`, `can`, `should`, `was`, `did` or `will` (`are`, `have`, `were` for groups). A name with one of these prefixes holds a yes/no value. Write it positive. TypeScript: `isVisible`, not `isNotHidden`.
- One word for one idea: choose `load` or `fetch`, and use only that one. Use the words of the domain the same way in code, docs and the UI.
- Write names in full, so a text search finds every use. TypeScript: a typed map `{ click: onClick }`, not ``this[`on${type}`]``.
- When a name is hard to find, change the design. A function named `validateAndSaveAndNotify` does three things.

## Comments

- Do not write comments. Say it in code: a name, a variable, a function, a type or a test.
- The only exception is the interface: a doc comment (TS: JSDoc; Python: docstring) on an exported function, component, type or module, and only when the caller needs a fact that the name and the types do not give: units, side effects, errors it throws, preconditions, what an empty value means. Without such a fact, write no doc comment.
- A doc comment that repeats the name or the types is noise. Delete it.
- The history of a change goes into the commit message and the PR.
- A rule that must hold goes into a test or a lint rule. TypeScript: `no-restricted-imports` for "module A does not import module B".
- Delete commented-out code and code that nobody calls. Git keeps the history.
- The licence and the source header of copied code stay (for example in `src/frontend/shared/lucide.ts`).

## Docs

Docs (`docs/`) hold the knowledge of a whole feature or of many files. Write down only what the code cannot say.

- The rules and behaviour of a feature: what must happen. Without them, nobody can tell a bug from the intended behaviour.
- Invariants: what must never happen (for example "the phone never gets the year before the reveal").
- Decisions and limits: why it is built this way.
- A short map of the code: which module does what, by module and symbol names, not by lists of files.
- Do not copy into docs what the code or the tests own: lists of props, formulas, every file.
- Change the doc in the same commit as the behaviour.
- No mockups in the repo (no HTML or PNG files of a design).

## Functions

- A rule reads as a row of `if` with an early `return`, in the order of the rule.
- One function has one job: keep the rule, the measurement and the logging or statistics in separate functions.
- A function named `get...`, `is...`, `has...` or `find...` only reads. A function that changes state may return only the result of that change. TypeScript: `createOrder()` returns the new order.
- A function returns a new value and leaves its arguments as they are.
- Read a value from an argument you already have instead of passing it again.
- At most 3 parameters. More is a signal to rethink the interface: a default, or values that form one idea grouped into one object.
- Keep dependencies visible in the parameters. Never read a global, a store or a context only to cut the parameter count - the function gets harder to test and to understand.
- Put several arguments of the same type into one object, so the caller cannot swap them. TypeScript: `isInRange({ value, min, max })`.
- Use an option with named values instead of a yes/no flag. TypeScript: `exportReport({ format: 'csv' })`, not `exportReport(true)`. Write two functions only when the modes share almost no code.
- Return a named object instead of a tuple. TypeScript: `const { valid, invalid } = partition(items)`.
- Extract a function when its name says more than its code and you can read it alone. Length alone is not a reason.
- Merge two functions that you must read together to understand one of them.
- Order a file bottom-up: helpers first, then the code that uses them (an arrow `const` is not hoisted).

## Types and data

- Return the result the caller needs, not a bag of derived values. A business rule stays in the module that owns it; a caller derives only display details. TypeScript: `findOwner(order): UserId | null` and `canEdit(order, user): boolean` in the orders module - not a returned `{ owner, isMine, canEdit }`, and not `canEdit` worked out again in each caller.
- An empty value (`null`, `None`) is fine for "no value" when the type checker makes the caller handle it.
- Several yes/no values that together mean one state become one value. Describe the states as a tagged union: one type per state, with a field that names the state (TS: discriminated union). TypeScript: `{ status: 'loading' } | { status: 'done'; report: Report }` instead of `isLoading`, `isDone` and an optional `report`.
- Each piece of state that changes has one owner. Compute what you can derive from it instead of keeping a copy (React: no `useEffect` that copies one state into another). An async result that comes too late does not overwrite newer state.
- Derive types from values. TypeScript: `keyof typeof handlers`, `z.infer<typeof schema>`.
- An invariant is a rule about the data that is always true, for example "the list is sorted". Put it in the name: `sortedItems`, not `items`.
- Parse, don't validate: check data once where it comes in, and give it a type that carries the proof. When the value travels between modules or storage, breaks silently and is made in few places, use a type that only one function can create (TS: branded type). TypeScript with Zod: `.refine(isSorted).brand<'SortedItems'>()`. The proof is lost in JSON: parse data from storage or the network again.
- Stored data has one strict type. When the schema changes, migrate the data (a database migration, or a migration when the app loads), so the code sees only the new shape. Do not widen the type for old data (`string | null` where the new schema says `string`) and do not add fallbacks for old shapes across the code. If a migration fails, keep the original data and report the error. The saved game is the exception: a saved game that does not fit opens an empty lobby ([code-names.md, The game](code-names.md#the-game)).

## Modules

- Make modules deep: a small interface with much work behind it. TypeScript: `store.load()` hides the key, the parsing and the migration; each caller writes one line.
- One design decision lives in one module: a sort order, a storage format, the paging of an API. Split files by the knowledge they hide, not by the order the code runs.
- The module makes the hard decision, not each caller: good defaults instead of options. TypeScript: `setVolume(v)` clamps the value to 0-100 itself.
- Design special cases out of existence, but only when the caller's goal is still met. TypeScript: `remove(id)` for an id that is already gone does nothing; an empty list loops zero times. When the goal is not met, throw or return a typed error.
- Never add a fallback, `?.` or empty `catch` for a case the types exclude. It hides the bug instead of showing it.
- Handle an error where the code can recover or protect data. Otherwise pass it on with its cause. Turn errors into a user message or an HTTP response in one place at the edge (TS: one error handler in the HTTP layer). Never drop an error silently or turn it into a success.
- Keep general code apart from special code. Make a module as general as its uses today, and no more.
- Each layer adds its own abstraction. Remove a layer that only passes the call on.
- A value that goes unchanged through 3 or more layers: first move the code that uses it closer (React: composition, `children`). A shared context (React: context) holds only values the whole app needs: user, locale, theme, config.
- Business rules do not import UI, transport or storage code; they get data and dependencies through their interface. Other modules use a module only through its public entry file. (TypeScript: dependency-cruiser can check both; it is not set up in this repo yet.)
- A provider or an external API has one wrapper module that says what the app needs. TypeScript: `getPlaylist(id)` instead of the requests, paging and mapping in each caller. The rest of the app uses the wrapper's types. A wrapper adds meaning; one that copies the library 1:1 is not needed.

## Files

- A file has one topic, and its name says it. When a file gets a second topic, move that topic into its own file.
- A function lives in the file of its topic, not where it was first used.
- After you move a check into a function, delete its copies.

## Tests

- Write tests from the task's requirements, not from the code. The expected values come from the requirement, never copied from the implementation.
- Make a failing test pass by changing the code. Change a test only when the requirement changed.
- Test behaviour through the module's public interface, not its internals.
- Mock only the edges: network, clock, random values, storage. Never mock the module under test.
- Keep I/O at the edge and pass it in. The logic between is pure functions that a test calls directly.
- A bug fix comes with a test that fails when the bug comes back.
- Compare the whole expected object in one assert, so the diff shows all fields at once. TypeScript: `expect(result).toEqual(expected)` or `assert.deepStrictEqual(result, expected)`.
- Compare contents, not counts: the ids of the items, not "one more item".
- Use the assert of the test framework or of the standard library, not your own helper.
- Tests are fast, independent and repeatable, and they pass or fail by themselves. A random test prints its seed; use the seed to replay a failure.

## When you plan

1. Find the existing module of the topic before you add a new one.
2. Write the interface and its doc comment first. For an important module, sketch two very different designs and choose the one with the simplest interface.
3. Write the states as a tagged union, and the invariants as names or types.
4. List the tests from the requirements.
5. Check that the plan adds only the options, layers and general code that a use needs today.

## When you review

Report each of these as a finding:

- A `get`/`is`/`has`/`find` function that changes state, or a function that changes its arguments.
- A fact that two modules know (a leak), a layer that only passes calls on, a wrapper that copies a library 1:1.
- A business rule worked out in a caller instead of its module. An import against the dependency direction (business rules importing UI, transport or storage).
- Two functions you must read together (merge them), or a long function with parts that deserve a name (split it).
- A name that is hard to read or says less than the code. A yes/no flag. More than 3 parameters. A dependency hidden in a global, a store or a context.
- A hidden failure: a fallback, `?.` or empty `catch` for a case the types exclude; an error turned into a success.
- A type widened for old stored data instead of a migration.
- Any comment that is not an interface doc comment or a licence header. A doc comment that repeats the name or the types, or is out of date.
- A test whose expected values come from the code, a test changed to make it pass, a test of internals or of its own mock, a count instead of contents.
- New lint errors. A file with more than one topic.
