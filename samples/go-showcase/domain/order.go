package domain

import "fmt"

// Order is a customer order; `append(o.lines, ...)` is the builtin, not AddLine.
type Order struct {
	Customer string
	Status   Status
	lines    []OrderLine
}

// NewOrder creates an empty order.
func NewOrder(customer string) *Order {
	return &Order{Customer: customer, Status: New}
}

// AddLine appends a line.
func (o *Order) AddLine(sku string, quantity int, price float64) OrderLine {
	line := OrderLine{SKU: sku, Quantity: quantity, UnitPrice: Of(price)}
	o.lines = append(o.lines, line)
	return line
}

// Lines returns the order lines.
func (o *Order) Lines() []OrderLine {
	return o.lines
}

// IsEmpty reports whether the order has no lines.
func (o *Order) IsEmpty() bool {
	return len(o.lines) == 0
}

// Total adds up the lines.
func (o *Order) Total() Money {
	amount := Of(0)
	for _, line := range o.lines {
		next, err := amount.Add(line.Subtotal())
		if err != nil {
			panic(err)
		}
		amount = next
	}
	return amount
}

// Summary describes the order.
func (o *Order) Summary() string {
	return fmt.Sprintf("%s: %s %.2f", o.Customer, o.Status.Label(), o.Total().Amount)
}

// ReplaceLines swaps the lines.
func (o *Order) ReplaceLines(lines []OrderLine) {
	o.lines = append([]OrderLine(nil), lines...)
}

// MarkPaid moves the order to Paid.
func (o *Order) MarkPaid() {
	o.Status = Paid
}
