// CommonJS module: namespace require and exports.x = function.
const format = require('./format');

exports.printOrders = function printOrders(orders) {
  return orders.map((order) => format.formatOrder(order)).join('\n');
};
