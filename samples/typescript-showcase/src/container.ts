/** Wires the application together (manual dependency injection). */
import { CompositeNotifier, EmailNotifier, SmsNotifier } from './adapters/notifiers';
import { FakeGateway, StripeGateway } from './adapters/payments';
import { SqlOrderRepository } from './adapters/sqlRepository';
import { Settings } from './config';
import { Registry } from './domain/registry';
import type { Notifier, PaymentGateway } from './ports';
import { OrderService } from './services/orderService';
import { bulkRule, tenPercent } from './services/pricing';

export class Container {
  readonly repo: SqlOrderRepository;
  readonly notifier: Notifier;
  private readonly gateways = new Registry<PaymentGateway>();

  constructor(readonly settings: Settings) {
    this.repo = new SqlOrderRepository(settings.databaseUrl);
    this.notifier = new CompositeNotifier(new EmailNotifier(settings.smtpHost), new SmsNotifier());
  }

  get payments(): PaymentGateway {
    const existing = this.gateways.find('default');
    if (existing !== undefined) {
      return existing;
    }
    const gateway = this.settings.databaseUrl.startsWith('memory')
      ? new FakeGateway()
      : new StripeGateway('sk_test');
    return this.gateways.register('default', gateway);
  }

  buildService(): OrderService {
    return new OrderService(this.repo, this.notifier, this.payments, [tenPercent, bulkRule(10)]);
  }
}

export const buildDefault = (): Container => new Container(Settings.fromEnv());
