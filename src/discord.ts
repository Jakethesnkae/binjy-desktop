// Shows on Discord what someone is watching, if they turned that on. Discord listens on this computer only, and never hears an address or an account.
// The format: https://docs.discord.com/developers/topics/rpc
import {connect, type Socket} from "node:net"
import {join} from "node:path"

export type Showing = {id: string, title: string, sub: string, start: number, end: number}   // id is Mizly's at Discord, and the times are in milliseconds
/** What a page sent, or null if it isn't that. */
export function showing(o: any): Showing | null {
  const text = (v: unknown) => typeof v === "string" ? v.trim().slice(0, 120) : "", time = (v: unknown) => typeof v === "number" && v > 0 && Number.isFinite(v) ? Math.round(v) : 0
  return o && /^\d{15,25}$/.test(o.id) && text(o.title).length > 1 ? {id: o.id, title: text(o.title), sub: text(o.sub), start: time(o.start), end: time(o.end)} : null
}
const frame = (kind: number, body: object) => { const text = Buffer.from(JSON.stringify(body)), head = Buffer.alloc(8); head.writeUInt32LE(kind, 0); head.writeUInt32LE(text.length, 4); return Buffer.concat([head, text]) }

export function pipes(): string[] {
  const n = [...Array(10).keys()]
  if (process.platform === "win32") return n.map(i => `\\\\?\\pipe\\discord-ipc-${i}`)
  const e = process.env, at = e.XDG_RUNTIME_DIR ?? e.TMPDIR ?? e.TMP ?? e.TEMP ?? "/tmp"
  return ["", "app/com.discordapp.Discord", "snap.discord"].flatMap(sort => n.map(i => join(at, sort, `discord-ipc-${i}`)))   // Flatpak and Snap have places of their own
}

export class Discord {
  private open: Socket | null = null
  private id = ""
  private want: Showing | null = null
  private busy = false
  private said = ""
  private next: NodeJS.Timeout | null = null

  show(what: Showing | null) {
    this.want = what
    if (what && this.id && what.id !== this.id) this.close()
    this.next ??= setTimeout(() => { this.next = null; void this.tell() }, 1000)   // Discord takes a few a minute, and skipping makes many
  }
  close() { this.open?.destroy(); this.open = null; this.said = "" }

  private async tell() {
    if (!this.want && !this.open || this.busy) return
    this.busy = true
    try {
      if (!this.open && this.want) for (const path of pipes()) if (this.open = await this.enter(path, this.want.id)) break
      const now = this.want
      const says = JSON.stringify(now && {type: 3, details: now.title, ...(now.sub.length > 1 && {state: now.sub}), ...(now.start && {timestamps: {start: now.start, ...(now.end && {end: now.end})}})})
      if (this.open && says !== this.said) { this.said = says; this.open.write(frame(1, {cmd: "SET_ACTIVITY", args: {pid: process.pid, activity: JSON.parse(says)}, nonce: String(Date.now())})) }
    } finally { this.busy = false }
  }
  /** Knocks, and waits until Discord says hello. */
  private enter(path: string, id: string): Promise<Socket | null> {
    return new Promise(ok => {
      const s = connect(path), late = setTimeout(() => s.destroy(), 3000)
      let heard = Buffer.alloc(0)
      s.on("connect", () => s.write(frame(0, {v: 1, client_id: id})))
      s.on("data", d => {
        heard = Buffer.concat([heard, d])
        while (heard.length >= 8 && heard.length >= 8 + heard.readUInt32LE(4)) {
          const kind = heard.readUInt32LE(0), body = heard.subarray(8, 8 + heard.readUInt32LE(4)); heard = heard.subarray(8 + body.length)
          if (kind === 3) { const pong = Buffer.alloc(8); pong.writeUInt32LE(4, 0); pong.writeUInt32LE(body.length, 4); s.write(Buffer.concat([pong, body])) }
          if (kind === 1 && body.includes('"READY"')) { clearTimeout(late); this.id = id; ok(s) }
          if (kind === 2) s.destroy()
        }
        if (heard.length > 1 << 20) s.destroy()
      })
      s.on("error", () => {})
      s.on("close", () => { clearTimeout(late); if (this.open === s) { this.open = null; this.said = "" } ok(null) })
    })
  }
}
