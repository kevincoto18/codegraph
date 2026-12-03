# TypeScript showcase

A small but realistic order-processing app (`src/`) with hand-written fakes
(`tests/`) and two CommonJS files (`legacy/`), used to measure how well
CodeGraph maps TypeScript and JavaScript. It type-checks with
`npx tsc --noEmit -p .` (strict).

`expected.json` lists every function node, import and call the graph should
have. Measure the current analyzer against it with:

```sh
just eval typescript
# or: node scripts/run.mjs scripts/eval-sample.ts samples/typescript-showcase
```

## What it covers

| Area            | Syntax                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Imports         | named, default, namespace (`* as`), `import type`, barrels (`export *`, `export { a as b } from`, `export * as ns from`), `require`, `import()` |
| Classes         | inheritance, `super(...)` and `super.method()`, abstract classes, interfaces, parameter properties, getters, static methods, `override`         |
| Calls by type   | `this.repo.save()` (constructor parameter property), annotated parameters, `const x = new Foo()`, return types, `for…of`, chained calls         |
| Indirect calls  | `new Foo()` → constructor, interface / abstract method → implementations, decorators, callbacks (`map(parseItem)`), object-literal handlers     |
| Other           | `async`/`await`, optional chaining, closures, module-level code, `exports.x = function`, destructuring                                          |
| Precision traps | `this.rows.set()` (a `Map`) vs project methods; two `FakeGateway` classes; `report` vs `Application.report`; many `send` methods                |

## Rules of the ground truth

- **Function nodes**: top-level functions and arrow functions assigned to
  constants, class methods (`Class.method`), constructors
  (`Class.constructor`), getters, abstract methods, interface method
  signatures, methods of object literals assigned to constants
  (`handlers.createOrder`) and `exports.name = function`. Nested functions
  and callbacks are folded into the function that defines them.
- **Imports**: one edge per `import`, `export … from`, `require(...)` or
  `import(...)` that resolves to a project file (barrels point to the barrel,
  not to the file it re-exports).
- **Calls** go from the enclosing function, or from the file for module-level
  code. They include references that call the function later (callbacks,
  decorators, handlers). `new Foo()` points to `Foo.constructor` when the class
  declares one; reading a getter points to the getter.
- **Polymorphism**: a call through an interface or abstract method points to
  that method and to every class that implements or extends it. A call on a
  concrete class points only to that class's method (or the inherited one).
- **Not expected**: built-ins and libraries (`Map`, `Array`, `console`).
