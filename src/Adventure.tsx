import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  Settings,
  Backpack,
  Menu,
  Map,
  ScrollText,
  ChevronUp,
  Diamond,
  Trophy,
  Gem,
  Footprints,
} from 'lucide-react'
import { active, byId, type Player, type Game } from '../supabase/functions/_shared/model'
import { zone, zones, prizes } from '../supabase/functions/_shared/config'
import { Hero, Modal, Items, type Play } from './Common'
import { heroInfo } from '../supabase/functions/_shared/content'
import { Roll, Encounter, Clock, Die } from './Cards'
import { Board, useMovement } from './Board'
import { art, timing, tone } from './media'
import './adventure.css'

function Pack({ p, g }: { p: Player; g: Game }) {
  return (
    <>
      <div className="selected">
        <Hero hero={p.hero} full size={118} />
        <div>
          <h3>{heroInfo(p.hero).name}</h3>
          Space {p.pos} · {g.finish - p.pos} to go
          <br />
          {zones[zone(p.pos, g.finish)]}
        </div>
      </div>
      <Items p={p} finish={g.finish} labels />
      {g.finish - p.pos <= 6 && (
        <p>The final vault offers no protection. Immunity is unavailable here.</p>
      )}
      {p.cursed && <p>Ancient Curse · Your next roll is capped at 3.</p>}
    </>
  )
}
export function Victory({ g, me, send, reduced }: Play & { reduced: boolean }) {
  const w = byId(g, g.winner!),
    mine = w.id === me || (!g.party && !w.online && me === g.host)
  const [spinning, set] = useState(false)
  const before = useRef(g.spin)
  useEffect(() => {
    if (g.spin !== undefined && before.current === undefined && !reduced) {
      before.current = g.spin
      set(true)
      const id = setTimeout(() => {
        tone(784, 1)
        set(false)
      }, timing.wheel)
      return () => {
        clearTimeout(id)
        set(false)
      }
    }
  }, [g.spin, reduced])
  const value = g.spin ?? 0
  const ranking = [...g.players].sort((a, b) => b.pos - a.pos)
  return (
    <section className="victory panel">
      <div className="sparkles">
        {Array.from({ length: 40 }, (_, i) => (
          <i key={i} style={{ left: ((i * 29) % 100) + '%', animationDelay: i * 0.1 + 's' }} />
        ))}
      </div>
      <div className="doors">
        <i />
        <i />
      </div>
      <div className="winner">
        <Hero hero={w.hero} full size={158} mood="victor" />
        <div>
          <Gem size={37} />
          <h1>{w.name} wins!</h1>
          <p>{heroInfo(w.hero).name} opened the treasure chamber.</p>
        </div>
      </div>
      <h2>Wheel of Fortune</h2>
      <div className="wheelArea">
        <span>▼</span>
        <div
          className="wheel"
          style={{
            background:
              'conic-gradient(from -25.714deg,' +
              ['#96352a', '#0e5351', '#8b5523', '#326071', '#9a3030', '#0e5351', '#563121']
                .map((c, i) => c + ' ' + (i * 360) / 7 + 'deg ' + ((i + 1) * 360) / 7 + 'deg')
                .join(',') +
              ')',
            transform: 'rotate(' + (g.spin === undefined ? 0 : 1800 - (value * 360) / 7) + 'deg)',
            transitionDuration: timing.wheel + 'ms',
          }}
        >
          {prizes.map(([name], i) => (
            <span key={name} style={{ transform: 'rotate(' + (i * 360) / 7 + 'deg)' }}>
              {name}
            </span>
          ))}
          <Trophy />
        </div>
      </div>
      {g.spin === undefined ? (
        mine ? (
          <button className="btn primary" onClick={() => send('spin')}>
            Spin the wheel
          </button>
        ) : (
          <p>Waiting for {w.name} to spin.</p>
        )
      ) : spinning ? (
        <p>Fortune awaits…</p>
      ) : g.prize === undefined ? (
        <>
          <h3>King’s Choice</h3>
          {mine ? (
            <div className="prizePick">
              {prizes.slice(0, -1).map(([name], i) => (
                <button key={i} onClick={() => send('prize', i)}>
                  {name}
                </button>
              ))}
            </div>
          ) : (
            <p>Waiting for the winner to choose.</p>
          )}
        </>
      ) : (
        <>
          <h3>{prizes[g.prize][0]}</h3>
          <p>{prizes[g.prize][1]} Anyone may pass.</p>
        </>
      )}
      <h3 className="finalTitle">Final rankings</h3>
      <div className="rank">
        {ranking.map((p) => (
          <div className="row" key={p.id}>
            <span>
              #{1 + ranking.findIndex((o) => o.pos === p.pos)} <Hero hero={p.hero} size={32} />{' '}
              {p.name}
            </span>
            {p.pos} spaces
          </div>
        ))}
      </div>
      {g.party && !w.online && g.prize === undefined && me === g.host && (
        <button className="btn" onClick={() => send('lobby')}>
          Return to lobby
        </button>
      )}
      {g.prize !== undefined &&
        !spinning &&
        (me === g.host ? (
          <div className="pair">
            <button className="btn primary" onClick={() => send('again')}>
              Play again
            </button>
            <button className="btn" onClick={() => send('lobby')}>
              Return to lobby
            </button>
          </div>
        ) : (
          <p>Waiting for the host to choose the next expedition.</p>
        ))}
    </section>
  )
}
type Props = Play & {
  guide: () => void
  back: () => void
  settings: () => void
  reduced: boolean
  offset: number
}
export function Adventure(props: Props) {
  const { g, me, demo, back, guide, settings, reduced, offset } = props
  const p = active(g),
    self = byId(g, me)
  const [popup, open] = useState<'log' | Player>()
  const [fold, collapse] = useState(false)
  const { positions, moving } = useMovement(g, reduced)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    collapse(false)
    if (stage.current) stage.current.scrollTop = 0
  }, [g.step, me, moving])
  const roll = ['roll', 'reroll', 'sabotage', 'defend'].includes(g.phase)
  const z = zone(p.pos, g.finish)
  if (g.winner && !moving)
    return (
      <div className="vault" style={{ backgroundImage: 'url(' + art('board') + ')' }}>
        <button className="round" onClick={back} aria-label="Expedition menu">
          <Menu />
        </button>
        <Victory {...props} />
      </div>
    )
  return (
    <main
      className={'adventure zone' + z + (fold ? ' folded' : '')}
      style={{ '--speed': timing.step + 'ms' } as CSSProperties}
    >
      <header className="status">
        <button className="round" onClick={back} aria-label="Expedition menu">
          <Menu />
        </button>
        <div>
          <small>
            {demo ? 'Demo Mode' : 'Room ' + g.code} · Zone {['I', 'II', 'III', 'IV'][z]}
          </small>
          <h1>{zones[z]}</h1>
        </div>
        <div className="tools">
          <button onClick={guide} aria-label="How to Play">
            <BookOpen />
          </button>
          <button onClick={settings} aria-label="Settings">
            <Settings />
          </button>
        </div>
      </header>
      <div className="party">
        {g.players.map((player) => (
          <button
            key={player.id}
            className={(p.id === player.id ? 'current ' : '') + (player.online ? '' : 'away')}
            onClick={() => open(player)}
          >
            <Hero
              hero={player.hero}
              size={38}
              mood={
                (g.phase === 'defend' || g.phase === 'trap') && player.id === p.id
                  ? 'shocked'
                  : g.phase === 'result' && g.effects.some((e) => e.id === player.id && !e.blocked)
                    ? g.effects.find((e) => e.id === player.id)!.delta > 0
                      ? 'happy'
                      : 'sad'
                    : ''
              }
            />
            <span>
              {player.name}
              <small>{player.online ? player.pos + ' / ' + g.finish : 'Away'}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="table">
        <Board g={g} positions={positions} reduced={reduced} open={open} />
        <aside>
          <div className="context" aria-live="polite">
            <button onClick={() => open(self)} aria-label="Inventory">
              <Backpack />
            </button>
            <div>
              <b>{demo ? 'Playing as ' + self.name : p.name + '’s turn'}</b>
              {!roll && (
                <small>
                  {demo ? p.name + '’s turn · ' : ''}
                  {g.finish - p.pos} to treasure · Rolled {g.roll}
                </small>
              )}
            </div>
            <Clock deadline={g.deadline} offset={offset} />
            <button onClick={() => open('log')} aria-label="Expedition log">
              <ScrollText />
            </button>
            <button
              className="fold"
              aria-label={fold ? 'Show actions' : 'Inspect map'}
              onClick={() => collapse(!fold)}
            >
              {fold ? <ChevronUp /> : <Map />}
            </button>
          </div>
          {!fold && (
            <>
              <div className={'sheet ' + (roll ? 'diceSheet' : '')} ref={stage}>
                <div className="paper" key={g.step + '-' + me + '-' + moving}>
                  {moving ? (
                    <div className="travel">
                      <Footprints />
                      <h3>On the move</h3>
                      {g.roll && <Die value={g.roll} />}
                    </div>
                  ) : roll ? (
                    <Roll {...props} />
                  ) : (
                    <Encounter {...props} />
                  )}
                </div>
              </div>
              <div className="recent">
                <div className="row">
                  <b>Expedition log</b>
                  <Diamond size={14} />
                </div>
                {g.log.slice(0, 3).map((s, i) => (
                  <small key={i}>{s}</small>
                ))}
              </div>
            </>
          )}
        </aside>
      </div>
      {popup && (
        <Modal
          title={popup === 'log' ? 'Expedition log' : popup.name}
          close={() => open(undefined)}
        >
          {popup === 'log' ? (
            g.log.map((s, i) => <p key={i}>{s}</p>)
          ) : (
            <Pack g={g} p={byId(g, popup.id)} />
          )}
        </Modal>
      )}
    </main>
  )
}
