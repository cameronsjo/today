---
status: in-flight
next: "Cameron checks play, scrub and lock-screen playback in the iPhone home-screen app, then merges cameronsjo/today#31."
branch: claude/project-thread-ul6y2b
pr: cameronsjo/today#31
updated: 2026-12-11
date: 2026-12-10
model: claude-opus-5-5
harness: claude-code
---

# The Context: a podcast player that fits the gazette

## Goal

Replace the browser's default audio player and the loose "Podcast feed" link with a player that looks like part of the page. It must work at 390px, in the ivory and night editions, and with a keyboard or screen reader.

## Context

- Cameron, 2026-12-10: the default player and feed link "look bolted on" above the masthead.
- The page shell is `harness/render.ts`. The agent's component owns everything inside `#root`. The shell adds the podcast bar from a script (`PODCAST`) after it fetches `podcast/latest.json`.
- The page server-renders, and then `homepage.js` hydrates `#root`. Any node added inside `#root` before hydration finishes makes React throw away the server markup.
- The look rules are in `hosted/instructions.md`: theme variables only, gold for links and labels, steel for meta, mono for machinery, and no fills or shadows.

## Approach

1. **Controls.** Hide the `<audio>` element. Drive it with a 36px gold-outlined play button, a native range input for seeking, and steel mono times. The range input gives keyboard seeking for free, and `aria-valuetext` reads the position as m:ss.
2. **Look.** Add a `PODCAST_CSS` block to the head that uses only theme variables. Gold stays on outlines and icons. While audio plays, the button shows the raised background instead of a gold fill, because Cameron found the gold fill too loud in night mode. Focus rings use `--steel`, which passes 3:1 contrast in both editions.
3. **States.** One `playing()` check drives both the button label and the click handler. A load error returns the button to Play, and the next click reloads the audio. While a drag is in progress, playback ticks leave the time preview alone. A drag that ends without a `change` event resumes the clock.
4. **Placement.** Put the bar directly below the masthead, before the first story. The masthead is the outermost ancestor of `[data-theme-toggle]` that holds no `[data-story]`. The bar goes inside `#root` only after hydration has reported:
   - `bundleHydration` wraps `Homepage` in a single-child `Hydrated` component. After hydration, `Hydrated` sets `data-hydrated` on `<html>` and fires a `hydrated` event. Because it has a single child, `useId` values match the server render.
   - If the page has no toggle, or hydration has not reported after 5 seconds, the bar shows as a strip above `#root`, outside the markup React hydrates. If hydration reports later, the bar moves under the masthead.

## Verification

- `bun test harness/` covers the first render, play/pause/error, playback updates, the drag preview and its commit, a drag released without a change, placement before and after hydration, the 5-second fallback, and a run of the real bundle under linkedom. That run checks that the `hydrated` signal fires and that `useId` values match the server's.
- Playwright at 390px and 1100px in both editions: play, keyboard seek and programmatic seek. Seeking needs a server that supports Range requests. GitHub Pages and the audio store both support them.
- Not verifiable from the cloud: iOS Safari playback, scrubbing by touch, and lock-screen controls. Cameron checks these on the phone before merging.

## Limitations

- Lock-screen artwork and titles come from the browser's defaults, because the player sets no Media Session metadata.
