using System;
using System.Collections.Generic;

namespace Shop.Events;

/// <summary>Static event bus; `handler(evt)` invokes a delegate, not a project method.</summary>
public static class EventBus
{
    private static readonly Dictionary<string, List<Action<OrderPlaced>>> Handlers = new();

    public static event Action<string>? Published;

    public static void Subscribe(string name, Action<OrderPlaced> handler)
    {
        if (!Handlers.TryGetValue(name, out var list))
        {
            list = new List<Action<OrderPlaced>>();
            Handlers[name] = list;
        }
        list.Add(handler);
    }

    public static int Publish(OrderPlaced evt) => Dispatch(nameof(OrderPlaced), evt);

    private static int Dispatch(string name, OrderPlaced evt)
    {
        if (!Handlers.TryGetValue(name, out var handlers))
        {
            return 0;
        }
        handlers.ForEach(handler => handler(evt));
        Published?.Invoke(name);
        return handlers.Count;
    }
}
