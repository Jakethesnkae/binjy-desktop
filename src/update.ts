// Keeps the Windows app new: looks on its download page at GitHub, fetches a newer version by itself and installs it when the app closes, or right away when asked.
import {app} from "electron"
import updater from "electron-updater"
import {isOurs} from "./signed.ts"

export type Update = {version: string, state: "same" | "looking" | "loading" | "ready" | "failed", next?: string, percent?: number}
export type Updates = {now: () => Update, look: () => void, install: () => void}

export function updates(tell: (u: Update) => void): Updates | null {
  if (process.platform !== "win32" || !app.isPackaged || process.windowsStore) return null   // the Store brings its own updates
  const {autoUpdater: up} = updater
  let u: Update = {version: app.getVersion(), state: "same"}
  const say = (more: Partial<Update>) => { u = {...u, ...more}; tell(u) }
  up.logger = null; up.autoDownload = false
  if (process.env.MIZLY_UPDATES) up.setFeedURL({provider: "generic", url: process.env.MIZLY_UPDATES})   // for tests
  up.on("checking-for-update", () => say({state: "looking"}))
  up.on("update-not-available", () => say({state: "same"}))
  up.on("update-available", i => {
    if (!isOurs(i, process.env.MIZLY_UPDATES ? process.env.MIZLY_UPDATES_KEY : undefined)) return say({state: "failed"})   // not made by Mizly's own build, so it isn't even fetched
    say({state: "loading", next: i.version, percent: 0}); up.downloadUpdate().catch(() => {})
  })
  up.on("download-progress", p => { const percent = Math.floor(p.percent); if (percent !== u.percent) say({percent}) })
  up.on("update-downloaded", i => say({state: "ready", next: i.version}))
  up.on("error", () => say({state: "failed"}))   // no internet, or GitHub is busy: the next look finds it
  const look = () => { if (u.state === "same" || u.state === "failed") up.checkForUpdates().catch(() => {}) }
  setTimeout(look, process.env.MIZLY_UPDATES ? 0 : 10000); setInterval(look, 6 * 3600000)
  return {now: () => u, look, install: () => { if (u.state === "ready") up.quitAndInstall(true, true) }}
}
