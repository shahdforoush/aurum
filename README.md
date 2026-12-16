# Aurum: client training app (installable web app)

A minimal black, white and pastel-gold app. Clients use it to receive their program, log sessions and track progress. It installs to the iPhone home screen, runs full-screen and works offline. There's no backend: each client's logs stay on their phone, and they send them back with **More → Send my log to coach**.

## Files
| Path | What it is |
|---|---|
| `index.html`, `styles.css`, `js/` | The client app (Today, Program, Library, Progress, More) |
| `library/exercises.json` | Exercise library: each exercise has a `type` list, a main `muscle`, equipment, a cue and injury `flags` |
| `coach/`, `coach.html` | Forward to Aurum Coach, the coach workspace (a private page on claude.ai; source in `../coach-portal/`) |
| `programs/index.json` | General programs listed in the app's Import screen: `[{"file":"name.json","title":"…","subtitle":"…"}]` |
| `programs/*.json` | Program files. `return-to-training.json` is the 4-day program |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and home-screen install |

## Run it locally
```bash
ruby -run -e httpd app -p 8765
```
Then open http://localhost:8765.

## Put it online (needed before clients can install it)
Any static HTTPS host works, for example GitHub Pages, Netlify Drop or Cloudflare Pages. Upload the contents of the `app/` folder. After changing files, bump `VERSION` in `sw.js` so phones pick up the update.

## Send a program to a client

**Short link (simplest):** put the program file in `programs/` and send `https://<your-site>/?p=<file-name-without-.json>`, for example `?p=return-to-training`.

**Private link (program packed inside the link):**
1. Open https://shahdforoush.github.io/aurum/coach (Aurum Coach).
2. Open the client's program and tap **Send to client**.
3. Send by Gmail, text message, or copy the link. The program is carried inside the link's `#` fragment, which is never sent to the server.
4. The client opens it in Safari, taps **Share → Add to Home Screen**, and opens Aurum from the home screen.

To make a new program, copy `programs/return-to-training.json` and edit it (schema 2):
- Each day has `blocks`. A block has a `title` (Strength, Power, Hypertrophy, Functional…), a `format` (`straight`, or `superset` for 2+ exercises done back to back: shown as superset, triset or giant set), an optional `rest` in seconds (per round for supersets) and `items`.
- Each exercise item has `id` (use the library id so history and swaps line up), `name`, `sets`, `reps`, `kind` (compound or isolation sets the week's RPE target; functional has none), `track` (load, reps, time), and optional `pain` keys, `notes` (coach note shown to the client), `swap`, `alt`, `rpe` (overrides the week), `pct` (% of 1RM, e.g. `"75"` or `"72–77"`; uses `maxes` or the client's estimated max), `warmup` (`[{"pct":50,"reps":8}]`, % of the working weight), `tempo`, `rest` (seconds, straight sets), `byWeek` (`{"5":{"sets":4,"reps":"5","rpe":"8.5","pct":"82","note":"…"}}`), `priority` (+1 set in weeks marked `plus`) and `technique`, for example `{"type":"drop","drops":2,"fromWeek":7}` (also `restpause` and `myo` for myo-reps). Techniques are skipped in deload weeks.
- A day can have its own `warmup` list (`[{"phase","drill","dose"}]`); days without one use the program-level `warmup`.
- `{"rehab":"A"}` inserts the current phase of a rehab protocol.
- Weeks set `rpeCompound` / `rpeIsolation` targets and a set rule (`two`, `base`, `half`, `plus`).
- `maxes` maps exercise ids to 1-rep maxes for `pct` targets.
- `cautions` lists library flags (for example `grip`, `shoulder-ext`) that this client should be careful with. The swap picker and library mark those exercises with ⚠ and list them last.

Older schema-1 programs (a flat `items` list with RIR targets) still load: each exercise becomes its own block and RIR is shown as RPE.

## Notes
- iOS can clear website data for sites that aren't installed. Clients should install the app to the home screen and use it from there.
- To turn this into a native App Store app later, wrap it with Capacitor (needs Xcode and an Apple Developer account).
