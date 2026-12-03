/** Payment gateways (subclasses of the PaymentGateway abstract class). */
import type { Money } from '../domain';
import { PaymentGateway } from '../ports';

export class StripeGateway extends PaymentGateway {
  constructor(private readonly apiKey: string) {
    super();
  }

  charge(customer: string, amount: Money): string {
    const payload = this.payload(customer, amount);
    return this.request('/charges', payload);
  }

  private payload(customer: string, amount: Money): Record<string, unknown> {
    return { customer, amount: amount.amount, currency: amount.currency, key: this.apiKey };
  }

  private request(path: string, payload: Record<string, unknown>): string {
    this.log(`POST ${path} ${JSON.stringify(payload)}`);
    return Math.random().toString(36).slice(2);
  }
}

export class FakeGateway extends PaymentGateway {
  readonly charges: [string, Money][] = [];

  charge(customer: string, amount: Money): string {
    this.charges.push([customer, amount]);
    return `fake-${this.charges.length}`;
  }
}
