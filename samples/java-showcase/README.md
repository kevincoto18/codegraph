# Java showcase

The same order-processing app in Java 11 (`src/main/java/com/shop`) with
hand-written fakes (`src/test/java`), used to measure how well CodeGraph maps
Java. It compiles and runs with the JDK alone:

```sh
javac -d out $(find src -name "*.java")
java -cp out com.shop.Application order ada
```

Measure the analyzer against `expected.json` with `just eval java`.

## What it covers

| Area            | Syntax                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Types           | classes, abstract classes, interfaces with `default` methods, enums with methods, generics, nested static classes            |
| Calls by type   | fields, parameters, locals, `var`, loop variables, return types, chained calls, `super(...)` and `super.method()`, inherited |
| Indirect calls  | interface / abstract method → implementations, method references (`Pricing::lineKey`, `this::createOrder`), lambdas          |
| Other           | try-with-resources, `CompletableFuture`, static field initializers, `switch` on an enum                                      |
| Precision traps | `lines.add()` (a `List`) vs `Money.add()`; `Normalizer.normalize()` vs `Text.normalize()`; two `FakeGateway` classes         |

## Rules of the ground truth

- **Function nodes**: methods and constructors (`Class.constructor`, only when
  declared), interface methods, nested classes as `Outer.Inner.method`.
- **Imports**: a file depends on the project files whose types it names
  (explicit imports and same-package types) and on the files it calls into
  statically. Calls through an interface to its implementations do not count.
- **Calls** go from the enclosing method, or from the file for field
  initializers; lambdas are folded into their method.
- **Polymorphism**: a call through an interface or abstract method points to
  that method and to every implementation.
- **Not expected**: the JDK, implicit constructors and the implicit `close()`
  of try-with-resources.
