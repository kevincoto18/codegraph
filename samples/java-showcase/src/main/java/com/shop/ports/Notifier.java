package com.shop.ports;

import java.util.List;

/** Sends messages; `sendAll` is a default method that calls the abstract one. */
public interface Notifier {
  void send(String recipient, String message);

  default void sendAll(List<String> recipients, String message) {
    for (String recipient : recipients) {
      send(recipient, message);
    }
  }
}
