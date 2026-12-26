// Binjy in a window of its own. Apart from asking for its address, everything on screen is Binjy's own page.
import {app, BrowserWindow, dialog, Menu, nativeTheme, screen, session, shell, type MenuItemConstructorOptions, type Rectangle} from "electron"
import {readFileSync, writeFileSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {addressOf, findBinjy} from "./address.ts"

const USUAL = "https://app.metadb.net"   // what the app opens, until someone changes it to a Binjy of their own
const ASK = pathToFileURL(join(app.getAppPath(), "page/address.html")).href
const MAC = process.platform === "darwin"

// ---------- what is remembered
type Kept = {server?: string, bounds?: Rectangle, full?: boolean}
const file = join(app.getPath("userData"), "binjy.json")
let kept: Kept = {}
try { kept = JSON.parse(readFileSync(file, "utf8")) ?? {} } catch {}
const keep = (more: Kept) => { kept = {...kept, ...more}; try { writeFileSync(file, JSON.stringify(kept)) } catch {} }

let win: BrowserWindow | null = null
let server = addressOf(kept.server) ?? USUAL

// ---------- going somewhere
const open = (to = server) => { server = to; win?.loadURL(to + "/").catch(() => {}) }   // did-fail-load below says what went wrong
/** The app's own page: asks for an address, or says that the chosen one can't be reached. */
const ask = (about: {note?: string, typed?: string, lost?: string} = {}) => win?.loadURL(`${ASK}?${new URLSearchParams({usual: USUAL.slice(8), server, ...about})}`).catch(() => {})
async function connect(typed: string) {
  const to = addressOf(typed || USUAL)
  if (!to) return ask({typed, note: "Enter an address like watch.example.com or 192.168.1.20:8000."})
  try {
    const found = await findBinjy(to)
    if (!found) return ask({typed, note: `${to} answers, but it isn't a Binjy.`})
    keep({server: found}); open(found)
  } catch { ask({typed, note: `No answer from ${to}. Check the address and that Binjy is running.`}) }
}
const goBack = () => win?.webContents.executeJavaScript(`document.fullscreenElement ? (document.exitFullscreen(), true) : typeof appBack === "function" && appBack()`)
  .catch(() => false).then(done => { if (!done && win?.webContents.navigationHistory.canGoBack()) win.webContents.navigationHistory.goBack() })

const plex = (url: string) => /^https:\/\/([a-z0-9-]+\.)*plex\.tv$/.test(addressOf(url) ?? "")
const outside = (url: string) => { if (/^https?:\/\//.test(url)) shell.openExternal(url).catch(() => {}) }

function show() {
  // A window that was on a screen that is gone now starts in the middle of the one that's left.
  const b = kept.bounds, seen = b && screen.getAllDisplays().some(({workArea: a}) => b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 80)
  win = new BrowserWindow({width: 1280, height: 800, ...(seen ? b : {}), minWidth: 420, minHeight: 480, backgroundColor: "#101012", title: "Binjy", autoHideMenuBar: true, show: false, webPreferences: {spellcheck: false},   // the spell checker would fetch word lists from Google
    ...(process.platform === "linux" && {icon: join(app.getAppPath(), "page/icon.png")})})
  if (kept.full) win.maximize()
  win.once("ready-to-show", () => win?.show())
  win.on("close", () => { if (win) keep({bounds: win.getNormalBounds(), full: win.isMaximized()}) })
  win.on("closed", () => { win = null })
  win.on("app-command", (_, what) => { if (what === "browser-backward") goBack() })   // the extra button on a mouse

  const page = win.webContents
  page.on("will-navigate", e => {
    const at = page.getURL(), own = at.startsWith(ASK)
    if (own && e.url.startsWith("binjy:")) {
      e.preventDefault()
      const [, what, typed = ""] = e.url.match(/^binjy:(\w+)\??(.*)$/) ?? []
      return void (what === "open" ? connect(decodeURIComponent(typed)) : what === "again" ? open() : what === "ask" && ask())
    }
    if (e.url === "binjy:servers" && addressOf(at) === server) { e.preventDefault(); return ask() }
    // Connecting Plex goes through its own site and comes back. Everything else belongs in the browser.
    if (addressOf(e.url) === server || plex(e.url) || plex(at)) return
    e.preventDefault(); outside(e.url)
  })
  page.setWindowOpenHandler(({url}) => { outside(url); return {action: "deny"} })
  page.on("did-fail-load", (_, code, why, url, main) => {
    if (main && code !== -3 && !url.startsWith("file:")) ask({lost: /CERT/.test(why) ? "This computer doesn't trust its security certificate." : "Check that it's running and that this computer is connected."})
  })
  page.on("render-process-gone", () => open())
  open()
}

function menu() {
  const view: MenuItemConstructorOptions[] = [
    {label: "Back", accelerator: MAC ? "Cmd+[" : "Alt+Left", click: goBack},
    {label: "Reload", accelerator: "CmdOrCtrl+R", click: () => open()},
    {label: "Change address…", click: () => ask()}, {type: "separator"},
    {role: "resetZoom"}, {role: "zoomIn"}, {role: "zoomOut"}, {type: "separator"}, {role: "togglefullscreen"}, {role: "toggleDevTools"}]
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(MAC ? [{role: "appMenu"} as const] : [{label: "File", submenu: [{role: "quit"} as const]}]), {role: "editMenu"}, {label: "View", submenu: view}, {role: "windowMenu"}]))
}

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required")   // another screen of yours may start a film here
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on("second-instance", () => { if (win?.isMinimized()) win.restore(); win?.focus() })
  // Sites see an ordinary Chrome. The last part lets Binjy's own page know where it is.
  app.userAgentFallback = app.userAgentFallback.replace(/ (?:binjy-desktop|Binjy|Electron)\/\S+/gi, "") + ` BinjyDesktop/${app.getVersion()}`
  app.whenReady().then(() => {
    nativeTheme.themeSource = "dark"
    // A page may copy an invite link, fill the screen and keep it awake. Nothing here needs a camera, a microphone or a place.
    const fine = ["clipboard-sanitized-write", "fullscreen", "screen-wake-lock"]
    session.defaultSession.setPermissionRequestHandler((_, what, answer) => answer(fine.includes(what)))
    session.defaultSession.setPermissionCheckHandler((_, what) => fine.includes(what))
    menu(); show()
  }).catch(e => { dialog.showErrorBox("Binjy couldn't start", String(e)); app.quit() })
  app.on("window-all-closed", () => { if (!MAC) app.quit() })
  app.on("activate", () => { if (!win) show() })
}
