import { useState } from 'react'
import {
  Crown,
  Check,
  Copy,
  Pencil,
  UserPlus,
  Trash2,
  CircleHelp,
  ChevronLeft,
  Compass,
  Settings,
} from 'lucide-react'
import { lengths, type Length } from '../supabase/functions/_shared/config'
import { byId, type Player } from '../supabase/functions/_shared/model'
import { base, expansions, heroInfo, type Pack } from '../supabase/functions/_shared/content'
import { Hero, Modal, Profile, type Play } from './Common'
export function Lobby({
  g,
  me,
  demo,
  send,
  back,
  add,
  pack,
  settings,
}: Play & {
  back: () => void
  settings: () => void
  pack?: Pack
  add: (p: { name: string; hero: number }) => void
}) {
  const host = g.host === me
  const [edit, setEdit] = useState<Player | 'add'>()
  const [copy, setCopy] = useState('Copy invite link')
  const [help, setHelp] = useState(false)
  const s = g.settings,
    all = g.players.every((p) => p.ready && p.online) && g.players.length >= 2
  return (
    <main className="lobby panel">
      <header className="row">
        <button className="round" aria-label="Back to menu" onClick={back}>
          <ChevronLeft />
        </button>
        <span className="kicker">{demo ? 'Demo Mode · One device' : 'Online expedition'}</span>
        <button className="round" aria-label="Settings" onClick={settings}>
          <Settings />
        </button>
      </header>
      <h1>Expedition Camp</h1>
      {demo ? (
        <p className="sub">Play every explorer yourself. Tap a name to customize.</p>
      ) : (
        <div className="room">
          <b>{g.code}</b>{' '}
          <button
            onClick={async () => {
              const link = new URL(location.pathname, location.origin)
              link.searchParams.set('join', g.code)
              try {
                await navigator.clipboard.writeText(link.href)
                setCopy('Copied!')
              } catch {
                setCopy('Share code ' + g.code)
              }
            }}
          >
            <Copy size={16} /> {copy}
          </button>
        </div>
      )}
      <div className="setup">
        <section>
          <h3>
            Explorers <small>{g.players.length} / 6</small>
          </h3>
          {g.players.map((p) => (
            <div key={p.id} className="member">
              <button disabled={!demo && p.id !== me} onClick={() => setEdit(p)}>
                <Hero hero={p.hero} size={45} />
                <span>
                  <b>
                    {p.name}
                    {g.host === p.id && <Crown size={16} aria-label="Host" />}
                    {!demo && p.id === me ? ' (you)' : ''}
                  </b>
                  <small>{heroInfo(p.hero).name}</small>
                </span>
                {(demo || me === p.id) && <Pencil size={15} />}
              </button>
              {p.online ? (
                p.ready ? (
                  <Check aria-label="Ready" className="green" />
                ) : (
                  <small>Waiting</small>
                )
              ) : (
                <small>Offline</small>
              )}
              {(demo || (host && !p.online)) && p.id !== g.host && (
                <button
                  className="delete"
                  aria-label={'Remove ' + p.name}
                  onClick={() => send('remove', p.id)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
          {demo && g.players.length < 6 && (
            <button className="add" onClick={() => setEdit('add')}>
              <UserPlus size={18} /> Add explorer
            </button>
          )}
          <p className="hint">2–6 players · Best with 3–6</p>
        </section>
        <section>
          <h3>Expedition length</h3>
          <div className="lengths">
            {(Object.keys(lengths) as Length[]).map((length) => (
              <button
                key={length}
                disabled={!host}
                aria-pressed={s.length === length}
                onClick={() => send('settings', { ...s, length })}
              >
                {length}
                <small>{lengths[length].finish} spaces</small>
              </button>
            ))}
          </div>
          <div className="row brutal">
            <div>
              <b>Brutal Hot Seat</b>{' '}
              <button aria-label="About Brutal Hot Seat" onClick={() => setHelp(!help)}>
                <CircleHelp />
              </button>
              <small>Friendships not included in warranty.</small>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-label="Brutal Hot Seat"
              checked={s.brutal}
              disabled={!host}
              onChange={() => send('settings', { ...s, brutal: !s.brutal })}
            />
          </div>
          {help && (
            <p className="hint">
              Enables ruthless questions about appearance, personality, insecurities, and
              relationships. Proceed at your own social risk.
            </p>
          )}
          <h3>Question packs</h3>
          <div className="row">
            <b>{base.name}</b>
            <small>{base.questions.length} cards</small>
          </div>
          {[...expansions, ...(demo && pack ? [pack] : [])].map((p) => (
            <label className="row pack" key={p.id}>
              <span>
                {p.name}
                <small>{p.description}</small>
              </span>
              <input
                type="checkbox"
                checked={s.packs.includes(p.id)}
                disabled={!host}
                onChange={(e) =>
                  send('settings', {
                    ...s,
                    packs: e.target.checked
                      ? [...s.packs, p.id]
                      : s.packs.filter((i) => i !== p.id),
                  })
                }
              />
            </label>
          ))}
          {expansions
            .filter((p) => s.packs.includes(p.id))
            .flatMap((p) =>
              Object.keys(p.settings ?? {}).map((name) => {
                const key = p.id + '.' + name
                return (
                  <label key={key} className="row">
                    {name}
                    <input
                      type="checkbox"
                      disabled={!host}
                      checked={s.extras?.[key] ?? false}
                      onChange={(e) =>
                        send('settings', { ...s, extras: { ...s.extras, [key]: e.target.checked } })
                      }
                    />
                  </label>
                )
              }),
            )}
        </section>
      </div>
      <p className="retention">
        {demo
          ? 'This device saves the demo, including current votes, until you erase or replace it.'
          : 'Votes are saved during the encounter. Rooms expire after 24 hours of inactivity or 2 hours after play ends.'}
      </p>
      <footer>
        {!demo && (
          <button className="btn" onClick={() => send('ready', !byId(g, me).ready)}>
            {byId(g, me).ready ? 'Ready ✓ · Undo' : 'I’m ready'}
          </button>
        )}
        {host ? (
          <button className="btn primary" disabled={!all} onClick={() => send('start')}>
            <Compass />
            Start Expedition
          </button>
        ) : (
          <p>Waiting for the host to begin.</p>
        )}
      </footer>
      {edit && (
        <Modal
          title={edit === 'add' ? 'Add explorer' : 'Your explorer'}
          close={() => setEdit(undefined)}
        >
          <Profile
            packs={s.packs}
            players={g.players}
            edit={edit === 'add' ? undefined : edit}
            save={(p) => {
              if (edit === 'add') add(p)
              else send('profile', p, edit.id)
              setEdit(undefined)
            }}
          />
        </Modal>
      )}
    </main>
  )
}
