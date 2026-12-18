import type { Game } from '../supabase/functions/_shared/model'
import { active } from '../supabase/functions/_shared/model'
import { zone } from '../supabase/functions/_shared/config'
export type Options = { mute: boolean; volume: number; music: boolean; reduced: boolean }
export const defaults = {
  mute: false,
  volume: 38,
  music: false,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
}
declare const __QC_ART__: Record<string, string> | undefined
export const art = (file: string) =>
  typeof __QC_ART__ === 'undefined'
    ? import.meta.env.BASE_URL + 'art/' + file + '.webp'
    : __QC_ART__[file]
export const timing = { step: 188, roll: 480, wheel: 4200 }
let ctx: AudioContext | undefined,
  master: GainNode,
  opts: Options = defaults
export function unlock() {
  if (!window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.connect(ctx.destination)
    configure(opts)
  }
  if (ctx.state === 'suspended') void ctx.resume()
}
export function configure(o: Options) {
  opts = o
  if (master) master.gain.value = o.mute ? 0 : (o.volume / 100) * 0.32
}
export function tone(f: number, d = 0.16, offset = 0, type: OscillatorType = 'sine') {
  if (!ctx || opts.mute) return
  const start = ctx.currentTime + offset,
    osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.type = type
  osc.frequency.value = f
  osc.connect(gain).connect(master)
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(0.4, start + 0.018)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + d)
  osc.start(start)
  osc.stop(start + d)
}
export function cue(g: Game) {
  if (g.party && g.phase === 'roll') {
    tone(294, 0.38)
    tone(440, 0.65, 0.14)
  } else if (g.party && (g.phase === 'predict' || g.phase === 'forecast')) {
    tone(523, 0.8)
    tone(784, 0.95, 0.18)
  } else if (g.party && (g.phase === 'debate' || g.phase === 'shield')) {
    tone(392, 0.6)
    tone(587, 0.75, 0.1)
  } else if (g.phase === 'won')
    [196, 294, 392, 494, 587, 784].forEach((n, i) => tone(n, 1.6, 0.15 * i, 'triangle'))
  else if (g.phase === 'defend' || g.phase === 'trap') {
    tone(80, 0.75, 0, 'sawtooth')
    tone(55, 0.78, 0.15, 'triangle')
  } else if (g.phase === 'result') {
    tone(330, 0.5)
    tone(
      g.effects.some((e) => e.blocked) ? 880 : g.effects.some((e) => e.delta < 0) ? 196 : 494,
      0.62,
      0.1,
    )
  } else if (g.phase === 'reroll' || g.phase === 'sabotage') {
    for (let i = 0; i < 6; i++) tone(100 + i * 30, 0.075, i * 0.06, 'triangle')
  } else if (g.phase === 'chain' || g.event?.kind === 'mirrors') {
    ;[220, 329, 523].forEach((n, i) => tone(n, 1.3, i * 0.17))
  } else tone(392)
}
export function music(g?: Game) {
  let n = 0
  const z = g?.active ? zone(active(g).pos, g.finish) : 0
  const base = [146.83, 130.81, 110, 164.81][z]
  const play = () => {
    if (!document.hidden) {
      tone(base * [1, 1.5, 2, 1.5, 1.2, 1.5, 2.25, 2][n++ % 8], 2.6)
      if (n % 4 === 1) tone(base / 2, 4, 0, 'triangle')
    }
  }
  const id = setInterval(play, 1100 - z * 90)
  return () => clearInterval(id)
}
