// CommonJS module: destructured require and module.exports with functions.
const { slugify } = require('../src/utils/text');

function formatOrder(order) {
  return `${slugify(order.customer)}: ${order.lines.length} lines`;
}

module.exports = { formatOrder, shout: (text) => text.toUpperCase() };
