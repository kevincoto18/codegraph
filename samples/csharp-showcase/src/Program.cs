using System;
using System.Collections.Generic;
using Shop;
using Shop.Services;

// Top-level statements: the file itself is the caller.
var app = Application.Create();
if (args.Length > 1 && args[0] == "order")
{
    Console.WriteLine(app.Place(args[1], new List<OrderService.Item> { new OrderService.Item("book", 1, 10m) }));
}
else
{
    Console.WriteLine(app.Report());
}
