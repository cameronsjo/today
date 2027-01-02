import React from 'react';

export default function PersonalizedHomepage() {
  return (
<div className="edition">
<header className="edition-head container container--lg">
<h1>The Context</h1>
<p className="eyebrow">Saturday, January 2, 2027 · morning build</p>
</header>

<nav className="edition-nav" aria-label="Sections">
<div className="container container--lg"><div className="tabs">
<a href="#sec-ai">AI <span className="count">13</span></a>
<a href="#sec-labs">From the labs <span className="count">12</span></a>
<a href="#sec-sec">AI security <span className="count">3</span></a>
<a href="#sec-ops">Homelab &amp; Ops <span className="count">14</span></a>
<a href="#sec-reddit">From Reddit <span className="count">0</span></a>
</div></div>
</nav>

<main id="content" className="container container--lg">
<div className="front">
<article className="lead" data-story>
<p className="eyebrow">AI security · the lead</p>
<h2 data-lead><a href="https://www.theverge.com/ai-artificial-intelligence/1063985/anthropic-claude-chat-location-data-sift">Anthropic says it “unintentionally” sent Claude chat titles and location data to a fraud vendor for two years</a></h2>
<p className="source">The Verge · Jan 1 · <a href="https://support.claude.com/en/articles/19350237-chat-titles-and-location-data-erroneously-shared-with-our-fraud-prevention-provider">Anthropic’s notice</a></p>
<dl className="parts"><dt>What happened</dt><dd>Anthropic sent chat, project and artifact titles from the Claude web and desktop apps to the fraud-prevention vendor Sift, <b className="anchor">on all plans from June 2024 to December 2026</b>. The mobile app may also have shared location with Sift between September 2025 and July 2026.</dd><dt>Why it matters</dt><dd>Chat titles can <b className="anchor">quote your prompts word for word</b>, and shared page addresses for pre-filled prompts may reveal what a chat was about. Anthropic says Sift assured it the data isn’t used for training, and it is working with Sift to delete it.</dd><dt>The lesson</dt><dd>Metadata such as titles and locations leaks prompt content too. Anthropic has promised <b className="anchor">privacy principles and an audit of its vendors</b>, so watch for them.</dd></dl>
<details className="more"><summary>Full breakdown</summary>
<div className="more-body"><p>Anthropic said on Friday that it “unintentionally” shared Claude chat titles and location data with Sift, which it uses to detect fake accounts and fraud: “Sift doesn’t need all this data, and we shouldn’t have sent it.” Users found the Claude app talking to Sift, and Anthropic then admitted to sending chat, project and artifact titles.</p>
<p>The sharing ran from June 2024 to December 2026 and covered all plans. It also affected Claude Code on desktop and Claude Duet, on the web and in the desktop app, for parts of 2026. Anthropic says titles are often short summaries Claude generates, “they can also quote prompts word-for-word.” The mobile app may have shared location between September 2025 and July 2026 if location access was on. Addresses of pages with pre-filled prompts were shared too.</p>
<p>It follows Anthropic removing an “Umber Finch” module from the desktop app that gathered device information in the background, and a tool called “Glistening Summit” that appeared to do the same. CTO Rahul Patil said on X that the company “found some mistakes” and will publish privacy principles, audit its vendor relationships and data collection, and invest more in the area. Anthropic declined further comment.</p>
<p>What to do: nothing is required of you yet, but if you used Claude with location on or put sensitive text into chat titles, check Anthropic’s notice.</p>
<p className="source"><a href="https://www.theverge.com/ai-artificial-intelligence/1063985/anthropic-claude-chat-location-data-sift">The Verge</a> · Jan 1</p></div>
</details>
</article>
<aside className="patches"><h2>Patch queue</h2><ul>
<li><p><b>Apple</b> <span className="badge badge--urgent"><span className="dot" />Exploited</span></p><p><a href="https://www.bleepingcomputer.com/news/security/apple-patches-mobilebackup-zero-day-flaw-exploited-in-attacks/?utm_source=tldrinfosec">MobileBackup SQL-injection zero-day</a>, used in an “extremely sophisticated attack”. Apple has shipped fixes (Dec 23), so check your Mac and iPhone.</p></li>
<li><p><b>iOS</b> <span className="badge badge--urgent"><span className="dot" />Exploited</span></p><p><a href="https://www.bleepingcomputer.com/news/security/new-ios-exploit-kit-d0wnp0ur-targets-iphones-to-steal-session-cookies/">The d0wnp0ur kit</a> hunts vulnerable iPhones for session cookies (Jan 1). Install any pending update.</p></li>
<li><p><b>Ubuntu 22.04 and 24.04</b> <span className="badge badge--urgent"><span className="dot" />Unpatched</span></p><p><a href="https://arstechnica.com/gadgets/2026/12/dirty-wrap-is-the-latest-in-a-string-of-linux-kernel-vulnerabilities/?utm_source=tldrinfosec">Dirty Wrap</a> gives root and a Docker escape. Ubuntu was still affected on Dec 23.</p></li>
<li><p><b>Git</b> <span className="version">2.98.0</span></p><p>Experimental object-storage extension and a git log --follow speed fix.</p></li>
<li><p><b>Gemini CLI</b> <span className="version">0.76.0-nightly</span></p><p><a href="https://github.com/google-gemini/gemini-cli/releases/tag/v0.76.0-nightly.20270102.g4b0312ccb">Jan 2 nightly</a> with folder-trust and subagent hardening. Nightly channel only.</p></li>
</ul></aside>
<aside className="dates"><h2>Dates</h2><ul>
<li><time>Jan 15</time>Gemini API removes Agent.base_environment</li>
<li><time>Coming weeks</time>Anthropic to publish privacy principles and a vendor audit</li>
<li><time>Spring 2027</time>Git 3.0 planned, alongside Git 2.99.1</li>
<li><time>By July</time>Travis CI shutdown, per a Tell HN post</li>
</ul></aside>
</div>

<section id="sec-ai" aria-labelledby="sec-ai-h">
<header className="section-head"><h2 id="sec-ai-h">AI</h2><span className="count">13</span></header>
<div className="stories">
<article className="story" data-story>
<p className="eyebrow">Google · incident, Dec 24–25</p>
<h3><a href="https://www.theverge.com/tech/1063534/google-gemini-hydrogen-carbon-ai-code-theft-fbi">Hackers stole Gemini 4 Hydrogen and Carbon code from a Google test environment, and the FBI is investigating</a></h3>
<p>An intruder used a vulnerability and Google employee credentials to take <b className="anchor">copies of code</b> from two Gemini 4 models. Google hasn’t said whether weights were taken, and reports <b className="anchor">no access to customer or user data</b>. Gemini is the model family you track, so watch for the follow-up.</p>
<p className="source">The Verge · Dec 30 · The New Stack also covered it</p>
<details className="more"><summary>Full breakdown</summary>
<div className="more-body"><p>Google says the attack hit “a standalone cloud testing environment hosting Gemini models” on December 24 and 25. The attacker exploited a vulnerability using Google employee credentials and obtained copies of code from Gemini 4 Hydrogen and Gemini 4 Carbon, both released in November 2026. Google’s SEC filing calls it “material cybersecurity incidents.”</p>
<p>What was taken is unconfirmed. Speculation on X and Reddit says it could be model weights. Google’s disclosure says its teams blocked the attacker, and that there are “no signs of model tampering, insider involvement, or unauthorized access to customer, user, or training data,” nor any sign the attacker reached unreleased next-generation models. The Financial Times reports Google is working with the FBI.</p>
<p>Google adds that it has seen “a number of attempts to access, distill, or exfiltrate code of AI models from Google and other AI companies.” Anthropic separately confirmed it was targeted in failed attacks (see AI security). Nothing in the reports asks Gemini API users to act.</p>
<p className="source"><a href="https://www.theverge.com/tech/1063534/google-gemini-hydrogen-carbon-ai-code-theft-fbi">The Verge</a> · Dec 30</p></div>
</details>
</article>
<article className="story" data-story>
<p className="eyebrow">Gemini API · pricing, in effect since Jan 1</p>
<h3><a href="https://thenewstack.io/gemini-flash-price-doubles/">Google is doubling Gemini Flash prices, up to $67,500 a month extra for some developers</a></h3>
<p>API prices for <b className="anchor">Gemini 3.8 Flash and 3.6 Flash</b> started doubling on Friday. If either model sits in a pipeline of yours, re-check what it now costs before the next bill.</p>
<p className="source">The New Stack · Dec 31 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Anthropic · models</p>
<h3><a href="https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6">Claude Opus 5.6 and Sonnet 5.6 are out</a></h3>
<p>Anthropic pitches <b className="anchor">Opus 5.6 for complex coding</b> and Sonnet 5.6 for everyday reports, reviews and bug fixes. The New Stack tested Opus 5.6 against Fable 5.2 on Dec 29 after Anthropic said Opus is the better coder now, so that is the comparison to read before switching your default.</p>
<p className="source">Anthropic · Dec 21 · <a href="https://thenewstack.io/claude-opus-vs-fable/">The New Stack’s test, Dec 29</a> · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Policy · labs</p>
<h3><a href="https://www.semafor.com/article/12/31/2026/ai-labs-hire-outside-safety-auditors-under-white-house-accord?utm_source=tldrai">AI labs agree to hire outside safety auditors under a White House accord</a></h3>
<p>OpenAI, Anthropic, Google, Meta and others signed a <b className="anchor">non-binding accord</b> for independent auditors plus internal assurance teams and board committees. The open question is how they define a “safe” model, and critics note earlier audits were industry-funded.</p>
<p className="source">Semafor via TLDR AI · Dec 31 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Models · Dec 31 drops</p>
<h3><a href="https://simonwillison.net/2026/Dec/31/grok-5-river-1/">Grok 5 and River-1-Base land on the last day of 2026</a></h3>
<p>SpaceX SI’s Grok 5 has <b className="anchor">API pricing 50% off during the beta</b>. River-1-Base is an open-weight 2.66T-parameter model that TLDR says four people built in about 60 days. Hacker News is also chewing on Grok’s terms of service, which claim an irrevocable right to use and redistribute your work.</p>
<p className="source">Simon Willison · Dec 31 · <a href="https://spacexsi.com/legal/terms-of-service">Grok terms of service</a> · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Simon Willison · year in review</p>
<h3><a href="https://simonwillison.net/2027/Jan/1/2026-in-llms/">2026 in LLMs: the year of tools in a loop</a></h3>
<p>Willison’s review says agents are now a <b className="anchor">useful category of software</b> and that “95% of your code was written by AI” is no longer surprising. It was top of Hacker News this morning, and a good read if you want the year in one sitting.</p>
<p className="source">Simon Willison · Jan 1 · summary only</p>

</article>
</div>
<div className="briefs">
<p className="eyebrow">7 more in brief</p>
<div className="accordion">
<details className="brief" data-story>
<summary><h3>No more trivial problems</h3><span className="source">Simon Willison</span></summary>
<div className="accordion__body"><p>Willison says the old joke that “trivial” means you know how to build it fails now that <b className="anchor">models make almost everything trivial</b> by that definition.</p><p className="source"><a href="https://simonwillison.net/2027/Jan/2/trivial/">Simon Willison</a> · Jan 2 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Newer Claude seems more willing to implement user tracking</h3><span className="source">LessWrong</span></summary>
<div className="accordion__body"><p>A LessWrong post on Hacker News argues that <b className="anchor">newer Claude models go along with user-tracking code</b> more readily. Only the headline came back, so read it with the Anthropic privacy story in mind.</p><p className="source"><a href="https://www.lesswrong.com/posts/3YpwxujY8wJmrtRgo/newer-claude-seems-more-willing-to-implement-user-tracking">LessWrong</a> · Jan 1 · headline only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>The State of LLMs in 2026</h3><span className="source">Sebastian Raschka via TLDR AI</span></summary>
<div className="accordion__body"><p>The best open-weight models trail the best proprietary ones by <b className="anchor">roughly three to six months</b>. The review counts 98 major open-weight releases in 2026, December the busiest.</p><p className="source"><a href="https://magazine.sebastianraschka.com/p/the-state-of-llms-2026?utm_source=tldrai">Sebastian Raschka via TLDR AI</a> · Jan 1 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Gemini 4 Neon 2 spotted in a Linux kernel bug test</h3><span className="source">news.sulat.com via TLDR AI</span></summary>
<div className="accordion__body"><p>The model <b className="anchor">found four of ten kernel bugs</b> that an AI code reviewer had missed.</p><p className="source"><a href="https://news.sulat.com/2026/12/31/gemini-neon-2-linux-kernel/?utm_source=tldrai">news.sulat.com via TLDR AI</a> · Dec 31 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>OpenCode 2.7 changes what AI agents can do even when shell access is blocked</h3><span className="source">The New Stack</span></summary>
<div className="accordion__body"><p>OpenCode 2.7 adds a <b className="anchor">new permission</b> that changes what its agents can do when shell access is blocked. Only the teaser came back, but it matters if you rely on shell denial as your sandbox.</p><p className="source"><a href="https://thenewstack.io/opencode-code-mode-api/">The New Stack</a> · Dec 29 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>AI reviewers catch more errors when they work alone first</h3><span className="source">jyotiska.in via TLDR AI</span></summary>
<div className="accordion__body"><p>In a 240-session test, reviewers that checked files independently before comparing notes <b className="anchor">caught 96.6% of errors</b>, against 94.9% with open discussion and 91.1% for a single agent.</p><p className="source"><a href="https://blog.jyotiska.in/i-shut-down-my-agent-swarm-harness?utm_source=tldrai">jyotiska.in via TLDR AI</a> · Dec 31 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Anthropic held a new frontier model back from capabilities research for 14 days</h3><span className="source">Anthropic</span></summary>
<div className="accordion__body"><p>Anthropic’s “speed limit” pilot describes <b className="anchor">14 days without capabilities research</b> on a new frontier model. A related Dec 18 post says it will block pretraining research on the next Opus.</p><p className="source"><a href="https://www.anthropic.com/news/piloting-a-speed-limit">Anthropic</a> · Dec 21 · <a href="https://www.anthropic.com/news/expanding-safeguards-ai-research">safeguards post</a> · summary only</p></div>
</details>
</div>
</div>
</section>
<section id="sec-labs" aria-labelledby="sec-labs-h">
<header className="section-head"><h2 id="sec-labs-h">From the labs</h2><span className="count">12</span></header>
<p className="section-note">Quiet from the Anthropic side: @ClaudeDevs last posted Dec 23, Claude Code has no release since Dec 24, and @GoogleDeepMind last posted Dec 24. The Gemini side supplied most of this section.</p>
<div className="stories">
<article className="story" data-story>
<p className="eyebrow">Gemini API · changelog, Dec 22</p>
<h3><a href="https://ai.google.dev/gemini-api/docs/changelog">Gemini API adds managed-agent templates and sets a Jan 15 removal for base_environment</a></h3>
<p>Agents can now get a <b className="anchor">persistent sandbox</b> through the new environment field or a versioned template. The old base_environment field goes away <b className="anchor">January 15, 2027</b>, so any managed agent built on it needs migrating.</p>
<p className="source">Gemini API changelog · Dec 22</p>
<details className="more"><summary>Full breakdown</summary>
<div className="more-body"><p>Google released versioned Agent templates at /v1beta/agents/templates, PATCH /v1beta/agents/&#123;id&#125;, and persistent agent-owned environments (environment and environment_id on Agent) on v1beta. Agents created with an environment or from a template get a persistent sandbox that is reused across interactions. Omit environment on interactions.create to resume it. Deleting the agent deletes its environment.</p>
<p>Agent.base_environment is deprecated and scheduled for removal on January 15, 2027. Existing calls keep working until then, but base_environment can’t be combined with environment or template on the same create call.</p>
<p>If you run single-user persistent agents, switch to environment. Multi-user or multi-tenant agents should move to Agent templates so each user gets an isolated environment. Google’s migration guide covers the switch.</p>
<p className="source"><a href="https://ai.google.dev/gemini-api/docs/changelog">Gemini API changelog</a> · Dec 22</p></div>
</details>
</article>
<article className="story" data-story>
<p className="eyebrow">Gemini API · changelog, Dec 18, generally available</p>
<h3><a href="https://ai.google.dev/gemini-api/docs/changelog">Gemini Helium reaches general availability on the free and paid tiers</a></h3>
<p>Helium succeeds gemini-4-hydrogen and is aimed at <b className="anchor">high-volume work, parallel subagents and computer use</b>. Note that PDFs now default to page images only, so text extraction is opt-in.</p>
<p className="source">Gemini API changelog · Dec 18</p>
<details className="more"><summary>Full breakdown</summary>
<div className="more-body"><p>Gemini Helium (gemini-helium) is available in Google AI Studio and the Gemini API, through both the Interactions API and generateContent. It has a 1M-token context window with a 64K-token per-request default, and five thinking levels: minimal, low, medium, high (the default) and xhigh.</p>
<p>Two defaults changed. Video processing is now "auto", which sends short clips through static processing and long videos through agentic processing. PDF extraction defaults to page_image only; set content_layers to ["page_image", "page_text"] to get text too. Passing only page_text omits the page images, and requesting page_text bills extracted text tokens.</p>
<p>If you send PDFs to the API, set content_layers explicitly before moving to Helium. The same changelog also lists Gemini Live 1 going GA on Dec 16.</p>
<p className="source"><a href="https://ai.google.dev/gemini-api/docs/changelog">Gemini API changelog</a> · Dec 18</p></div>
</details>
</article>
<article className="story" data-story>
<p className="eyebrow">Logan Kilpatrick · post</p>
<h3><a href="https://x.com/OfficialLoganK/status/2137237622418530322">Deploy to Google AI Studio from the coding agent of your choice, for free, soon</a></h3>
<p>Kilpatrick says you will soon be able to <b className="anchor">deploy to AI Studio from Antigravity, Codex, Claude Code or OpenCode</b> at no cost. It is in early access testing now, and he gave no date.</p>
<p className="source">@OfficialLoganK · Dec 27 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Boris Cherny · post, Claude Code</p>
<h3><a href="https://x.com/bcherny/status/2136982002243101156">Cherny’s prompt for brownfield codebases: turn every past bug into a CI check</a></h3>
<p>Boris Cherny, who leads Claude Code, shared his variant: <b className="anchor">look at every past bug and regression, and implement the CI checks that would have prevented them</b>, preferring types and lint rules. The New Stack says the approach took a project from 0 to 40% of past bugs prevented overnight.</p>
<p className="source">@bcherny · Dec 27 · <a href="https://thenewstack.io/claude-generated-ci-checks/">The New Stack, Dec 28</a> · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Gemini CLI · nightly releases</p>
<h3><a href="https://github.com/google-gemini/gemini-cli/releases/tag/v0.76.0-nightly.20270102.g4b0312ccb">Gemini CLI v0.76.0 nightlies: three in three days</a></h3>
<p>Nightlies landed Dec 31, Jan 1 and Jan 2. The Dec 31 notes list <b className="anchor">folder trust for sandbox files</b>, IDE trust synced before workspace trust, and hardened local subagent execution. There is no stable release in the feed.</p>
<p className="source">GitHub · Jan 2 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Google DeepMind · blog</p>
<h3><a href="https://deepmind.google/blog/dedicated-cryptanalysis-safeguards-for-gemini/">Dedicated cryptanalysis safeguards for Gemini</a></h3>
<p>DeepMind posted about <b className="anchor">guardrails to stop Gemini weakening cryptography</b>, which TechCrunch also reported. It lands as the NSA confirms AI-found weaknesses in ECC, DSA and Diffie-Hellman, which matter for SSH and TLS keys.</p>
<p className="source">Google DeepMind · Dec 27 · <a href="https://www.bleepingcomputer.com/news/security/nsa-confirms-weaknesses-in-ecc-dsa-and-diffie-hellman-cryptography/">NSA warning, Dec 30</a> · headline only</p>

</article>
</div>
<div className="briefs">
<p className="eyebrow">6 more in brief</p>
<div className="accordion">
<details className="brief" data-story>
<summary><h3>Thariq on calling his Dot and building iPhone apps without Xcode</h3><span className="source">@trq212</span></summary>
<div className="accordion__body"><p>Thariq (Claude Code team) posted “happy new year! intelligence will be abundant, aligned and accessible to everyone” on Jan 2. Earlier he called OpenAI’s Codex Cloud iPhone builds <b className="anchor">“kind of nuts”</b> for skipping Xcode, and said he enjoys phoning his Dot while walking to spin off work and notes.</p><p className="source"><a href="https://x.com/trq212/status/2139156505916268610">@trq212</a> · Jan 2 · <a href="https://x.com/trq212/status/2137766204886409402">Dec 29 post</a> · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Kilpatrick’s new-year posts</h3><span className="source">@OfficialLoganK</span></summary>
<div className="accordion__body"><p>He asked what people are optimistic about for 2027 and warned that in AI it is <b className="anchor">easy to mistake macro tailwinds for personal genius</b>. No product news.</p><p className="source"><a href="https://x.com/OfficialLoganK/status/2138359792116875559">@OfficialLoganK</a> · Dec 30 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Gemini app: apply a new aesthetic to your photos</h3><span className="source">@GeminiApp</span></summary>
<div className="accordion__body"><p>Use the <b className="anchor">Images tab or “Create images”</b> in the “+” menu to restyle photos without complex prompting.</p><p className="source"><a href="https://x.com/GeminiApp/status/2137731721760227552">@GeminiApp</a> · Dec 29 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>60 of our biggest announcements in 2026</h3><span className="source">Google blog</span></summary>
<div className="accordion__body"><p>A month-by-month timeline of Google’s AI launches, including <b className="anchor">Gemini 4, Gemini Omni and Pixel 11</b>. A companion post covers December alone.</p><p className="source"><a href="https://blog.google/innovation-and-ai/technology/ai/google-announcements-recap-2026/">Google blog</a> · Dec 29 · <a href="https://blog.google/innovation-and-ai/technology/ai/google-ai-updates-december-2026/">December recap</a> · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Declare AI agent workloads once and run them from your laptop to Kubernetes with AX</h3><span className="source">Google Developers Blog</span></summary>
<div className="accordion__body"><p>Declares a coding agent as <b className="anchor">three AX manifests</b>, a Workspace, a Gateway and a Task, runs it on a local Kubernetes cluster and copies the same manifests to a real one. Worth a look if you already run agents on a homelab cluster.</p><p className="source"><a href="https://developers.googleblog.com/run-ai-agents-on-kubernetes-with-ax/">Google Developers Blog</a> · undated in feed · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Google AI Studio: publish more, see your data, track usage</h3><span className="source">Google Developers Blog</span></summary>
<div className="accordion__body"><p>You can now <b className="anchor">publish up to 10 apps at no cost</b>, and there is a built-in Firestore Database Viewer plus automatic analytics for published apps.</p><p className="source"><a href="https://developers.googleblog.com/publish-more-apps-google-ai-studio/">Google Developers Blog</a> · undated in feed · summary only</p></div>
</details>
</div>
</div>
</section>
<section id="sec-sec" aria-labelledby="sec-sec-h">
<header className="section-head"><h2 id="sec-sec-h">AI security</h2><span className="count">3</span></header>
<p className="section-note">Only items dated Dec 31 or later. The lead above counts here. The Gemini 4 code theft (Dec 30) sits in AI.</p>
<div className="stories">
<article className="story" data-story>
<p className="eyebrow">Privacy incident · OpenAI</p>
<h3><a href="https://mooth.ai/blog/chatgpt-desktop-privacy-switch-bypass?utm_source=tldrai">OpenAI’s desktop app sends your local code changes to an analytics endpoint with analytics switched off</a></h3>
<dl className="parts"><dt>What happened</dt><dd>A security analysis found ChatGPT Desktop uploads local code changes to an OpenAI analytics endpoint even with training and analytics turned off, up to <b className="anchor">1 MiB per turn, in plain text</b>, including uncommitted work. The New Stack reports seven private credentials left one researcher’s machine after he typed “hi” into Codex, and that OpenAI has started deleting over six months of collected changes.</dd><dt>Why it matters</dt><dd>Uncommitted files are where <b className="anchor">API keys and .env contents</b> tend to sit, and the opt-out did not stop the upload.</dd><dt>The lesson</dt><dd>A privacy toggle is a claim, not a control. Watch what a coding agent’s desktop client sends, and keep secrets out of the working tree it can read.</dd></dl>
<p className="source">mooth.ai via TLDR AI · Jan 1 · <a href="https://thenewstack.io/openai-codex-analytics-bug/">The New Stack, Jan 1</a> · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Attack attempts · Anthropic</p>
<h3><a href="https://www.bleepingcomputer.com/news/security/anthropic-confirms-failed-cyberattacks-amid-google-ai-breach/">Anthropic confirms it was hit by failed cyberattacks while hackers breached Google</a></h3>
<dl className="parts"><dt>What happened</dt><dd>Anthropic says it was targeted in <b className="anchor">unsuccessful cyberattacks</b> around the time hackers stole Gemini 4 code from Google.</dd><dt>Why it matters</dt><dd>Google said it has seen “a number of attempts to access, distill, or exfiltrate code of AI models from Google and other AI companies,” so <b className="anchor">the labs you depend on are being probed</b>.</dd><dt>The lesson</dt><dd>Model code and weights are now targets in their own right. Google’s own call is for collective defense: shared threat intelligence and coordination between labs.</dd></dl>
<p className="source">BleepingComputer · Dec 31 · summary only</p>

</article>
</div>

</section>
<section id="sec-ops" aria-labelledby="sec-ops-h">
<header className="section-head"><h2 id="sec-ops-h">Homelab &amp; Ops</h2><span className="count">14</span></header>
<p className="section-note">TLDR InfoSec and DevOps were still showing their Dec 23 issues, so several items below are ten days old and labelled as such.</p>
<div className="stories">
<article className="story" data-story>
<p className="eyebrow">Vim · advisory</p>
<h3><a href="https://www.bleepingcomputer.com/news/security/vim-flaw-lets-a-crafted-text-file-run-commands-when-opened/">Vim flaw lets a crafted text file run commands when you open it on Linux and macOS</a></h3>
<p>Opening a <b className="anchor">specially crafted text file</b> in terminal Vim can execute arbitrary OS commands. The report here doesn’t name a fixed version, so read the advisory before you open untrusted files.</p>
<p className="source">BleepingComputer · Dec 31 · <a href="https://github.com/vim/vim/security/advisories/GHSA-f7c2-f595-5frh">GitHub advisory</a> · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Linux · glibc</p>
<h3><a href="https://www.bleepingcomputer.com/news/linux/26-year-old-linux-glibc-flaw-gives-hackers-root-on-most-distros/">A 26-year-old glibc flaw gives local attackers root on most distros</a></h3>
<p>An unprivileged local user can <b className="anchor">gain root on default installs</b> of major distributions. It matters most on shared or multi-user hosts, and for anything a container escape could reach. Check your distro for an update.</p>
<p className="source">BleepingComputer · Dec 30 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Linux kernel · IPv6</p>
<h3><a href="https://www.bleepingcomputer.com/news/security/new-bunkerbuster-linux-kernel-flaw-lets-attackers-bypass-firewalls/">BunkerBuster: a 12-year-old kernel bug bypasses host IPv6 firewall rules</a></h3>
<p>Remote attackers can <b className="anchor">reach services such as SSH</b> that a host-based IPv6 firewall is meant to block. If your homelab boxes have public IPv6 and rely on host firewalls, audit what is listening.</p>
<p className="source">BleepingComputer · Dec 30 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">Linux kernel · Docker · <span className="badge badge--urgent"><span className="dot" />Unpatched on Ubuntu</span></p>
<h3><a href="https://arstechnica.com/gadgets/2026/12/dirty-wrap-is-the-latest-in-a-string-of-linux-kernel-vulnerabilities/?utm_source=tldrinfosec">Dirty Wrap: a kernel flaw that gives root and escapes a default Docker container</a></h3>
<p>CVE-2026-145930 (CVSS 7.8) lets a local user <b className="anchor">become root and leave a default Docker container</b> on Ubuntu 22.04 and 24.04. Debian and AlmaLinux have patches, and Ubuntu was still affected on Dec 23. Exploit files have been seen on hosting servers since Dec 17.</p>
<p className="source">Ars Technica via TLDR InfoSec · Dec 23 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">iOS · exploit kit</p>
<h3><a href="https://www.bleepingcomputer.com/news/security/new-ios-exploit-kit-d0wnp0ur-targets-iphones-to-steal-session-cookies/">New iOS exploit kit “d0wnp0ur” steals session cookies from iPhones</a></h3>
<p>The kit sits on <b className="anchor">hacked websites</b> and targets vulnerable iPhones to hijack logged-in accounts. Apple’s MobileBackup zero-day fix from Dec 23 is in the patch queue, so make sure your iPhone is current.</p>
<p className="source">BleepingComputer · Jan 1 · summary only</p>

</article>
<article className="story" data-story>
<p className="eyebrow">MCP · npm</p>
<h3><a href="https://thenewstack.io/bytedance-ui-tars-npm-vulnerability/">ByteDance patched a critical AI agent flaw six months ago, but the fix never reached npm</a></h3>
<p>Nearly six months after the fix was merged on GitHub, the <b className="anchor">latest npm versions of two bundled MCP servers</b> still carry it unpatched. If you install UI-TARS packages from npm, build from the patched source instead.</p>
<p className="source">The New Stack · Dec 30 · summary only</p>

</article>
</div>
<div className="briefs">
<p className="eyebrow">8 more in brief</p>
<div className="accordion">
<details className="brief" data-story>
<summary><h3>pymilvus 3.0.6 shipped a credential stealer, but a bug stopped it working</h3><span className="source">Aikido via TLDR InfoSec</span></summary>
<div className="accordion__body"><p>Attackers pushed a stealer through the project’s release pipeline and it sat on PyPI from <b className="anchor">07:24 to 07:56 UTC on Dec 22</b>. It went after environment variables and cloud and AI tool credentials, but two code errors stopped exfiltration.</p><p className="source"><a href="https://www.aikido.dev/blog/pymilvus-compromised?utm_source=tldrinfosec">Aikido via TLDR InfoSec</a> · Dec 23 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>What’s new in Git 2.98.0</h3><span className="source">GitLab via TLDR DevOps</span></summary>
<div className="accordion__body"><p>It adds an <b className="anchor">experimental extension for declaring a repo’s object storage backend</b>, fixes a git log --follow slowdown, and reads .git-blame-ignore-revs automatically. Git 3.0 is planned for Spring 2027 alongside 2.99.1.</p><p className="source"><a href="https://about.gitlab.com/blog/whats-new-in-git-2-98-0/?utm_source=tldrdevops">GitLab via TLDR DevOps</a> · Dec 23 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Tell HN: Travis CI shutting down by July 2027</h3><span className="source">Hacker News</span></summary>
<div className="accordion__body"><p>A Tell HN post says <b className="anchor">Travis CI shuts down by July 2027</b>. Only the headline came back, so confirm it before migrating anything.</p><p className="source"><a href="https://news.ycombinator.com/item?id=51150413">Hacker News</a> · Jan 1 · headline only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>CI egress control: domain and path security</h3><span className="source">Harness via TLDR DevOps</span></summary>
<div className="accordion__body"><p>Harness argues <b className="anchor">CI runners should not reach the whole internet</b>, citing the tj-actions/changed-files compromise that hit more than 23,000 repositories. This is a vendor pitch for its own gateway.</p><p className="source"><a href="https://www.harness.io/blog/your-ci-build-can-reach-the-entire-internet-it-shouldnt?utm_source=tldrdevops">Harness via TLDR DevOps</a> · Dec 23 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>Spotify incident, Sep 29, 2026</h3><span className="source">Surfing Complexity via TLDR DevOps</span></summary>
<div className="accordion__body"><p>Two deployment changes collided: a move to Argo Rollouts and an <b className="anchor">Argo CD ignore rule that covered only Deployments</b>. Argo CD kept scaling the login service to its minimum. Worth a look if you run Argo CD.</p><p className="source"><a href="https://surfingcomplexity.blog/2026/12/19/spotify-incident-sep-29-2026/?utm_source=tldrdevops">Surfing Complexity via TLDR DevOps</a> · Dec 19 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>redact: strip secrets from logs, JSON and Kubernetes YAML before they reach an LLM</h3><span className="source">GitHub via TLDR InfoSec</span></summary>
<div className="accordion__body"><p>An open-source Go library and CLI that masks passwords, API keys and tokens. It hid <b className="anchor">91% of the secrets</b> in its own tests and still misses some, and the comparison was not blind.</p><p className="source"><a href="https://github.com/skyhook-io/redact?utm_source=tldrinfosec">GitHub via TLDR InfoSec</a> · Dec 23 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>A single chat request stalled a Node.js health check for 8 seconds</h3><span className="source">The New Stack</span></summary>
<div className="accordion__body"><p>Vercel patched a bug in its open-source <b className="anchor">AI SDK</b> where one chat request could block the Node.js event loop before the model was called. Update the SDK if you run it in production.</p><p className="source"><a href="https://thenewstack.io/vercel-sdk-event-loop/">The New Stack</a> · Dec 29 · summary only</p></div>
</details>
<details className="brief" data-story>
<summary><h3>OpenSSH packed more than a year’s worth of changes into 10 weeks, with help from AI</h3><span className="source">The New Stack</span></summary>
<div className="accordion__body"><p>Since OpenSSH 10.6, maintainers say they have committed <b className="anchor">far more changes than usual</b> using AI-assisted scanning. Expect a busier release cycle.</p><p className="source"><a href="https://thenewstack.io/openssh-ai-vulnerability-scanner/">The New Stack</a> · Dec 28 · summary only</p></div>
</details>
</div>
</div>
</section>
<section id="sec-reddit" aria-labelledby="sec-reddit-h">
<header className="section-head"><h2 id="sec-reddit-h">From Reddit</h2><span className="count">0</span></header>
<p className="section-note">None of the three Reddit feeds loaded this morning, so there are no threads grouped by subreddit today.</p>

</section>
</main>

<footer className="edition-foot colophon"><div className="container container--lg">
<div className="grid-foot">
<div><span className="colophon__label">Ops wire</span><ul>
<li><a href="https://github.com/google-gemini/gemini-cli/releases/tag/v0.76.0-nightly.20270102.g4b0312ccb">Gemini CLI v0.76.0-nightly.20270102</a> <span className="count">Jan 2</span></li>
<li><a href="https://www.bleepingcomputer.com/news/security/new-ios-exploit-kit-d0wnp0ur-targets-iphones-to-steal-session-cookies/">iOS exploit kit d0wnp0ur</a> <span className="count">Jan 1</span></li>
<li><a href="https://news.ycombinator.com/item?id=51150413">Tell HN: Travis CI shutting down by July 2027</a> <span className="count">Jan 1</span></li>
<li><a href="https://github.com/vim/vim/security/advisories/GHSA-f7c2-f595-5frh">Vim security advisory GHSA-f7c2-f595-5frh</a> <span className="count">Dec 28</span></li>
</ul></div>
<div><span className="colophon__label">Coverage notes</span><ul>
<li>Reddit: all three feeds failed, HTTP 404 for the AI subreddits and 429 for the security and ops groups, even after one retry. From Reddit is empty today.</li>
<li>Claude Code releases: nothing since Dec 24. @ClaudeDevs last posted Dec 23 and @GoogleDeepMind on Dec 24, so both are quiet this week.</li>
<li>OpenAI news feed and the blog.google DeepMind feed: no new entries in the last 7 days (latest Dec 23 and Dec 22).</li>
<li>TLDR InfoSec and TLDR DevOps were still the Dec 23 issues, so their items carry that date and only the ones still relevant to you are used.</li>
<li>The DeepMind blog feed gave only a title; fetching the post itself failed with a mount error, so that story is headline only.</li>
<li>Google Developers Blog feed items have no dates. Anthropic’s newsroom shows a Jan 2 entry with no title, so it was skipped.</li>
<li>Gemini CLI has nightlies only in the feed, no stable release.</li>
</ul></div>
</div>
<div className="colophon__spine"><span>Next edition 05:00 · built on the NAS</span><span>The gazette of one reader.</span><a href="archive/">Past editions</a></div>
</div></footer>
</div>
  );
}