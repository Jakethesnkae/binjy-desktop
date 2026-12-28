// Fetches Mizly itself for the app that works without a server. Mizly's own repository makes it at every change.
import {createHash} from "node:crypto"
import {mkdirSync, writeFileSync} from "node:fs"

const from = "https://github.com/Jakethesnkae/Binjy/releases/download/apps/", windows = process.platform === "win32", name = windows ? "binjy-windows-x64.exe" : "binjy-linux-x64"
const get = async (file: string) => { const r = await fetch(from + file); if (!r.ok) throw Error(`${from + file} answered ${r.status}`); return Buffer.from(await r.arrayBuffer()) }
const [program, sums] = await Promise.all([get(name), get("sums.txt")]), sum = createHash("sha256").update(program).digest("hex")
if (!sums.toString().includes(`${sum}  ${name}`)) throw Error("Mizly is being replaced right now. Try again in a minute.")
mkdirSync("vendor/server", {recursive: true}); writeFileSync(windows ? "vendor/server/binjy.exe" : "vendor/server/binjy", program, {mode: 0o755})
