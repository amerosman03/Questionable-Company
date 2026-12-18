# Development and extensions

## Where things live

| Area | Files |
| --- | --- |
| React app, profiles, lobby and preferences | `src/main.tsx`, `Common.tsx`, `Lobby.tsx` |
| Scrollable map, cards, camera, results and wheel | `src/Board.tsx`, `Cards.tsx`, `Adventure.tsx` |
| Shared display, controller and responsive styles | `src/PartyDisplay.tsx`, `Controller.tsx`, `party.css` |
| Same-browser party simulator | `src/partySimulation.ts`, `partyWorker.ts` |
| Single-device demo and authenticated client | `src/services.ts` |
| Controls, artwork and sound | `src/main.css`, `src/adventure.css`, `src/media.ts`, `public/art/` |
| Balance and rules | `supabase/functions/_shared/config.ts`, `board.ts`, `engine.ts`, `model.ts` |
| Pack registry, deck filters and version lookup | `supabase/functions/_shared/content.ts`, `content/`, `releases.ts` |
| Online request handling | `supabase/functions/game/index.ts`, `supabase/functions/_shared/server.ts` |
| Data access and cleanup | `supabase/migrations/` |
| Automated checks | `tests/engine.test.ts`, `content.test.ts`, `server.test.ts`, `demo.spec.ts`, `portable.spec.ts`, `party.spec.ts`, `chambers.spec.ts`, `online.spec.ts` |
| Portable demo and Pages checks | `scripts/demo.mjs`, `scripts/check-public.mjs`, `.github/workflows/pages.yml` |

All modes send commands through the same phase machine. The demo runs it locally. In online rooms, only the Edge Function loads the full document and computes results. Production randomness comes from Web Crypto. Tests inject known random sequences. A game can progress without waiting for an animation to finish.

## Rules and balancing

Edit `config.ts` for board sizes, allocations, timeouts, starting items, trap names and movement, and wheel outcomes. Normalized progress runs from zero to 20, 35 or 50. Each fork adds two alternative nodes alongside the two original progress levels. The generated tile ID identifies the physical space. Reversing along a path follows the recorded route. Swaps exchange both position and route history.

Only exact, ordinary die movement can win. The landing order is victory, occupied node, hidden chamber, visible encounter and ordinary question. Rewards and penalties never start a second encounter. A bonus crossing a fork allows a route choice. A missed bonus route choice takes the left fork. Movement effects are computed before Immunity. Spending Immunity on the harmful end of a swap cancels both sides. A skipped active Eye answer refunds predictions and keeps guesses private. An incomplete Crossing Fates has no movement. Tied leaders all count for Hall forecasts. No votes means no leader. Tied finishers share a ranking.

Re-roll, Sabotage, Immunity, predictions and private votes have deadlines. Missing votes abstain. Deadlines run on the server when a client next syncs or acts. There is no per-room background timer. Open discussions remain under player control. In independent Online Mode a disconnected host is replaced after 45 seconds when another member checks in. An offline explorer takes the left branch if their roll is already in progress. Automatic traps resolve even when the explorer disconnects. A trap requiring that explorer to choose a victim ends without a target. If only one explorer is connected, a new roll waits for a second explorer. In independent Online Mode, if the winner disconnects the host may finish the single prize draw.

## Party sessions

The Edge Function accepts `{op: "create", party: true}` to create a room with no players. Migration 003 gives the display authenticated room membership without adding it to the explorer array. The display can edit lobby rules, remove disconnected explorers, start, replay, return to the lobby or end the room. The engine rejects player actions from that actor. Only the winning controller can spin the wheel. If the winner disconnects, the TV may return to the lobby. The display role never migrates. When a heartbeat detects an absent display or no connected controllers, outstanding deadlines pause until the display and at least one controller are back.

The TV receives the same public projection as other members. The waiting list and original number of eligible decisions give progress without exposing private responses. Eye spending is masked until the answer is revealed. The display never receives the unpublished room document. Controllers use their own authenticated projections and mute Web Audio. The board, movement, exposure rules, end conditions and prizes are shared.

Without a backend, a dedicated worker in each simulated tab serializes commands through read/write transactions in the same IndexedDB database. The UI receives a projected snapshot. BroadcastChannel sends only invalidations. Only the code and optional public explorer identifier appear in recovery links. The same profile keeps the local credentials to restore a closed tab. Expired rooms are rejected after 24 hours of inactivity and swept on creation. A person with access to the browser profile can read or change simulated saves. This is a playtest tool. Use the authenticated backend for actual multiplayer.

## Online security model

- Supabase Auth verifies the bearer token at the Auth user endpoint. The Edge Function derives the actor ID from that verified session. The browser sends an action ID, phase step, command and optional selection.
- `qc_private.rooms` stores the versioned document, board, hidden map, memberships in play, deadlines, inventories, current sealed submissions, deck history and recent action receipts. `qc_private.members` indexes authenticated seats. Clients have no direct privileges on these tables or write RPCs.
- `qc_read` checks membership, expiry and whether a new player may join. `qc_save` locks the room, checks its revision, actor, phase and inventory constraints and updates membership in the same transaction. Conflicts re-read and revalidate the command. Action IDs, phase steps and per-actor waiting lists prevent repeated effects. Only the first committed Sabotage spends a token.
- `public.qc_changes` contains room codes and revisions. RLS restricts notifications to members. Browsers request a fresh projection. Unresolved guesses, the first Hall ballot, unrevealed follow-ups, secret positions, action receipts and other players’ unannounced token spends stay on the server. These protections do not apply to the local simulation.
- Per authenticated identity, minute limits are five creates, ten joins and 120 other requests. Codes are randomly assigned and collision checked. They are invitations. Share them only with intended players. Application limits complement Supabase Auth anti-abuse controls.
- Current votes are discarded at the end of the encounter. The log records gameplay outcomes. No microphone, free-text answers or account registration is needed. Idle rooms expire after 24 hours, or two hours of inactivity after victory. The second migration schedules hourly cleanup with pg_cron when available. A sweep also runs on room creation and sampled requests. To sweep expired rooms manually, run `select public.qc_cleanup();` as an administrator. Anonymous Supabase Auth accounts have a separate lifecycle. Review their retention in the project before public launch.
- Keep keys and private materials out of source control, screenshots, test traces and logs. Never use a service-role key in Vite. The development server rejects non-publishable key formats and denies access to the private deck and local CLI secret folders.

## Private editorial material

The Gregory Stock source is rights-restricted. The public game ships only the supplied original starter and original additions. Do not put the book PDF, private JSON, or any edited copy under `public/`, `src/`, Supabase functions, Git or Pages.

For local play, choose **Settings → Private deck → Choose file**, load the supplied private JSON, and enable the imported deck in the demo lobby. It is mixed with original content. No deck is uploaded. After refreshing, import the same file before resuming. Erase a saved demo on shared devices.

For editorial review, use the following command with the original private file outside this repository.

```sh
npm run import:private -- /absolute/path/to/questionable_company_private_questions.json
```

The importer writes `private/stock.tagged.json` with restricted file permissions and refuses to overwrite an existing file. This local output is ignored by Git. Keep it private. The browser import takes the original structured input. The review output is a normalized representation. The source numbering, source IDs, author, 217 records and 50 linked blocks are checked. Editorial category and intensity tags live by number in `src/importDeck.ts`. Only unambiguous choices receive fixed options. Review any wording changes with a human editor before authorized distribution.

## Extend the game

1. **Question pack.** Copy the structure of `content/campfire.json` with a unique pack ID and unique question IDs across all releases. Keep source, title, version, intensity, category, eligibility, ordered options, brutal flag and follow-ups. Use `{player}` on targeted cards. Ordinary and Eye pools may overlap. Eye, Dispute and Mirrors need two or three fixed choices. Crossing Fates needs exactly two. A chain needs a nonempty follow-up array. Import the JSON with a JSON import attribute and register the pack in `expansions` in `content.ts`. Hosts will see it in the lobby.
2. **Category.** Add the label to a pack’s `categories` list. Supply open and structured prompts. Add the matching color and icon in the UI registry. Test that the category has usable cards with Brutal Hot Seat off.
3. **Character.** Add an entry to `characters` using an unused stable numeric ID above seven, display name, origin, personality and `art` basename. Supply a transparent WebP in `public/art/`. Players select expansion characters by editing their profile in the lobby after the host enables the pack. Keep identities cosmetic.
4. **Environment.** Set `environment` to the basename of a WebP atlas with four equal vertical strips in zone order. The first selected environment in registry order takes precedence. Edit `board.ts` for a different topology. Validate every length, route, allocation and reconnection.
5. **Trap or mechanic.** Add a trusted `traps` entry with a name, description and `resolve(game, rng)` callback returning effects. Use the injected randomness and return effects without mutating the input. Negative effects go through the shared defense phase. A custom boolean in `settings` appears in the lobby and is stored in `game.settings.extras` under `packId.settingName`. Code hooks must ship with the reviewed server release. Imported files cannot execute code.
6. **Special space.** Add `events` entries with name and question. An optional fixed choices array opens private voting. Each visible extra takes one unallocated ordinary tile. The allocator rejects overfilled boards. New multi-stage interactions also need explicit phase transitions, projection review, a card component and privacy and disconnect tests.
7. **Release safely.** Never silently edit a shipped version while games are active. Keep the previous pack in `retired` and add the new version to the active catalog. Keep old hero IDs and artwork available. For incompatible rules, retain the old engine and its dependencies under their old version, give the new rules a fresh ID and register both in `releases.ts`. Keep the wire format compatible or serve an older client until existing games expire. Test a saved room before promotion.

## Replace visuals and audio

The titles, scenery, explorers, expressions, item tokens and encounter paintings were generated specifically for this game. These are replaceable production assets. Motion uses discrete poses, CSS, SVG and scripted board movement. The eleven traps share a chamber illustration and several effects. Audio is synthesized locally with Web Audio. Fonts are bundled through Fontsource. Icons come from Lucide. Keep [third-party notices](public/notices.txt) current with the runtime dependencies. The single-file demo embeds the same notices.

| Asset | Layout |
| --- | --- |
| `logo.webp`, `menu.webp`, `mobile.webp` | Transparent 2:1 title and landscape and portrait scenery |
| `cast.webp`, `stride-a.webp`, `stride-b.webp`, `victory.webp` | Four columns by two rows, full-body heroes in configuration order |
| `emotion.webp` | Four by four, surprised portraits followed by disappointed portraits |
| `board.webp` | Camp, temple, catacombs and vault side by side |
| `events.webp` | Two columns by three rows for Hall, Altar, Mirrors, Dispute, Hidden Catacombs and Trap Room |
| `tokens.webp` | Two by two for Eye, Immunity, Re-roll and Sabotage |

Keep the same grid, order and alpha channel when replacing sprites. Check both screen orientations, overlapping pawns, motion reduction and text contrast. Timing constants and original sound cues live in `src/media.ts`. CSS keyframes live in the main, adventure and party stylesheets.

## Migrations and maintenance

Create new migrations with `npx supabase migration new your_change`. Apply them locally with `npx supabase migration up`. Use additive changes first, then deploy compatible functions, then the frontend. After checking staging, use `npx supabase db push`, `npx supabase functions deploy game` and the Pages workflow. Keep the existing migration files immutable for projects that have applied them. Never reset a hosted project to install an update.
