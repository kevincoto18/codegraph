using System.Collections.Generic;

namespace Shop.Ports;

/// <summary>Notification port with a default interface method.</summary>
public interface INotifier
{
    void Send(string recipient, string message);

    void SendAll(IEnumerable<string> recipients, string message)
    {
        foreach (var recipient in recipients)
        {
            Send(recipient, message);
        }
    }
}
