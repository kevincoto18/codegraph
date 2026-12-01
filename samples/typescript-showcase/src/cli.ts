/** Command line entry point. */
import createApp from './app';
import type { Item } from './services/orderService';

export function parseItem(raw: string): Item {
  const [sku = '', quantity = '0', price = '0'] = raw.split(':');
  return [sku, Number(quantity), Number(price)];
}

export async function main(args: readonly string[]): Promise<number> {
  const app = createApp();
  const [command, customer = '', ...rest] = args;
  if (command === 'order') {
    console.log(app.place(customer, rest.map(parseItem)));
  } else {
    const { dailyReport } = await import('./services/reporting');
    console.log(dailyReport(app.container.repo));
  }
  return 0;
}

void main(['report']);
