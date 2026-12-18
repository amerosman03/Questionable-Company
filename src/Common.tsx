import { useRef, useEffect, useState, type ReactNode, type CSSProperties } from 'react'
import {
  X,
  Compass,
  Eye,
  Shield,
  RotateCcw,
  Bomb,
  Check,
  BookOpen,
  Coins,
  Scale,
  Heart,
  Orbit,
  ScrollText,
  ScanFace,
  Dices,
  Hourglass,
  Split,
  Flame,
  Landmark,
  MessagesSquare,
  TriangleAlert,
  Tent,
  Castle,
  Footprints,
} from 'lucide-react'
import { categories } from '../supabase/functions/_shared/config'
import type { Action, Player, Game } from '../supabase/functions/_shared/model'
import { heroCatalog, heroInfo } from '../supabase/functions/_shared/content'
import { art } from './media'
export type Send = (type: Action['type'], value?: unknown, as?: string) => void
export type Play = { g: Game; me: string; demo: boolean; send: Send }
export const icons = [Coins, Scale, Heart, Orbit, ScrollText, ScanFace, Dices, Hourglass]
export const colors = [
  '#28754a',
  '#834894',
  '#ae3c4f',
  '#326dba',
  '#00766e',
  '#51478c',
  '#a77212',
  '#546877',
]
export const special = {
  hall: Landmark,
  trap: TriangleAlert,
  fork: Split,
  altar: Flame,
  dispute: MessagesSquare,
  start: Tent,
  finish: Castle,
  hidden: Footprints,
  eye: Eye,
  mirrors: ScanFace,
  cross: Split,
  ordinary: Compass,
}
export function Hero({
  hero,
  full = false,
  size = 48,
  mood = '',
}: {
  hero: number
  full?: boolean
  size?: number
  mood?: string
}) {
  const info = heroInfo(hero)
  const portrait = mood === 'shocked' || mood === 'sad'
  const src = art(portrait ? 'emotion' : mood === 'victor' || mood === 'happy' ? 'victory' : 'cast')
  if (info.art)
    return (
      <img
        className="hero"
        src={art(info.art)}
        width={size}
        height={size}
        alt={info.name}
        style={{ '--size': size + 'px', objectFit: full ? 'contain' : 'cover' } as CSSProperties}
      />
    )
  return (
    <span
      role="img"
      aria-label={info.name}
      className={'hero ' + (full ? 'full ' : '') + mood}
      style={
        {
          '--size': size + 'px',
          '--col': ((hero % 4) * 100) / 3 + '%',
          '--row': hero < 4 ? '0%' : '100%',
          '--off': [0, -1, 0, 0, 0, 1, 0, 0][hero] + '%',
          backgroundImage: full || portrait ? 'url(' + src + ')' : undefined,
          ...(portrait
            ? {
                backgroundSize: '400% 400%',
                backgroundPosition:
                  ((hero % 4) * 100) / 3 +
                  '% ' +
                  ((Math.floor(hero / 4) + (mood === 'sad' ? 2 : 0)) * 100) / 3 +
                  '%',
              }
            : {}),
        } as CSSProperties
      }
    >
      {!full && !portrait && (
        <i
          style={{
            backgroundImage: 'url(' + src + ')',
            top: mood === 'happy' ? '-13%' : undefined,
          }}
        />
      )}
    </span>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!,
      viewport = window.visualViewport
    d.showModal()
    // Mobile Safari can shrink only the visual viewport when its keyboard opens.
    function resize() {
      if (!viewport) return
      if (viewport.scale === 1 && viewport.height < innerHeight - 80) {
        d.style.top = viewport.offsetTop + 12 + 'px'
        d.style.bottom = 'auto'
        d.style.maxHeight = Math.max(100, viewport.height - 24) + 'px'
        if (
          document.activeElement instanceof HTMLInputElement &&
          d.contains(document.activeElement)
        ) {
          document.activeElement.scrollIntoView({ block: 'nearest' })
        }
      } else {
        d.style.top = ''
        d.style.bottom = ''
        d.style.maxHeight = ''
      }
    }
    resize()
    viewport?.addEventListener('resize', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      d.close()
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="paper">
        <button className="close" aria-label="Close" onClick={close}>
          <X />
        </button>
        <h2>{title}</h2>
        <div className="rule">◆</div>
        {children}
      </div>
    </dialog>
  )
}
export const abilities = [
  ['eye', 'Eye of Truth', Eye, 'Predict a rival’s answer on an eye space. Gain 2 or lose 1.'],
  ['shield', 'Immunity', Shield, 'Block one penalty or Sabotage outside the final six spaces.'],
  ['reroll', 'Re-roll', RotateCcw, 'Roll again before Sabotage. You must take the new roll.'],
  [
    'sabotage',
    'Sabotage',
    Bomb,
    'Force a rival to roll again, even on a winning roll. Only the first attack counts.',
  ],
] as const
export function Relic({ item }: { item: (typeof abilities)[number][0] }) {
  const i = abilities.findIndex(([key]) => key === item)
  return (
    <span
      className="relic"
      aria-hidden
      style={{
        backgroundImage: 'url(' + art('tokens') + ')',
        backgroundPosition: (i % 2) * 100 + '% ' + Math.floor(i / 2) * 100 + '%',
      }}
    />
  )
}
export function Items({
  p,
  finish,
  labels = false,
}: {
  p: Player
  finish: number
  labels?: boolean
}) {
  return (
    <div className={labels ? 'itemList' : 'items'}>
      {abilities.map(([key, label, , info]) => (
        <span
          title={label}
          key={key}
          className={!p.items[key] || (key === 'shield' && finish - p.pos <= 6) ? 'spent' : ''}
        >
          <Relic item={key} />
          {p.items[key]}
          {labels && (
            <span>
              <b>{label}</b> · {info}
            </span>
          )}
        </span>
      ))}
    </div>
  )
}
export function Guide() {
  return (
    <div className="guide">
      <p className="intro">Be the first to enter the treasure chamber with an exact roll.</p>
      <p>
        Gather 2–6 friends, ideally 3–6, in person or on a voice call. Each player joins on their
        own device. In Demo Mode, one person acts for everyone on one device.
      </p>
      <h3>Party Mode</h3>
      <p>
        Choose Host Party on the TV. With online play connected, each explorer scans the code on
        their phone. In the simulation, open one controller tab per explorer in the same browser.
        The display takes no seat. Keep answers private until the TV reveals them.
      </p>
      <h3>On your turn</h3>
      <p>
        Roll, keep or re-roll, then watch for Sabotage. Overshoot and you stay put. Choose a route
        at each fork. Bonus moves never trigger another space or win the race.
      </p>
      <h3>In your pack</h3>
      {abilities.map(([key, label, , info]) => (
        <p key={key}>
          <Relic item={key} />{' '}
          <b>
            {label} × {key === 'eye' ? 3 : 1}
          </b>{' '}
          · {info}
        </p>
      ))}
      <h3>Read the ruins</h3>
      <p>
        Speak your answer on ordinary spaces. An eye means wait in silence for private predictions
        first. The deeper you travel, the harder the questions.
      </p>
      <div className="legend">
        {categories.map((c, i) => {
          const Icon = icons[i]
          return (
            <span key={c}>
              <Icon color={colors[i]} size={19} />
              {c}
            </span>
          )
        })}
      </div>
      <p>
        <Split /> <b>Crossing Fates</b> replaces a landing on a rival. Match in secret to gain 1
        each. Different answers cost 1 each. No signaling or coordination.
      </p>
      <p>
        <Landmark /> <b>Hall of Judgment</b> · Vote for someone, then predict the group’s pick.
        Predict any leader for +1.
      </p>
      <p>
        <Flame /> <b>Confession Altar</b> · Answer about one rival. Anyone may pass.
      </p>
      <p>
        <TriangleAlert /> <b>Trap Room</b> · A stroke of luck, a curse or a setback. Watch for
        Immunity.
      </p>
      <p>
        <MessagesSquare /> <b>Chamber of Dispute</b> · Vote and talk it out. Your choice has no
        movement cost.
      </p>
      <p>
        <Footprints /> <b>Hidden Catacombs</b> · Unlock one new layer of a question at a time, or
        pass.
      </p>
      <p>
        <ScanFace /> <b>Chamber of Mirrors</b> · Vote in secret, discuss, then vote again. Keep or
        change your answer freely.
      </p>
      <p>
        <Split /> <b>The Fork</b> · Inspect the next two spaces and choose either route. They rejoin
        at the same distance from the vault.
      </p>
      <h3>Explorer’s code</h3>
      <p>
        Be honest, even if the group disagrees. Respect private votes. Never reveal an answer early.
        Debate the idea, never attack the person. Anyone can pass. Opinions have no right answer.
      </p>
      <p>
        <BookOpen size={18} /> Win the race to spin the Wheel of Fortune for a voluntary group
        challenge.
      </p>
    </div>
  )
}
export function Profile({
  players = [],
  packs = [],
  edit,
  save,
  code,
  label = 'Save explorer',
}: {
  players?: Pick<Player, 'id' | 'name' | 'hero'>[]
  packs?: string[]
  edit?: Player
  save: (p: { name: string; hero: number }, code?: string) => void
  code?: string
  label?: string
}) {
  const heroes = heroCatalog().filter((h) => !h.pack || packs.includes(h.pack))
  const used = (i: number) => players.some((p) => p.id !== edit?.id && p.hero === i)
  const [choice, set] = useState(edit?.hero)
  const hero = choice !== undefined && !used(choice) ? choice : heroes.find((h) => !used(h.id))!.id
  const [name, rename] = useState(edit?.name ?? '')
  const [room, roomCode] = useState(code)
  const [duplicate, flagDuplicate] = useState(false)
  return (
    <form
      className="profile"
      onSubmit={(e) => {
        e.preventDefault()
        if (
          players.some(
            (p) => p.id !== edit?.id && p.name.toLowerCase() === name.trim().toLowerCase(),
          )
        ) {
          flagDuplicate(true)
          e.currentTarget.querySelector<HTMLInputElement>('input[autocomplete="nickname"]')?.focus()
          return
        }
        save({ name: name.trim(), hero }, room)
      }}
    >
      {code !== undefined && (
        <label>
          Room code
          <input
            required
            value={room}
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="6 digits"
            inputMode="numeric"
            onChange={(e) => roomCode(e.target.value.replace(/\D/g, ''))}
          />
        </label>
      )}
      <label>
        Explorer name
        <input
          required
          value={name}
          aria-invalid={duplicate}
          placeholder="Enter your name"
          autoComplete="nickname"
          maxLength={20}
          onChange={(e) => {
            rename(e.target.value)
            flagDuplicate(false)
          }}
        />
      </label>
      {duplicate && (
        <p className="red" role="alert">
          Name already taken
        </p>
      )}
      <div className="selected">
        <Hero full hero={hero} size={96} />
        <div>
          <h3>{heroInfo(hero).name}</h3>
          {heroInfo(hero).origin}
          <br />
          <em>{heroInfo(hero).personality}</em>
        </div>
      </div>
      <div className="heroes">
        {heroes.map(({ name: n, id: i }) => (
          <button
            type="button"
            aria-pressed={i === hero}
            disabled={used(i)}
            key={n}
            onClick={() => set(i)}
          >
            <Hero hero={i} size={52} />
            {n}
            {i === hero && <Check size={16} />}
          </button>
        ))}
      </div>
      <button className="btn primary" disabled={!name.trim()}>
        {label}
      </button>
    </form>
  )
}
