import { useEffect, useState, type ReactNode } from 'react'
import {
  LockKeyhole,
  Shield,
  Eye,
  Bomb,
  RotateCcw,
  ChevronRight,
  Flame,
  ArrowRight,
  Check,
  Hourglass,
  Dices,
  Footprints,
  DoorOpen,
} from 'lucide-react'
import {
  active,
  byId,
  penalties,
  privatePhases,
  type Game,
  type Player,
  type Phase,
} from '../supabase/functions/_shared/model'
import { traps, categories } from '../supabase/functions/_shared/config'
import { Hero, Items, special, type Play, icons, colors } from './Common'
import { heroInfo } from '../supabase/functions/_shared/content'
import { art } from './media'
import { label } from './Board'

export function Die({ value }: { value: number }) {
  const pips = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
  return (
    <div className="die" role="img" aria-label={'Die ' + value}>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} className={pips[value - 1].includes(i) ? 'pip' : ''} />
      ))}
    </div>
  )
}
export function Clock({ deadline, offset }: { deadline: number; offset: number }) {
  const [now, tick] = useState(Date.now())
  useEffect(() => {
    if (deadline) {
      tick(Date.now())
      const id = setInterval(() => tick(Date.now()), 300)
      return () => clearInterval(id)
    }
  }, [deadline])
  return deadline ? (
    <span className="clock">
      <Hourglass size={15} />
      {Math.max(0, Math.ceil((deadline + offset - now) / 1000))}s
    </span>
  ) : null
}
function Waiting({ g }: { g: Game }) {
  return (
    <div className="waiting">
      <LockKeyhole size={18} /> Waiting for{' '}
      {(g.waiting.length ? g.waiting.map((id) => byId(g, id).name) : [active(g).name]).join(', ')}…
    </div>
  )
}
const vault = 'The final vault offers no protection. Immunity is unavailable here.'
export function Roll({ g, me, send, demo }: Play) {
  const p = active(g),
    mine = p.id === me,
    waiting = g.waiting.includes(me)
  const next = g.phase === 'roll',
    blocked = g.finish - p.pos <= 6,
    ready = g.players.filter((x) => x.online).length > 1
  const defender = g.phase === 'defend',
    attack = g.phase === 'sabotage',
    ask = byId(g, me)
  return (
    <div className="roll">
      <div className="roller">
        <Hero full hero={p.hero} size={115} mood={defender ? 'shock' : 'idle'} />
        <div>
          <div className="kicker">
            {next
              ? 'Turn ' + g.turn
              : attack
                ? 'Sabotage window'
                : defender
                  ? 'Under attack'
                  : mine
                    ? 'Your decision'
                    : 'Roll decision'}
          </div>
          <h2>
            {p.name}
            {next ? '’s turn' : ' rolled ' + g.roll}
          </h2>
          <small>
            {heroInfo(p.hero).name} · {g.finish - p.pos} to treasure
          </small>
          <Items p={p} finish={g.finish} />
        </div>
        {g.roll && <Die key={g.log.length + '-' + g.log[0]} value={g.roll} />}
      </div>
      {blocked && <p className="warning">{vault}</p>}
      {(p.cursed || g.capped) && <p className="warning">Ancient Curse · Rolls capped at 3</p>}
      {next ? (
        mine ? (
          <button className="btn primary" disabled={!ready} onClick={() => send('roll')}>
            <Dices />
            {ready ? 'Roll die' : 'Waiting for players'}
          </button>
        ) : (
          <Waiting g={g} />
        )
      ) : attack ? (
        <>
          {waiting ? (
            <>
              <p>
                <b>{ask.name}</b>, force {p.name} to roll again?
              </p>
              <div className="pair">
                <button className="btn danger" onClick={() => send('sabotage')}>
                  <Bomb size={19} />
                  Sabotage
                </button>
                <button className="btn" onClick={() => send('pass')}>
                  Pass
                </button>
              </div>
            </>
          ) : (
            <Waiting g={g} />
          )}
        </>
      ) : defender ? (
        <>
          <p className="attack">
            <Bomb /> {byId(g, g.attacker!).name} used Sabotage!
          </p>
          {waiting ? <Defense send={send} /> : <Waiting g={g} />}
        </>
      ) : mine ? (
        <div className="pair">
          <button className="btn primary" onClick={() => send('keep')}>
            Keep roll
          </button>
          <button className="btn" onClick={() => send('reroll')}>
            <RotateCcw size={18} />
            Re-roll
          </button>
        </div>
      ) : (
        <Waiting g={g} />
      )}
      {demo && attack && <small>First Sabotage wins. Other tokens stay in the pack.</small>}
    </div>
  )
}
export function Defense({ send, g, me }: Pick<Play, 'send'> & Partial<Pick<Play, 'g' | 'me'>>) {
  if (g && me && penalties(g, me).length > 1) {
    return (
      <div className="answers">
        {penalties(g, me).map((i) => {
          const x = g.effects[i]
          return (
            <button key={i} onClick={() => send('shield', i)}>
              <Shield /> Block{' '}
              {x.curse
                ? 'Ancient Curse'
                : x.swap
                  ? 'swap with ' + byId(g, x.swap).name
                  : 'retreat of ' + -x.delta}
            </button>
          )
        })}
        <button onClick={() => send('decline')}>Decline</button>
      </div>
    )
  }
  return (
    <div className="pair">
      <button className="btn" onClick={() => send('shield')}>
        <Shield size={17} />
        Immunity
      </button>
      <button className="btn danger" onClick={() => send('decline')}>
        Decline
      </button>
    </div>
  )
}
const instructions: Partial<Record<Phase, string>> = {
  predict: 'Spend one Eye of Truth to predict the answer, or pass.',
  answer: 'Lock your own answer in private.',
  forecast: 'Who will receive the most votes?',
  revote: 'Vote again. Keep your answer or change it.',
}
export function Question({ g, me, send }: Play) {
  const e = g.event!,
    p = active(g),
    mine = g.waiting.includes(me),
    hall = e.kind === 'hall'
  const prompt =
    instructions[g.phase] ??
    (hall ? 'Who genuinely fits?' : e.kind === 'cross' ? 'Choose your fate.' : 'Vote privately.')
  const choices = hall ? g.players.map((p) => p.name) : e.choices!
  return (
    <>
      {e.kind === 'eye' && g.phase === 'predict' && (
        <p className="whisper">
          Do not reveal your answer out loud. Your opponents are consulting the Eye of Truth.
        </p>
      )}
      {mine ? (
        <>
          <div className="whisper">
            <LockKeyhole size={16} /> <b>{byId(g, me).name}</b> · {prompt}
          </div>
          <div className={'answers ' + (hall ? 'people' : '')}>
            {choices.map((option, i) => (
              <button key={i} onClick={() => send('choose', i)}>
                {hall ? (
                  <Hero hero={g.players[i].hero} size={32} />
                ) : (
                  <b>{String.fromCharCode(65 + i)}</b>
                )}
                {option}
                {g.phase === 'predict' ? <Eye /> : <ChevronRight />}
              </button>
            ))}
          </div>
          <button className="text" onClick={() => send('pass')}>
            Pass
          </button>
        </>
      ) : (
        <>
          <div className="plainChoices">
            {choices.map((option, i) => (
              <span key={i}>{option}</span>
            ))}
          </div>
          {g.phase === 'predict' && me === p.id && <p>Answer locked until predictions close.</p>}
          <Waiting g={g} />
        </>
      )}
    </>
  )
}
export function Reveal({ g, me }: Pick<Play, 'g' | 'me'>) {
  const e = g.event!,
    hall = e.kind === 'hall',
    eye = e.kind === 'eye',
    mirror = e.kind === 'mirrors'
  const name = (v?: number | null) =>
    v == null ? 'Pass' : hall ? g.players[v].name : e.choices![v]
  const count = (i: number, second = false) =>
    Object.values((second ? e.second : e.votes) ?? {}).filter((x) => x === i).length
  const answered = g.players
    .map((p) => p.id)
    .filter((id) => Object.hasOwn(e.votes ?? {}, id) || Object.hasOwn(e.second ?? {}, id))
  return (
    <div className="reveal">
      {e.summary && (
        <p>
          <b>{e.summary}</b>
        </p>
      )}
      {eye && e.answer != null && (
        <h3>
          {active(g).name} chose {name(e.answer)}
        </h3>
      )}
      {hall && e.tally && (
        <div className="tally">
          {g.players.map((p, i) => (
            <span key={i}>
              {p.name} · {e.tally![i]}
            </span>
          ))}
        </div>
      )}
      {mirror && (
        <div className="tally">
          {e.choices!.map((opt, i) => (
            <span key={i}>
              {opt} · {count(i)} {e.second && ' → ' + count(i, true)}
            </span>
          ))}
        </div>
      )}
      {hall && (
        <>
          <small>Vote / Prediction</small>
          <p className="whisper">Correct predictions earn one space. All tied leaders count.</p>
        </>
      )}
      {answered.map((id) => {
        const p = byId(g, id),
          before = e.votes![id],
          after = e.second?.[id],
          changed = mirror && after != null && before != null && before !== after
        return (
          <div key={id} className={'answer ' + (changed ? 'changed' : '')}>
            <Hero
              hero={p.hero}
              size={33}
              mood={e.correct?.includes(id) ? 'happy' : e.correct && before != null ? 'sad' : ''}
            />
            <b>{p.name}</b>
            <span>
              {name(before)}
              {e.second && (
                <>
                  {' '}
                  <ArrowRight size={14} /> {name(after)} {changed && <em>Changed</em>}
                </>
              )}
            </span>
            {e.correct &&
              (hall ? after : before) != null &&
              (e.correct.includes(id) ? (
                <Check color="green" aria-label="Correct" />
              ) : (
                <span className="red">✕</span>
              ))}
          </div>
        )
      })}
      {g.phase === 'shield' && <small>Pending consequences</small>}
      {g.effects.map((x, i) => (
        <div
          className={'effect ' + (x.blocked ? 'blocked' : x.delta < 0 || x.curse ? 'bad' : 'good')}
          key={i}
        >
          <b>
            {byId(g, x.id).name}
            {me === x.id ? ' (you)' : ''}
          </b>{' '}
          ·{' '}
          {x.blocked ? (
            <>
              <Shield size={16} /> Blocked
            </>
          ) : x.curse ? (
            'Next roll capped at 3'
          ) : x.swap ? (
            'Swap with ' + byId(g, x.swap).name
          ) : x.delta === 0 ? (
            'No movement'
          ) : (
            (x.delta < 0 ? 'Retreat ' : 'Advance ') + Math.abs(x.delta)
          )}
        </div>
      ))}
      {eye && g.effects.some((x) => x.id === me) && (
        <p>
          {e.correct!.includes(me) ? 'Your insight was rewarded.' : 'The Eye has deceived you.'}
        </p>
      )}
    </div>
  )
}
export function Facing({ p, target }: { p: Player; target: Player }) {
  return (
    <div className="facing">
      <span>
        <Hero hero={p.hero} size={53} />
        {p.name}
      </span>
      <Flame />
      <span>
        <Hero hero={target.hero} size={53} />
        {target.name}
      </span>
    </div>
  )
}
export function Encounter(play: Play) {
  const { g, me, send } = play,
    p = active(g),
    e = g.event,
    mine = p.id === me
  const end = (
    <button className="btn" onClick={() => send('end')}>
      End turn <ChevronRight size={18} />
    </button>
  )
  const control = (button: ReactNode) => (mine ? button : <Waiting g={g} />)
  if (g.phase === 'fork') {
    const canRoute = g.bonusForks ? g.waiting.includes(me) : mine
    const fork = g.bonusForks?.[canRoute ? me : g.waiting[0]] ?? p.pos
    return (
      <>
        <h2>The Fork</h2>
        <p>
          {g.bonusForks ? 'Bonus movement. No new event. ' : ''}Both paths rejoin at {fork + 3}.
        </p>
        {canRoute && (
          <p>
            {byId(g, me).name}, choose a path.{g.bonusForks ? ' Left if time runs out.' : ''}
          </p>
        )}
        <Paths {...play} />
        {!canRoute && <Waiting g={g} />}
      </>
    )
  }
  if (!e)
    return (
      <>
        <h2>Overshot!</h2>
        <p>
          {p.name} rolled {g.roll}. You need exactly {g.finish - p.pos} to enter the vault.
        </p>
        {control(end)}
      </>
    )
  const trap = e.extraTrap ?? (e.trap === undefined ? undefined : traps[e.trap]),
    idx = categories.indexOf(e.title),
    Icon = icons[idx] ?? special[e.kind]
  const scene = ['hall', 'altar', 'mirrors', 'dispute', 'hidden', 'trap'].indexOf(e.kind)
  const results = g.phase === 'result' || g.phase === 'shield' || g.phase === 'debate'
  return (
    <div className={'event ' + e.kind}>
      {scene >= 0 &&
        !results &&
        g.phase !== 'forecast' &&
        g.phase !== 'revote' &&
        g.phase !== 'target' && (
          <div className="mural">
            <div
              style={{
                backgroundImage: 'url(' + art('events') + ')',
                backgroundPosition: (scene % 2) * 100 + '% ' + Math.floor(scene / 2) * 50 + '%',
              }}
            />
          </div>
        )}
      <div className="chamber">
        <Icon style={{ color: colors[idx] }} />
        <h2>{e.title}</h2>
      </div>
      {e.target && <Facing p={p} target={byId(g, e.target)} />}
      {e.kind === 'cross' && !results && (
        <p className="warning">No talking. No signaling. No coordinating. Choose your fate.</p>
      )}
      {e.kind === 'hidden' && !e.layers?.length && (
        <div className="hatch">
          <Hero full size={64} hero={p.hero} />
        </div>
      )}
      {e.brutal && <strong className="red">Brutal Hot Seat</strong>}
      {e.question && !e.layers?.length && <p className="prompt">{e.question}</p>}
      {trap && (
        <>
          <h3>{trap[0]}</h3>
          <p>{trap[1]}</p>
          {g.phase === 'trap' && [0, 2, 7, 8].includes(e.trap!) && (
            <div className="rocks">
              <i />
              <i />
              <i />
            </div>
          )}
          {e.bonus && <Die value={e.bonus} />}
        </>
      )}
      {results && <Reveal g={g} me={me} />}
      {privatePhases.includes(g.phase) && <Question {...play} />}
      {g.phase === 'target' &&
        control(
          <div className="answers">
            {g.players
              .filter((o) => o.online && o.id !== p.id)
              .map((o) => (
                <button key={o.id} onClick={() => send('choose', o.id)}>
                  <Hero hero={o.hero} size={32} />
                  {o.name} · {o.pos}
                </button>
              ))}
          </div>,
        )}
      {g.phase === 'trap' &&
        control(
          <button className="btn danger" onClick={() => send('trigger')}>
            <Footprints />
            Resolve trap
          </button>,
        )}
      {g.phase === 'chain' && (
        <>
          {e.layers?.length ? (
            <>
              <details className="earlier">
                <summary>Earlier layers</summary>
                <p>{e.question}</p>
                {e.layers.slice(0, -1).map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </details>
              <p className="layer">{e.layers.at(-1)}</p>
            </>
          ) : null}
          {control(
            e.more ? (
              <button className="btn" onClick={() => send('next')}>
                <DoorOpen />
                Next layer
              </button>
            ) : (
              end
            ),
          )}
          {mine && (
            <button className="text" onClick={() => send('pass')}>
              Pass
            </button>
          )}
        </>
      )}
      {g.phase === 'talk' && (
        <>
          {e.choices?.length ? (
            <div className="plainChoices">
              {e.choices.map((x) => (
                <span key={x}>{x}</span>
              ))}
            </div>
          ) : null}
          <p className="whisper">{p.name}, answer out loud. Everyone can discuss.</p>
          {control(end)}
          {(mine || e.kind === 'altar') && (
            <button className="text" onClick={() => send('pass')}>
              Pass
            </button>
          )}
        </>
      )}
      {g.phase === 'shield' &&
        (g.waiting.includes(me) ? (
          <>
            <p>
              {byId(g, me).name}, block this {e.kind === 'trap' ? trap?.[0] : e.title} penalty?
            </p>
            <Defense send={send} g={g} me={me} />
          </>
        ) : (
          <Waiting g={g} />
        ))}
      {g.phase === 'debate' && (
        <>
          <p>Discuss the first vote. There’s no need to change your mind.</p>
          {control(
            <button className="btn" onClick={() => send('next')}>
              Vote again
            </button>,
          )}
        </>
      )}
      {g.phase === 'result' && (
        <>
          {e.question && <p className="whisper">Take as long as you like to discuss.</p>}
          {control(end)}
        </>
      )}
    </div>
  )
}

export function Paths({ g, me, send }: Play) {
  const canRoute = g.bonusForks ? g.waiting.includes(me) : me === g.active
  const fork = g.bonusForks?.[canRoute ? me : g.waiting[0]] ?? active(g).pos
  return (
    <div className="forks">
      {['Left', 'Right'].map((name, i) => (
        <button key={i} disabled={!canRoute} onClick={() => send('route', i)}>
          <b>{name} path</b>
          {g.tiles
            .filter((t) => t.fork === fork && t.side === i)
            .map((t) => (
              <small key={t.id}>
                {t.index}. {label(t)}
              </small>
            ))}
        </button>
      ))}
    </div>
  )
}
