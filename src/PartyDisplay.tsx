import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react'
import {
  BookOpen,
  Check,
  ChevronLeft,
  Compass,
  Footprints,
  LockKeyhole,
  Maximize,
  Minimize,
  MonitorPlay,
  Settings,
  Smartphone,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import {
  active,
  byId,
  privatePhases,
  type Game,
  type Player,
} from '../supabase/functions/_shared/model'
import { categories, traps, zones, zone } from '../supabase/functions/_shared/config'
import { Hero, Items, Modal, special, icons, colors, type Play } from './Common'
import { Clock, Die, Facing, Paths, Reveal } from './Cards'
import { Board, useMovement } from './Board'
import { Victory } from './Adventure'
import { LobbyRules } from './Lobby'
import { art, timing } from './media'

type Display = Play & {
  guide: () => void
  settings: () => void
  back: () => void
  offset: number
  reduced: boolean
}
const scaleScreen = () => Math.min(innerWidth / 1600, innerHeight / 900)
function Fullscreen() {
  const [full, set] = useState(!!document.fullscreenElement),
    [manual, help] = useState(false)
  useEffect(() => {
    const update = () => set(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  return (
    <>
      <button
        className="round"
        aria-label={full ? 'Exit fullscreen' : 'Enter fullscreen'}
        onClick={async () => {
          try {
            if (document.fullscreenElement) await document.exitFullscreen()
            else await document.documentElement.requestFullscreen()
          } catch {
            help(true)
          }
        }}
      >
        {full ? <Minimize /> : <Maximize />}
      </button>
      {manual && (
        <Modal title="Fullscreen" close={() => help(false)}>
          <p>Use the fullscreen option in your browser’s View menu, or press F11 on a laptop.</p>
        </Modal>
      )}
    </>
  )
}
function Camp(play: Play) {
  const { g, demo, send } = play
  const url = new URL(location.pathname, location.origin)
  url.searchParams.set(demo ? 'partyDemo' : 'join', g.code)
  const ready = g.players.filter((p) => p.ready && p.online).length
  return (
    <div className="camp">
      <section className="invitation brass">
        <div className="scan">
          <QRCodeSVG
            value={url.href}
            title={demo ? 'Simulation link · same browser only' : 'Scan to join'}
            size={232}
            level="M"
            marginSize={4}
            fgColor="#092421"
          />
          <small>{demo ? 'Same browser only' : 'Scan to join'}</small>
        </div>
        <div className="inviteText">
          <h2>{demo ? 'Party simulation' : 'Join the expedition'}</h2>
          <strong className="partyCode">{g.code}</strong>
          {demo ? (
            <>
              <p>
                One tab per player in this browser.
                <br />
                Separate phones need online play.
              </p>
              <a className="btn" href={url.href} target="_blank" rel="noopener">
                <Smartphone /> Open controller
              </a>
            </>
          ) : (
            <p>
              Scan with your phone or choose
              <br />
              <b>Join Expedition</b> and enter this code.
            </p>
          )}
        </div>
      </section>
      <section className="lineup brass">
        <header>
          <h2>Explorers · {g.players.length} / 6</h2>
          <span>{ready} ready</span>
        </header>
        <div className="seats">
          {Array.from({ length: 6 }, (_, i) => {
            const p = g.players[i]
            return p ? (
              <div className="seat occupied" key={p.id}>
                <Hero hero={p.hero} full size={128} mood="idle" />
                <b>{p.name}</b>
                <span className={p.ready && p.online ? 'green' : ''}>
                  {!p.online ? (
                    'Away'
                  ) : p.ready ? (
                    <>
                      <Check size={20} /> Ready
                    </>
                  ) : (
                    'Waiting'
                  )}
                </span>
                {(demo || !p.online) && (
                  <button
                    className="removeSeat"
                    aria-label={'Remove ' + p.name}
                    onClick={() => send('remove', p.id)}
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            ) : (
              <div className="seat" key={i}>
                <UserRoundPlus size={39} />
                <small>Seat {i + 1}</small>
              </div>
            )
          })}
        </div>
      </section>
      <aside className="rules brass">
        <LobbyRules {...play} />
        <div className="launch">
          <p>
            {g.players.length < 2
              ? 'Gather 2–6 explorers'
              : ready < g.players.length
                ? 'Ready up on your controllers'
                : 'Everyone is ready!'}
          </p>
          <button
            className="btn primary"
            disabled={ready < 2 || ready !== g.players.length}
            onClick={() => send('start')}
          >
            <Compass /> Start Expedition
          </button>
        </div>
      </aside>
    </div>
  )
}

// Keep long prompts and six-person results inside the safe area without
// requiring the host to scroll. The board retains its own vertical camera.
function Fit({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const body = ref.current!,
      frame = body.parentElement!
    function fit() {
      const scale = Math.min(1, (frame.clientHeight - 12) / Math.max(1, body.offsetHeight))
      body.style.transform = 'scale(' + scale + ')'
    }
    const observer = new ResizeObserver(fit)
    observer.observe(body)
    observer.observe(frame)
    fit()
    return () => observer.disconnect()
  }, [])
  return (
    <div className="fit">
      <div ref={ref}>{children}</div>
    </div>
  )
}
function directions(g: Game) {
  const p = active(g),
    e = g.event
  switch (g.phase) {
    case 'vote':
      return e?.kind === 'cross'
        ? 'No talking. No signaling. Choose in secret.'
        : e?.kind === 'hall'
          ? 'Vote privately for the explorer who fits.'
          : 'Vote privately on your controller.'
    case 'forecast':
      return 'Who got the most votes? Predict in secret for +1.'
    case 'debate':
      return 'Discuss the first vote. Then vote again.'
    case 'revote':
      return 'Vote again. Keep your answer or change it.'
    case 'chain':
    case 'talk':
      return p.name + ', answer out loud. Take your time.'
    case 'shield':
      return 'Check your controller to use Immunity.'
    case 'trap':
      return p.name + ', resolve the trap.'
    case 'target':
      return p.name + ', choose a rival.'
    case 'result':
      return 'Discuss freely. ' + p.name + ', continue when ready.'
    case 'predict':
      return 'Predict in secret or pass. ' + p.name + ', stay silent!'
    case 'answer':
      return p.name + ', lock in your answer in private.'
    case 'fork':
      return (
        (g.waiting.length ? g.waiting.map((id) => byId(g, id).name).join(', ') : p.name) +
        ', choose a route.'
      )
  }
}
function PublicCard(play: Play) {
  const { g, me } = play,
    p = active(g),
    e = g.event
  const results = ['result', 'shield', 'debate'].includes(g.phase)
  if (g.phase === 'fork')
    return (
      <>
        <h2>The Fork</h2>
        <Paths {...play} />
        {g.bonusForks && <p>Bonus movement · No new event</p>}
      </>
    )
  if (!e)
    return (
      <>
        <h2>Overshot!</h2>
        <p>
          {p.name} rolled {g.roll}. Only an exact {g.finish - p.pos} opens the vault.
        </p>
      </>
    )
  const idx = categories.indexOf(e.title),
    Icon = icons[idx] ?? special[e.kind]
  const trap = e.extraTrap ?? (e.trap !== undefined ? traps[e.trap] : undefined)
  return (
    <div className={'event ' + e.kind}>
      <div className="chamber">
        <Icon style={{ color: colors[idx] }} />
        <h2>{e.title}</h2>
      </div>
      {e.target && <Facing p={p} target={byId(g, e.target)} />}
      {e.kind === 'hidden' && !e.layers?.length && (
        <div className="hatch">
          <Hero hero={p.hero} full size={64} />
        </div>
      )}
      {e.kind === 'fork' && <p>{g.log[0]}</p>}
      {e.brutal && <strong className="red">Brutal Hot Seat</strong>}
      {e.question && <p className="prompt">{e.layers?.at(-1) ?? e.question}</p>}
      {trap && (
        <>
          <h3>{trap[0]}</h3>
          <p>{trap[1]}</p>
          {g.phase === 'trap' && (
            <div className="rocks">
              <i />
              <i />
              <i />
            </div>
          )}
          {e.bonus && <Die value={e.bonus} />}
        </>
      )}
      {results ? (
        <Reveal g={g} me={me} />
      ) : (
        <>
          {!!e.choices?.length && (
            <div className="plainChoices">
              {e.choices.map((option, i) => (
                <span key={i}>
                  <b>{String.fromCharCode(65 + i)}</b> · {option}
                </span>
              ))}
            </div>
          )}
          {e.kind === 'eye' && <b>Correct +2 · Incorrect −1</b>}
        </>
      )}
    </div>
  )
}
function Progress({ g, offset }: { g: Game; offset: number }) {
  const count = g.decisions ?? 0
  return (
    <div className="progress">
      {count > 0 && g.waiting.length > 0 && (
        <>
          <LockKeyhole size={23} />
          <b>
            {count - g.waiting.length} / {count}{' '}
            {privatePhases.includes(g.phase) ? 'locked in' : 'decided'}
          </b>
          <div className="gauge">
            {Array.from({ length: count }, (_, i) => (
              <i key={i} className={i < count - g.waiting.length ? 'done' : ''} />
            ))}
          </div>
        </>
      )}
      <Clock deadline={g.deadline} offset={offset} />
    </div>
  )
}
function DiceStage({ g, moving }: { g: Game; moving: boolean }) {
  const p = active(g)
  const title = moving
    ? 'On the move'
    : g.phase === 'roll'
      ? 'Time to roll'
      : g.phase === 'reroll'
        ? 'Keep or re-roll?'
        : g.phase === 'defend'
          ? 'Sabotage!'
          : 'Sabotage window'
  return (
    <div className="diceStage">
      <div className="totem">
        <Hero full hero={p.hero} size={270} mood={g.phase === 'defend' ? 'shock' : 'idle'} />
        {g.roll && <Die key={g.log[0]} value={g.roll} />}
      </div>
      <div className="kicker">{moving ? <Footprints /> : 'Turn ' + g.turn}</div>
      <h2>{title}</h2>
      <p>
        {g.players.filter((o) => o.online).length < 2
          ? 'Waiting for another explorer'
          : g.phase === 'defend'
            ? byId(g, g.attacker!).name + ' attacked ' + p.name
            : g.phase === 'sabotage'
              ? 'Rivals can force a new roll.'
              : p.name + ' · ' + (g.finish - p.pos) + ' to treasure'}
      </p>
      {(p.cursed || g.capped) && <p>Ancient Curse · Roll capped at 3</p>}
      {g.finish - p.pos <= 6 && <p>Final vault · No Immunity</p>}
    </div>
  )
}
function Journey(props: Display) {
  const { g, offset, reduced } = props,
    p = active(g)
  const { positions, moving } = useMovement(g, reduced)
  const [selected, select] = useState<Player>()
  const dice = moving || ['roll', 'reroll', 'sabotage', 'defend'].includes(g.phase)
  const scene = ['hall', 'altar', 'mirrors', 'dispute', 'hidden', 'trap'].indexOf(
    g.event?.kind ?? '',
  )
  const feature =
    !dice &&
    g.phase !== 'fork' &&
    !!g.event &&
    (scene >= 0 || g.event.kind === 'cross' || g.event.kind === 'eye')
  const ranking = [...g.players].sort((a, b) => b.pos - a.pos)
  if (g.winner && !moving) return <Victory {...props} />
  return (
    <div className={'journey ' + (feature ? 'feature' : '')}>
      <div className="tvMap brass">
        <div>
          <Board g={g} positions={positions} reduced={reduced} open={select} />
        </div>
      </div>
      <section className={'stage brass ' + (dice ? 'rolling' : '')} aria-live="polite">
        {feature && scene >= 0 && (
          <div
            className="fresco"
            key={g.turn}
            style={{
              backgroundImage: 'url(' + art('events') + ')',
              backgroundPosition: (scene % 2) * 100 + '% ' + Math.floor(scene / 2) * 50 + '%',
            }}
          />
        )}
        <Fit>
          {dice ? (
            <DiceStage g={g} moving={moving} />
          ) : (
            <div key={g.step} className="tvScroll paper">
              <PublicCard {...props} />
              <p className={'direction ' + (g.event?.kind === 'cross' ? 'warning' : '')}>
                {directions(g)}
              </p>
            </div>
          )}
        </Fit>
        {!moving && g.deadline > 0 && <Progress g={g} offset={offset} />}
      </section>
      <aside className="standings brass">
        <header>
          <h2>Standings</h2>
          <b>/{g.finish}</b>
        </header>
        {ranking.map((o) => (
          <button
            key={o.id}
            className={'standing ' + (o.id === p.id ? 'lead' : '')}
            onClick={() => select(o)}
          >
            <Hero
              hero={o.hero}
              size={62}
              mood={o.id === p.id && ['defend', 'trap'].includes(g.phase) ? 'shocked' : ''}
            />
            <div>
              <b>{o.name}</b>
              {!o.online ? (
                <small>Away</small>
              ) : g.waiting.includes(o.id) ? (
                <small className="green">
                  <Smartphone size={18} /> Your decision
                </small>
              ) : (
                <Items p={o} finish={g.finish} />
              )}
            </div>
            <strong>{o.pos}</strong>
          </button>
        ))}
        <div className="chronicle">
          {g.roll && <b>Die · {g.roll}</b>}
          <p>{g.log[0]}</p>
          {g.attacker && g.phase !== 'defend' && (
            <small>
              {g.sabotageBlocked
                ? 'Immunity stopped Sabotage.'
                : byId(g, g.attacker).name + ' used Sabotage!'}
            </small>
          )}
        </div>
      </aside>
      {selected && (
        <Modal title={selected.name} close={() => select(undefined)}>
          <Items p={byId(g, selected.id)} finish={g.finish} labels />
        </Modal>
      )}
    </div>
  )
}
export function PartyDisplay(props: Display) {
  const { g, demo, back, settings, guide } = props,
    lobby = g.phase === 'lobby'
  const [scale, set] = useState(scaleScreen)
  useEffect(() => {
    const resize = () => set(scaleScreen())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  return (
    <div className="theater">
      <main
        className={'tv ' + (lobby ? 'inCamp' : '')}
        data-phase={g.phase}
        data-step={g.step}
        style={
          { transform: 'scale(' + scale + ')', '--speed': timing.step + 'ms' } as CSSProperties
        }
      >
        <header className="tvBar">
          <div>
            <button className="round" onClick={back} aria-label="Expedition menu">
              <ChevronLeft />
            </button>
            {lobby ? (
              <div>
                <h1>
                  <MonitorPlay size={33} /> Party Mode
                </h1>
                <small>{demo ? 'Same-browser simulation' : 'Shared display'}</small>
              </div>
            ) : (
              <img src={art('logo')} alt="Questionable Company" />
            )}
          </div>
          {lobby ? (
            <img src={art('logo')} alt="Questionable Company" />
          ) : (
            <div className="activeTitle">
              <span>
                {zones[zone(active(g).pos, g.finish)]} · Turn {g.turn}
              </span>
              <h1>
                {active(g).name}
                {g.winner ? ' wins!' : '’s turn'}
              </h1>
            </div>
          )}
          <div>
            {!lobby && (
              <span className="tvCode">
                {demo ? 'Simulation' : 'Party'} · {g.code}
              </span>
            )}
            <button className="round" onClick={guide} aria-label="How to Play">
              <BookOpen />
            </button>
            <button className="round" onClick={settings} aria-label="Settings">
              <Settings />
            </button>
            <Fullscreen />
          </div>
        </header>
        {lobby ? <Camp {...props} /> : <Journey {...props} />}
      </main>
      <p className="rotate">Turn your screen sideways for the TV display.</p>
    </div>
  )
}
