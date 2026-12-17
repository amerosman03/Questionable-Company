# Questionable Company

*The deeper you go, the more you reveal.*

A social expedition for 2–6 friends, best with 3–6. Climb a branching map, predict each other’s choices and roll exactly into the vault. Talk in person or on a separate call. This game does not record speech or provide voice chat.

## Play the demo

[**Play Questionable Company on GitHub Pages**](https://amerosman03.github.io/Questionable-Company/)

On an iPhone, open the link in Safari. Choose **Demo Mode → Start Expedition** to play with three ready explorers on one phone. You control each explorer when their name appears beside **Playing as**. No sign-in or Supabase project is needed. To save a shortcut, tap **Share → Add to Home Screen**.

### Run your own copy

For a quick trial, download **Questionable-Company-demo.html** if supplied with this release. Open it in a browser that permits local HTML and choose **Demo Mode → Start Expedition**. It includes the artwork, fonts and original decks and runs offline. File preview apps and some managed browsers disable scripts or storage for local files. Use the hosted site or Vite in that case. This file always runs the single-device edition.

Use Node.js 24 and npm. In the project directory run the following commands.

```sh
npm ci
npm run dev
```

Open the address Vite prints. Choose **Demo Mode → Start Expedition**. Three ready local explorers are provided. Tap a name to edit it, add or remove players, and choose Quick, Standard or Extended. The top bar identifies the active explorer. **Playing as** tells you whose decision to simulate next. Roll, keep or re-roll, then make each opponent’s Sabotage decision. On question cards, submit a choice or discuss it out loud. Use the map button to collapse a card, the crosshair to recenter and the backpack to see your limited tokens.

**Demo Mode is a local simulation.** It uses longer timers and a single browser save. Anyone with access to the device can inspect that save, including the map and current private responses. Use the expedition menu to erase it. A new demo replaces the previous one. Online rooms require the separate server below.

## Connect online play

1. Go to [Supabase](https://supabase.com), sign up, and choose **New project**. Select your organization and region, choose a project name and save your database password in a password manager. Wait until the project is running.
2. In your project, open **Authentication → Sign In / Providers**. Enable **Allow anonymous sign-ins** and save. Anonymous players keep a session in their browser. Clearing site data or switching browsers loses access to that identity.
3. Install [Docker](https://docs.docker.com/get-started/get-docker/) for local Supabase testing. For hosted setup, use the Supabase CLI from the repository root. Replace `YOUR_PROJECT_REF` with the project reference shown in the dashboard URL. Authenticate in the browser when prompted. Enter a database password only at the CLI’s secure prompt.

   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   npx supabase functions deploy game
   ```

   Review the migration list before applying. Use a dedicated project. Both migrations are under [supabase/migrations](supabase/migrations). Alternatively, run each SQL file in filename order once in **SQL Editor** on a fresh project. Prefer the CLI so migration history remains consistent. The **game** Edge Function is required even when using SQL Editor. Use the included `supabase/config.toml`. The function checks bearer tokens with Supabase Auth on every request. Its server-only built-in credentials must never go in a browser, Vite file, repository variable or GitHub Pages.
4. Open **Database → Publications**. In `supabase_realtime` verify that **public.qc_changes** is enabled. The first migration registers it when the publication exists. Enable it manually if missing. Keep the private schema outside the Data API and Realtime. Only revision notices are streamed. Clients request an authenticated view on each change and periodically as a fallback.
5. In **Connect** or **Project Settings → API Keys**, copy the project URL and **publishable** key (`sb_publishable_…`). For local development, copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Restart Vite. For a hosted site use GitHub variables below. With either variable missing the menu explains how to enable online play and the demo still works.
6. For production, review Auth rate limits, turn on appropriate bot protection with a compatible client flow before unrestricted public use, monitor usage, and check data-retention obligations. Anonymous sign-in is subject to per-IP limits. Avoid creating accounts repeatedly from a shared network.

### Publish on GitHub Pages

1. The live project uses **Settings → Pages → Deploy from a branch → gh-pages → / (root)**. Keep source changes on `main`. The `gh-pages` branch contains the generated site only. Do not merge that branch into the source code or edit its files by hand.
2. Keep Supabase variables unset for the single-device demo. Once online play is ready, add the two public values under **Settings → Secrets and variables → Actions → Variables**. Anything prefixed with `VITE_` is readable by visitors.
3. A push to `main` runs [Check and publish Questionable Company](.github/workflows/pages.yml). Pull requests run checks only. The workflow detects the Pages source and publishes only the tested `dist/` files. It also supports **GitHub Actions** as the Pages source. To rebuild manually, use **Actions → Check and publish Questionable Company → Run workflow → main**. Check the build, the selected publishing job and the live WebKit test.
4. Vite uses the exact repository name with its capitalization as the Pages base. Invitations use `?join=123456` on the same index page. No SPA redirects are required. For a root custom domain change `PAGES_BASE` to `/`. On iPhone Safari open the HTTPS site, tap **Share → Add to Home Screen**. On Android use the browser’s Add to Home screen command. Online games require a connection.

### Test on two phones

1. On phone A choose **Create Expedition**, enter a name and select an explorer. Copy the invite link or share the six-digit code privately.
2. On phone B open the link or choose **Join Expedition** and enter the code. Choose another name and character. Check both rosters, host crown and ready indicators. Only the host can change game settings. Changes reset readiness online.
3. Mark everyone ready, start, roll on the indicated phone and accept. Have the other player use Sabotage. Block with Immunity outside the last six spaces. Check that positions and spent items match on both phones.
4. Reach an eye-marked tile. Verify that the active player cannot submit until opponents have predicted or passed. Check that a prediction and its token spend are private. Lock the answer and confirm both phones reveal the same predictions and movement. Repeat with a group vote. Never speak an answer early.
5. Refresh one phone, choose **Rejoin** in the same browser and verify the existing seat. Close the host browser for over 45 seconds and keep another open to check host migration. Discussions have no fixed deadline. The active player ends them.
6. Finish by exact roll. Verify only one winner and one wheel spin. Test the play-again and lobby buttons. The winner chooses a prize if the wheel lands on King’s Choice. All prizes are voluntary.

## Tests and builds

```sh
npm test
npm run build
npm run preview
```

The unit and database suite uses Node’s test runner and embedded PostgreSQL (PGlite). The build checks TypeScript and emits `dist/`. Serve the build over HTTP. To reproduce the Pages checks in a Git checkout, leave both public variables unset, stop the preview server and run the following in Bash. Use the exact repository name and capitalization. The portable build writes only to `portable/`.

```sh
export PAGES_BASE=/Questionable-Company/
npm run build
npm run check:public
npm run build:demo
npx playwright install chromium webkit
npm run test:browser -- demo.spec portable.spec
QC_BROWSER=webkit npm run test:browser -- demo.spec
unset PAGES_BASE
```

For an existing Chromium installation set `CHROMIUM_PATH` to its executable. The two online tests are opt-in. Start Docker, run `npx supabase start` locally, and use the **local** API URL and publishable key in `.env.local`. Verify the local functions gateway is running. Use `npx supabase functions serve game` if your CLI needs a separate functions process. Run Vite on port 4175 and then the online suite from a second terminal.

```sh
npm run dev -- --host 127.0.0.1 --port 4175
# Second terminal
QC_LOCAL_URL=http://127.0.0.1:4175 npm run test:browser -- online.spec
```

Use only a disposable **local** backend for these tests. The first creates two anonymous players, watches Realtime, checks synchronized rolls and a private reveal, and refreshes a browser. The second connects six browser sessions and checks competing Sabotage requests and Immunity. Stop local containers with `npx supabase stop`. Remove the local variables before building the unconfigured demo.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Online play isn’t connected | Both public values must be present **during the build**. Redeploy after changing them. |
| Sign-in unavailable or rate limited | Check anonymous Auth, project URL, key type, Auth rate limits and browser storage. Wait before retrying. |
| Function 401, 404 or 503 | Deploy `game` from this repository. Check Edge Function logs and the project reference. Confirm built-in Supabase variables are available. |
| Database unavailable | Run both migrations and verify that only the service role can call the write RPCs. Check the function log for the failing RPC. |
| Changes appear slowly | Enable `qc_changes` in Realtime. Check WebSocket access. The fallback poll runs about every six seconds. |
| Room unavailable | Confirm the code, free seats, same browser session and an open lobby. New members cannot enter in-progress rooms. |
| A decision closed | The deadline elapsed or another opponent acted first. Use the latest displayed state. |
| Missing artwork on Pages | Check repository capitalization in the base path, deploy the entire `dist/` artifact, then refresh. |
| Stale demo after a rules upgrade | Reimport any private deck used for that save, or choose to replace it. |

See [Development and extensions](DEVELOPMENT.md) for the game engine, security boundary, private question importer, artwork, balancing and safe upgrades.
