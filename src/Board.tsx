import { useEffect, useLayoutEffect, useState, useRef, type CSSProperties } from 'react'
import { LocateFixed, Crown } from 'lucide-react'
import { tileAt, type Tile } from '../supabase/functions/_shared/board'
import { categories, zone, zones, events } from '../supabase/functions/_shared/config'
import { active, type Game, type Player } from '../supabase/functions/_shared/model'
import { Hero, icons, special, colors, Relic } from './Common'
import { art, timing, tone } from './media'

export const label = (t: Tile) =>
  t.extra?.name ??
  (t.event === 'ordinary' ? t.category : events[t.event]) + (t.eye ? ' · Eye of Truth' : '')
const x = (t: Tile) =>
  t.fork
    ? t.side
      ? 74
      : 26
    : t.event === 'fork' || t.event === 'start' || t.event === 'finish'
      ? 50
      : 50 + 26 * Math.sin(t.index * 1.11)
const space = 101
function y(index: number, g: Game) {
  return 118 + (g.finish - index) * space
}
function paths(g: Game) {
  const lines: string[] = []
  for (const t of g.tiles) {
    const next = g.tiles.filter(
      (n) => n.index === t.index + 1 && (!n.fork || !t.fork || n.side === t.side),
    )
    for (const n of next) {
      const a = y(t.index, g),
        b = y(n.index, g)
      lines.push(
        'M' +
          x(t) * 5 +
          ' ' +
          a +
          ' C' +
          x(t) * 5 +
          ' ' +
          (a - 51) +
          ' ' +
          x(n) * 5 +
          ' ' +
          (b + 51) +
          ' ' +
          x(n) * 5 +
          ' ' +
          b,
      )
    }
  }
  return lines.join(' ')
}
function backgrounds(g: Game) {
  return zones.map((name, i) => {
    const here = g.tiles.filter((t) => zone(t.index, g.finish) === i)
    const top = i === 3 ? 0 : y(here.at(-1)!.index, g) - 60
    const end = y(here[0].index, g) + (i ? 80 : 140)
    const height = end - top
    return (
      <div
        key={name}
        className="region"
        style={{
          top,
          height,
          backgroundImage: 'url(' + art(g.environment ?? 'board') + ')',
          backgroundPosition: (i * 100) / 3 + '% 0',
          backgroundSize: '400% auto',
        }}
      ></div>
    )
  })
}
export function Board({
  g,
  positions,
  reduced,
  open,
}: {
  g: Game
  positions: Record<string, number>
  reduced: boolean
  open: (p: Player) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [selection, select] = useState<Tile>()
  const p = active(g),
    at = g.bonusForks ? g.bonusForks[g.waiting[0]] : (positions[p.id] ?? p.pos)
  const height = y(0, g) + 140
  const scroll = (instant = false) => {
    if (ref.current)
      ref.current.scrollTo({
        top: y(at, g) - ref.current.clientHeight * 0.53,
        behavior: instant || reduced ? 'instant' : 'smooth',
      })
  }
  const firstView = useRef(true)
  useLayoutEffect(() => {
    scroll(firstView.current)
    firstView.current = false
    let h = ref.current!.clientHeight
    const size = new ResizeObserver(() => {
      if (h !== ref.current?.clientHeight) {
        scroll(true)
        h = ref.current!.clientHeight
      }
    })
    size.observe(ref.current!)
    return () => size.disconnect()
  }, [at, g.active, reduced])
  useEffect(() => {
    if (!reduced) for (const name of ['stride-a', 'stride-b']) new Image().src = art(name)
  }, [reduced])
  useEffect(() => {
    select(undefined)
  }, [at, g.active, g.phase])
  const location = (player: Player) => tileAt(g.tiles, player, positions[player.id] ?? player.pos)
  const d = paths(g)
  return (
    <section className="mapWrap" aria-label="Expedition board">
      <div ref={ref} className="map" tabIndex={0}>
        <div className="trail" style={{ height }}>
          {backgrounds(g)}
          <svg
            viewBox={'0 0 500 ' + height}
            preserveAspectRatio="none"
            width="100%"
            height={height}
            className="roads"
            fill="none"
          >
            <path d={d} stroke="#251307bb" strokeWidth="37" />
            <path d={d} stroke="#d5ad68" strokeWidth="29" />
            <path d={d} stroke="#916130" strokeWidth="23" strokeDasharray="3 10" />
            <path
              d={d}
              stroke="#ffe7a1"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray="1 13"
            />
          </svg>
          {g.tiles.map((t) => {
            const idx = categories.indexOf(t.category),
              regular = t.event === 'ordinary'
            const Icon = regular ? (icons[idx] ?? Crown) : special[t.event]
            return (
              <button
                key={t.id}
                title={label(t)}
                aria-label={t.index + ' ' + label(t)}
                onClick={() => select(t)}
                className={'tile ' + t.event + (location(p).id === t.id ? ' here' : '')}
                style={
                  {
                    '--face': regular ? colors[idx] : '#a43b19',
                    left: x(t) + '%',
                    top: y(t.index, g),
                  } as CSSProperties
                }
              >
                <Icon size={26} />
                <b>{t.index}</b>
                {t.eye && <Relic item="eye" />}
              </button>
            )
          })}
          {g.players.map((player) => {
            const t = location(player),
              group = g.players.filter((o) => location(o).id === t.id)
            const index = group.indexOf(player),
              moving =
                !reduced &&
                positions[player.id] !== undefined &&
                positions[player.id] !== player.pos
            const spread = t.fork && group.length > 3 ? 24 : group.length > 3 ? 36 : 46
            const dx = (index - (group.length - 1) / 2) * spread
            const tx = group.length > 3 && !t.fork ? 50 : x(t)
            return (
              <button
                className={
                  'pawn ' + (player.id === g.active ? 'leader ' : '') + (moving ? 'walking' : '')
                }
                style={{
                  top: y(t.index, g) - 52,
                  left: 'calc(' + tx + '% + ' + dx + 'px)',
                  zIndex: player.id === g.active ? 6 : 4,
                }}
                key={player.id}
                onClick={() => open(player)}
                aria-label={player.name + ' at ' + player.pos}
              >
                <Hero hero={player.hero} full size={group.length > 3 ? 54 : 74} />
                <small>{player.name}</small>
              </button>
            )
          })}
        </div>
      </div>
      <button
        className="round follow"
        aria-label="Find active explorer"
        onClick={() => {
          select(undefined)
          scroll()
        }}
      >
        <LocateFixed />
      </button>
      {selection && (
        <button className="inspect" onClick={() => select(undefined)}>
          {selection.index} · {label(selection)} ×
        </button>
      )}
    </section>
  )
}

export function useMovement(g: Game, reduced: boolean) {
  const [positions, set] = useState<Record<string, number>>({})
  const current = useRef<Record<string, number>>({})
  const target = Object.fromEntries(g.players.map((p) => [p.id, p.pos]))
  const key = JSON.stringify(target)
  useLayoutEffect(() => {
    const previous = current.current,
      dist = Math.max(...g.players.map((p) => Math.abs((previous[p.id] ?? p.pos) - p.pos)))
    if (!dist || reduced || (g.phase === 'roll' && g.turn === 1)) {
      current.current = target
      set(target)
      return
    }
    let step = 0
    const id = setInterval(
      () => {
        const updated = { ...target }
        step++
        for (const p of g.players) {
          const diff = p.pos - (previous[p.id] ?? p.pos)
          updated[p.id] = p.pos - Math.sign(diff) * Math.max(0, Math.abs(diff) - step)
        }
        set(updated)
        current.current = updated
        tone(80 + (step % 2) * 25, 0.096, 0, 'triangle')
        if (step >= dist) clearInterval(id)
      },
      Math.min(timing.step, 1800 / dist),
    )
    return () => clearInterval(id)
  }, [key, reduced])
  return {
    positions,
    moving:
      !reduced && g.players.some((p) => positions[p.id] !== undefined && positions[p.id] !== p.pos),
  }
}
