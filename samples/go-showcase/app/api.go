package app

import (
	"fmt"

	"example.com/shop/services"
)

// Handler handles one request.
type Handler func(body map[string]any) any

// API registers routes with a method value and a function literal.
type API struct {
	routes map[string]Handler
	app    *Application
}

// NewAPI creates the routes.
func NewAPI(app *Application) *API {
	api := &API{routes: map[string]Handler{}, app: app}
	api.Post("/orders", api.createOrder).Get("/orders/report", func(body map[string]any) any {
		return app.Report()
	})
	return api
}

func (a *API) route(method, path string, handler Handler) *API {
	a.routes[method+" "+path] = handler
	return a
}

// Get registers a GET route.
func (a *API) Get(path string, handler Handler) *API {
	return a.route("GET", path, handler)
}

// Post registers a POST route.
func (a *API) Post(path string, handler Handler) *API {
	return a.route("POST", path, handler)
}

func (a *API) createOrder(body map[string]any) any {
	service := a.app.Service
	order, err := service.PlaceOrder(fmt.Sprint(body["customer"]), []services.Item{})
	if err != nil {
		return err.Error()
	}
	return fmt.Sprintf("%s (%d pending)", order.Summary(), service.PendingCount())
}
