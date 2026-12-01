package com.shop.adapters;

/** Base class that adds logging. */
public abstract class LoggingSupport {
  protected void log(String message) {
    System.out.println(getClass().getSimpleName() + ": " + message);
  }
}
