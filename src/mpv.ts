// Runs mpv as a program of its own, drawing into the app's window, and passes on what the page asks and what mpv tells.
import {spawn, type ChildProcess} from "node:child_process"
import {randomUUID} from "node:crypto"
import {connect, type Socket} from "node:net"
import {tmpdir} from "node:os"
import {join} from "node:path"

type Told = (what: {name: string, data?: unknown}) => void
const WATCHED = ["time-pos", "duration", "demuxer-cache-time", "eof-reached", "paused-for-cache", "video-params", "video-target-params", "audio-out-params", "audio-codec-name", "hwdec-current", "estimated-vf-fps", "container-fps", "frame-drop-count", "audio-params"]
const RAW = "ac3,eac3,dts-hd,truehd", hdr = (o: unknown) => /pq|hlg/.test((o as {gamma?: string} | null)?.gamma ?? ""), channels = (o: unknown) => (o as {"channel-count"?: number} | null)?.["channel-count"] ?? 0

// Electron keeps an empty layer in every window, and Windows puts mpv's window underneath it. This lifts mpv's to the top.
const lift = process.platform !== "win32" ? () => {} : await import("koffi").then(({default: koffi}) => {
  const user32 = koffi.load("user32.dll")
  const find = user32.func("intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 kind, str16 title)")
  const place = user32.func("bool __stdcall SetWindowPos(intptr_t window, intptr_t after, int x, int y, int width, int height, uint32_t how)")
  return (window: string) => { const own = find(BigInt(window), 0, "mpv", null); if (own) place(own, 0, 0, 0, 0, 0, 0x4013) }   // only the order: no move, no size, no focus, don't wait
})

export class Mpv {
  private run: ChildProcess | null = null; private line: Socket | null = null; private waiting: string[] = []; private kept = new Map<string, unknown>(); private subs = ""; private toldAt = 0; private playing = false; private why = ""
  private animated = false; private grainy = false; private slow = false; private filters = ""; private dropped = {at: 0, count: 0}; private raw = false; private wide = false   // what it decides by itself
  constructor(private program: string, private window: string, private tell: Told, private shaders: string, private cache: string, private agent: string, private more: string[] = []) {}

  private start() {
    if (this.run) return
    const pipe = process.platform === "win32" ? `\\\\.\\pipe\\binjy-${randomUUID()}` : join(tmpdir(), `binjy-${randomUUID()}`)
    // Nothing from the person's own mpv, no scripts, no keys or pictures of its own, and playlists can't lead to files on this computer.
    const run = this.run = spawn(this.program, ["--no-config", "--load-scripts=no", "--ytdl=no", "--osc=no", "--osd-level=0", "--input-default-bindings=no", "--input-vo-keyboard=no", "--input-cursor=no", "--cursor-autohide=no", "--no-terminal",
      "--load-unsafe-playlists=no", "--audio-display=no", "--idle=yes", "--force-window=yes", "--keep-open=yes", "--vo=gpu-next", "--hwdec=auto-safe", "--cache=yes", "--demuxer-max-bytes=400MiB", "--demuxer-max-back-bytes=150MiB", "--network-timeout=20",
      // Every tone up to a normal screen's white stays as bright as it was made, also when the file claims far brighter ones. mpv's own choice makes faces in dark films gray.
      "--tone-mapping=mobius", "--dscale=catmull_rom", `--user-agent=${this.agent}`,   // some servers turn away what isn't a browser
      "--audio-client-name=Binjy", `--gpu-shader-cache-dir=${this.cache}`, "--target-colorspace-hint=auto",   // HDR when Windows has it on for this screen, fitted to a normal one when not
      `--audio-spdif=${this.raw ? RAW : ""}`, `--wid=${this.window}`, `--input-ipc-server=${pipe}`, ...this.more], {stdio: "ignore", windowsHide: true})
    const gone = () => { if (this.run !== run) return; this.run = null; this.line?.destroy(); this.line = null; this.waiting = []; if (this.playing) { this.playing = false; this.tell({name: "gone"}) } }
    run.on("error", gone); run.on("exit", gone)
    this.reach(pipe, run, 0)
    WATCHED.forEach((name, n) => this.send("observe_property", n + 1, name))
    for (const [name, value] of this.kept) this.send("set_property", name, value)
    this.filters = ""; this.filter(); this.send("request_log_messages", "v")
  }
  private reach(pipe: string, run: ChildProcess, tries: number) {
    if (this.run !== run) return
    const line = connect(pipe)
    line.on("connect", () => { this.line = line; line.setEncoding("utf8"); for (const w of this.waiting.splice(0)) line.write(w) })
    line.on("error", () => { if (this.line !== line && tries < 100) setTimeout(() => this.reach(pipe, run, tries + 1), 100); else if (this.run === run) run.kill() })
    let text = ""
    line.on("data", more => { text += more; const whole = text.split("\n"); text = whole.pop()!; for (const one of whole) if (one) this.heard(JSON.parse(one)) })
  }
  private send(...command: unknown[]) { const text = JSON.stringify({command}) + "\n"; this.line ? this.line.write(text) : this.waiting.push(text) }

  private heard(m: {event?: string, name?: string, data?: unknown, reason?: string, prefix?: string, level?: string, text?: string}) {
    // What went wrong, for the page to show. Never an address, because the sign-in is in there.
    if (m.event === "log-message" && m.text && (/HTTP error \d|certificate|timed out|refused|failed to resolve/i.test(m.text) || !this.why && /^(warn|error|fatal)$/.test(m.level ?? "") && /^(stream|lavf|cplayer)/.test(m.prefix ?? ""))) this.why = m.text.replace(/\S+:\/\/\S+|https?: /g, "").replace(/\s+/g, " ").trim().slice(0, 160)
    if (m.event === "file-loaded" || m.event === "video-reconfig") this.lift()
    // Films for normal screens are made for a white of 100. mpv would ask Windows, which says 80 there, and HDR films would look too bright and grainy.
    if (m.event === "property-change" && m.name === "video-target-params") { this.send("set_property", "hdr-reference-white", hdr(m.data) ? "auto" : 100); this.send("set_property", "target-contrast", hdr(m.data) ? "inf" : "auto") }   // an HDR screen works out black by itself
    if (m.event === "property-change") this.decide(m.name ?? "", m.data)
    if (m.event === "file-loaded") { if (this.subs) this.send("sub-add", this.subs, "select"); this.tell({name: "loaded"}) }
    else if (m.event === "playback-restart") { this.toldAt = 0; this.tell({name: "ready"}) }
    else if (m.event === "end-file" && m.reason === "error") { this.playing = false; setTimeout(() => { if (!this.playing) this.tell({name: "failed", data: this.why}) }, 150) }   // the reason can come just after
    else if (m.event === "property-change" && m.name) {
      if (m.name === "time-pos") { if (Date.now() - this.toldAt < 200) return; this.toldAt = Date.now() }
      this.tell({name: m.name, data: m.data ?? null})
    }
  }

  /** Chooses what helps this film on this computer. */
  private decide(name: string, data: unknown) {
    if (name === "video-params" && data && this.grainy !== hdr(data)) { this.grainy = hdr(data); this.filter() }
    // Too much for this graphics card: a second of film lost within ten. Then a plain picture is the better one.
    if (name === "frame-drop-count" && typeof data === "number") {
      if (data < this.dropped.count || Date.now() - this.dropped.at > 10000) this.dropped = {at: Date.now(), count: data}
      else if (data - this.dropped.count >= 24 && this.filters) { this.slow = true; this.filter() }
    }
    // Speakers for more than two channels: a receiver, which gets Dolby and DTS as they are. Where Windows says that can't be, mpv plays it the usual way by itself.
    if (name === "audio-params") this.wide = channels(data) > 2
    if (name === "audio-out-params" && data && this.wide && !/^spdif/.test((data as {format?: string}).format ?? "") && this.raw !== channels(data) > 2) { this.raw = !this.raw; this.send("set_property", "audio-spdif", this.raw ? RAW : "") }
  }
  /** Less grain only touches a film that has a lot of it. Sharper lines help drawings, and make other films worse. */
  private filter() {
    const use = this.slow ? [] : [...(this.grainy ? ["grain"] : []), ...(this.animated ? ["Anime4K_Upscale_CNN_x2_M"] : [])]
    if (use.join() !== this.filters) this.send("set_property", "glsl-shaders", use.map(f => join(this.shaders, f + ".glsl")))
    this.filters = use.join()
    this.tell({name: "filters", data: this.slow ? "Picture filters off, this computer is too slow for them" : [this.grainy && "Less grain if there is a lot", this.animated && "Sharper lines"].filter(Boolean).join(", ")})
  }

  load(url: string, animated: boolean, start: number, pick: {audio: number, sub: number} | null, subs: string) {
    this.start(); this.subs = subs; this.playing = true; this.why = ""; this.animated = animated; this.filter()
    // A converted film comes in pieces, whose addresses don't repeat the sign-in.
    const at = new URL(url), pass = at.pathname.endsWith(".m3u8") ? [...at.searchParams].find(([k]) => /^(X-Plex-Token|ApiKey|api_key)$/.test(k)) : null
    this.send("set_property", "http-header-fields", pass ? [`${pass[0] === "X-Plex-Token" ? pass[0] : "X-Emby-Token"}: ${pass[1]}`] : [])
    this.send("set_property", "start", String(start)); this.send("set_property", "aid", pick?.audio || "auto"); this.send("set_property", "sid", pick?.sub || "no")
    this.send("loadfile", url, "replace")
  }
  lift() { if (this.run) lift(this.window) }
  stop() { this.playing = false; if (this.run) this.send("stop") }
  seek(to: number) { this.send("seek", to, "absolute") }
  set(name: string, value: unknown) { this.kept.set(name, value); if (this.run) this.send("set_property", name, value) }
  quit() { const run = this.run; this.playing = false; this.run = null; this.line?.destroy(); run?.kill() }
}
