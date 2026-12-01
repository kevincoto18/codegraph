package domain

// Status is the lifecycle of an order.
type Status int

// Order statuses.
const (
	New Status = iota
	Paid
	Shipped
)

// Label returns a readable name.
func (s Status) Label() string {
	switch s {
	case New:
		return "New"
	case Paid:
		return "Paid"
	default:
		return "Shipped"
	}
}

// String implements fmt.Stringer.
func (s Status) String() string {
	return s.Label()
}

// IsFinal reports whether no further change is possible.
func (s Status) IsFinal() bool {
	return s == Shipped
}
