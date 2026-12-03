package com.shop.adapters;

import java.util.HashMap;
import java.util.Map;

/** A fake database session, used with try-with-resources. */
public class Session implements AutoCloseable {
  private final String url;
  private final Map<String, Object> rows = new HashMap<>();
  private boolean open;

  public Session(String url) {
    this.url = url;
  }

  public Session begin() {
    open = true;
    return this;
  }

  public void add(String key, Object row) {
    ensureOpen();
    rows.put(key, row);
  }

  public Object find(String key) {
    ensureOpen();
    return rows.get(key);
  }

  @Override
  public void close() {
    open = false;
  }

  private void ensureOpen() {
    if (!open) {
      throw new IllegalStateException("session closed: " + url);
    }
  }
}
