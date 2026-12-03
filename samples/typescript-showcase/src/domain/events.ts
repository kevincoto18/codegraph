/** Domain events and a tiny in-process bus. */
export interface OrderPlaced {
  readonly orderId: string;
  readonly total: number;
}

type Handler = (event: OrderPlaced) => void;

const handlers = new Map<string, Handler[]>();

export function subscribe(name: string, handler: Handler): void {
  handlers.set(name, [...(handlers.get(name) ?? []), handler]);
}

export function publish(event: OrderPlaced): number {
  return dispatch('OrderPlaced', event);
}

function dispatch(name: string, event: OrderPlaced): number {
  const list = handlers.get(name) ?? [];
  list.forEach((handler) => handler(event));
  return list.length;
}
