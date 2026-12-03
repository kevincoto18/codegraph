/** Order repository backed by the fake session. */
import { Order, OrderStatus } from '../domain';
import type { OrderRepository } from '../ports';
import { Session, withSession } from './session';

export class SqlOrderRepository implements OrderRepository {
  private readonly cache = new Map<string, Order>();

  constructor(private readonly url: string) {}

  save(order: Order): string {
    const orderId = `${order.customer}-${this.cache.size + 1}`;
    withSession(this.url, (session) => session.add(orderId, order));
    this.cache.set(orderId, order);
    return orderId;
  }

  get(orderId: string): Order | undefined {
    const cached = this.cache.get(orderId);
    if (cached !== undefined) {
      return cached;
    }
    const session = this.openSession();
    const found = session.find(orderId);
    session.close();
    return found instanceof Order ? found : undefined;
  }

  listPending(): Order[] {
    return [...this.cache.values()].filter((order) => order.status === OrderStatus.New);
  }

  private openSession(): Session {
    return new Session(this.url).begin();
  }
}
