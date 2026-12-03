package com.shop.adapters;

import com.shop.ports.Notifier;
import java.util.ArrayList;
import java.util.List;

/** Sends emails. */
public class EmailNotifier extends LoggingSupport implements Notifier {
  private final String host;
  private final List<String> sent = new ArrayList<>();

  public EmailNotifier(String host) {
    this.host = host;
  }

  @Override
  public void send(String recipient, String message) {
    String body = format(recipient, message);
    sent.add(body);
    log("email to " + recipient + " via " + host);
  }

  protected String format(String recipient, String message) {
    return "To: " + recipient + "\n\n" + message;
  }
}
