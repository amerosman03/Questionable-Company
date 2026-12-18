import { useEffect, useState } from 'react'
import {
  Bomb,
  Check,
  ChevronLeft,
  Dices,
  DoorOpen,
  Footprints,
  MonitorPlay,
  Pencil,
  RotateCcw,
  Trophy,
  Vibrate,
} from 'lucide-react'
import { active, byId, privatePhases } from '../supabase/functions/_shared/model'
import { prizes, traps } from '../supabase/functions/_shared/config'
import { heroInfo } from '../supabase/functions/_shared/content'
import { Hero, Items, Modal, Profile, type Play } from './Common'
import { Clock, Defense, Question, Paths } from './Cards'

function Commands(play: Play) {
  const { g, me, send } = play,
    p = active(g),
    e = g.event
  const pass = (
    <button className="text" onClick={() => send('pass')}>
      Pass
    </button>
  )
  const done = (
    <button className="btn primary" onClick={() => send('end')}>
      Continue
    </button>
  )
  if (privatePhases.includes(g.phase)) return <Question {...play} />
  switch (g.phase) {
    case 'roll':
      return (
        <>
          <h2>Your turn</h2>
          {p.cursed && <p>Ancient Curse · Roll capped at 3</p>}
          {g.finish - p.pos <= 6 && (
            <p className="warning">
              Roll exactly {g.finish - p.pos} to win. Immunity is unavailable.
            </p>
          )}
          <button
            className="btn primary"
            disabled={g.players.filter((x) => x.online).length < 2}
            onClick={() => send('roll')}
          >
            <Dices />
            {g.players.filter((x) => x.online).length < 2 ? 'Waiting for players' : 'Roll die'}
          </button>
        </>
      )
    case 'reroll':
      return (
        <>
          <h2>You rolled {g.roll}</h2>
          <button className="btn primary" onClick={() => send('keep')}>
            Keep roll
          </button>
          <button className="btn" onClick={() => send('reroll')}>
            <RotateCcw /> Re-roll
          </button>
        </>
      )
    case 'sabotage':
      return (
        <>
          <h2>
            {p.name} rolled {g.roll}
          </h2>
          <p>Force a new roll?</p>
          <button className="btn danger" onClick={() => send('sabotage')}>
            <Bomb /> Sabotage
          </button>
          {pass}
        </>
      )
    case 'defend':
    case 'shield':
      return (
        <>
          <h2>Use Immunity?</h2>
          <p>
            {g.phase === 'defend'
              ? byId(g, g.attacker!).name + ' used Sabotage!'
              : 'Block a penalty from ' +
                (e?.extraTrap?.[0] ?? (e?.trap !== undefined ? traps[e.trap][0] : e?.title)) +
                '?'}
          </p>
          <Defense {...play} />
        </>
      )
    case 'fork':
      return (
        <>
          <h2>Choose your route</h2>
          <Paths {...play} />
        </>
      )
    case 'talk':
      return (
        <>
          <h2>Answer out loud</h2>
          <p>Continue when you’re done talking.</p>
          {done}
          {pass}
        </>
      )
    case 'result':
      return (
        <>
          <h2>Take your time</h2>
          <p>Continue when the group is ready.</p>
          {done}
        </>
      )
    case 'debate':
      return (
        <>
          <h2>Discuss the vote</h2>
          <button className="btn primary" onClick={() => send('next')}>
            Vote again
          </button>
        </>
      )
    case 'trap':
      return (
        <>
          <h2>Watch your step</h2>
          <button className="btn danger" onClick={() => send('trigger')}>
            <Footprints /> Resolve trap
          </button>
        </>
      )
    case 'chain':
      return (
        <>
          <h2>Answer out loud</h2>
          {e?.more ? (
            <button className="btn primary" onClick={() => send('next')}>
              <DoorOpen /> Next layer
            </button>
          ) : (
            done
          )}
          {pass}
        </>
      )
    case 'target':
      return (
        <>
          <h2>Choose a rival</h2>
          <div className="answers">
            {g.players
              .filter((o) => o.online && o.id !== me)
              .map((o) => (
                <button key={o.id} onClick={() => send('choose', o.id)}>
                  <Hero hero={o.hero} size={38} />
                  {o.name} · {o.pos}
                </button>
              ))}
          </div>
        </>
      )
    case 'won':
      return (
        <>
          <h2>You won!</h2>
          {g.spin === undefined ? (
            <button className="btn primary" onClick={() => send('spin')}>
              <Trophy /> Spin the wheel
            </button>
          ) : (
            <>
              <p>King’s Choice · Pick a prize</p>
              <div className="answers">
                {prizes.slice(0, -1).map(([name], i) => (
                  <button key={i} onClick={() => send('prize', i)}>
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )
  }
}

export function Controller(
  props: Play & { back: () => void; offset: number; confirmation: string },
) {
  const { g, me, send, back, demo, confirmation, offset } = props
  const self = byId(g, me),
    lobby = g.phase === 'lobby'
  const [editing, edit] = useState(false),
    [vibrate, toggle] = useState(false)
  const needed =
    !lobby &&
    g.displayOnline &&
    (g.winner
      ? me === g.winner && g.prize === undefined
      : g.waiting.length
        ? g.waiting.includes(me)
        : me === g.active)
  useEffect(() => {
    window.scrollTo(0, 0)
    if (needed && vibrate) navigator.vibrate?.(60)
  }, [g.step, needed, vibrate])
  useEffect(() => {
    document.title = (needed ? 'Your turn · ' : '') + self.name + ' · ' + g.code
    return () => {
      document.title = 'Questionable Company'
    }
  }, [needed, self.name, g.code])
  return (
    <main className="controller" data-phase={g.phase} data-step={g.step}>
      <header>
        <button className="round" aria-label="Expedition menu" onClick={back}>
          <ChevronLeft />
        </button>
        <div className="kicker">
          {demo ? 'Simulation' : 'Party Mode'} · {g.code}
          <small>Personal controller</small>
        </div>
        {'vibrate' in navigator ? (
          <button
            className="round"
            aria-label="Vibration"
            aria-pressed={vibrate}
            onClick={() => toggle(!vibrate)}
          >
            <Vibrate />
          </button>
        ) : (
          <span />
        )}
      </header>
      <div className="identity">
        <Hero
          hero={self.hero}
          size={lobby ? 122 : 86}
          full={lobby}
          mood={g.winner === me ? 'happy' : ''}
        />
        <div>
          <h1>{self.name}</h1>
          {lobby ? <p>{heroInfo(self.hero).name}</p> : <Items p={self} finish={g.finish} />}
        </div>
        {lobby && (
          <button aria-label="Change explorer" onClick={() => edit(true)}>
            <Pencil size={20} />
          </button>
        )}
      </div>
      {lobby ? (
        <section className="panel">
          <div className="paper">
            <h2>Expedition Camp</h2>
            <p>
              {g.settings.length} · Brutal Hot Seat {g.settings.brutal ? 'on' : 'off'}
            </p>
            <div className="campFaces">
              {g.players.map((p) => (
                <span key={p.id}>
                  <Hero hero={p.hero} size={40} />
                  {p.name}
                  {p.ready && <Check size={16} />}
                </span>
              ))}
            </div>
            <button
              className={'btn ' + (!self.ready ? 'primary' : '')}
              onClick={() => send('ready', !self.ready)}
            >
              {self.ready ? 'Ready ✓ · Undo' : 'I’m ready'}
            </button>
            <p>{self.ready ? 'Look at the TV for the start.' : 'Ready up when you’re set.'}</p>
            {demo && <small>Use a different tab for each explorer.</small>}
          </div>
        </section>
      ) : (
        <>
          {confirmation && (
            <div role="status" className="confirmed">
              <Check />
              {confirmation} · Look at the TV!
            </div>
          )}
          {needed ? (
            <section className="panel commands" key={g.step}>
              <div className="paper">
                <header>
                  <b>
                    {g.phase === 'fork'
                      ? 'The Fork'
                      : g.winner
                        ? 'Treasure chamber'
                        : (g.event?.title ?? 'Turn ' + g.turn)}
                  </b>
                  <Clock deadline={g.deadline} offset={offset} />
                </header>
                <Commands {...props} />
              </div>
            </section>
          ) : (
            <section className="watch">
              <MonitorPlay size={76} />
              <h2>{!g.displayOnline ? 'Waiting for the TV to reconnect' : 'LOOK AT THE TV!'}</h2>
              {g.displayOnline && (
                <p>
                  {g.winner
                    ? byId(g, g.winner).name + ' wins!'
                    : g.phase === 'predict' && g.active === me
                      ? 'Your answer unlocks after predictions.'
                      : active(g).name + '’s turn'}
                </p>
              )}
              {g.phase === 'talk' && g.event?.kind === 'altar' && g.displayOnline && (
                <button className="text" onClick={() => send('pass')}>
                  Pass
                </button>
              )}
            </section>
          )}
        </>
      )}
      {editing && lobby && (
        <Modal title="Your explorer" close={() => edit(false)}>
          <Profile
            packs={g.settings.packs}
            players={g.players}
            edit={self}
            save={(p) => {
              send('profile', p)
              edit(false)
            }}
          />
        </Modal>
      )}
    </main>
  )
}
