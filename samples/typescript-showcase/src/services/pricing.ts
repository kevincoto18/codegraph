/** Discount rules and price calculations. */
import { Money, OrderLine } from '../domain';

export type DiscountRule = (line: OrderLine) => OrderLine;

export function percentOff(line: OrderLine, rate: number): OrderLine {
  return new OrderLine(line.sku, line.quantity, line.unitPrice.scaled(1 - rate));
}

export function bulkRule(minQuantity: number): DiscountRule {
  return (line) => (line.quantity >= minQuantity ? percentOff(line, 0.05) : line);
}

export const tenPercent: DiscountRule = (line) => percentOff(line, 0.1);

export const roundPrice = (money: Money): Money =>
  new Money(Math.round(money.amount * 100) / 100, money.currency);

export function lineKey(line: OrderLine): number {
  return line.subtotal().amount;
}

export function applyDiscounts(
  lines: readonly OrderLine[],
  rules: readonly DiscountRule[],
): OrderLine[] {
  const ordered = [...lines].sort((a, b) => lineKey(b) - lineKey(a));
  return ordered.map((line) => rules.reduce((current, rule) => rule(current), line));
}

export function* iterPrices(lines: Iterable<OrderLine>): Generator<Money> {
  for (const line of lines) {
    yield roundPrice(line.subtotal());
  }
}

export function cheapest(lines: OrderLine[]): OrderLine | undefined {
  return lines.reduce<OrderLine | undefined>(
    (best, line) =>
      best === undefined || line.subtotal().amount < best.subtotal().amount ? line : best,
    undefined,
  );
}
