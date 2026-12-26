// Uses the real app against a small stand-in for Binjy: npm test. With PICTURES=1 it also keeps what it saw.
import assert from "node:assert/strict"
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from "node:fs"
import {createServer, type Server} from "node:http"
import type {AddressInfo} from "node:net"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {_electron, type ElectronApplication, type Page} from "playwright"

const listen = (binjy: boolean, port = 0) => new Promise<Server>(ok => {
  const s = createServer((q, r) => {
    if (q.url === "/api/auth/options") { r.setHeader("Content-Type", "application/json"); return r.end(binjy ? `{"setup":false}` : "{}") }
    r.setHeader("Content-Type", "text/html")
    r.end(`<title>Binjy</title><h1>Hello from Binjy</h1><a id="out" href="https://example.com/x">out</a><a id="new" target="_blank" href="https://example.com/new">new</a><a id="own" href="/own">own</a><a id="servers" href="binjy:servers">Change Binjy</a><a id="bad" href="file:///etc/passwd">file</a>`)
  }).listen(port, "127.0.0.1", () => ok(s))
})
const at = (s: Server) => "http://127.0.0.1:" + (s.address() as AddressInfo).port
const pictures = process.env.PICTURES ? "test/pictures" : ""
if (pictures) mkdirSync(pictures, {recursive: true})

let app: ElectronApplication, page: Page
async function start(data: string) {
  // No name on the internet leads anywhere here, so the test never touches the real Binjy.
  app = await _electron.launch({args: [".", "--user-data-dir=" + data, "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", ...(process.env.CI && process.platform === "linux" || process.getuid?.() === 0 ? ["--no-sandbox"] : [])]})
  page = await app.firstWindow(); page.setDefaultTimeout(20000)
  await app.evaluate(({shell}) => { (globalThis as any).outside = []; shell.openExternal = async (url: string) => { (globalThis as any).outside.push(url) } })
}
const outside = () => app.evaluate(() => (globalThis as any).outside.splice(0) as string[])
const press = (id: string) => page.evaluate(id => document.querySelector<HTMLElement>(id)!.click(), id)   // Playwright's own click waits for a page that the app doesn't let in
const heading = (text: string) => page.waitForFunction(t => document.querySelector("h1")?.textContent === t, text)
const shot = async (name: string) => { if (pictures) await page.screenshot({path: `${pictures}/${process.platform}-${name}.png`}).catch(() => {}) }   // some build machines can't
const step = async (what: string, run: () => Promise<unknown>) => { await run(); console.log("ok", what) }

const data = mkdtempSync(join(tmpdir(), "binjy-")), one = await listen(true), two = await listen(true), other = await listen(false)
try {
  await start(data)
  await step("opens app.metadb.net, and says so when it can't", async () => { await heading("Can't reach https://app.metadb.net"); await shot("lost") })
  await step("asks for another address", async () => {
    await press("#change"); await heading("Where is your Binjy?"); await shot("address")
    for (const [typed, answer] of [["not an address", /Enter an address/], [at(other), /isn't a Binjy/], ["127.0.0.1:1", /No answer/]] as const) {
      await page.fill("input", typed); await press("form button")
      await page.waitForFunction(r => new RegExp(r).test(document.querySelector("#note")?.textContent ?? ""), answer.source)
      assert.equal(await page.inputValue("input"), typed)
    }
    await page.fill("input", at(one)); await page.press("input", "Enter"); await heading("Hello from Binjy")
  })
  await step("the page knows it's in the app, and other sites see a Chrome", async () => {
    const agent = await page.evaluate(() => navigator.userAgent)
    assert.match(agent, / Chrome\/\d+\S* Safari\/\S+ BinjyDesktop\/\d+\.\d+\.\d+$/); assert.doesNotMatch(agent, /Electron/)
  })
  await step("links to other sites open in the browser", async () => {
    for (const id of ["#out", "#new", "#bad"]) { await press(id); await page.waitForTimeout(300) } await page.waitForTimeout(500)
    assert.deepEqual(await outside(), ["https://example.com/x", "https://example.com/new"]); assert.equal(page.url(), at(one) + "/"); assert.equal(app.windows().length, 1)
    await press("#own"); await page.waitForURL(at(one) + "/own")
  })
  await step("a page gets nothing from the computer", async () => {
    assert.equal(await page.evaluate(() => typeof (globalThis as any).require + typeof (globalThis as any).process), "undefinedundefined")
    assert.equal(await page.evaluate(() => Notification.requestPermission()), "denied")
    assert.equal(await page.evaluate(() => navigator.permissions.query({name: "geolocation"}).then(p => p.state)), "denied")
  })
  await step("plays what films are made of", async () => {
    const can = await page.evaluate(() => Object.fromEntries(["avc1.640028", "hvc1.1.6.L120.90", "av01.0.08M.08", "mp4a.40.2"].map(c => [c, MediaSource.isTypeSupported(`video/mp4; codecs="${c}"`)])))
    console.log("  ", JSON.stringify(can)); assert.ok(can["avc1.640028"] && can["mp4a.40.2"])
  })
  await step("Change Binjy", async () => { await page.goto(at(one) + "/"); await press("#servers"); await heading("Where is your Binjy?"); await page.fill("input", at(two)); await press("form button"); await page.waitForURL(at(two) + "/") })
  await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setBounds({x: 40, y: 50, width: 900, height: 620}))
  await page.waitForTimeout(500); await app.close()
  await step("remembers the address and the window", async () => {
    assert.equal(JSON.parse(readFileSync(join(data, "binjy.json"), "utf8")).server, at(two))
    await start(data); await page.waitForURL(at(two) + "/")
    const {width, height} = await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getNormalBounds())
    assert.ok(Math.abs(width - 900) < 20 && Math.abs(height - 620) < 40, `${width}x${height}`)
  })
  await step("comes back once Binjy does", async () => {
    const port = (two.address() as AddressInfo).port
    two.closeAllConnections(); await new Promise(ok => two.close(ok))
    await page.reload().catch(() => {}); await heading(`Can't reach http://127.0.0.1:${port}`)
    const again = await listen(true, port); await press("#again"); await heading("Hello from Binjy"); again.closeAllConnections(); again.close()
  })
  await app.close()
  writeFileSync(join(data, "binjy.json"), "not json")
  await step("starts with a broken settings file", async () => { await start(data); await heading("Can't reach https://app.metadb.net"); await app.close() })
} catch (e) {
  if (pictures) await page!.screenshot({path: `${pictures}/${process.platform}-problem.png`}).catch(() => {})
  console.error("::error::" + String(e instanceof Error ? e.stack : e).replaceAll("\n", "%0A").slice(0, 3000), "%0Aat " + page!?.url())
  process.exitCode = 1
} finally { await app!?.close().catch(() => {}); process.exit() }
