package app

import (
	"example.com/shop/services"
	"example.com/shop/util"
)

// Application is the application object.
type Application struct {
	Container *Container
	Service   *services.OrderService
}

// New creates an application.
func New(container *Container) *Application {
	return &Application{Container: container, Service: container.BuildService()}
}

// Create builds the default application.
func Create() *Application {
	return New(BuildDefault())
}

// Place places an order and summarises it.
func (a *Application) Place(customer string, items []services.Item) (string, error) {
	order, err := a.Service.PlaceOrder(customer, items)
	if err != nil {
		return "", err
	}
	return order.Summary(), nil
}

// Report renders the daily report.
func (a *Application) Report() string {
	return util.Timed("report", func() string {
		return services.DailyReport(a.Container.Repo)
	})
}
