# C# showcase

The same order-processing app in C# (`src/`, .NET 8) with hand-written fakes
(`tests/`), used to measure how well CodeGraph maps C#. Build it with
`dotnet build` (the sample was written without a .NET toolchain at hand).

Measure the analyzer against `expected.json` with `just eval csharp`.

## What it covers

| Area            | Syntax                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Types           | classes, abstract classes, interfaces with default methods, structs, records (positional, `with`), enums, generics, nested classes       |
| Members         | auto-properties, expression-bodied properties and methods, extension methods, static classes, `event`                                    |
| Calls by type   | fields, parameters, `var`, `foreach`, return types, chained calls, `base(...)` and `base.Method()`, inherited methods                    |
| Indirect calls  | interface / abstract method → implementations, method groups (`Select(Describe)`), lambdas, `using` statement and declaration            |
| Other           | file-scoped namespaces, top-level statements (`Program.cs`), `async`/`await`, switch expressions, the "Color Color" case (`Container`)   |
| Precision traps | `value.Normalize()` (string) vs `Text.Normalize()`; `lines.Add()` (a `List`); two `FakeGateway` classes; delegate invocation `handler()` |

## Rules of the ground truth

- **Function nodes**: methods, constructors (`Class.constructor`, only when
  declared), interface methods and properties with code (`=> …` or accessor
  bodies). Auto-properties and positional records have no node.
- **Imports**: a file depends on the project files whose types it names and on
  the files it calls into statically (`using` resolves by namespace).
- **Calls** go from the enclosing member, or from the file for top-level
  statements and field initializers. Reading a property with code counts as a
  call; extension methods point to their static method.
- **Polymorphism**: a call through an interface or abstract method points to
  that method and to every implementation.
- **Not expected**: the BCL, implicit `Dispose()` of `using`, operators.
