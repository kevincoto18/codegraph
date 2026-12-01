package com.shop;

import com.shop.domain.Money;
import com.shop.domain.Order;
import com.shop.ports.Notifier;
import com.shop.ports.OrderRepository;
import com.shop.ports.PaymentGateway;
import com.shop.services.OrderService;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/** Tests with hand-written fakes. */
public class OrderServiceTest {
  public static void main(String[] args) {
    testPlaceOrder();
    testEmptyOrder();
  }

  static void testPlaceOrder() {
    OrderService service =
        new OrderService(new FakeRepository(), new FakeNotifier(), new FakeGateway(), List.of());
    Order order = service.placeOrder("ada", List.of(new OrderService.Item("book", 2, 10)));
    if (order.total().amount() != 20 || service.pendingCount() != 1) {
      throw new AssertionError("unexpected order");
    }
  }

  static void testEmptyOrder() {
    if (!Order.create("nobody").isEmpty()) {
      throw new AssertionError("expected an empty order");
    }
  }
}

class FakeRepository implements OrderRepository {
  private final List<Order> saved = new ArrayList<>();

  @Override
  public String save(Order order) {
    saved.add(order);
    return "id-" + saved.size();
  }

  @Override
  public Optional<Order> get(String orderId) {
    return Optional.empty();
  }

  @Override
  public List<Order> listPending() {
    return new ArrayList<>(saved);
  }
}

class FakeNotifier implements Notifier {
  private final List<String> messages = new ArrayList<>();

  @Override
  public void send(String recipient, String message) {
    messages.add(recipient + ": " + message);
  }
}

/** Same simple name as the adapter, in another package. */
class FakeGateway extends PaymentGateway {
  @Override
  public String charge(String customer, Money amount) {
    return "paid " + customer + " " + amount.amount();
  }
}
