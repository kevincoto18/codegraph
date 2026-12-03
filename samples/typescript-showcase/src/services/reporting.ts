/** Reports over stored orders. */
import type { Order } from '../domain';
import { OrderStatus, labelOf } from '../domain';
import type { OrderRepository } from '../ports';
import truncate, * as text from '../utils/text';

export function statusCounts(repo: OrderRepository): Map<string, number> {
  const counts = new Map<string, number>();
  for (const order of repo.listPending()) {
    const label = labelOf(order.status);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return counts;
}

export function describe(order: Order): string {
  let prefix: string;
  switch (order.status) {
    case OrderStatus.New:
      prefix = 'new';
      break;
    default:
      prefix = labelOf(order.status).toLowerCase();
  }
  return `[${prefix}] ${text.slugify(order.customer)} ${truncate(order.summary())}`;
}

export function dailyReport(repo?: OrderRepository): string {
  const lines = repo?.listPending().map((order) => describe(order)) ?? [];
  return lines.length === 0
    ? 'no pending orders'
    : [`${String(lines.length)} pending`, ...lines].join('\n');
}
