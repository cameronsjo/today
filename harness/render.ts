/**
 * Turn the agent's TSX into something a page can show: a server-rendered
 * snapshot plus the ES module that hydrates it. Shared by the hosted build;
 * mirrors the transform verify-homepage.ts proves out.
 */
import { transform } from "sucrase";
import React from "react";
import { renderToString } from "react-dom/server";
import { escapeHtml, leadHeadline } from "./archive-index";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Evaluate the component with React as its only import, as the contract allows. */
export function loadComponent(tsx: string): React.ComponentType {
  const js = transform(tsx, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "classic", production: true }).code;
  const module_ = { exports: {} as any };
  const require_ = (name: string) => {
    if (name === "react") return React;
    throw new Error(`component imported "${name}"; only "react" is allowed`);
  };
  new Function("require", "module", "exports", "React", js)(require_, module_, module_.exports, React);
  const Component = module_.exports.default ?? module_.exports.PersonalizedHomepage;
  if (typeof Component !== "function") throw new Error(`no default-exported component (got ${typeof Component})`);
  return Component;
}

/**
 * Bundle React, the component and a hydrate call into one self-contained
 * script, so the page needs no CDN at view time.
 */
async function bundleHydration(tsx: string): Promise<string> {
  // Inside harness/ so the bundler resolves react from harness/node_modules.
  const dir = mkdtempSync(join(import.meta.dir, ".site-build-"));
  try {
    writeFileSync(join(dir, "homepage.tsx"), tsx);
    writeFileSync(
      join(dir, "entry.tsx"),
      `import React from "react";
import { hydrateRoot } from "react-dom/client";
import Homepage from "./homepage";
// Tells the page scripts that React has finished hydrating, so they can add nodes inside #root without a mismatch.
// It wraps Homepage as its only child, so useId values match the server render.
function Hydrated() {
  React.useEffect(() => {
    document.documentElement.setAttribute("data-hydrated", "");
    document.dispatchEvent(new Event("hydrated"));
  }, []);
  return React.createElement(Homepage);
}
hydrateRoot(document.getElementById("root")!, React.createElement(Hydrated));
`,
    );
    const result = await Bun.build({
      entrypoints: [join(dir, "entry.tsx")],
      minify: true,
      target: "browser",
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
    });
    if (!result.success) throw new AggregateError(result.logs, "bundling the homepage failed");
    return await result.outputs[0].text();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The two editions. The agent styles the page only with these variables, so the
 * shell can switch editions: the reader's system setting by default, or the
 * Night button, remembered per browser.
 */
const IVORY = "--bg:#f5ead0;--raised:#eddcc0;--fg:#20203e;--fg2:#3d3424;--border:#cbb88a;--accent:#7a5a10;--steel:#2e4a5a;--purple:#5a35b0;--urgent:#8a2418;--good:#2d6644;color-scheme:light";
const NIGHT = "--bg:#292c33;--raised:#313540;--fg:#e8e6e1;--fg2:#c5c8c6;--border:#4a4f5c;--accent:#dbbb6f;--steel:#b8cad4;--purple:#b095e0;--urgent:#e6a8a2;--good:#8fc7a0;color-scheme:dark";
/**
 * The masthead date line, as a flex row: [spacer], date text, and a holder for the toggle (the button itself, or a
 * wrapper that holds nothing else, one or two levels down). The date is any text-only element. A holder only counts
 * when a date element comes before it, so a span that holds the date text and the button together is left alone.
 * The row is any heading-free, story-free element with two or more children that has the toggle or its holder as a
 * direct child; its centering and spacer-hiding are harmless on any shape. No selector
 * nests :has() (browsers reject that).
 */
const TOGGLE = "[data-theme-toggle]";
const DATE = ":not(:empty):not(:has(*)):not([data-theme-toggle])";
const HOLDER = `:is(${TOGGLE},:has(>${TOGGLE}:only-child),:has(>:only-child>${TOGGLE}:only-child))`;
const AFTER_DATE = `${DATE}~${HOLDER}`;
const ROW = `:not(:has(h1,h2,h3,[data-story])):not(:has(>:only-child)):is(:has(>${TOGGLE}),:has(>*>${TOGGLE}:only-child),:has(>*>:only-child>${TOGGLE}:only-child))`;
export const THEME_CSS = `:root{${IVORY}}
@media (prefers-color-scheme: dark){:root:not([data-theme="ivory"]){${NIGHT}}}
:root[data-theme="night"]{${NIGHT}}
html,body{margin:0;background:var(--bg);color:var(--fg)}
details>summary{list-style:none}details>summary::-webkit-details-marker{display:none}
details>summary::after{content:" +"}details[open]>summary::after{content:" \\2212"}
[data-story][data-new]::before{content:"new";display:inline-block;margin:0 0 6px;padding:1px 7px;border-radius:999px;background:var(--accent);color:var(--bg);font:600 .68rem/1.5 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase}
/* Phone fit for the masthead date line. The agent writes it as a flex row (spacer, date, wrapper around the toggle) with inline flex:1 1 0;min-width:0 on the wrappers, which lets the toggle's wrapper shrink to 0 and the pill spill past the column. Inline styles need !important. The holder rule only touches an element that holds nothing but the toggle and follows a date element; the phone rules only touch the row's own spacer, date and holder. Any other shape keeps the agent's layout. Phones stack: date line centered (wrapping if long), pill centered on its own row. */
${AFTER_DATE}{min-width:max-content!important;flex-shrink:0!important}
@media (max-width:640px){
${ROW}{justify-content:center!important}
${ROW}>[aria-hidden="true"]:empty{display:none!important}
${ROW}>${DATE}{flex:1 1 100%!important;min-width:0!important;text-align:center!important}
${AFTER_DATE}{flex:0 0 auto!important;text-align:center!important}
}`;
/** Runs before first paint so a saved choice doesn't flash the other edition. */
const THEME_BOOT = `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;
/** Wires any [data-theme-toggle] button; delegated, so hydration can't drop it. */
const THEME_TOGGLE = `(function(){var r=document.documentElement;function night(){return r.dataset.theme?r.dataset.theme==="night":matchMedia("(prefers-color-scheme: dark)").matches}
function label(){document.querySelectorAll("[data-theme-toggle]").forEach(function(b){b.textContent=night()?"Day":"Night";b.setAttribute("aria-pressed",String(night()))})}
document.addEventListener("click",function(e){if(!e.target.closest||!e.target.closest("[data-theme-toggle]"))return;r.dataset.theme=night()?"ivory":"night";try{localStorage.setItem("theme",r.dataset.theme)}catch(x){}label()});
label();setTimeout(label,1500)})();`;

/**
 * Opened from the home screen, the page runs full-screen with no reload
 * button, and iOS keeps it alive for days. When it comes back to the front
 * after a while, check whether a newer edition is out and reload if so.
 */
const FRESHEN = `(function(){var loaded=Date.now(),busy=false;function built(d){var m=d.querySelector('meta[name="built-at"]');return m&&m.content}
document.addEventListener("visibilitychange",function(){if(document.visibilityState!=="visible"||busy||Date.now()-loaded<15*60*1000)return;busy=true;
fetch(location.href,{cache:"no-store"}).then(function(r){return r.ok?r.text():""}).then(function(t){var b=t&&built(new DOMParser().parseFromString(t,"text/html"));
if(b&&b!==built(document))location.reload();else{loaded=Date.now();busy=false}}).catch(function(){busy=false})})})();`;

/**
 * Registers the service worker at the site root, which is also where an
 * archived copy of this page finds it (archive/YYYY-MM-DD/ is two levels down).
 */
const OFFLINE = `if("serviceWorker"in navigator){var root=location.pathname.replace(/[^/]*$/,"").replace(/archive\\/[^/]+\\/$/,"");
navigator.serviceWorker.register(root+"sw.js",{scope:root}).catch(function(){})}`;

/**
 * Tags stories ([data-story]) that weren't on the page at the reader's last
 * visit, keyed by each story's first link. The seen list is per browser and
 * saved when the page is hidden, so a story stays tagged for the whole visit.
 * Nothing is tagged on a first visit or on archived editions.
 */
const NEW_MARKS = `(function(){if(/\\/archive\\//.test(location.pathname))return;var K="seen-stories",seen=null;try{seen=JSON.parse(localStorage.getItem(K)||"null")}catch(e){}
function all(){return[].slice.call(document.querySelectorAll("[data-story]"))}
function key(el){var a=el.querySelector("a[href]");return a?a.href:(el.textContent||"").replace(/\\s+/g," ").trim().slice(0,160)}
function mark(){if(!seen)return;var s={};seen.forEach(function(k){s[k]=1});all().forEach(function(el){if(!s[key(el)])el.setAttribute("data-new","")})}
function save(){var now=all().map(key),keep=(seen||[]).filter(function(k){return now.indexOf(k)<0});try{localStorage.setItem(K,JSON.stringify(keep.concat(now).slice(-600)))}catch(e){}}
mark();setTimeout(mark,1500);addEventListener("pagehide",save);document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")save()})})();`;

/**
 * The "Notify me" button, shown only when the build has a VAPID key. The site is
 * static, so after subscribing it shows the subscription for the reader to paste
 * into PUSH_SUBSCRIPTIONS on the builder (harness/push.ts sends to it). iOS
 * allows push only from the home-screen app, so Safari tabs on iOS don't show it.
 */
const PUSH = `(function(){var m=document.querySelector('meta[name="vapid-key"]');if(!m||!("serviceWorker"in navigator)||!("PushManager"in window)||!("Notification"in window))return;
if(/\\/archive\\//.test(location.pathname)||Notification.permission==="denied")return;
var ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1),standalone=navigator.standalone||matchMedia("(display-mode: standalone)").matches;
if(ios&&!standalone)return;try{if(localStorage.getItem("push-done")===m.content)return}catch(e){}
function done(){try{localStorage.setItem("push-done",m.content)}catch(e){}box.remove()}
function key(s){var p="=".repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,"+").replace(/_/g,"/")),a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a}
var css="position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));z-index:9;max-width:min(420px,calc(100vw - 24px));background:var(--raised);color:var(--fg);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font:500 .75rem/1.5 'JetBrains Mono',ui-monospace,monospace";
var btn="font:inherit;color:var(--accent);background:none;border:1px solid var(--accent);border-radius:999px;padding:3px 10px;margin-left:6px;cursor:pointer";
var box=document.createElement("div");box.setAttribute("data-push","");box.style.cssText=css;
box.innerHTML='<span>New edition alerts</span><button style="'+btn+'" data-on>Notify me</button><button style="'+btn+';border-color:var(--border);color:var(--steel)" data-off aria-label="Not now">\\u00d7</button>';
box.querySelector("[data-off]").onclick=done;
box.querySelector("[data-on]").onclick=function(){Notification.requestPermission().then(function(p){if(p!=="granted"){done();return}
return navigator.serviceWorker.ready.then(function(r){return r.pushManager.getSubscription().then(function(s){return s||r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(m.content)})})}).then(function(s){
var json=JSON.stringify(s);box.innerHTML='<div>Add this to <b>PUSH_SUBSCRIPTIONS</b> on the builder (a JSON list holds several devices):</div><textarea readonly rows="4" style="width:100%;box-sizing:border-box;margin:8px 0;font:inherit;font-size:.65rem;background:var(--bg);color:var(--fg);border:1px solid var(--border);border-radius:6px"></textarea><button style="'+btn+';margin:0" data-copy>Copy</button><button style="'+btn+'" data-done>Done</button>';
var t=box.querySelector("textarea");t.value=json;box.querySelector("[data-copy]").onclick=function(){(navigator.clipboard?navigator.clipboard.writeText(json):Promise.reject()).then(function(){box.querySelector("[data-copy]").textContent="Copied"},function(){t.select()})};
box.querySelector("[data-done]").onclick=done})}).catch(function(e){box.querySelector("span").textContent="Couldn't subscribe: "+e.message})};
document.body.appendChild(box)})();`;

/**
 * The podcast bar: today's episode, when podcast/latest.json names one (see
 * podcast/feed.ts), as a slim strip directly below the masthead, before the
 * first story, with a link to the feed. The masthead is the component's own
 * markup, so it is found as the outermost ancestor of [data-theme-toggle] that
 * holds no [data-story]; the bar goes in after it, and only once React has
 * hydrated (see Hydrated in bundleHydration), because an extra node inside
 * #root during hydration makes React discard the server markup. Without a
 * toggle it is a strip above #root. If hydration hasn't reported after 5s it
 * shows there too, outside #root, and moves under the masthead once it does.
 * It plays latest.json's url (an audio store) when that is https, else
 * podcast/<file>. The episode can publish after the page, so latest.json is
 * fetched again whenever the tab becomes visible; a newer episode replaces the
 * old one only if the old one hasn't been started.
 * The publish step always writes latest.json (null with no episode), so the
 * page never asks for a missing file; any other failure just shows nothing.
 * Skipped on archived editions, whose podcast/ path doesn't exist.
 *
 * The browser's own audio controls don't match the gazette, so the <audio>
 * stays hidden and a gold play button, a hairline seek bar and mono times
 * drive it. The seek bar is a native range input, so keyboard seeking works
 * without extra code; aria-valuetext reads the position as m:ss. Styles are PODCAST_CSS, theme variables only.
 * Gold stays on outlines and icons; fills and focus rings stay quiet.
 */
const PODCAST_CSS = `[data-podcast]{margin:0 0 clamp(20px,3vw,32px);box-sizing:border-box;font:500 .68rem/1.4 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--steel)}
[data-podcast=top]{max-width:1200px;margin:0 auto;padding:12px clamp(16px,4vw,44px) 0}
.pod-in{display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid var(--border)}
[data-podcast=top] .pod-in{padding:0 0 12px}
.pod-play{flex:none;width:36px;height:36px;padding:0;border:1px solid var(--accent);border-radius:50%;background:none;color:var(--accent);display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.pod-play[data-on]{background:var(--raised)}
.pod-play:focus-visible{outline:1px solid var(--steel);outline-offset:3px}
@media (hover:hover){.pod-play:hover{background:var(--raised)}}
.pod-play svg{display:block;width:12px;height:12px;fill:currentColor}
.pod-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.pod-top{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.pod-top>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pod-top b{font-weight:700;color:var(--accent)}
.pod-feed{flex:none;color:var(--accent);text-decoration:none}
.pod-feed:hover,.pod-feed:focus-visible{text-decoration:underline;text-underline-offset:3px;outline:none}
.pod-row{display:flex;align-items:center;gap:10px}
.pod-time{flex:none;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.pod-seek{--p:0%;flex:1;min-width:0;height:18px;margin:0;padding:0;background:linear-gradient(var(--accent) 0 0) 0 50%/var(--p) 2px no-repeat,linear-gradient(var(--border) 0 0) 0 50%/100% 1px no-repeat;-webkit-appearance:none;appearance:none;cursor:pointer}
.pod-seek::-webkit-slider-runnable-track{background:none;height:18px}
.pod-seek::-moz-range-track{background:none}
.pod-seek::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:10px;margin-top:4px;border:0;border-radius:50%;background:var(--accent)}
.pod-seek::-moz-range-thumb{width:10px;height:10px;border:0;border-radius:50%;background:var(--accent)}
.pod-seek:focus{outline:none}
.pod-seek:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 2px var(--bg),0 0 0 3px var(--steel)}
.pod-seek:focus-visible::-moz-range-thumb{box-shadow:0 0 0 2px var(--bg),0 0 0 3px var(--steel)}`;
const PODCAST = `(function(){if(/\\/archive\\//.test(location.pathname)||!window.fetch)return;var bar=null,label=null,audio=null,play=null,seek=null,time=null,shown="",dur=0,wait=false;
var PLAY='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1v10l8.5-5z"/></svg>',PAUSE='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1h3v10H2zM7 1h3v10H7z"/></svg>';
function el(t,c){var n=document.createElement(t);if(c)n.className=c;return n}
function mmss(s){s=Math.max(0,Math.floor(s||0));var m=Math.floor(s/60),r=s%60;return m+":"+(r<10?"0":"")+r}
function total(){return audio.duration>0&&isFinite(audio.duration)?audio.duration:dur}
function show(t,d){time.textContent=mmss(t)+" / "+(d?mmss(d):"--:--");seek.setAttribute("aria-valuetext",mmss(t)+(d?" of "+mmss(d):""));seek.style.setProperty("--p",(d?Math.min(100,t/d*100):0)+"%")}
function tick(){var d=total();seek.max=String(Math.max(1,Math.round(d)));if(seek.dragging)return;var t=audio.currentTime||0;seek.value=String(Math.round(t));show(t,d)}
function playing(){return audio.paused===false&&!audio.ended&&!audio.error}
function state(){var on=playing();play.innerHTML=on?PAUSE:PLAY;play.toggleAttribute("data-on",on);play.setAttribute("aria-label",(on?"Pause":"Play")+" "+audio.getAttribute("aria-label"))}
function build(){bar=el("div");bar.setAttribute("data-podcast","");var inner=el("div","pod-in");
play=el("button","pod-play");play.type="button";
audio=el("audio");audio.setAttribute("preload","none");audio.hidden=true;
var body=el("div","pod-body"),top=el("div","pod-top"),row=el("div","pod-row");label=el("span");
var feed=el("a","pod-feed");feed.href="podcast/feed.xml";feed.textContent="RSS feed";feed.setAttribute("aria-label","Podcast RSS feed");
seek=el("input","pod-seek");seek.type="range";seek.min="0";seek.max="1";seek.step="1";seek.value="0";seek.setAttribute("aria-label","Seek");
time=el("span","pod-time");
play.onclick=function(){if(playing())audio.pause();else{if(audio.error)audio.load();var p=audio.play();if(p&&p.catch)p.catch(function(){})}};
seek.oninput=function(){seek.dragging=true;show(+seek.value,total())};
seek.onchange=function(){seek.dragging=false;if(total())audio.currentTime=+seek.value;tick()};
// A drag released on its start value fires input but no change; let any change run first, then resume ticking.
function release(){setTimeout(function(){if(seek.dragging){seek.dragging=false;tick()}},0)}
["pointerup","pointercancel","touchend","blur"].forEach(function(n){seek.addEventListener(n,release)});
["timeupdate","loadedmetadata","durationchange","seeked"].forEach(function(n){audio.addEventListener(n,tick)});
["play","pause","ended","error"].forEach(function(n){audio.addEventListener(n,state)});
top.appendChild(label);top.appendChild(feed);row.appendChild(seek);row.appendChild(time);body.appendChild(top);body.appendChild(row);
inner.appendChild(play);inner.appendChild(body);bar.appendChild(audio);bar.appendChild(inner);
place()}
function above(root){bar.setAttribute("data-podcast","top");root.parentNode.insertBefore(bar,root)}
function place(){var root=document.getElementById("root"),t=document.querySelector("[data-theme-toggle]");
if(!t||!root.contains(t)){if(!bar.parentNode)above(root);return}
if(!document.documentElement.hasAttribute("data-hydrated")){if(!wait){wait=true;document.addEventListener("hydrated",place);setTimeout(function(){if(!bar.parentNode)above(root)},5000)}return}
if(bar.parentNode&&bar.getAttribute("data-podcast")!=="top")return;bar.setAttribute("data-podcast","");
var m=t;while(m.parentNode!==root&&!m.parentNode.querySelector("[data-story]"))m=m.parentNode;m.parentNode.insertBefore(bar,m.nextSibling)}
function load(){fetch("podcast/latest.json",{cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(e){if(!e||!/^\\d{4}-\\d{2}-\\d{2}\\.mp3$/.test(e.file)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(e.date)||e.file===shown)return;
if(audio&&audio.currentTime>0&&!audio.ended)return;
var src=typeof e.url==="string"&&/^https:\\/\\/[^\\s"<>]+$/.test(e.url)?e.url:"podcast/"+e.file;
var day=new Date(e.date+"T12:00:00Z").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",timeZone:"UTC"});
if(!bar)build();
var b=el("b");b.textContent="Listen";label.textContent="";label.appendChild(b);label.appendChild(document.createTextNode(" \\u00b7 "+day));
dur=typeof e.durationSeconds==="number"&&e.durationSeconds>0?e.durationSeconds:0;
audio.setAttribute("src",src);audio.setAttribute("aria-label","The Context podcast, "+day);shown=e.file;tick();state()}).catch(function(){})}
load();document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")load()})})();`;

/** index.html (server-rendered) plus homepage.js, which hydrates it. */
export async function renderSite(
  tsx: string,
  builtAt: Date,
  options: { vapidPublicKey?: string } = { vapidPublicKey: process.env.VAPID_PUBLIC_KEY },
): Promise<{ html: string; script: string }> {
  const vapid = options.vapidPublicKey?.trim();
  const markup = renderToString(React.createElement(loadComponent(tsx)));
  const lead = leadHeadline(markup);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="built-at" content="${builtAt.toISOString()}">
${lead ? `<meta name="lead" content="${escapeHtml(lead)}">\n` : ""}${vapid ? `<meta name="vapid-key" content="${escapeHtml(vapid)}">\n` : ""}<title>The Context</title>
<meta name="apple-mobile-web-app-title" content="The Context">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="#f5ead0" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#292c33" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;0,6..72,700;1,6..72,700&family=JetBrains+Mono:wght@400;500;700&display=swap">
<style>${THEME_CSS}
${PODCAST_CSS}</style>
<script>${THEME_BOOT}</script>
</head>
<body>
<div id="root">${markup}</div>
<!-- The page above is complete on its own; hydrating only adds hover states and other interactivity. -->
<script src="homepage.js?v=${builtAt.getTime()}" defer></script>
<script>${THEME_TOGGLE}</script>
<script>${FRESHEN}</script>
<script>${OFFLINE}</script>
<script>${NEW_MARKS}</script>
<script>${PODCAST}</script>
${vapid ? `<script>${PUSH}</script>\n` : ""}<!-- Cloudflare Web Analytics, the same beacon as the rest of cameronsjo.github.io. -->
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "9db7302de886402680e0838d0f35f7db"}'></script>
</body>
</html>
`;
  return { html, script: await bundleHydration(tsx) };
}
