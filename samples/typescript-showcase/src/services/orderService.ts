/** Placing and paying orders. */
import type { Container } from '../container';
import { Order, publish } from '../domain';
import type { Notifier, OrderRepository, PaymentGateway } from '../ports';
import { retry, timing } from '../utils';
import * as pricing from './pricing';
import type { DiscountRule } from './pricing';

export type Item = readonly [sku: string, quantity: number, price: number];

export class OrderService {
  constructor(
    readonly repo: OrderRepository,
    private readonly notifier: Notifier,
    private readonly payments: PaymentGateway,
    private readonly rules: DiscountRule[] = [],
  ) {}

  static create(container: Container): OrderService {
    return new OrderService(container.repo, container.notifier, container.payments);
  }

  private static validate(customer: string, items: readonly Item[]): void {
    if (customer === '' || items.length === 0) {
      throw new Error('an order needs a customer and items');
    }
  }

  get pendingCount(): number {
    return this.repo.listPending().length;
  }

  @timing.timed
  placeOrder(customer: string, items: readonly Item[]): Order {
    OrderService.validate(customer, items);
    const order = new Order(customer);
    for (const [sku, quantity, price] of items) {
      order.addLine(sku, quantity, price);
    }
    order.lines = pricing.applyDiscounts(order.lines, this.rules);
    const orderId = this.repo.save(order);
    this.charge(order, orderId);
    this.notifier.send(customer, order.summary());
    publish({ orderId, total: order.total().amount });
    return order;
  }

  async placeOrderAsync(customer: string, items: readonly Item[]): Promise<Order> {
    await this.reserveStock(items);
    return this.placeOrder(customer, items);
  }

  private charge(order: Order, orderId: string): string {
    return retry(2, () => `${orderId}:${this.payments.charge(order.customer, order.total())}`);
  }

  private async reserveStock(items: readonly Item[]): Promise<void> {
    await Promise.resolve(items.length);
  }
}
