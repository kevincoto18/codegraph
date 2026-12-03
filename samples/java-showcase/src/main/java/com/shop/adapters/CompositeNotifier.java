package com.shop.adapters;

import com.shop.ports.Notifier;
import java.util.List;

/** Sends through several notifiers. */
public class CompositeNotifier implements Notifier {
  private final List<Notifier> notifiers;

  public CompositeNotifier(List<Notifier> notifiers) {
    this.notifiers = notifiers;
  }

  @Override
  public void send(String recipient, String message) {
    for (Notifier notifier : notifiers) {
      notifier.send(recipient, message);
    }
  }
}
