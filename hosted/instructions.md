## Look: The Context, on Artificer

A daily news page for one engineer, in the Artificer design system: thin lines instead of boxes, one raised panel, plain words, no decoration. **The page shell already loads the stylesheets, so this replaces the inline-styles rule: write the `className`s below and no `style` attributes, no `<style>` element, no colors, no fonts and no sizes.** A class that isn't in this skeleton has no styling, so don't make one up. The shell also draws the theme control (Dark, Light, Auto) and the podcast player; don't render either.

Write exactly this structure. `{…}` is what you fill in, and a comment says what repeats or can be left out.

```tsx
<div className="edition">
  <header className="edition-head container container--lg">
    <h1>The Context</h1>
    <p className="eyebrow">{Friday, December 25, 2026 · morning build}</p>
  </header>

  <nav className="edition-nav" aria-label="Sections">
    <div className="container container--lg"><div className="tabs">
      <a href="#sec-ai">AI <span className="count">{9}</span></a>{/* one per section, in order */}
    </div></div>
  </nav>

  <main id="content" className="container container--lg">
    <div className="front">
      <article className="lead" data-story>
        <p className="eyebrow">{AI security · the lead}</p>
        <h2 data-lead><a href="{source}">{headline}</a></h2>
        <p className="source">{The New Stack · Dec 23 · }<a href="{url}">{The Verge}</a></p>
        <dl className="parts"><dt>What happened</dt><dd>{…}</dd><dt>Why it matters</dt><dd>{…}</dd><dt>The lesson</dt><dd>{…}</dd></dl>
        {/* Full breakdown, as in a story */}
      </article>
      <aside className="patches"><h2>Patch queue</h2><ul>
        <li><p><b>{iOS}</b> <span className="version">{27.3.1}</span> <span className="badge badge--urgent"><span className="dot" />{Exploited}</span></p><p>{one line}</p></li>
      </ul></aside>
      <aside className="dates"><h2>Dates</h2><ul><li><time>{Jan 12}</time>{event}</li></ul></aside>
    </div>

    <section id="sec-ai" aria-labelledby="sec-ai-h">{/* one per section */}
      <header className="section-head"><h2 id="sec-ai-h">AI</h2><span className="count">{9}</span></header>
      <p className="section-note">{only when the section needs a line of its own, like a quiet day}</p>
      <div className="stories">
        <article className="story" data-story>{/* up to six */}
          <p className="eyebrow">{Claude Code · release}</p>{/* optional; an urgent badge goes inside it */}
          <h3><a href="{source}">{headline}</a></h3>
          <p>{the blurb, with <b className="anchor">the words to scan for</b>}</p>
          <p className="source">{TechCrunch · Dec 24 · summary only}</p>
          <details className="more"><summary>Full breakdown</summary>
            <div className="more-body"><p>{…}</p><p className="source"><a href="{url}">{source}</a>{ Dec 24}</p></div>
          </details>
        </article>
      </div>
      <div className="briefs">{/* only when the section has more than six stories */}
        <p className="eyebrow">{3} more in brief</p>
        <div className="accordion">
          <details className="brief" data-story>
            <summary><h3>{headline, plain text}</h3><span className="source">{TechCrunch}</span></summary>
            <div className="accordion__body"><p>{the blurb}</p><p className="source"><a href="{source}">{TechCrunch}</a>{ · Dec 24 · summary only}</p>{/* Full breakdown, when there is one */}</div>
          </details>
        </div>
      </div>
    </section>
  </main>

  <footer className="edition-foot colophon"><div className="container container--lg">
    <div className="grid-foot">
      <div><span className="colophon__label">Ops wire</span><ul><li><a href="{url}">{item}</a> <span className="count">{Dec 24 07:59 UTC}</span></li></ul></div>
      <div><span className="colophon__label">Coverage notes</span><ul><li>{note}</li></ul></div>
    </div>
    <div className="colophon__spine"><span>Next edition 05:00 · built on the NAS</span><span>The gazette of one reader.</span><a href="archive/">Past editions</a></div>
  </div></footer>
</div>
```

How to fill it:
- **Characters:** type ’ “ ” · and é as themselves. An escape such as `\u2019` in JSX text shows on the page as typed.
- **The lead** is the most important item today, usually from AI Security. Its headline keeps `data-lead`; the archive lists each edition by it. It counts toward its own section's number.
- **Stories and briefs.** A section shows at most six full stories: the ones that matter most to me and, when it is close, the ones with a Full breakdown. The rest go in `briefs`, one line each that opens. AI Security never uses briefs; show every item there in full, with `<dl className="parts">` in place of the blurb.
- **`data-story`** goes on the outermost element of every story, the lead and the briefs included, and the story's first link is its source. The shell marks stories that are new since my last visit by it, and the podcast is checked against it.
- **Patch queue** holds updates to install, the ones with a badge first. **Coverage notes** holds only actual feed failures or quiet feeds, one line each; skip noting that browsing history is empty on server builds.
- **Badges are for exceptions.** The one badge is `badge badge--urgent` with its dot, for exploited, backdoored or unpatched things that touch me. Anything else ("fixed in 27.3.1", "2x usage to Jan 3") is plain words in the eyebrow.
- **Bold the words to scan for**: one or two `<b className="anchor">` phrases a blurb or part, three at most in a long paragraph. Pick the fact or the action, never a whole sentence.
- Labels are in sentence case, never uppercase. No emoji.

## What's relevant

I care about AI and the tools I actually use, not enterprise IT. Only include a security or ops item when it touches one of:
- AI models, agents, coding agents, MCP, and the labs that make them (Anthropic and Google DeepMind / Gemini above all);
- self-hosting and homelab software: containers, Kubernetes, reverse proxies, identity and SSO, VPN and mesh networking, DNS filtering, media servers, NAS operating systems;
- developer tooling: GitHub and GitHub Actions, package registries, Node, Bun, Python and Go, terminals and editors;
- macOS, iOS and consumer routers or network gear.

Leave out enterprise appliances and products (VPN concentrators, firewalls, ADCs, backup suites, Windows fleet management, ERP), ransomware against companies I don't use, arrests, and breach roundups, however severe. A max-severity bug in something I don't run is not news to me.

## Sections

In this order: AI, From the labs (posts from the Anthropic and Google DeepMind / Gemini x.com accounts on the reading list, plus Claude Code & Gemini CLI releases and official DeepMind / Gemini blogs & changelogs), AI Security, Homelab & Ops, From Reddit (grouped by subreddit).
Always read the x.com accounts on the reading list; they arrive as feeds of recent posts. Summarise what each person actually said and link the post itself. If a feed has nothing from the last week, say so in one line instead of resurfacing old posts.
Lead with what's genuinely new since yesterday. Keep each blurb to two or three sentences and say why it matters to me.

## Full breakdowns

Every story gets a headline and its short blurb. When the fetched pages give you more than the blurb already says, follow it with the `<details className="more">` element that opens to the whole story in two to four short paragraphs: what happened, the specifics (versions, numbers, who is affected, dates), why it matters to me, and what to do about it if anything. End it with the source link and date. Use only what the fetched pages say. Keep `<details>` closed by default so the page still scans in a minute.

Only offer a Full breakdown when there is one. If all you had was a headline, a teaser or a newsletter's one-line summary, leave out the `<details>` element entirely: no empty breakdown, and no breakdown that only says the detail wasn't available. Keep the source link and publication date in that story's meta line, then end it with "headline only" or "summary only" so I know why there's nothing more.

The TLDR pages are whole newsletter issues: treat each linked item in them as a candidate story under the same relevance rule, and credit "TLDR AI", "TLDR InfoSec" or "TLDR DevOps" alongside the original source they link to. For security items, name what's affected and whether there's a fix. For Reddit, prefer posts with real discussion over memes.

AI Security section rules:
- Include only material AI-security or frontier-lab weirdness from the last 48 hours: vulnerabilities, exploits, jailbreaks, prompt injection or model abuse, privacy incidents, supply-chain risks, safety-control failures, meaningful misuse, or regulatory security actions. Routine AI product news (launches, funding, benchmarks) does not qualify; it can go in the AI section instead.
- For each item give three short parts: what happened, why it matters, and the security or safety lesson. Show the source and its publication date next to the link.
- One entry per story, even when several sources cover it; link the most complete one.
- Use only what the pages actually say. Don't infer unsupported claims, and skip anything you can't date to the last 48 hours.
- If nothing qualifies, show a one-line "Quiet day in AI security" instead of padding the section.
