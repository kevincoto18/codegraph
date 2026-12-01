/** Tests with hand-written fakes. */
import { Order } from '../src/domain';
import type { Money } from '../src/domain';
import type { Notifier, OrderRepository } from '../src/ports';
import { PaymentGateway } from '../src/ports';
import { OrderService } from '../src/services/orderService';

class FakeRepository implements OrderRepository {
  readonly saved: Order[] = [];

  save(order: Order): string {
    this.saved.push(order);
    return `id-${String(this.saved.length)}`;
  }

  get(): Order | undefined {
    return undefined;
  }

  listPending(): Order[] {
    return [...this.saved];
  }
}

class FakeNotifier implements Notifier {
  readonly messages: [string, string][] = [];

  send(recipient: string, message: string): void {
    this.messages.push([recipient, message]);
  }
}

/** Same name as the adapter; also a PaymentGateway. */
class FakeGateway extends PaymentGateway {
  charge(customer: string, amount: Money): string {
    return `paid ${customer} ${String(amount.amount)}`;
  }
}

function makeService(): OrderService {
  return new OrderService(new FakeRepository(), new FakeNotifier(), new FakeGateway());
}

export function testPlaceOrder(): void {
  const service = makeService();
  const order = service.placeOrder('ada', [['book', 2, 10]]);
  if (order.total().amount !== 20 || service.pendingCount !== 1) {
    throw new Error('unexpected order');
  }
}

export function testEmptyOrder(): void {
  const order = Order.create('nobody');
  if (!order.isEmpty) {
    throw new Error('expected an empty order');
  }
}

testPlaceOrder();
testEmptyOrder();
