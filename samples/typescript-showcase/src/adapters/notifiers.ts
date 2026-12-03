/** Notifiers: email, SMS and a composite of several. */
import type { Notifier } from '../ports';

export class LoggingMixin {
  log(message: string): void {
    console.log(`${this.constructor.name}: ${message}`);
  }
}

export class EmailNotifier extends LoggingMixin implements Notifier {
  readonly sent: string[] = [];

  constructor(readonly host = 'localhost') {
    super();
  }

  send(recipient: string, message: string): void {
    const body = this.format(recipient, message);
    this.sent.push(body);
    this.log(`email to ${recipient}`);
  }

  protected format(recipient: string, message: string): string {
    return `To: ${recipient}\n\n${message}`;
  }
}

export class SmsNotifier extends EmailNotifier {
  constructor(
    host = 'sms-gateway',
    private readonly maxLength = 160,
  ) {
    super(host);
  }

  override send(recipient: string, message: string): void {
    super.send(recipient, this.shorten(message));
  }

  private shorten(message: string): string {
    return message.slice(0, this.maxLength);
  }
}

export class CompositeNotifier implements Notifier {
  private readonly notifiers: Notifier[];

  constructor(...notifiers: Notifier[]) {
    this.notifiers = notifiers;
  }

  send(recipient: string, message: string): void {
    for (const notifier of this.notifiers) {
      notifier.send(recipient, message);
    }
  }
}
