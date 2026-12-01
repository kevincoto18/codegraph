using System.Collections.Generic;
using Shop.Ports;

namespace Shop.Adapters;

/// <summary>Sends e-mail; inherits <see cref="LoggingSupport.Log"/>.</summary>
public class EmailNotifier : LoggingSupport, INotifier
{
    private readonly string host;
    private readonly List<string> sent = new();

    public EmailNotifier(string host)
    {
        this.host = host;
    }

    public virtual void Send(string recipient, string message)
    {
        var body = Format(recipient, message);
        sent.Add(body);
        Log($"email to {recipient} via {host}");
    }

    protected string Format(string recipient, string message) => $"To: {recipient}\n\n{message}";
}

/// <summary>Calls the base constructor and the base method.</summary>
public class SmsNotifier : EmailNotifier
{
    private readonly int maxLength;

    public SmsNotifier(string host, int maxLength)
        : base(host)
    {
        this.maxLength = maxLength;
    }

    public override void Send(string recipient, string message) => base.Send(recipient, Shorten(message));

    private string Shorten(string message) => message.Length <= maxLength ? message : message.Substring(0, maxLength);
}

/// <summary>Fans out to other notifiers through the interface.</summary>
public class CompositeNotifier : INotifier
{
    private readonly IReadOnlyList<INotifier> notifiers;

    public CompositeNotifier(IReadOnlyList<INotifier> notifiers)
    {
        this.notifiers = notifiers;
    }

    public void Send(string recipient, string message)
    {
        foreach (var notifier in notifiers)
        {
            notifier.Send(recipient, message);
        }
    }
}
