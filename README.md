# Aurum: client training app (installable web app)

A minimal black, white and pastel-gold app. Clients use it to receive their program, log sessions and track progress. It installs to the iPhone home screen, runs full-screen and works offline. There's no backend: each client's logs stay on their phone, and they send them back with **More → Send my log to coach**.

## Files
| Path | What it is |
|---|---|
| `index.html`, `styles.css`, `js/` | The client app (Today, Program, Progress, More) |
| `coach.html` | Coach tool that turns a program file into a link you can send |
| `programs/*.json` | Program files. `return-to-training.json` is the 4-day program |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and home-screen install |

## Run it locally
```bash
ruby -run -e httpd app -p 8765
```
Then open http://localhost:8765 (and http://localhost:8765/coach.html for the coach tool).

## Put it online (needed before clients can install it)
Any static HTTPS host works, for example GitHub Pages, Netlify Drop or Cloudflare Pages. Upload the contents of the `app/` folder. After changing files, bump `VERSION` in `sw.js` so phones pick up the update.

## Send a program to a client

**Short link (simplest):** put the program file in `programs/` and send `https://<your-site>/?p=<file-name-without-.json>`, for example `?p=return-to-training`.

**Private link (program packed inside the link):**
1. Open `https://<your-site>/coach.html`.
2. Choose a program (.json), enter the client's name, and tap **Create link**.
3. Send the link by text or email. The program is carried inside the link's `#` fragment, which is never sent to the server.
4. The client opens it in Safari, taps **Share → Add to Home Screen**, and opens Aurum from the home screen.

To make a new program, copy `programs/return-to-training.json` and edit it. Each exercise has `sets`, `reps`, a `kind` (compound, isolation, functional; this sets the RIR shown for that week), a `track` type (load, reps, time), and optional `pain` keys, `notes`, `swap` and `priority` (+1 set in Block 2). Week rules (`two`, `base`, `half`, `plus`) control set counts per week.

## Notes
- iOS can clear website data for sites that aren't installed. Clients should install the app to the home screen and use it from there.
- To turn this into a native App Store app later, wrap it with Capacitor (needs Xcode and an Apple Developer account).
