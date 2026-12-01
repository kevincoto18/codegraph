package com.shop;

import com.shop.domain.Order;
import com.shop.services.OrderService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Routes registered with a method reference and a lambda; `body.get()` is the map method. */
public class Api {
  private final Map<String, Function<Map<String, Object>, Object>> routes = new LinkedHashMap<>();
  private final Application app;

  public Api(Application app) {
    this.app = app;
    post("/orders", this::createOrder).get("/orders/report", body -> app.report());
  }

  public Api route(String method, String path, Function<Map<String, Object>, Object> handler) {
    routes.put(method + " " + path, handler);
    return this;
  }

  public Api get(String path, Function<Map<String, Object>, Object> handler) {
    return route("GET", path, handler);
  }

  public Api post(String path, Function<Map<String, Object>, Object> handler) {
    return route("POST", path, handler);
  }

  private Object createOrder(Map<String, Object> body) {
    OrderService service = app.service();
    Order order = service.placeOrder(String.valueOf(body.get("customer")), List.of());
    return order.summary() + " (" + service.pendingCount() + " pending)";
  }
}
