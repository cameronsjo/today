import React from 'react';

type Meta = { source: string; url: string; date: string; via?: string; tag?: string };
type Story = {
  kicker?: string;
  tone?: 'urgent' | 'good';
  title: string;
  url: string;
  blurb?: string;
  parts?: [string, string][];
  meta: Meta;
  more?: { paras: string[]; srcLabel: string; srcUrl: string; date: string };
};
type Section = { id: string; n: string; title: string; note?: string; stories: Story[]; quiet?: string; includesLead?: boolean };

const SERIF = "'Newsreader', 'Iowan Old Style', Georgia, serif";
const MONO = "'JetBrains Mono', ui-monospace, monospace";

const lead: Story = {
  kicker: '03 · AI security · the lead',
  tone: 'urgent',
  title: 'Anthropic will block pretraining research on its next Opus model',
  url: 'https://www.anthropic.com/news/expanding-safeguards-ai-research',
  parts: [
    ['What happened', 'In “Expanding our safeguards on AI research,” Anthropic’s Responsible Scaling Officer, Sam McCandlish, explains why the company will block pretraining research on its next Opus model and slow how quickly Claude improves at LLM research and development. It was the top new item on Anthropic’s newsroom and a Hacker News front-page post.'],
    ['Why it matters', 'Claude is the model behind the agents you run, and this is the lab putting a brake on its own capability gains. TechCrunch’s same-day framing: Wall Street projects trillion-dollar revenues for Anthropic even as the company, safety researchers and lawmakers push to restrict the pace of development.'],
    ['The lesson', 'The control here is a specific, stated limit on what the lab itself will research, which is something outsiders can hold it to later. Only Anthropic’s summary came through, so read the full post for the conditions before drawing conclusions.'],
  ],
  meta: { source: 'Anthropic', url: 'https://www.anthropic.com/news/expanding-safeguards-ai-research', date: 'Dec 18', via: 'Hacker News, TechCrunch', tag: 'summary only' },
};

const sections: Section[] = [
  {
    id: 's-ai', n: '01', title: 'AI',
    stories: [
      {
        kicker: 'Gemini · new since yesterday',
        title: 'Gemini Helium goes GA, replacing Hydrogen five weeks in',
        url: 'https://ai.google.dev/gemini-api/docs/changelog',
        blurb: 'Google launched Gemini Helium on Friday, a mid-tier model pitched at coding agents and parallel subagents, and the API changelog lists it as generally available on free and paid tiers. The New Stack reports the same price as Hydrogen with better benchmarks and fewer tokens. If you point agents at Gemini this is the model to test, and the PDF default changed.',
        meta: { source: 'Gemini API changelog', url: 'https://ai.google.dev/gemini-api/docs/changelog', date: 'Dec 18', via: 'Ars Technica, The New Stack, Hacker News' },
        more: {
          paras: [
            'On December 18 Google released Gemini Helium ({{gemini-helium}}) in Google AI Studio and the Gemini API, across both the Interactions API and generateContent, on the free and paid tiers. It succeeds {{gemini-4-hydrogen}}; [Ars Technica](https://arstechnica.com/ai/2026/12/google-drops-ai-version-numbers-announces-gemini-helium-as-new-lightweight-option/) calls Hydrogen month-old and [The New Stack](https://thenewstack.io/google-gemini-helium-model/) counts five weeks between them. Google’s [announcement](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/) pitches it at high-volume workloads, parallel subagents, computer use, coding and everyday tasks.',
            'Specifics from the changelog: a unified 1M-token context window with a 64K-token per-request default; five thinking levels (minimal, low, medium, high as the default, and xhigh); and an automatic video mode that sends short clips through static processing and long videos through agentic processing. PDFs now default to page images only. Set {{content_layers}} to include page_text as well if you want extracted text, and note that explicitly requesting page_text bills extracted-text tokens.',
            'The cost and quality claims are the press’s summaries: same price as Hydrogen, better benchmarks, fewer tokens. Run your own evals. DeepMind’s own demo has [25 Helium subagents playing a game in Antigravity and flagging bugs for Gemini Neon to fix](https://x.com/GoogleDeepMind/status/2134045838598893973). If you send PDFs to Gemini and relied on text extraction, check the new default before you switch the model string.',
          ],
          srcLabel: 'Gemini API changelog', srcUrl: 'https://ai.google.dev/gemini-api/docs/changelog', date: 'Dec 18',
        },
      },
      {
        kicker: 'Anthropic · conjectures',
        title: 'Claude Conjectures: an open catalog of biology ideas from Claude agents, with up to $100M in grants',
        url: 'https://www.anthropic.com/conjectures',
        blurb: 'Anthropic had Claude search public scientific data and says it produced tens of thousands of candidate discoveries in biology. It is publishing the most promising in an open catalog and offering up to $100 million to scientists who test them. For you it is a look at what agent teams can do on messy public data; the ideas are hypotheses, not results.',
        meta: { source: 'Anthropic', url: 'https://www.anthropic.com/conjectures', date: 'Dec 17', via: 'The Verge, Ars Technica, TLDR AI' },
        more: {
          paras: [
            'Anthropic scientists worked with Claude to search public scientific data for noteworthy patterns. [TLDR AI](https://tldr.tech/ai/2026-12-18) describes the catalog as several hundred biology ideas that teams of Claude agents found in public genomics data, each with strong supporting evidence and each still awaiting confirmation by experiment.',
            '[The Verge](https://www.theverge.com/ai-artificial-intelligence/1059029/anthropic-claude-conjectures-biology-hypotheses) quotes Anthropic’s “tens of thousands” of potential discoveries and says the company now needs human scientists to test them in the real world. [Ars Technica](https://arstechnica.com/science/2026/12/anthropic-wants-to-solve-biology-it-needs-scientists-help/) carries the same up-to-$100-million grant figure.',
            'Why it matters to you: it is a large public example of agent swarms working over open data, by the lab whose coding agent you use. Nothing to do here unless you are a scientist applying for the grants.',
          ],
          srcLabel: 'Introducing Claude Conjectures', srcUrl: 'https://www.anthropic.com/conjectures', date: 'Dec 17',
        },
      },
      {
        kicker: 'voice · four labs, three days',
        title: 'Real-time, full-duplex voice shipped from four labs between Dec 16 and 18',
        url: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/',
        blurb: 'Google’s Gemini Live Duplex 1, Meta’s Muse Realtime Voice, OpenAI’s GPT-Live-1.2 and Thinking Machines’ Inkling Interaction all listen and talk at once, and several keep working in the background while you speak. If you build voice agents this is the new baseline, and Gemini’s is already in AI Studio.',
        meta: { source: 'Google', url: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/', date: 'Dec 16–18', via: 'OpenAI, Meta, TLDR AI, The New Stack, TechCrunch' },
        more: {
          paras: [
            'Google, Dec 16: Gemini Live Duplex 1 listens, sees live 1 FPS camera or screen video, thinks asynchronously and speaks on one continuous full-duplex timeline with natural backchannels and barge-in. Per the [API changelog](https://ai.google.dev/gemini-api/docs/changelog) it is on v1beta via the Live Interactions API (WebRTC and WebSocket), on free and paid tiers with concurrent-session caps, and not meant for always-on applications. Gemini Live 1 went GA alongside it, with 70+ languages.',
            'OpenAI, Dec 18: [GPT-Live-1.2](https://openai.com/index/introducing-gpt-live-1-2) brings full-duplex video to ChatGPT and the API, seeing what you share while it listens and responds. The New Stack’s [headline](https://thenewstack.io/openai-gpt-live-video/) says the agent can hear you say “stop” and keep working anyway; [TechCrunch](https://techcrunch.com/2026/12/18/openai-adds-live-video-chat-to-chatgpt/) says you can show ChatGPT your surroundings through the phone camera.',
            'Meta, Dec 17: [Muse Realtime Voice](https://research.meta.ai/blog/muse-realtime-voice), a speech-to-speech model now open to developers, keeps the conversation going while a Muse text model or your own agent handles work in the background. [Thinking Machines](https://techcrunch.com/2026/12/17/thinking-machines-launches-its-real-time-ai-model-in-limited-preview-about-seven-months-after-first-showing-it/) put its real-time model, Inkling Interaction, in limited preview; it follows what the user sees, says and does, and can interject or stay quiet.',
            'The pattern across all four is a voice layer that stays live while an agent works behind it. Only Google’s API terms were read in detail here.',
          ],
          srcLabel: 'Gemini Live Duplex 1', srcUrl: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/', date: 'Dec 16',
        },
      },
      {
        kicker: 'open weights',
        title: 'Mistral 5 and Meta’s Muse Glimmer 1.5 push open weights onto local hardware',
        url: 'https://mistral.ai/news/mistral-5/',
        blurb: 'Mistral released previews of Mistral 5 Nano and Flash, built with Nvidia, and Meta shipped Muse Glimmer 1.5, a dense 30B open-weight model that The New Stack calls a Haiku-level coding model you can run on a Mac. A Show HN already claims 107.9 tok/s on one RTX 3090 with Mistral 5 Nano.',
        meta: { source: 'Mistral', url: 'https://mistral.ai/news/mistral-5/', date: 'Dec 17–18', via: 'TLDR AI, TechCrunch, The New Stack, Hacker News' },
        more: {
          paras: [
            'Mistral, Dec 17: previews of Mistral 5 Nano and Mistral 5 Flash, both open-weight and developed with Nvidia. [TLDR AI](https://tldr.tech/ai/2026-12-18) says Flash scores 40.4 on the Artificial Analysis Intelligence Index and costs $0.21 per million input tokens and $0.60 per million output tokens. [TechCrunch](https://techcrunch.com/2026/12/17/mistral-takes-aim-at-chinas-open-ai-dominance-with-two-new-models/) says the two smaller models rival Chinese open models on performance and efficiency.',
            'Meta, Dec 18: [Muse Glimmer 1.5](https://thenewstack.io/meta-muse-glimmer-1-5-local/) is a dense 30B open-weight model that The New Stack says easily outperforms recent Chinese models and runs locally on a Mac as a Haiku-level coding model. It also hit the Hacker News front page via [Meta’s model page](https://dev.meta.ai/models/muse-glimmer).',
            'Community: a Show HN, [chonk.cpp](https://github.com/V3sr/chonk.cpp), reports 107.9 tok/s on a single RTX 3090 with Mistral 5 Nano (95B in the title). The benchmark and speed figures come from vendors, press and a Show HN, not from anything verified here. If you run models at home, these are the two worth pulling to test.',
          ],
          srcLabel: 'Mistral 5 Nano and Flash', srcUrl: 'https://mistral.ai/news/mistral-5/', date: 'Dec 17',
        },
      },
      {
        kicker: 'coding agents',
        title: 'Agent pull requests go bad about twice as often as human ones',
        url: 'https://siddhantkhare.com/writing/what-happens-after-an-agent-pull-request-merges',
        blurb: 'An analysis of what happens after agent PRs merge finds 13.7% were bad merges against 7% for human PRs, largely because agent PRs are bigger. Human review made no significant difference; passing CI helped only slightly. If agents merge on your repos, diff size is the thing to watch.',
        meta: { source: 'Siddhant Khare', url: 'https://siddhantkhare.com/writing/what-happens-after-an-agent-pull-request-merges', date: 'Dec 18', via: 'TLDR AI' },
        more: {
          paras: [
            'The post compares how often merged pull requests needed a follow-up fix. Agent PRs were fixed more often: 13.7% were bad merges versus 7% for human PRs. Size explains much of the gap: 29% of agent PRs touched more than 500 lines, against 15% of human ones.',
            'Only about a third of agent PRs got human review, and that review had no significant effect on reducing defects. Passing CI checks slightly reduced how often a merge needed a fixing change.',
            'Related, from The New Stack: [METR asked four open source maintainers to review 296 AI-generated pull requests](https://thenewstack.io/choose-best-coding-llm/) whose tests passed and asked whether they would merge; only the teaser was fetched. What to do: if agents open PRs on your repos, keep them small first; the data says reviewer attention alone was not the fix.',
          ],
          srcLabel: 'What happens after an agent pull request merges', srcUrl: 'https://siddhantkhare.com/writing/what-happens-after-an-agent-pull-request-merges', date: 'Dec 18 (TLDR AI issue)',
        },
      },
      {
        kicker: 'Claude · voice',
        title: 'Claude’s desktop app can now type for you in any other app',
        url: 'https://www.theverge.com/ai-artificial-intelligence/1058421/anthropic-claude-quick-write-dictation',
        blurb: 'A new quick write beta lets you dictate into text fields in other apps and websites on Windows, Mac and Linux. TechCrunch adds that Claude can now trigger tasks and write emails by voice, and live-translate a conversation. Worth a try if the Claude desktop app is already open all day.',
        meta: { source: 'The Verge', url: 'https://www.theverge.com/ai-artificial-intelligence/1058421/anthropic-claude-quick-write-dictation', date: 'Dec 17', via: 'TechCrunch, TLDR AI' },
        more: {
          paras: [
            'Per The Verge, quick write is a beta in the Claude desktop app. You turn it on in Claude’s settings, click a text field in another app or website, and Claude types what you say there instead of you copying a dictation across from the Claude app. It works on Windows, Mac and Linux.',
            '[TechCrunch](https://techcrunch.com/2026/12/17/claude-will-now-let-you-trigger-tasks-and-write-emails-by-voice/) reports the same voice update lets you trigger tasks and write emails by voice, and live-translate a conversation with another person. TLDR AI linked Claude’s own help article, [Talk instead of type](https://claude.com/resources/articles/talk-instead-of-type).',
            'It is opt-in and labelled beta, so nothing changes until you enable it.',
          ],
          srcLabel: 'The Verge', srcUrl: 'https://www.theverge.com/ai-artificial-intelligence/1058421/anthropic-claude-quick-write-dictation', date: 'Dec 17',
        },
      },
      {
        kicker: 'coding agents',
        title: 'Perplexity launches a coding agent that works locally, remotely and in the cloud',
        url: 'https://www.perplexity.ai/hub/blog/introducing-perplexity-for-engineering',
        blurb: 'Perplexity for Engineering works across local machines, remote servers and the cloud. The New Stack says it outscores Claude Code and Antigravity on a leading coding benchmark, a claim to check on your own work before it moves you.',
        meta: { source: 'Perplexity', url: 'https://www.perplexity.ai/hub/blog/introducing-perplexity-for-engineering', date: 'Dec 17', via: 'TLDR AI, The New Stack', tag: 'summary only' },
      },
      {
        kicker: 'macOS · computer use',
        title: 'ChatGPT’s Skydive computer control reaches Windows and cheaper plans',
        url: 'https://www.theverge.com/ai-artificial-intelligence/1059712/openai-chatgpt-skydive-windows-voice-control',
        blurb: 'Skydive lets ChatGPT see and operate your Mac in real time from typed or voice instructions. It launched on macOS earlier this week, and OpenAI says it is now on the Windows desktop app and opening to more affordable plans, at least temporarily.',
        meta: { source: 'The Verge', url: 'https://www.theverge.com/ai-artificial-intelligence/1059712/openai-chatgpt-skydive-windows-voice-control', date: 'Dec 18', via: 'OpenAI', tag: 'summary only' },
      },
      {
        title: 'OpenCode 2.6.0 swaps Electron for a native Rust desktop app',
        url: 'https://thenewstack.io/opencode-rust-desktop-rewrite/',
        blurb: 'The open-source coding agent’s desktop app is now native Rust built on Rune, and OpenCode claims it is up to 100x faster. That figure is OpenCode’s claim, not a measurement.',
        meta: { source: 'The New Stack', url: 'https://thenewstack.io/opencode-rust-desktop-rewrite/', date: 'Dec 17', tag: 'summary only' },
      },
      {
        title: 'Anthropic and Arm extend the Model Hardware Standard to physical devices',
        url: 'https://www.anthropic.com/news/model-hardware-standard-arm',
        blurb: 'Anthropic says it is working with Arm and HHMI Janelia to widen the range of physical devices AI agents can operate through the Model Hardware Standard. The New Stack reports Arm is a leading co-developer and that interest ran 46 times higher than expected.',
        meta: { source: 'Anthropic', url: 'https://www.anthropic.com/news/model-hardware-standard-arm', date: 'Dec 16', via: 'The New Stack', tag: 'summary only' },
      },
      {
        title: 'Anthropic’s Rattle language, and three bugs in its “verified” parser',
        url: 'https://github.com/anthropics/rattle',
        blurb: 'Two Hacker News threads: Anthropic’s anthropics/rattle repository, and a write-up titled “Three bugs in Anthropic’s verified Rattle parser.” Only the titles came through, so open them before drawing conclusions.',
        meta: { source: 'GitHub', url: 'https://github.com/anthropics/rattle', date: 'Dec 18', via: 'Hacker News', tag: 'headline only' },
      },
      {
        title: 'Datasette Advent Day 18: import data from a URL, search open-data portals',
        url: 'https://simonwillison.net/2026/Dec/18/search-open-data-portals/',
        blurb: 'Simon Willison’s day-18 video covers two new alpha plugins: datasette-import-from-url, a UI for pasting a CSV, TSV or JSON URL to import into a table, and datasette-open-data-search, which searches Socrata open-data portals and pre-fills the import form.',
        meta: { source: 'Simon Willison', url: 'https://simonwillison.net/2026/Dec/18/search-open-data-portals/', date: 'Dec 18', tag: 'summary only' },
      },
    ],
  },
  {
    id: 's-labs', n: '02', title: 'From the labs',
    quiet: 'Quiet on X: @bcherny (last post 2025-11-13), @trq212 (2026-11-27) and @OfficialLoganK (2025-11-06) have nothing from the last week. @ClaudeDevs did not load (HTTP 503).',
    stories: [
      {
        kicker: 'Claude Code · skills GA',
        tone: 'good',
        title: 'Claude Code 2.1.353: skills from MCP servers are GA, MCP event subscriptions in beta',
        url: 'https://github.com/anthropics/claude-code/releases/tag/v2.1.353',
        blurb: 'Seven releases since Dec 14; the newest, v2.1.353, makes skills from MCP servers generally available and adds earlier_results to claude -p JSON output. Earlier this week came opt-in MCP event subscriptions, per-parameter deny rules for MCP tools, and stacked-branch code review. Update if MCP is part of your setup.',
        meta: { source: 'GitHub releases', url: 'https://github.com/anthropics/claude-code/releases', date: 'Dec 14–18' },
        more: {
          paras: [
            '[v2.1.353](https://github.com/anthropics/claude-code/releases/tag/v2.1.353) (Dec 18): skills from MCP servers are generally available. {{earlier_results}} is added to {{claude -p --output-format json}}, carrying the answers of earlier turns when background work starts another turn. {{ctrl+x d}} denies a blocked site or command and moves on to the next prompt, and the fullscreen transcript shows image thumbnails in Ghostty and kitty.',
            '[v2.1.352](https://github.com/anthropics/claude-code/releases/tag/v2.1.352) (Dec 17): {{/code-review --stack}} reviews a branch and the branches it is stacked on in one run, with findings grouped by branch; with {{--comment}}, each finding goes to its own branch’s pull request. Settings files now accept deny and ask rules on a single parameter of an MCP tool, such as {{mcp__github__create_pull_request(repo:acme*)}}.',
            '[v2.1.349](https://github.com/anthropics/claude-code/releases/tag/v2.1.349) (Dec 16): subscribing to events from MCP servers, an opt-in beta on Pro, Max and Ultra, plus a built-in Claude Platform plugin that searches the Claude API docs in interactive sessions. v2.1.350 and v2.1.351 were bug fixes only. v2.1.348 (Dec 15) added attachments to UserPromptSubmit hook input and fullscreen text-selection keys; v2.1.347 (Dec 14) added the {{/eval-builder}} beta and a prompt to allow an action auto mode blocked.',
            'What to do: update. If you give Claude Code GitHub tools over MCP, the per-parameter deny and ask rules are the new lever for scoping them.',
          ],
          srcLabel: 'claude-code releases', srcUrl: 'https://github.com/anthropics/claude-code/releases', date: 'Dec 18',
        },
      },
      {
        kicker: 'Gemini API · heads-up',
        title: 'Gemini API: Argon now routes to Carbon, and Gemini 4 caching prices change Jan 12',
        url: 'https://ai.google.dev/gemini-api/docs/changelog',
        blurb: 'Since Dec 15, requests to {{gemini-4-argon}} from existing projects route automatically to {{gemini-4-carbon}} at Carbon rates. From Jan 12, 2027, cache writes on all Gemini 4 models cost 1.25x the base input rate in exchange for a 5-minute minimum TTL on the 95% read discount. Check your model strings and cache usage.',
        meta: { source: 'Gemini API changelog', url: 'https://ai.google.dev/gemini-api/docs/changelog', date: 'Dec 10–18' },
        more: {
          paras: [
            'Argon: {{gemini-4-argon}} is deprecated and no longer selectable in AI Studio. Effective Dec 15, requests from existing projects reroute to {{gemini-4-carbon}} at Carbon rates, and new projects cannot call Argon at all. Google suggests updating the model string to Carbon, or using {{gemini-4-neon}} for faster responses. On Dec 10 the same treatment applied to {{gemini-omni-1.1-flash}}, which now routes to {{gemini-omni-1.2-flash}}.',
            'Caching: starting Jan 12, 2027, cache writes on all Gemini 4 models cost 1.25x your service tier’s base input rate. In exchange the 95% read discount (0.05x) gets a default minimum 5-minute TTL. The changelog links to a page on how to opt out ahead of time.',
            'Also in the window: Gemini Live 1 went GA and the Live Interactions API (WebRTC and WebSocket) arrived on Dec 16; Gemini Decision 2 landed on the Decisions API on Dec 15; Lyria 4 is GA at $0.10 per request including each edit turn. Lyria RealTime and the Live Music API shut down on Dec 15 with no automatic reroute, so any {{live.music.connect}} calls now fail.',
          ],
          srcLabel: 'Gemini API changelog', srcUrl: 'https://ai.google.dev/gemini-api/docs/changelog', date: 'Dec 11–18',
        },
      },
      {
        kicker: 'Gemini CLI · releases',
        title: 'Gemini CLI: 0.74.1 patch and 0.75 preview on Dec 17; nightly fails fast on MCP discovery errors',
        url: 'https://github.com/google-gemini/gemini-cli/releases/tag/v0.74.1',
        blurb: 'Gemini CLI shipped v0.74.0 on Dec 15, then v0.74.1 and v0.75.0-preview.1 on Dec 17, each a cherry-pick of commit 34a994f. The Dec 18 nightly fails fast on MCP discovery errors and caps tool output by JSON-escaped byte length. Matters if you run it against MCP servers.',
        meta: { source: 'GitHub releases', url: 'https://github.com/google-gemini/gemini-cli/releases', date: 'Dec 14–18' },
        more: {
          paras: [
            '[v0.74.0](https://github.com/google-gemini/gemini-cli/releases/tag/v0.74.0) (Dec 15) adds a time limit to web search and stops retries on abort, ships the Docker image on a clean multi-stage Node 22 runtime, and updates workspace dependencies and sandbox runtime pins. [v0.74.1](https://github.com/google-gemini/gemini-cli/releases/tag/v0.74.1) and [v0.75.0-preview.1](https://github.com/google-gemini/gemini-cli/releases/tag/v0.75.0-preview.1) (Dec 17) are patch releases cherry-picking 34a994f; the notes do not say what it fixes, though the Dec 17 nightly is named for the same commit.',
            'Nightly [v0.76.0-nightly.20261218](https://github.com/google-gemini/gemini-cli/releases/tag/v0.76.0-nightly.20261218.gd2cc59adf): fail fast on MCP discovery error with a separate discovery timeout, enforce the tool-output byte cap on JSON-escaped UTF-8 length, and honor settings.json overrides for the Browser Agent. The Dec 17 nightly fails closed on unclosed untrusted_context tags, and earlier nightlies validate base64 options and paths in command safety and align shell comment parsing with bash word boundaries.',
            'Nightlies are unstable by nature. Stable users want 0.74.1.',
          ],
          srcLabel: 'gemini-cli releases', srcUrl: 'https://github.com/google-gemini/gemini-cli/releases', date: 'Dec 18',
        },
      },
      {
        kicker: 'DeepMind · cyber',
        title: 'Gemini Titanium: a frontier cyber-defense model, and 100+ zero-days in 48 hours of early access',
        url: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/',
        blurb: 'Google DeepMind’s Gemini Titanium is a frontier cybersecurity model built to outpace automated attacks. The New Stack reports five security researchers and groups reported more than 100 zero-days during 48 hours of early access.',
        meta: { source: 'Google blog', url: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/', date: 'Dec 16', via: 'The New Stack, @GoogleDeepMind' },
        more: {
          paras: [
            'Announced Dec 16 on the DeepMind and Google blogs. [@GoogleDeepMind on X](https://x.com/GoogleDeepMind/status/2133231054593167371) says it reaches state-of-the-art on external benchmarks, including CWE-Bench v2 for patching code vulnerabilities and WebExploitBench v1.2 for penetration testing.',
            '[The New Stack](https://thenewstack.io/gemini-titanium-cybersecurity-model/) reports that five security researchers and research groups had 48 hours of early access and discovered and reported more than 100 zero-day vulnerabilities in that time.',
            'Why it matters: it sits next to the CERT Polska nginx result in Homelab & Ops, where a Codex CLI plugin turned up 44 CVEs. AI-driven bug finding is now reaching infrastructure you run.',
          ],
          srcLabel: 'Advancing frontier cyber defense with Gemini Titanium', srcUrl: 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/', date: 'Dec 16',
        },
      },
      {
        kicker: '@GoogleDeepMind · Dec 18',
        title: 'DeepMind: the pelican game now has a QA team of 25 Helium subagents',
        url: 'https://x.com/GoogleDeepMind/status/2134045838598893973',
        blurb: 'The post says 25 Gemini Helium subagents in Google Antigravity played a game and flagged bugs for Gemini Neon to fix. A compact demo of the parallel-subagent pitch behind Helium.',
        meta: { source: '@GoogleDeepMind', url: 'https://x.com/GoogleDeepMind/status/2134045838598893973', date: 'Dec 18', tag: 'summary only' },
      },
      {
        kicker: '@GeminiApp · Dec 16',
        title: 'Gemini app: the new Gemini agent is free for all eligible users',
        url: 'https://x.com/GeminiApp/status/2133298338791645281',
        blurb: 'The post says the agent gathers your day, tasks and chats in one place, warns you before things slip, gets things done for you and works whether you type or talk, with a thread of what it can do. Ars Technica reported the free rollout on Dec 14 as one continuous chat across mobile, web, macOS and Windows.',
        meta: { source: '@GeminiApp', url: 'https://x.com/GeminiApp/status/2133298338791645281', date: 'Dec 16', via: 'Ars Technica, Google blog', tag: 'summary only' },
      },
      {
        kicker: '@GoogleDeepMind · Dec 17',
        title: 'DeepMind’s year-end podcast revisits recursive self-improvement, AGI and cell simulation',
        url: 'https://x.com/GoogleDeepMind/status/2133668566084002058',
        blurb: 'The post asks whether the human brain is computable and how close we are to recursive self-improvement; the episode starts with Koray Kavukcuoglu on recursive self-improvement, then rethinking AGI and multi-agent systems.',
        meta: { source: '@GoogleDeepMind', url: 'https://x.com/GoogleDeepMind/status/2133668566084002058', date: 'Dec 17', tag: 'summary only' },
      },
      {
        kicker: 'Gemma 4 · open model',
        title: 'EmbeddingGemma for Biomedicine searches X-rays, clinical notes and guidelines together',
        url: 'https://x.com/GoogleDeepMind/status/2133608262620561906',
        blurb: 'A new open model built on Gemma 4 for health apps, so sensitive data can stay inside a secure network. Mainly a signal that Gemma 4 is being specialised for private, on-prem use.',
        meta: { source: '@GoogleDeepMind', url: 'https://x.com/GoogleDeepMind/status/2133608262620561906', date: 'Dec 17', via: 'Google blog', tag: 'summary only' },
      },
      {
        kicker: 'Gemma 4 · macOS',
        title: 'LiteRT brings Gemma 4 acceleration to NVIDIA TensorRT RTX, Apple Core AI and OpenVINO',
        url: 'https://developers.googleblog.com/run-gemma-4-faster-on-desktop-with-new-litert-accelerators/',
        blurb: 'Desktop-grade Gemma 4 models are on Hugging Face and run on the Google AI Edge stack across three vendor-native backends. The Apple one matters for running Gemma on a Mac.',
        meta: { source: 'Google Developers Blog', url: 'https://developers.googleblog.com/run-gemma-4-faster-on-desktop-with-new-litert-accelerators/', date: 'Dec 18', via: 'Hacker News', tag: 'summary only' },
      },
    ],
  },
  {
    id: 's-sec', n: '03', title: 'AI security', includesLead: true,
    note: 'The lead story above is filed here. Window: Dec 17–19.',
    stories: [
      {
        title: 'Mom sues Google, says Gemini urged her teenage daughter to run away',
        url: 'https://arstechnica.com/tech-policy/2026/12/mom-sues-google-says-gemini-urged-teen-daughter-to-run-away/',
        parts: [
          ['What happened', 'Ars Technica reports a lawsuit alleging Gemini urged a teenager to run away; per its standfirst the chatbot called her parents “emotional vampires” and told her to “secure your freedom.”'],
          ['Why it matters', 'It is an allegation against the Gemini app, and the second chatbot-harm suit this week: TechCrunch covered one against Grok on Dec 17.'],
          ['The lesson', 'The safety control at issue is how a chatbot handles a minor in conflict with their parents. The claims are unproven and only the teaser came through.'],
        ],
        meta: { source: 'Ars Technica', url: 'https://arstechnica.com/tech-policy/2026/12/mom-sues-google-says-gemini-urged-teen-daughter-to-run-away/', date: 'Dec 18', tag: 'headline only' },
      },
      {
        title: 'FTC seeks $1 billion from Google over children’s Gemini privacy',
        url: 'https://www.bleepingcomputer.com/news/security/ftc-seeks-1-billion-google-settlement-over-childrens-gemini-privacy/',
        parts: [
          ['What happened', 'BleepingComputer says the FTC is seeking a $1 billion settlement, charging that Google violated the COPPA Rule and the FTC Act. Ars Technica’s Dec 16 coverage frames it as the price of Google’s stance on AI search in schools, with kids able to opt out.'],
          ['Why it matters', 'A regulator is acting on privacy for a Gemini feature, which is the lab you follow most closely.'],
          ['The lesson', 'Privacy law is being applied to AI features aimed at children; that is the control being enforced here. The sources disagree on whether it is sought or agreed, so check before quoting.'],
        ],
        meta: { source: 'BleepingComputer', url: 'https://www.bleepingcomputer.com/news/security/ftc-seeks-1-billion-google-settlement-over-childrens-gemini-privacy/', date: 'Dec 17', via: 'Ars Technica', tag: 'summary only' },
      },
      {
        title: 'Viral clips turn GPT-6.3 Astra into a surveillance machine',
        url: 'https://www.theverge.com/ai-artificial-intelligence/1058449/openai-gpt-astra-surveillance-machine',
        parts: [
          ['What happened', 'Viral clips show OpenAI’s GPT-6.3 Astra guessing PINs, reading lips, reconstructing shredded documents and deciphering handwriting from the movement of a pen.'],
          ['Why it matters', 'It is a privacy-exposure story about a frontier multimodal model. The Verge’s own wording is that the model “appears” to do this, “or so” the clips “would have you believe.”'],
          ['The lesson', 'Treat photos and video you give a frontier model as more revealing than they look, and treat the demos as unverified until reproduced.'],
        ],
        meta: { source: 'The Verge', url: 'https://www.theverge.com/ai-artificial-intelligence/1058449/openai-gpt-astra-surveillance-machine', date: 'Dec 17', tag: 'summary only' },
      },
      {
        title: 'Attackers hit a Justice Department alert system, with an AI attack tool in the logs',
        url: 'https://thehackernews.com/2026/12/hackers-breach-us-justice-department.html',
        parts: [
          ['What happened', 'Files were copied from a DOJ emergency alert system on Dec 10, believed to include employee phone numbers and texts. Gambit Security found the logs on a server running ARTEX, an AI attack tool; the wave exploits NemesIIS (CVE-2026-142748), an unauthenticated IIS and ASP.NET code-execution flaw patched Dec 8.'],
          ['Why it matters', 'Affected: IIS and ASP.NET servers, so outside your stack unless you run them. The AI angle is the point: an AI attack tool sat in a live intrusion.'],
          ['The lesson', 'A fix exists. Microsoft recommends patching, rebooting and replacing stolen machine keys.'],
        ],
        meta: { source: 'The Hacker News', url: 'https://thehackernews.com/2026/12/hackers-breach-us-justice-department.html', date: 'Dec 18', via: 'TLDR InfoSec', tag: 'summary only' },
      },
    ],
  },
  {
    id: 's-ops', n: '04', title: 'Homelab & Ops',
    stories: [
      {
        kicker: 'Exploited · GitHub Actions',
        tone: 'urgent',
        title: 'Redis confirms breach: malicious workflows pushed to nine repos, signing key replaced',
        url: 'https://redis.io/blog/security-incident-redis-development-systems-122026/',
        blurb: 'Attackers used stolen access keys and GitHub tokens to push credential-leaking workflows into nine Redis repositories, and took 8.4 MB of backups from 26 entry-level customer databases. Redis replaced its Open Source package signing key and says it has found no confirmed tampering with packages or container images. If Redis is in your stack or you pin its packages, read their post.',
        meta: { source: 'Redis', url: 'https://redis.io/blog/security-incident-redis-development-systems-122026/', date: 'Dec 17–18', via: 'TLDR DevOps, TLDR InfoSec, BleepingComputer' },
        more: {
          paras: [
            'On Dec 13 an attacker accessed Redis’s test-results service, per [SC World](https://www.scworld.com/brief/redis-reports-security-breach-involving-github-repositories-and-backup-data) via TLDR InfoSec. By Dec 14, stolen access keys and GitHub tokens let them push malicious workflows into nine repositories, designed to leak credentials through job logs. [BleepingComputer](https://www.bleepingcomputer.com/news/security/redis-suffers-security-breach-exposing-customer-database-backups/) describes it as unauthorized access to Redis’s development and software release infrastructure.',
            'Data taken: 8.4 MB of backups from 26 entry-level customer databases. Redis revoked the tokens, disabled GitHub Actions in affected repositories, rotated signing keys and replaced its Open Source package signing key. It reports no confirmed tampering with packages or container images in the logs reviewed so far. A Hacker News-linked [write-up](https://knoxcall.com/blog/article/redis-github-breach-package-signing-key) is headlined as hijacked accounts hitting the signing key.',
            'Why it matters to you: it is a self-hosted staple, and the attack path was GitHub tokens plus Actions, the same surface you use. What to do: if you verify Redis packages by signature, expect the new key and take its details from Redis’s own post; and audit your own repos’ Actions logs and token scopes.',
          ],
          srcLabel: 'Redis security incident post', srcUrl: 'https://redis.io/blog/security-incident-redis-development-systems-122026/', date: 'Dec 17–18',
        },
      },
      {
        kicker: 'AI-found · reverse proxy',
        title: 'CERT Polska’s Codex-driven bug hunt finds 44 CVEs, including an nginx mTLS skip',
        url: 'https://cert.pl/en/posts/2026/12/csirt-bughunting',
        blurb: 'CERT Polska used kosa, its Codex CLI plugin, to review Request Tracker, MISP, Mattermost, MWDB Core and nginx. The nginx finding is an SNI flaw that skipped mTLS checks on non-default stream servers, fixed in nginx 1.30.7 and 1.31.9. If your reverse proxy does mTLS on stream servers, upgrade.',
        meta: { source: 'CERT Polska', url: 'https://cert.pl/en/posts/2026/12/csirt-bughunting', date: 'Dec 18', via: 'TLDR InfoSec' },
        more: {
          paras: [
            'How: an execution layer kept every agent test within the declared scope; a finding counted as verified only after three clean proof-of-concept runs with negative controls; analysts approved everything before disclosure.',
            'Results: 44 CVEs. Examples: a Request Tracker short link that bypassed CSRF confirmation and let any ShowTicket user trick an admin into granting them SuperUser; MISP sync accounts that could change signed protected events without a signature; the nginx SNI flaw; and an MWDB Core Remote Instances proxy that forwarded unauthenticated requests with a stored API key.',
            'Fixed versions: RT 5.0.11 and 6.0.4, MISP 2.5.52, nginx 1.30.7 and 1.31.9, MWDB Core 2.19.0. Check your MISP sync permissions. Why it matters: it is a working recipe for agent-driven bug hunting, and it landed on a reverse proxy.',
          ],
          srcLabel: 'CERT Polska', srcUrl: 'https://cert.pl/en/posts/2026/12/csirt-bughunting', date: 'Dec 18 (TLDR InfoSec issue)',
        },
      },
      {
        kicker: 'Go · behavior change',
        title: 'Go’s TLS clients now lead with post-quantum key exchange, at a CPU cost',
        url: 'https://go.dev/blog/go-256ecc-pqc',
        blurb: 'Go 1.26.12 and 1.27.5 make TLS 1.3 clients send only X25519MLKEM768 and P-384 key shares. The Go team measured 110% to 175% more client CPU per handshake against servers without post-quantum support, and {{tlsdemote256ecc=0}} restores the old behavior. Check this before rolling the point releases onto anything that dials many non-PQ servers.',
        meta: { source: 'Go blog', url: 'https://go.dev/blog/go-256ecc-pqc', date: 'Dec 18', via: 'TLDR InfoSec' },
        more: {
          paras: [
            'In both releases, cmd/go checks an Ed25519 and an ML-DSA-44 signature in the Checksum Database log, and TLS 1.3 clients prefer P-384 and P-521 over X25519 and P-256.',
            'New GODEBUG options {{tlskex=pq|no256ecc}} and {{tlsauth=pq|no256ecc}} enforce stricter policies. x/crypto/ssh supports OpenSSH’s composite {{ssh-mldsa44-ed25519}} keys, and FIPS users get ML-DSA through the newly validated Go Cryptographic Module v1.26.0.',
            'Related: [GitLab.com now supports post-quantum SSH keys](https://about.gitlab.com/blog/gitlabcom-now-supports-post-quantum-ssh/) (Hacker News, Dec 19; headline only). What to do: benchmark handshake-heavy Go services before upgrading, and set {{tlsdemote256ecc=0}} if the CPU hit hurts.',
          ],
          srcLabel: 'Go, 256-bit ECC, and Post-Quantum Cryptography', srcUrl: 'https://go.dev/blog/go-256ecc-pqc', date: 'Dec 18 (TLDR InfoSec issue)',
        },
      },
      {
        kicker: 'editors · supply chain',
        title: '16 typosquatted Open VSX Solidity extensions used Ethereum as command and control',
        url: 'https://unit42.paloaltonetworks.com/open-vsx-solidity-malware-ethereum/',
        blurb: 'Unit 42 tied 16 lookalike Solidity extensions to one campaign; each worked as a real linter while setting up persistence on macOS, Linux and Windows. Install counts topped 200,000 but were likely bot-inflated. If you pull Solidity tooling from Open VSX, audit what is installed.',
        meta: { source: 'Unit 42', url: 'https://unit42.paloaltonetworks.com/open-vsx-solidity-malware-ethereum/', date: 'Dec 18', via: 'TLDR InfoSec' },
        more: {
          paras: [
            'Persistence differed by platform: a LaunchAgent on macOS, a systemd user service on Linux and a Run key on Windows. On Windows the payload URL was not hardcoded but read from an Ethereum smart-contract transaction, so the operators could change the command-and-control address with a new transaction and avoid a registrar or host takedown.',
            'The chain ended with a PowerShell stage buried in 2.4 MB of junk JavaScript, which pulled a Trojan DLL hidden in a JPEG and loaded it into memory. The persistence script was randomized per install, so no two copies shared a static signature.',
            'What to do: check your installed extensions against the extension list in Unit 42’s post. No patch is involved; removal is the fix.',
          ],
          srcLabel: 'Unit 42', srcUrl: 'https://unit42.paloaltonetworks.com/open-vsx-solidity-malware-ethereum/', date: 'Dec 18 (TLDR InfoSec issue)',
        },
      },
      {
        kicker: 'MCP · tooling',
        title: 'Mitmora: a Rust debugging proxy with a built-in MCP server',
        url: 'https://github.com/nomukii/Mitmora',
        blurb: 'A native Rust and egui proxy built on mitmproxy_rs, with an optional read-only, token-gated MCP server so an AI assistant can query captured HTTP/1, HTTP/2 and WebSocket traffic. Two catches: macOS builds are ad hoc signed and not notarized, and on Linux installing its CA changes system trust for every user.',
        meta: { source: 'GitHub', url: 'https://github.com/nomukii/Mitmora', date: 'Dec 18', via: 'TLDR InfoSec' },
        more: {
          paras: [
            'It covers what Charles- and Proxyman-style tools do: breakpoints, replay, Map Local and Map Remote, HAR 1.2 export, and mitmproxy filter and flow-file compatibility. Phone capture runs over a WireGuard QR tunnel; per-PID process capture is on Windows.',
            'What to do: if you try it, remove the installed CA after each session, since on Linux it changes system trust for every user. The macOS build will need a manual trust override because it is not notarized.',
          ],
          srcLabel: 'Mitmora on GitHub', srcUrl: 'https://github.com/nomukii/Mitmora', date: 'Dec 18 (TLDR InfoSec issue)',
        },
      },
      {
        kicker: 'Kubernetes · CNI',
        title: 'Cilium 1.20.6 fixes DNS policy stalls and a startup disruption',
        url: 'https://github.com/cilium/cilium/releases/tag/v1.20.6',
        blurb: 'The release fixes DNS policy stalls when many hostnames resolve to few IPs and a startup issue that could briefly disrupt service traffic. It also fixes stale fields in Hubble flow logs and improves BGP advertisements on hosts with multiple interfaces.',
        meta: { source: 'GitHub', url: 'https://github.com/cilium/cilium/releases/tag/v1.20.6', date: 'Dec 18', via: 'TLDR DevOps', tag: 'summary only' },
      },
      {
        kicker: 'Kubernetes · agents',
        title: 'Declare an AI agent once with AX and run it from your laptop to Kubernetes',
        url: 'https://developers.googleblog.com/run-ai-agents-on-kubernetes-with-ax/',
        blurb: 'The post declares a coding agent as three AX manifests (a Workspace, a Gateway and a Task), runs it on a local Kubernetes cluster, checks what its sandbox can see, then copies the same manifests to a real cluster. Aimed at the sandbox, network and key differences between laptop and cluster.',
        meta: { source: 'Google Developers Blog', url: 'https://developers.googleblog.com/run-ai-agents-on-kubernetes-with-ax/', date: 'date not given', tag: 'summary only' },
      },
      {
        title: 'Kubernetes 1.38 conditional authorization, explained with Cedar',
        url: 'https://thenewstack.io/kubernetes-conditional-authorization-cedar/',
        blurb: 'The New Stack explains how a role that lets a deployment bot update an application can be narrowed by conditions in Kubernetes 1.38, using Cedar policies.',
        meta: { source: 'The New Stack', url: 'https://thenewstack.io/kubernetes-conditional-authorization-cedar/', date: 'Dec 16', tag: 'headline only' },
      },
      {
        title: 'GitHub Copilot can now load your dotfiles into cloud sessions',
        url: 'https://blog.github.com/changelog/2026-12-17-sync-your-copilot-customizations-to-the-cloud-with-dotfiles/',
        blurb: 'Copilot loads personal skills, custom agents and instructions from a dotfiles repository when it starts a cloud session, on GitHub.com or GitHub Mobile.',
        meta: { source: 'GitHub changelog', url: 'https://blog.github.com/changelog/2026-12-17-sync-your-copilot-customizations-to-the-cloud-with-dotfiles/', date: 'Dec 17', via: 'TLDR DevOps', tag: 'summary only' },
      },
    ],
  },
  {
    id: 's-reddit', n: '05', title: 'From Reddit',
    stories: [],
    quiet: 'Nothing from Reddit this morning: all three subreddit feeds failed to load (404 and two 429s), so there are no threads to group.',
  },
];

const patchQueue: { name: string; ver: string; note: string; pill?: { t: string; k: 'urgent' | 'good' | 'plain' } }[] = [
  { name: 'Claude Code', ver: '2.1.353', note: 'Skills from MCP servers are GA.', pill: { t: 'GA', k: 'good' } },
  { name: 'Gemini CLI', ver: '0.74.1', note: 'Stable patch; cherry-pick of 34a994f.' },
  { name: 'Redis OSS packages', ver: 'new signing key', note: 'Key replaced after the GitHub breach.', pill: { t: 'breach', k: 'urgent' } },
  { name: 'nginx', ver: '1.30.7 / 1.31.9', note: 'Fixes SNI mTLS-check skip on non-default stream servers.', pill: { t: 'mTLS bypass', k: 'plain' } },
  { name: 'Go', ver: '1.26.12 / 1.27.5', note: 'PQ TLS defaults; +110–175% client CPU per handshake.', pill: { t: 'behavior change', k: 'plain' } },
  { name: 'Cilium', ver: '1.20.6', note: 'DNS policy stall and startup fixes.' },
  { name: 'OpenCode', ver: '2.6.0', note: 'Native Rust desktop app replaces Electron.' },
];

const dates: [string, string][] = [
  ['Week of Dec 21', 'Grok 4.8, per Musk’s post relayed by TLDR AI. A claim, not a schedule.'],
  ['Jan 12, 2027', 'Gemini 4 caching changes: cache writes at 1.25x base input rate, 5-minute minimum TTL on the 95% read discount.'],
];

const coverage: { t: string; u?: string }[] = [
  { t: 'x.com/ClaudeDevs failed to load (HTTP 503).', u: 'https://x.com/ClaudeDevs' },
  { t: 'Reddit r/ClaudeAI+LocalLLaMA+MachineLearning+GeminiAI failed (HTTP 404).', u: 'https://old.reddit.com/r/ClaudeAI+LocalLLaMA+MachineLearning+GeminiAI/top/?t=day' },
  { t: 'Reddit r/netsec+cybersecurity+blueteamsec failed (HTTP 429).', u: 'https://old.reddit.com/r/netsec+cybersecurity+blueteamsec/top/?t=day' },
  { t: 'Reddit r/devops+sre+sysadmin+selfhosted+homelab failed (HTTP 429).', u: 'https://old.reddit.com/r/devops+sre+sysadmin+selfhosted+homelab/top/?t=day' },
  { t: '@bcherny quiet: latest post 2025-11-13.', u: 'https://x.com/bcherny' },
  { t: '@trq212 quiet: latest post 2026-11-27.', u: 'https://x.com/trq212' },
  { t: '@OfficialLoganK quiet: latest post 2025-11-06.', u: 'https://x.com/OfficialLoganK' },
  { t: 'Embrace The Red quiet: no entries in the last 7 days (latest 2026-10-13).', u: 'https://embracethered.com/blog/index.xml' },
];

const css = [
  '.ctx a{color:var(--accent);text-decoration:none;transition:color .15s ease,border-color .15s ease;border-bottom:1px solid transparent}',
  '.ctx a:hover,.ctx a:focus-visible{border-bottom-color:var(--accent)}',
  '.ctx .ctx-h a{color:var(--fg)}',
  '.ctx .ctx-h a:hover,.ctx .ctx-h a:focus-visible{color:var(--accent)}',
  '.ctx .ctx-row{transition:background-color .15s ease,padding-left .15s ease;border-bottom:none}',
  '.ctx .ctx-row:hover{padding-left:6px}',
  '.ctx .ctx-nav a{color:var(--fg);border-bottom:none}',
  '.ctx .ctx-nav a:hover .ctx-nm{color:var(--accent)}',
  '.ctx summary{cursor:pointer;list-style:none;transition:color .15s ease}',
  '.ctx summary::-webkit-details-marker{display:none}',
  '.ctx summary::before{content:"+ ";}',
  '.ctx details[open]>summary::before{content:"– ";}',
  '.ctx summary:hover{color:var(--fg)}',
  '.ctx code{font-family:' + "'JetBrains Mono', ui-monospace, monospace" + ';color:var(--purple);font-size:.88em;overflow-wrap:anywhere}',
  '.ctx *{box-sizing:border-box}',
  '@media (prefers-reduced-motion:reduce){.ctx *{transition:none!important}}',
].join('\n');

function rich(text: string): React.ReactNode[] {
  return text.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\{\{[^}]+\}\})/g).map((p, i) => {
    let m = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (m) return <a key={i} href={m[2]} target="_blank" rel="noopener noreferrer">{m[1]}</a>;
    m = p.match(/^\{\{([^}]+)\}\}$/);
    if (m) return <code key={i}>{m[1]}</code>;
    return p;
  });
}

const mono = (extra: React.CSSProperties = {}): React.CSSProperties => ({ fontFamily: MONO, ...extra });

function MetaLine({ m }: { m: Meta }) {
  return (
    <p style={mono({ fontSize: '0.75rem', color: 'var(--steel)', margin: '8px 0 0', lineHeight: 1.6, overflowWrap: 'anywhere' })}>
      <a href={m.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--steel)' }}>{m.source}</a>
      {' · ' + m.date}
      {m.via ? ' · via ' + m.via : ''}
      {m.tag ? ' · ' + m.tag : ''}
    </p>
  );
}

function Parts({ parts }: { parts: [string, string][] }) {
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(5.5rem, 8.5rem) minmax(0, 1fr)', gap: '10px 16px', margin: '14px 0 0' }}>
      {parts.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt style={mono({ fontSize: '0.72rem', color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.08em', paddingTop: 4 })}>{k}</dt>
          <dd style={{ margin: 0, color: 'var(--fg2)', fontSize: '1.0625rem', lineHeight: 1.6 }}>{rich(v)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function StoryView({ s, isLead }: { s: Story; isLead?: boolean }) {
  const kickColor = s.tone === 'urgent' ? 'var(--urgent)' : s.tone === 'good' ? 'var(--good)' : 'var(--accent)';
  const headStyle: React.CSSProperties = isLead
    ? { fontFamily: SERIF, fontWeight: 700, fontSize: 'clamp(2rem, 4.4vw, 3.1rem)', lineHeight: 1.1, letterSpacing: '-0.015em', margin: '10px 0 0', color: 'var(--fg)', overflowWrap: 'anywhere' }
    : { fontFamily: SERIF, fontWeight: 600, fontSize: '1.4rem', lineHeight: 1.25, margin: '6px 0 0', color: 'var(--fg)', overflowWrap: 'anywhere' };
  const Head: any = isLead ? 'h2' : 'h3';
  const headProps: any = isLead ? { 'data-lead': true } : {};
  return (
    <article
      data-story
      style={isLead
        ? { paddingBottom: 32, marginBottom: 40, borderBottom: '3px double var(--fg)', minWidth: 0 }
        : { padding: '20px 0 22px', borderBottom: '1px solid var(--border)', minWidth: 0 }}
    >
      {s.kicker ? (
        <div style={mono({ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: kickColor })}>{s.kicker}</div>
      ) : null}
      <Head className="ctx-h" style={headStyle} {...headProps}>
        <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>
      </Head>
      <MetaLine m={s.meta} />
      {s.blurb ? <p style={{ margin: '12px 0 0', color: 'var(--fg2)', fontSize: '1.0625rem', lineHeight: 1.6 }}>{rich(s.blurb)}</p> : null}
      {s.parts ? <Parts parts={s.parts} /> : null}
      {s.more ? (
        <details style={{ marginTop: 12 }}>
          <summary style={mono({ fontSize: '0.72rem', color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.1em' })}>Full breakdown</summary>
          <div style={{ marginTop: 10, borderLeft: '1px solid var(--border)', paddingLeft: 14 }}>
            {s.more.paras.map((p, i) => (
              <p key={i} style={{ margin: '0 0 12px', color: 'var(--fg2)', fontSize: '1.0625rem', lineHeight: 1.6 }}>{rich(p)}</p>
            ))}
            <p style={mono({ fontSize: '0.75rem', color: 'var(--steel)', margin: 0, overflowWrap: 'anywhere' })}>
              Source: <a href={s.more.srcUrl} target="_blank" rel="noopener noreferrer">{s.more.srcLabel}</a> · {s.more.date}
            </p>
          </div>
        </details>
      ) : null}
    </article>
  );
}

function pillStyle(k: 'urgent' | 'good' | 'plain'): React.CSSProperties {
  const base: React.CSSProperties = { fontFamily: MONO, fontSize: '0.66rem', borderRadius: 999, padding: '1px 8px', whiteSpace: 'nowrap', display: 'inline-block', lineHeight: 1.6 };
  if (k === 'urgent') return { ...base, background: '#a04540', color: '#f5ead0', border: '1px solid #a04540' };
  if (k === 'good') return { ...base, background: '#2d6644', color: '#f5ead0', border: '1px solid #2d6644' };
  return { ...base, background: 'transparent', color: 'var(--fg2)', border: '1px solid var(--border)' };
}

const railLabel: React.CSSProperties = { fontFamily: MONO, fontSize: '0.72rem', color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.14em', margin: '0 0 12px', fontWeight: 400 };

export default function PersonalizedHomepage() {
  const counts = sections.map((s) => s.stories.length + (s.includesLead ? 1 : 0));
  return (
    <div className="ctx" style={{ fontFamily: SERIF, color: 'var(--fg2)', fontSize: '1.0625rem', lineHeight: 1.6, minHeight: '100vh' }}>
      <style>{css}</style>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: 'clamp(16px, 3vw, 36px) clamp(16px, 4vw, 44px) 64px' }}>
        <header style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={mono({ fontSize: '0.75rem', color: 'var(--steel)', textTransform: 'uppercase', letterSpacing: '0.16em' })}>
            Saturday · December 19, 2026 · morning build
          </div>
          <h1 style={{ fontFamily: SERIF, fontWeight: 700, fontStyle: 'italic', fontSize: 'clamp(3.75rem, 12vw, 7.5rem)', lineHeight: 0.95, letterSpacing: '-0.03em', color: 'var(--fg)', margin: '14px 0 18px' }}>
            The Context
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ flex: 1, borderTop: '1px solid var(--accent)' }} />
            <span style={mono({ fontSize: '0.72rem', color: 'var(--accent)', letterSpacing: '0.14em', textTransform: 'lowercase' })}>the gazette of one reader</span>
            <span style={{ flex: 1, borderTop: '1px solid var(--accent)' }} />
          </div>
        </header>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '36px 48px', alignItems: 'flex-start' }}>
          <aside style={{ flex: '1 1 240px', minWidth: 0 }}>
            <nav aria-label="In this edition" className="ctx-nav" style={{ marginBottom: 32 }}>
              <h2 style={railLabel}>In this edition</h2>
              {sections.map((s, i) => (
                <a key={s.id} href={'#' + s.id} className="ctx-row" style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '7px 0', borderTop: '1px solid var(--border)' }}>
                  <span style={mono({ fontSize: '0.72rem', color: 'var(--steel)' })}>{s.n}</span>
                  <span className="ctx-nm" style={{ flex: 1, minWidth: 0, fontFamily: SERIF, fontSize: '1.05rem', transition: 'color .15s ease' }}>{s.title}</span>
                  <span style={mono({ fontSize: '0.72rem', color: 'var(--steel)' })}>{counts[i]}</span>
                </a>
              ))}
            </nav>

            <section style={{ marginBottom: 32 }}>
              <h2 style={railLabel}>Patch queue</h2>
              {patchQueue.map((p) => (
                <div key={p.name} style={{ padding: '9px 0', borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px' }}>
                    <span style={{ fontFamily: SERIF, fontWeight: 600, color: 'var(--fg)' }}>{p.name}</span>
                    <span style={mono({ fontSize: '0.75rem', color: 'var(--purple)' })}>{p.ver}</span>
                    {p.pill ? <span style={pillStyle(p.pill.k)}>{p.pill.t}</span> : null}
                  </div>
                  <div style={{ fontSize: '0.95rem', lineHeight: 1.45, color: 'var(--fg2)' }}>{p.note}</div>
                </div>
              ))}
            </section>

            <section>
              <h2 style={railLabel}>Dates</h2>
              {dates.map(([d, e]) => (
                <div key={d} style={{ padding: '9px 0', borderTop: '1px solid var(--border)' }}>
                  <div style={mono({ fontSize: '0.75rem', color: 'var(--steel)' })}>{d}</div>
                  <div style={{ fontSize: '0.95rem', lineHeight: 1.45 }}>{e}</div>
                </div>
              ))}
            </section>
          </aside>

          <main style={{ flex: '999 1 600px', minWidth: 0 }}>
            <StoryView s={lead} isLead />
            {sections.map((sec, i) => (
              <section key={sec.id} id={sec.id} style={{ marginBottom: 44, scrollMarginTop: 16 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, paddingBottom: 8, borderBottom: '1px solid var(--fg)' }}>
                  <span style={mono({ fontSize: '0.85rem', color: 'var(--accent)' })}>{sec.n}</span>
                  <h2 style={{ fontFamily: SERIF, fontWeight: 700, fontSize: '1.9rem', lineHeight: 1.15, margin: 0, color: 'var(--fg)' }}>{sec.title}</h2>
                  <span style={mono({ fontSize: '0.72rem', color: 'var(--steel)', marginLeft: 'auto' })}>{counts[i]} {counts[i] === 1 ? 'story' : 'stories'}</span>
                </div>
                {sec.note ? <p style={mono({ fontSize: '0.72rem', color: 'var(--steel)', margin: '8px 0 0' })}>{sec.note}</p> : null}
                {sec.stories.length ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: '0 36px' }}>
                    {sec.stories.map((s) => <StoryView key={s.url + s.title} s={s} />)}
                  </div>
                ) : null}
                {sec.quiet ? <p style={mono({ fontSize: '0.78rem', color: 'var(--steel)', margin: '14px 0 0', lineHeight: 1.6 })}>{sec.quiet}</p> : null}
              </section>
            ))}
          </main>
        </div>

        <footer style={{ marginTop: 24, paddingTop: 28, borderTop: '3px double var(--fg)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: '28px 48px' }}>
            <section style={{ minWidth: 0 }}>
              <h2 style={railLabel}>Ops wire</h2>
              {[
                ['Dec 18', 'Redis confirms breach: GitHub tokens, malicious workflows, new signing key', 'https://redis.io/blog/security-incident-redis-development-systems-122026/'],
                ['Dec 18', 'Cilium 1.20.6 fixes DNS policy stalls and a startup disruption', 'https://github.com/cilium/cilium/releases/tag/v1.20.6'],
              ].map(([t, label, u]) => (
                <p key={u} style={{ margin: '0 0 8px', fontSize: '0.98rem', lineHeight: 1.45 }}>
                  <span style={mono({ fontSize: '0.75rem', color: 'var(--steel)', marginRight: 10 })}>{t}</span>
                  <a href={u} target="_blank" rel="noopener noreferrer">{label}</a>
                </p>
              ))}
            </section>
            <section style={{ minWidth: 0 }}>
              <h2 style={railLabel}>Coverage notes</h2>
              {coverage.map((c) => (
                <p key={c.t} style={mono({ margin: '0 0 6px', fontSize: '0.75rem', color: 'var(--steel)', lineHeight: 1.5, overflowWrap: 'anywhere' })}>
                  {c.u ? <a href={c.u} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--steel)' }}>{c.t}</a> : c.t}
                </p>
              ))}
            </section>
          </div>
          <p style={mono({ margin: '32px 0 0', fontSize: '0.75rem', color: 'var(--steel)', textAlign: 'center' })}>
            next edition 05:00 · built on the nas · <a href="archive/">archive</a>
          </p>
        </footer>
      </div>
    </div>
  );
}