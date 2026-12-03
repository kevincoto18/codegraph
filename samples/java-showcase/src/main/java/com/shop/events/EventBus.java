package com.shop.events;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/** A tiny in-process event bus. */
public final class EventBus {
  private static final Map<String, List<Consumer<OrderPlaced>>> HANDLERS = new HashMap<>();

  private EventBus() {}

  public static void subscribe(String name, Consumer<OrderPlaced> handler) {
    HANDLERS.computeIfAbsent(name, key -> new ArrayList<>()).add(handler);
  }

  public static int publish(OrderPlaced event) {
    return dispatch("OrderPlaced", event);
  }

  private static int dispatch(String name, OrderPlaced event) {
    List<Consumer<OrderPlaced>> handlers = HANDLERS.getOrDefault(name, List.of());
    handlers.forEach(handler -> handler.accept(event));
    return handlers.size();
  }
}
