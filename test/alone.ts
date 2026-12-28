// The app with Mizly inside it, against a small stand-in for Jellyfin: npm run test-alone. BINJY_APP=release-alone/… tests the packed app.
import assert from "node:assert/strict"
import {mkdirSync, mkdtempSync, readFileSync, readdirSync} from "node:fs"
import {createServer} from "node:http"
import type {AddressInfo} from "node:net"
import {tmpdir} from "node:os"
import {join, resolve} from "node:path"
import {_electron, type ElectronApplication, type Page} from "playwright"

const WINDOWS = process.platform === "win32"   // there mpv plays, and elsewhere the page does
const film = {Id: "f1", Type: "Movie", Name: "Harbor Lights", ProductionYear: 2021, RunTimeTicks: 6e8, UserData: {}, MediaSources: [{Id: "f1", Container: "mkv", SupportsDirectPlay: true, MediaStreams: [{Type: "Video", Codec: WINDOWS ? "hevc" : "h264", Width: 640, Height: 360, Index: 0}]}]}
const asked: string[] = []
const jellyfin = createServer((q, r) => {
  const {pathname: at, searchParams: s} = new URL(q.url!, "http://x"), say = (d: unknown) => { r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify(d)) }
  asked.push(at); q.resume()
  if (at.endsWith("/stream")) { const f = readFileSync(WINDOWS ? "test/film.mkv" : "test/sdr.mkv"), [, from] = q.headers.range?.match(/bytes=(\d+)-/) ?? []; r.writeHead(from ? 206 : 200, {"Accept-Ranges": "bytes", "Content-Length": f.length - Number(from ?? 0), ...(from && {"Content-Range": `bytes ${from}-${f.length - 1}/${f.length}`})}); return r.end(f.subarray(Number(from ?? 0))) }
  if (at === "/System/Info/Public") return say({ServerName: "Den", Version: "10.11", Id: "a".repeat(32)})
  if (at.endsWith("AuthenticateByName")) return say({AccessToken: "secret-token", User: {Id: "u1", Name: "jake"}})
  if (at === "/UserViews") return say({Items: [{Name: "Movies", Id: "m", CollectionType: "movies"}]})
  if (at.includes("/Images/")) { r.statusCode = 404; return r.end() }
  if (at.endsWith("PlaybackInfo")) return say({PlaySessionId: "x", MediaSources: film.MediaSources})
  if (at === "/Items" || at === "/UserItems/Resume" || s.has("Ids")) return say({Items: [film]})
  say({Items: []})
}).listen(0, "127.0.0.1")
await new Promise(ok => jellyfin.once("listening", ok))

const PACKED = process.env.BINJY_APP && resolve(process.env.BINJY_APP), data = mkdtempSync(join(tmpdir(), "binjy-alone-"))
if (!PACKED) process.env.BINJY_SERVER ??= resolve("vendor/server", WINDOWS ? "binjy.exe" : "binjy")
process.env.BINJY_PAGES = `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}/pages.zip`; process.env.BINJY_MPV_MORE ??= "--ao=null"
let app: ElectronApplication, page: Page
const start = async () => {
  app = await _electron.launch({executablePath: PACKED, args: [...(PACKED ? [] : ["."]), "--user-data-dir=" + data, "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", ...(process.env.CI && process.platform === "linux" || process.getuid?.() === 0 ? ["--no-sandbox"] : [])]})
  page = await app.firstWindow(); page.setDefaultTimeout(30000)
}
const shot = async (name: string) => { if (process.env.PICTURES) { mkdirSync("test/pictures", {recursive: true}); await page.screenshot({path: `test/pictures/${process.platform}-alone-${name}.png`}).catch(() => {}) } }
const step = async (what: string, run: () => Promise<unknown>) => { await run(); console.log("ok", what) }
const until = async (what: string, run: () => unknown) => { for (let n = 0; n < 150; n++) { if (await run()) return; await new Promise(ok => setTimeout(ok, 200)) } throw Error("never " + what) }
const poster = () => page.waitForSelector("section .row .card"), answers = (at: string) => fetch(at).then(() => true, () => false)
try {
  await start()
  await step("opens without any server or internet", async () => { await page.waitForSelector(".first"); assert.equal(await page.textContent(".first h1"), "Mizly"); await shot("welcome") })
  await step("connects a media server", async () => {
    await page.click("text=Jellyfin"); await page.waitForSelector("main form")
    for (const [n, v] of [`127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, "jake", "pw"].entries()) await page.fill(`main form input >> nth=${n}`, v)
    await page.click("main form button.main"); await poster(); await shot("home")
  })
  await step("plays a film", async () => {
    await page.click("section .row .card"); await page.click(".hero .main")
    await until("played", () => page.evaluate("video.currentTime > .5 && !video.paused")); await shot("film")
    console.log("  ", await page.evaluate("$('how').textContent")); await page.evaluate("closePlayer()")
  })
  const at = new URL(page.url()).origin
  await step("lets nobody else in", async () => assert.equal((await fetch(at + "/api/home")).status, 401))
  await step("keeps the sign-in locked", async () => { for (const f of readdirSync(join(data, "binjy"))) assert.ok(!readFileSync(join(data, "binjy", f)).includes("secret-token"), f) })
  await step("ends with the app", async () => { await app.close(); await until("ended", async () => !await answers(at)) })
  await step("remembers everything the next time", async () => { await start(); await poster() })
  await step("comes back if Mizly itself is cut off", async () => {
    const pid = await app.evaluate(() => (globalThis as any).process._getActiveHandles().find((h: any) => h.spawnfile)?.pid as number); process.kill(pid)
    await until("came back", async () => (await fetch(new URL(page.url()).origin + "/healthz").then(r => r.ok, () => false)) && await app.evaluate((_, old) => (globalThis as any).process._getActiveHandles().find((h: any) => h.spawnfile)?.pid !== old, pid))
    await poster()
  })
  await step("asks for newer pages by itself", () => until("asked", () => asked.includes("/pages.zip")))
} catch (e) { await shot("failed"); console.log("why", await page!.evaluate("[!!window.binjyPlayer, own, video.error?.message, logs.slice(-6)]").catch(String)); console.log(await page!.evaluate(() => document.body.innerText).catch(() => "")); throw e } finally { await app!?.close().catch(() => {}); jellyfin.close(); jellyfin.closeAllConnections() }
