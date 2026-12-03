package domain

// OrderLine is one line of an order.
type OrderLine struct {
	SKU       string
	Quantity  int
	UnitPrice Money
}

// Subtotal is the price of the whole line.
func (l OrderLine) Subtotal() Money {
	return l.UnitPrice.Scaled(float64(l.Quantity))
}
