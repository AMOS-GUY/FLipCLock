// Loads a desklet library file (plain script with top-level `var`/`function`
// exports, as Cinnamon expects) into a sandbox and returns its exports.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export function loadCore(path) {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(path, 'utf8'), ctx, { filename: path });
  return ctx;
}
