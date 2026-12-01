package adapters

import (
	"fmt"

	"example.com/shop/domain"
	"example.com/shop/ports"
)

var (
	_ ports.PaymentGateway = (*StripeGateway)(nil)
	_ ports.PaymentGateway = (*FakeGateway)(nil)
)

// StripeGateway talks to Stripe.
type StripeGateway struct {
	Logger
	apiKey string
}

// NewStripeGateway creates a Stripe gateway.
func NewStripeGateway(apiKey string) *StripeGateway {
	return &StripeGateway{Logger: Logger{Prefix: "stripe"}, apiKey: apiKey}
}

// Charge charges a customer.
func (g *StripeGateway) Charge(customer string, amount domain.Money) (string, error) {
	payload := g.payload(customer, amount)
	return g.request("/charges", payload), nil
}

func (g *StripeGateway) payload(customer string, amount domain.Money) map[string]any {
	return map[string]any{"customer": customer, "amount": amount.Scaled(100).Amount, "key": g.apiKey}
}

func (g *StripeGateway) request(path string, payload map[string]any) string {
	g.Log(fmt.Sprintf("POST %s %d", path, len(payload)))
	return "ch_1"
}

// FakeGateway is an in-memory gateway; the tests have their own type with the same name.
type FakeGateway struct {
	charges []domain.Money
}

// Charge records the charge.
func (g *FakeGateway) Charge(customer string, amount domain.Money) (string, error) {
	g.charges = append(g.charges, amount)
	return fmt.Sprintf("fake-%d", len(g.charges)), nil
}
