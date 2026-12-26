// Fetches mpv for the Windows app from the mpv project itself, and makes sure it's exactly the version this app was tested with.
import {execFileSync} from "node:child_process"
import {createHash} from "node:crypto"
import {mkdirSync, writeFileSync} from "node:fs"

const NAME = "mpv-v0.42.0-x86_64-w64-mingw32-full.zip", SUM = "c7d4ff6a67dd33659f71d81efa56335fea2213c7522fd67235f3abf0d9ea1dbd"
const from = `https://github.com/mpv-player/mpv/releases/download/v0.42.0/${NAME}`, to = "vendor/mpv"
const answer = await fetch(from)
if (!answer.ok) throw Error(`${from} answered ${answer.status}`)
const zip = Buffer.from(await answer.arrayBuffer()), sum = createHash("sha256").update(zip).digest("hex")
if (sum !== SUM) throw Error(`This isn't the mpv that was tested: ${sum}`)
mkdirSync(to, {recursive: true}); writeFileSync("vendor/mpv.zip", zip)
execFileSync("tar", ["-xf", "../mpv.zip", "mpv.exe", "LICENSE.GPL"], {cwd: to})   // Windows' own tar opens zip files
writeFileSync(`${to}/SOURCE.txt`, `mpv 0.42.0, unchanged, from ${from}\nIt is a program of its own under the license in LICENSE.GPL. Its source code: https://github.com/mpv-player/mpv/tree/v0.42.0\n`)
