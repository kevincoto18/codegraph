/** A method decorator and a retry helper. */
export function timed<This, Args extends unknown[], Result>(
  method: (this: This, ...args: Args) => Result,
  context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Result>,
): (this: This, ...args: Args) => Result {
  return function (this: This, ...args: Args): Result {
    const started = Date.now();
    try {
      return method.call(this, ...args);
    } finally {
      report(String(context.name), Date.now() - started);
    }
  };
}

export function retry<T>(times: number, work: () => T): T {
  for (let attempt = 1; attempt < times; attempt += 1) {
    try {
      return work();
    } catch {
      report(`retry ${String(attempt)}`, 0);
    }
  }
  return work();
}

function report(label: string, ms: number): void {
  console.log(`${label}: ${String(ms)}ms`);
}
