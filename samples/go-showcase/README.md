# Go showcase

The same order-processing app in Go 1.22 (module `example.com/shop`), used to
measure how well CodeGraph maps Go. Build it with `go build ./...` and test it
with `go test ./...` (the sample was written without a Go toolchain at hand).

Measure the analyzer against `expected.json` with `just eval go`.

## What it covers

| Area            | Syntax                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| Types           | structs, interfaces (implicit implementation), embedding (value and pointer), generics, function types         |
| Calls by type   | receivers, fields, parameters, `:=` from function results, multi-value results, `range`, chained calls         |
| Indirect calls  | interface method → implementations, function values (`sortBy(lines, LineKey)`), method values, closures        |
| Other           | `defer`, goroutines, package-level `var` initializers, `init`, compile-time interface checks (`var _ I = ...`) |
| Precision traps | `r.cache[id]` (a map) vs `Get`; `describe(order)` (a parameter) vs `Describe`; two `FakeGateway` types         |

## Rules of the ground truth

- **Function nodes**: functions, methods (`Type.Method`) and interface methods
  (`Interface.Method`). Function literals are folded into their function.
- **Imports**: a file depends on the project files declaring the symbols it
  names (same package included) and on the files it calls into statically.
- **Calls** go from the enclosing function, or from the file for package-level
  initializers. Promoted methods of embedded types point to the embedded type.
- **Polymorphism**: a call through an interface method points to that method
  and to every type that implements it.
- **Not expected**: the standard library, builtins (`append`, `len`) and calls
  of function values.
