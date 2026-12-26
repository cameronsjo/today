/**
 * The script every page runs before first paint, so a saved theme doesn't flash
 * the other one. It is Artificer's own bootstrap (theme-bootstrap.html) after
 * one extra step: a Night or Day pick saved by the page's old button counts
 * until the reader uses the new control. artificer-theme.js reads the same key.
 */
export const THEME_BOOT = `(function(){var d=document.documentElement;try{var s=localStorage.getItem("artificer.theme"),old=localStorage.getItem("theme");
if(!s&&(old==="night"||old==="ivory")){s=old==="night"?"dark":"light";localStorage.setItem("artificer.theme",s)}
var pin=s==="light"||s==="dark";d.setAttribute("data-theme",pin?s:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");
}catch(e){d.setAttribute("data-theme","dark")}})();`;
