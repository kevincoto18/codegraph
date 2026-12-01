package com.shop.domain;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/** A typed, generic registry. */
public class Registry<T> {
  private final Map<String, T> items = new HashMap<>();

  public T register(String key, T item) {
    items.put(key, item);
    return item;
  }

  public Optional<T> find(String key) {
    return Optional.ofNullable(items.get(key));
  }

  public T findOr(String key, T fallback) {
    return find(key).orElse(fallback);
  }

  public int size() {
    return items.size();
  }
}
