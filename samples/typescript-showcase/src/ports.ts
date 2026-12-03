/** Ports: what the services need from the outside world. */
import type { Money, Order } from './domain';

export interface OrderRepository {
  save(order: Order): string;
  get(orderId: string): Order | undefined;
  listPending(): Order[];
}

export interface Notifier {
  send(recipient: string, message: string): void;
}

export abstract class PaymentGateway {
  abstract charge(customer: string, amount: Money): string;

  refund(paymentId: string): void {
    this.log(`refund ${paymentId}`);
  }

  protected log(message: string): void {
    console.log(message);
  }
}
