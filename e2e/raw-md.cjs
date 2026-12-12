// The server imports its Markdown with `?raw` (a Vite import). tsx does not know it and compiles
// the Markdown as a script. This gives the text of the file as the module, so the test server
// can load the Interviewer.
const { readFileSync } = require('node:fs');
const Module = require('node:module');

const compile = Module.prototype._compile;
Module.prototype._compile = function (content, filename) {
  if (!/\.md(\?raw)?$/.test(filename))
    return compile.call(this, content, filename);
  const text = readFileSync(filename.replace(/\?raw$/, ''), 'utf8');
  return compile.call(
    this,
    `module.exports = { __esModule: true, default: ${JSON.stringify(text)} };`,
    filename,
  );
};
