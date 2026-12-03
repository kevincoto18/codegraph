// Package events is a tiny event bus; `handler(event)` calls a function value.
package events

// OrderPlaced is raised after an order is placed.
type OrderPlaced struct {
	OrderID string
	Total   float64
}

// Handler reacts to an event.
type Handler func(OrderPlaced)

var handlers = map[string][]Handler{}

// Subscribe registers a handler.
func Subscribe(name string, handler Handler) {
	handlers[name] = append(handlers[name], handler)
}

// Publish sends the event to its handlers.
func Publish(event OrderPlaced) int {
	return dispatch("OrderPlaced", event)
}

func dispatch(name string, event OrderPlaced) int {
	list := handlers[name]
	for _, handler := range list {
		handler(event)
	}
	return len(list)
}
