// Fetches Mizly itself for the app that works without a server. Mizly's own repository makes it at every change.
import {createHash} from "node:crypto"
import {mkdirSync, writeFileSync} from "node:fs"
import {dirname} from "node:path"

const from = "https://github.com/Mizlytv/Mizly/releases/download/apps/"
// What it's called there, and where the package takes it from. A Mac makes the app for both kinds of Mac.
const files = process.platform === "win32" ? [["mizly-windows-x64.exe", "server/mizly.exe"]] : process.platform === "darwin" ? [["mizly-mac-arm64", "server-arm64/mizly"], ["mizly-mac-x64", "server-x64/mizly"]] : [["mizly-linux-x64", "server/mizly"]]
const get = async (file: string) => { const r = await fetch(from + file); if (!r.ok) throw Error(`${from + file} answered ${r.status}`); return Buffer.from(await r.arrayBuffer()) }
const sums = (await get("sums.txt")).toString()
for (const [name, to] of files) {
  const program = await get(name), sum = createHash("sha256").update(program).digest("hex")
  if (!sums.includes(`${sum}  ${name}`)) throw Error("Mizly is being replaced right now. Try again in a minute.")
  mkdirSync(dirname("vendor/" + to), {recursive: true}); writeFileSync("vendor/" + to, program, {mode: 0o755})
}
