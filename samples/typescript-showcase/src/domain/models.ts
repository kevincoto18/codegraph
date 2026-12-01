/** Orders, lines and money. */
export enum OrderStatus {
  New = 'new',
  Paid = 'paid',
  Shipped = 'shipped',
}

export function statusLabel(status: OrderStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export class Money {
  constructor(
    readonly amount: number,
    readonly currency = 'USD',
  ) {}

  add(other: Money): Money {
    checkSameCurrency(this, other);
    return new Money(this.amount + other.amount, this.currency);
  }

  scaled(factor: number): Money {
    return new Money(Math.round(this.amount * factor * 100) / 100, this.currency);
  }
}

function checkSameCurrency(left: Money, right: Money): void {
  if (left.currency !== right.currency) {
    throw new Error('currency mismatch');
  }
}

export class OrderLine {
  constructor(
    readonly sku: string,
    readonly quantity: number,
    readonly unitPrice: Money,
  ) {}

  subtotal(): Money {
    return this.unitPrice.scaled(this.quantity);
  }
}

export class Order {
  lines: OrderLine[] = [];
  status = OrderStatus.New;

  constructor(readonly customer: string) {}

  static create(customer: string, ...lines: OrderLine[]): Order {
    const order = new Order(customer);
    order.lines.push(...lines);
    return order;
  }

  get isEmpty(): boolean {
    return this.lines.length === 0;
  }

  addLine(sku: string, quantity: number, price: number): OrderLine {
    const line = new OrderLine(sku, quantity, new Money(price));
    this.lines.push(line);
    return line;
  }

  total(): Money {
    let amount = new Money(0);
    for (const line of this.lines) {
      amount = amount.add(line.subtotal());
    }
    return amount;
  }

  summary(): string {
    return `${this.customer}: ${statusLabel(this.status)} ${this.total().amount}`;
  }
}
