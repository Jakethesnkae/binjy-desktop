// Runs Mizly itself on this computer, for the app that works without a server. Its page is only for this app.
import {powerSaveBlocker} from "electron"
import {spawn, type ChildProcess} from "node:child_process"
import {createInterface} from "node:readline"

let child: ChildProcess | null = null, quitting = false, awake = -1
const work = {left: 0, tvs: ""}

/** While Mizly downloads or plays something on a TV, the computer doesn't go to sleep by itself. The screen still may. */
function busy(now: {left?: number, tvs?: string}) {
  Object.assign(work, now)
  const on = !!work.left || !!work.tvs
  if (on && awake < 0) awake = powerSaveBlocker.start("prevent-app-suspension")
  else if (!on && awake >= 0) { powerSaveBlocker.stop(awake); awake = -1 }
}

/** Starts Mizly and gives the address that lets the page in. If it ever stops by itself it starts again, and `moved` hears the new address. */
export function startMizly(program: string, folder: string, key: string, moved: (door: string) => void, failed: (why: string) => void, quick = 0) {
  const began = Date.now(), said: string[] = []
  const one = child = spawn(program, [], {stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: {...process.env, MIZLY_LOCAL: "1", DATA_DIR: folder, MIZLY_KEY: key}})
  createInterface({input: one.stdout!}).on("line", line => { const [, door] = line.match(/^mizly (http:\/\/127\.0\.0\.1:\d+\/open\/\w+)$/) ?? []; if (door) moved(door); const [, left] = line.match(/^downloads (\d+)$/) ?? []; if (left) busy({left: +left}); if (line.startsWith("casting ")) busy({tvs: line.slice(8)}) })
  createInterface({input: one.stderr!}).on("line", line => { said.push(line); if (said.length > 20) said.shift(); console.error("mizly:", line) })
  let over = false
  const ended = (why: string) => {
    if (over) return
    over = true; busy({left: 0, tvs: ""})
    if (quitting) return
    const soon = Date.now() - began < 10000 ? quick + 1 : 0
    if (soon > 3) return failed(said.at(-1) ?? why)
    setTimeout(() => { if (!quitting) startMizly(program, folder, key, moved, failed, soon) }, 500 * soon)
  }
  one.on("error", e => ended(e.message)); one.on("exit", code => ended(`It stopped with code ${code}`)); one.stdin!.on("error", () => {})
}
/** Mizly ends when nobody holds its input any more, so it also ends if this app is cut off. */
export function stopMizly() { quitting = true; child?.stdin?.end() }
