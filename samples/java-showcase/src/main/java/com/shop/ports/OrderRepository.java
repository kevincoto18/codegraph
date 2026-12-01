package com.shop.ports;

import com.shop.domain.Order;
import java.util.List;
import java.util.Optional;

/** Stores orders. */
public interface OrderRepository {
  String save(Order order);

  Optional<Order> get(String orderId);

  List<Order> listPending();
}
