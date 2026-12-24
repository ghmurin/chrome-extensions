const vm = require('node:vm');
const assert = require('node:assert/strict');
function delays(source) {
  const handlers = {};
  let now = 100;
  const window = {
    addEventListener(type, fn) { handlers[type] = fn; },
    fetch() {}, setTimeout(fn, ms) { return ms; }
  };
  vm.runInNewContext(source, {
    window, location: { pathname: '/' }, performance: { now: () => now },
    Element: class {}, XMLHttpRequest: class {}, setInterval() {}
  }, {timeout: 1000});
  const unrelated = () => window.setTimeout(() => {}, 500);
  const startup = unrelated();
  now = 3000;
  const idle = unrelated();
  handlers.scroll();
  return [startup, idle, unrelated()];
}
const fs = require('node:fs');
assert.deepEqual(delays(fs.readFileSync(__dirname + '/../src/feed_guard.js', 'utf8')), [500, 500, 500]);
