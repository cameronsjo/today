# The Context on Artificer

The page and its archive use the [Artificer design system](https://github.com/cameronsjo/artificer-design-system).
This file says where the copy came from and what the page does differently.

## How it fits together

- `hosted/static/artificer/` is a vendored copy. Never edit it by hand.
  `provenance.json` holds a hash for each file. It was copied from commit
  `706e24a` (December 24, 2026), which has the "thin lines, a little depth" look
  but still calls itself v0.29.1.
- `hosted/static/context.css` is the page's own layer: only layout, and only
  Artificer's tokens.
- `hosted/instructions.md` tells the agent which class names to write. The agent
  writes no styles, so a new edition can't drift from the look.

To update the copy, in this repo:

```sh
rm -r hosted/static/artificer
node ../artificer-design-system/bin/artificer.mjs vendor --dest hosted/static/artificer --fonts
node ../artificer-design-system/bin/artificer.mjs lint hosted/static/context.css
```

Archived editions load these same two stylesheets, so an update restyles them
too. Editions from before this change carry their own styles and stay as they were.

## Where it differs

None of these has an upstream issue yet.

| What | Why |
|---|---|
| The row of section names stays at the top (`.edition-nav`, built on `.tabs`). Artificer's document masthead scrolls away. | An edition is about 40 stories long. Without it there is no way to tell where you are or to jump. |
| The patch queue is a raised panel (`.patches`), not a `.banner`. | It is the one thing on the page that needs action, and it is a list, not a sentence. |
| Story headlines are 19px. | They sit between Artificer's body size (16px) and its next step up (22px), which is too large for three columns. |
| The title goes up to 80px. | It is the name of the page, like the editorial hero title, which stops at 64px. |
