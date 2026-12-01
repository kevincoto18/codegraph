package domain

// Registry is a generic registry keyed by name.
type Registry[T any] struct {
	items map[string]T
}

// NewRegistry creates an empty registry.
func NewRegistry[T any]() *Registry[T] {
	return &Registry[T]{items: map[string]T{}}
}

// Register stores item under key.
func (r *Registry[T]) Register(key string, item T) T {
	r.items[key] = item
	return item
}

// Find looks key up.
func (r *Registry[T]) Find(key string) (T, bool) {
	item, ok := r.items[key]
	return item, ok
}

// FindOr returns the item or fallback.
func (r *Registry[T]) FindOr(key string, fallback T) T {
	if item, ok := r.Find(key); ok {
		return item
	}
	return fallback
}

// Len is the number of items.
func (r *Registry[T]) Len() int {
	return len(r.items)
}
