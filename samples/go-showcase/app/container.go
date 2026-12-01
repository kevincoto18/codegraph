// Package app wires the application together.
package app

import (
	"strings"

	"example.com/shop/adapters"
	"example.com/shop/config"
	"example.com/shop/domain"
	"example.com/shop/ports"
	"example.com/shop/services"
)

// Container holds the wired dependencies.
type Container struct {
	settings config.Settings
	Repo     *adapters.SQLOrderRepository
	Notifier ports.Notifier
	gateways *domain.Registry[ports.PaymentGateway]
}

// NewContainer creates the dependencies.
func NewContainer(settings config.Settings) *Container {
	return &Container{
		settings: settings,
		Repo:     adapters.NewSQLOrderRepository(settings.DatabaseURL),
		Notifier: adapters.NewCompositeNotifier(
			adapters.NewEmailNotifier(settings.SMTPHost),
			adapters.NewSMSNotifier("sms-gateway", 160),
		),
		gateways: domain.NewRegistry[ports.PaymentGateway](),
	}
}

// Payments returns the cached payment gateway.
func (c *Container) Payments() ports.PaymentGateway {
	if gateway, ok := c.gateways.Find("default"); ok {
		return gateway
	}
	return c.gateways.Register("default", c.createGateway())
}

func (c *Container) createGateway() ports.PaymentGateway {
	if strings.HasPrefix(c.settings.DatabaseURL, "memory") {
		return &adapters.FakeGateway{}
	}
	return adapters.NewStripeGateway("sk_test")
}

// BuildService creates the order service.
func (c *Container) BuildService() *services.OrderService {
	return services.NewOrderService(c.Repo, c.Notifier, c.Payments(), services.TenPercent, services.BulkRule(10))
}

// BuildDefault creates a container from the environment.
func BuildDefault() *Container {
	return NewContainer(config.Load())
}
