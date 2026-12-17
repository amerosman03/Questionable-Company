import * as expedition from './engine.ts'
import { ruleset } from './config.ts'

// Add a new release under a new key. Keep the original module and its config
// available until the last session pinned to it has expired.
const releases = new Map([[ruleset, expedition]])
export function release(version: string) {
  const rules = releases.get(version)
  if (!rules) throw Error('This expedition requires its original rules and packs')
  return rules
}
