// Generated batch files contain one registration with a JSON argument.
// Only data files can take the compact path. Code in a future module must
// never be silently skipped by the browser build or by a headless game.
const register = 'MTG.registerOracleBatch(';
const preamble = /^(?:\/\/[^\r\n]*\r?\n)*'use strict';\r?\nvar MTG = globalThis\.MTG \|\| \(globalThis\.MTG = \{\}\);\r?\n$/;

export function readBatchModule(source, label = 'batch', parse = JSON.parse) {
  const start = source.indexOf(register), end = source.lastIndexOf(');');
  if (start < 0 || end <= start || !preamble.test(source.slice(0, start)) || source.slice(end + 2).trim()) {
    throw new Error(label + ': expected one generated Oracle batch registration');
  }
  return parse(source.slice(start + register.length, end));
}
