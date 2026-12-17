import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Compass,
  Settings,
  Volume2,
  VolumeX,
  UsersRound,
  Dices,
  ChevronRight,
  Undo2,
  CloudOff,
} from 'lucide-react'
import '@fontsource/cinzel/latin-800.css'
import '@fontsource/lora/latin-600.css'
import '@fontsource/lora/latin-500-italic.css'
import '@fontsource/nunito-sans/latin-700.css'
import '@fontsource/nunito-sans/latin-900.css'
import './main.css'
import { art, configure, cue, defaults, music, tone, unlock, type Options } from './media'
import {
  uniqueId,
  configured,
  online,
  practice,
  demoKey,
  onlineKey,
  type Snapshot,
  type Session,
} from './services'
import { importDeck } from './importDeck'
import { Guide, Modal, Profile, type Send } from './Common'
import { Lobby } from './Lobby'
import { Adventure } from './Adventure'
import type { Pack } from '../supabase/functions/_shared/content'
import { privatePhases } from '../supabase/functions/_shared/model'

const param = new URLSearchParams(location.search).get('join')
const invite = param && /^\d{6}$/.test(param) ? param : null
type Popup = 'guide' | 'settings' | 'create' | 'join' | 'exit' | 'resume'
function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function Dust() {
  return (
    <div className="dust" aria-hidden>
      {Array.from({ length: 36 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 100) + '%',
            bottom: ((i * 23) % 78) + '%',
            animationDuration: 5 + (i % 7) + 's',
            animationDelay: -i * 0.7 + 's',
          }}
        />
      ))}
    </div>
  )
}
function App() {
  const [popup, show] = useState<Popup | undefined>(invite ? 'join' : undefined)
  const [options, setOptions] = useState<Options>(() => {
    try {
      return { ...defaults, ...JSON.parse(read('qc:settings') || '{}') }
    } catch {
      return defaults
    }
  })
  const [pack, setPack] = useState<Pack>()
  const [error, alert] = useState(''),
    [network, warn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [session, setSession] = useState<Session>()
  const [snap, setSnap] = useState<Snapshot>()
  const offset = useRef(0)
  const game = snap?.game
  const resumeOnline = configured && read(onlineKey),
    resumeDemo = !session && read(demoKey)
  function change(next: Partial<Options>) {
    setOptions({ ...options, ...next })
  }
  function receive(s: Snapshot) {
    offset.current = Date.now() - s.now
    setSnap((current) => (!current || s.revision >= current.revision ? s : current))
    warn(false)
  }
  useEffect(() => {
    configure(options)
    document.documentElement.classList.toggle('reduce', options.reduced)
    try {
      localStorage.setItem('qc:settings', JSON.stringify(options))
    } catch {
      /* private browsing */
    }
  }, [options])
  useEffect(() => (options.music ? music(game) : undefined), [options.music, game?.turn])
  useEffect(() => {
    if (game) cue(game)
  }, [game?.step])
  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => alert(''), 5500)
    return () => clearTimeout(t)
  }, [error])
  const refresh = useRef<() => void>(() => {})
  useEffect(() => {
    if (!session) return
    let closed = false,
      running = false,
      queued = false
    async function sync() {
      if (running) {
        queued = true
        return
      }
      running = true
      try {
        const s = await session!.sync()
        if (!closed) receive(s)
      } catch (e) {
        if (!closed) {
          if ((e as Error).message === 'Room unavailable') {
            localStorage.removeItem(onlineKey)
            menu()
            alert('Room expired or unavailable.')
          } else warn(true)
        }
      } finally {
        running = false
        if (queued && !closed) {
          queued = false
          void sync()
        }
      }
    }
    refresh.current = sync
    const off = session.listen(sync),
      interval = session.demo ? undefined : setInterval(sync, 6000)
    window.addEventListener('online', sync)
    window.addEventListener('focus', sync)
    return () => {
      closed = true
      off()
      clearInterval(interval)
      window.removeEventListener('online', sync)
      window.removeEventListener('focus', sync)
    }
  }, [session])
  useEffect(() => {
    if (!game?.deadline) return
    const timer = setTimeout(
      () => refresh.current(),
      Math.max(150, game.deadline + offset.current - Date.now() + 120),
    )
    return () => clearTimeout(timer)
  }, [game?.deadline, snap?.revision])
  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    alert('')
    try {
      await work()
    } catch (e) {
      alert((e as Error).message)
      if (session) refresh.current()
    } finally {
      setBusy(false)
    }
  }
  const send: Send = (type, value, as) =>
    void run(async () => {
      if (privatePhases.includes(game!.phase)) tone(740, 0.12)
      receive(await session!.send({ type, value, step: game!.step, id: uniqueId() }, as))
    })
  function openDemo(resume = false) {
    void run(async () => {
      const s = practice(resume, pack)
      const current = await s.sync()
      receive(current)
      setSession(s)
      show(undefined)
    })
  }
  function openOnline(name?: string, hero?: number, code?: string) {
    void run(async () => {
      const result = await online({
        op: name ? (code ? 'join' : 'create') : 'sync',
        code,
        name,
        hero,
      })
      receive(result.snapshot)
      setSession(result.session)
      show(undefined)
      history.replaceState(null, '', location.pathname)
    })
  }
  function menu() {
    setSession(undefined)
    setSnap(undefined)
    show(undefined)
    warn(false)
    alert('')
    if (location.search && location.protocol !== 'file:')
      history.replaceState(null, '', location.pathname)
  }
  const play =
    session && snap
      ? {
          g: snap.game,
          me: snap.me,
          demo: session.demo,
          send,
          back: () => show('exit'),
          settings: () => show('settings'),
        }
      : null
  return (
    <div className={'app ' + (busy ? 'busy' : '')} onPointerDownCapture={unlock}>
      <div className="scenery" />
      <Dust />
      {play && session ? (
        game?.phase === 'lobby' ? (
          <Lobby
            {...play}
            pack={pack}
            add={(p) => void run(async () => receive(await session.add(p)))}
          />
        ) : (
          <Adventure
            {...play}
            guide={() => show('guide')}
            reduced={options.reduced}
            offset={offset.current}
          />
        )
      ) : (
        <main className="title">
          <button
            className="round sound"
            aria-label={options.mute ? 'Unmute' : 'Mute'}
            onClick={() => {
              change({ mute: !options.mute })
              if (options.mute) setTimeout(() => tone(392), 50)
            }}
          >
            {options.mute ? <VolumeX /> : <Volume2 />}
          </button>
          <div className="brand">
            <h1>
              <img fetchPriority="high" src={art('logo')} alt="Questionable Company" />
            </h1>
            <p className="tagline">
              <i />
              The deeper you go, the more you reveal.
              <i />
            </p>
          </div>
          <nav className="actions" aria-label="Expeditions">
            <button className="btn primary" onClick={() => show('create')}>
              <Compass />
              Create Expedition
              <ChevronRight />
            </button>
            <button className="btn" onClick={() => show('join')}>
              <UsersRound />
              Join Expedition
              <ChevronRight />
            </button>
            <button className="btn demo" onClick={() => (resumeDemo ? show('resume') : openDemo())}>
              <Dices />
              Demo Mode
              <ChevronRight />
            </button>
          </nav>
          {resumeOnline && (
            <button
              className="resume"
              onClick={() => openOnline(undefined, undefined, resumeOnline)}
            >
              <Undo2 size={17} /> Rejoin {resumeOnline}
            </button>
          )}
          <nav className="links">
            <button onClick={() => show('guide')}>
              <BookOpen />
              How to Play
            </button>
            <span>◆</span>
            <button onClick={() => show('settings')}>
              <Settings />
              Settings
            </button>
          </nav>
        </main>
      )}
      {popup === 'guide' && (
        <Modal title="How to Play" close={() => show(undefined)}>
          <Guide />
        </Modal>
      )}
      {popup === 'settings' && (
        <Modal title="Settings" close={() => show(undefined)}>
          <div className="options">
            <label>
              Mute audio
              <input
                type="checkbox"
                role="switch"
                checked={options.mute}
                onChange={(e) => change({ mute: e.target.checked })}
              />
            </label>
            <label>
              Volume
              <input
                type="range"
                min={0}
                max={100}
                value={options.volume}
                onChange={(e) => change({ volume: +e.target.value, mute: false })}
                onPointerUp={() => tone(440)}
              />
            </label>
            <label>
              Expedition music
              <input
                type="checkbox"
                role="switch"
                checked={options.music}
                onChange={(e) => change({ music: e.target.checked })}
              />
            </label>
            <label>
              Reduce motion
              <input
                type="checkbox"
                role="switch"
                checked={options.reduced}
                onChange={(e) => change({ reduced: e.target.checked })}
              />
            </label>
            {!game && (
              <details>
                <summary>Private deck · Demo only</summary>
                <p>
                  Import the original private JSON on this device. Mature themes. Never uploaded.
                  Import again after refreshing to resume a private game.
                </p>
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    try {
                      const file = e.target.files?.[0]
                      if (file) setPack(importDeck(JSON.parse(await file.text())))
                    } catch {
                      alert('Select the private question JSON.')
                    }
                  }}
                />
                {pack && <p>{pack.questions.length} questions ready. Enable in the demo lobby.</p>}
              </details>
            )}
          </div>
          <button className="btn" onClick={() => show(undefined)}>
            Done
          </button>
        </Modal>
      )}
      {(popup === 'join' || popup === 'create') && (
        <Modal
          title={popup === 'join' ? 'Join Expedition' : 'Create Expedition'}
          close={() => show(undefined)}
        >
          {configured ? (
            <Profile
              code={popup === 'join' ? (invite ?? '') : undefined}
              label={popup === 'join' ? 'Join room' : 'Create room'}
              save={(p, c) => openOnline(p.name, p.hero, c)}
            />
          ) : (
            <div className="notice">
              <CloudOff size={44} />
              <h3>Online play isn’t connected</h3>
              <p>
                This edition needs a Supabase project to create and join rooms. Follow the setup
                guide in the repository to connect it.
              </p>
              <p>Play the whole game on one device in Demo Mode. You control every explorer.</p>
              <button className="btn" onClick={() => (resumeDemo ? show('resume') : openDemo())}>
                <Dices />
                Demo Mode
              </button>
            </div>
          )}
        </Modal>
      )}
      {popup === 'resume' && (
        <Modal title="Demo Mode" close={() => show(undefined)}>
          <p>A local expedition is saved on this device.</p>
          <button className="btn" onClick={() => openDemo(true)}>
            Resume expedition
          </button>
          <button className="text" onClick={() => openDemo()}>
            Replace with a new demo
          </button>
        </Modal>
      )}
      {popup === 'exit' && session && (
        <Modal title="Expedition menu" close={() => show(undefined)}>
          <p>
            {session.demo
              ? 'Keep your demo on this device to resume later, or erase its local save.'
              : 'Online play continues when you leave this screen. Timed decisions will expire.'}
          </p>
          <button className="btn" onClick={() => show(undefined)}>
            Continue
          </button>
          <button className="text" onClick={menu}>
            Main menu · Keep session
          </button>
          <button
            className="text red"
            onClick={() =>
              void run(async () => {
                await session.leave()
                menu()
              })
            }
          >
            {session.demo ? 'End and erase demo' : 'Leave room'}
          </button>
        </Modal>
      )}
      {network && <div className="offline">Reconnecting…</div>}
      {error &&
        createPortal(
          <div className="toast" role="alert" onClick={() => alert('')}>
            {error}
          </div>,
          document.querySelector('dialog[open]') ?? document.body,
        )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
