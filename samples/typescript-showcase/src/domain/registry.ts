/** A typed, generic registry with an overloaded lookup. */
export class Registry<T> {
  private readonly items = new Map<string, T>();

  register(key: string, item: T): T {
    this.items.set(key, item);
    return item;
  }

  find(key: string): T | undefined;
  find(key: string, fallback: T): T;
  find(key: string, fallback?: T): T | undefined {
    return this.items.get(key) ?? fallback;
  }

  get size(): number {
    return this.items.size;
  }
}
