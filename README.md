# Booth Session Countdown

A full-screen, animated countdown to the next presentation at the Dynatrace booth
(Gartner IT Infrastructure, Operations & Cloud Strategies Conference, Las Vegas).

It's a static site with no build step, hosted on GitHub Pages.

| Page | URL | Purpose |
|---|---|---|
| Display | `https://danatrace.github.io/countdown/` | Put this on the booth screen |
| Settings | `https://danatrace.github.io/countdown/settings.html` | Edit everything (not linked from the display) |

## Running it at the booth

1. On the booth computer, open the **settings** page and enter the presentations.
2. Click **Open display ↗**, move that window to the big screen, and press **F** (or double-click) for fullscreen.
3. Leave the settings tab open on the laptop. Every change shows up on the display right away.

Display shortcuts: **F** / double-click toggles fullscreen, **S** opens settings in a new tab.
The display keeps the screen awake (Wake Lock) and hides the mouse cursor when it's idle.

### Settings are stored per browser

Settings are saved in the browser's `localStorage`. They are **not** stored on a server.
So:
- someone else who opens `settings.html` only changes their own browser, never your booth screen;
- to set up a second device, use **Copy display link** (the link carries the full configuration)
  or **Export JSON** / **Import JSON**.

## What you can adjust

- **Presentations:** title, speaker, start time, and length (how long "Live now" is shown). You can also pick the time zone (default `America/Los_Angeles`).
- **Quick controls:** "start next session in N min", and shift all upcoming sessions by −5/+5/+15 min when things run late.
- **Branding:** brand name, an optional logo URL, the event name and location, the booth number and call to action, and a QR code.
- **Text:** every label and message, the countdown unit labels, rotating taglines, and ticker messages.
- **Look:** colors (with presets), the background animation (topology network / data rain / none), density, glow, digit size, fonts, the grid floor, and scanlines.
- **Behavior:** seconds, clock, 12/24 h, the upcoming list, the progress bar, the final red countdown threshold, and the live screen.

## How it behaves

- It counts down to the next session. In the last N seconds (60 by default) it turns red, and in the last 10 seconds it pulses.
- At zero it flashes and switches to **LIVE NOW** for the session's length, then moves on to the next session.
- After the last session it shows a closing message.
- The layout scales automatically to any screen, landscape or portrait.

## Local development

```bash
python3 -m http.server 8000
# open http://localhost:8000/ and http://localhost:8000/settings.html
```

## Files

```
index.html        display page
settings.html     settings page
css/              styles
js/common.js      defaults, storage, time zones, schedule logic
js/background.js  animated canvas background
js/display.js     display rendering
js/settings.js    settings form
```
