/** Application object. */
import { Settings, loadSettings } from './config';
import { Container } from './container';
import type { Item, OrderService } from './services/orderService';
import { dailyReport } from './services/reporting';

export class Application {
  readonly service: OrderService;

  constructor(readonly container: Container) {
    this.service = container.buildService();
  }

  place(customer: string, items: readonly Item[]): string {
    const order = this.service.placeOrder(customer, items);
    return order.summary();
  }

  report(): string {
    return dailyReport(this.container.repo);
  }

  readonly handle = (customer: string): string => this.place(customer, []);
}

export function createApp(settings?: Settings): Application {
  return new Application(new Container(settings ?? loadSettings()));
}

export default createApp;
