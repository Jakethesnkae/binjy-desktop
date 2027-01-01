// Fetches Mizly itself for the app that works without a server. Mizly's own repository makes it, and the owner signs what each file must be.
import {createHash, verify} from "node:crypto"
import {mkdirSync, writeFileSync} from "node:fs"
import {dirname} from "node:path"

const KEY = "MCowBQYDK2VwAyEAKe2lJmuH+eFX5JRNinZaqQuQWJu24T7qIzuYJ82SxYg="   // the other half is only on the owner's server
const from = "https://github.com/Mizlytv/Mizly/releases/download/apps/"
// What it's called there, and where the package takes it from. A Mac makes the app for both kinds of Mac.
const files = process.platform === "win32" ? [["mizly-windows-x64.exe", "server/mizly.exe"]] : process.platform === "darwin" ? [["mizly-mac-arm64", "server-arm64/mizly"], ["mizly-mac-x64", "server-x64/mizly"]] : [["mizly-linux-x64", "server/mizly"]]
const get = async (file: string) => { const r = await fetch(from + file); if (!r.ok) throw Error(`${from + file} answered ${r.status}`); return Buffer.from(await r.arrayBuffer()) }

/** The list of files and their sha256, if the owner signed it. The signature is the last line. */
export function list(signed: string, key = KEY) {
  const [, said, signature] = signed.match(/^([^]*\n)signature (\S+)\n$/) ?? []
  if (!said || !verify(null, Buffer.from(said), {key: Buffer.from(key, "base64"), format: "der", type: "spki"}, Buffer.from(signature, "base64"))) throw Error("Mizly isn't signed by its owner")
  return said.split("\n")
}

if (process.argv[1]?.endsWith("get-server.ts")) {
  const right = list((await get("signed.txt")).toString())
  for (const [name, to] of files) {
    const program = await get(name), sum = createHash("sha256").update(program).digest("hex")
    if (!right.includes(`${sum}  ${name}`)) throw Error("Mizly is being replaced right now. Try again in a minute.")
    mkdirSync(dirname("vendor/" + to), {recursive: true}); writeFileSync("vendor/" + to, program, {mode: 0o755})
  }
}
