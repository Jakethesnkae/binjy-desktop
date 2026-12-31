// Runs mpv as a program of its own, drawing into the app's window, and passes on what the page asks and what mpv tells.
import {spawn, type ChildProcess} from "node:child_process"
import {randomUUID} from "node:crypto"
import {readFileSync, rmSync} from "node:fs"
import {connect, type Socket} from "node:net"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {certificates} from "./linux.ts"
import {mpvOf, namedIn, shadersOf, type Values} from "./settings.ts"

const LOOK = 4040   // marks the answer to a look at the picture
type Told = (what: {name: string, data?: unknown}) => void
const WATCHED = ["time-pos", "duration", "demuxer-cache-time", "eof-reached", "paused-for-cache", "video-params", "video-target-params", "audio-out-params", "audio-codec-name", "hwdec-current", "estimated-vf-fps", "container-fps", "frame-drop-count", "current-tracks/video/dolby-vision-profile", "current-ao", "audio-device-list",
  ...["video-codec", "video-bitrate", "audio-params", "audio-bitrate", "decoder-frame-drop-count", "display-fps", "avsync", "cache-speed"]]   // only for the performance overlay
const QUICK = ["avsync", "cache-speed", "estimated-vf-fps", "video-bitrate", "audio-bitrate"]   // change with every frame, but nobody reads that fast

// The mpv for Linux is built without scripts, and doesn't check a server's certificate by itself. Without a graphics card it draws slowly, instead of not at all.
const OWN = process.platform === "win32" ? ["--load-scripts=no", "--ytdl=no", "--osc=no"] : ["--tls-verify=yes", ...(certificates ? [`--tls-ca-file=${certificates}`] : []), "--gpu-sw=yes"]

// Electron keeps an empty layer in every window, and Windows puts mpv's window underneath it. This lifts mpv's to the top.
const lift = process.platform !== "win32" ? () => {} : await import("koffi").then(({default: koffi}) => {
  const user32 = koffi.load("user32.dll")
  const find = user32.func("intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 kind, str16 title)")
  const place = user32.func("bool __stdcall SetWindowPos(intptr_t window, intptr_t after, int x, int y, int width, int height, uint32_t how)")
  return (window: string) => { const own = find(BigInt(window), 0, "mpv", null); if (own) place(own, 0, 0, 0, 0, 0, 0x4013) }   // only the order: no move, no size, no focus, don't wait
})

export class Mpv {
  private run: ChildProcess | null = null; private line: Socket | null = null; private waiting: string[] = []; private kept = new Map<string, unknown>(); private subs = ""; private toldAt = 0; private lately = new Map<string, number>(); private playing = false; private why = ""
  private film = false; private shown = ""; private white: unknown = "auto"; private dolby = 0; private vivid = false; private filter = ""; private silent = false   // whether this film is HDR, its Dolby Vision profile, whether the screen shows HDR, and whether there are no speakers
  constructor(private program: string, private window: string, private tell: Told, private values: Values, private shaders: string, private cache: string, private agent: string, private conf: string, private more: string[] = []) {}
  private own = ""; private theirs = new Set<string>()   // the person's own mpv.conf as it was when mpv started, and what it sets
  private read() { try { return readFileSync(this.conf, "utf8") } catch { return "" } }


  private start() {
    if (this.run) return
    const pipe = process.platform === "win32" ? `\\\\.\\pipe\\mizly-${randomUUID()}` : join(tmpdir(), `mizly-${randomUUID()}`)
    // Nothing from the person's own mpv, no scripts, no keys or pictures of its own, and playlists can't lead to files on this computer.
    this.own = this.read(); this.theirs = namedIn(this.own)
    const run = this.run = spawn(this.program, ["--no-config", ...OWN, "--osd-level=0", "--audio-display=no", "--vo=gpu-next", "--cache=yes", "--demuxer-max-bytes=400MiB", "--demuxer-max-back-bytes=150MiB", "--network-timeout=20",
      // As in Plex: colors a screen can't show are cut off. mpv's own way bends them back, which turns strong greens and teals a little gray.
      // As in Silo: one brightness for the whole film. Measured scene by scene, a window in a dark room is as bright as the screen gets.
      // As Plezy has it: HDR the way mpv does it, black is really black, and subtitles as their file has them.
      "--tone-mapping=bt.2390", "--hdr-compute-peak=no", "--gamut-mapping-mode=clip", "--scale=spline36", "--cscale=spline36", "--dscale=lanczos", "--dscale-blur=0.9", "--dither=fruit", "--target-contrast=inf", "--sub-ass-override=no", "--audio-fallback-to-null=yes",
      `--user-agent=${this.agent}`,   // some servers turn away what isn't a browser
      "--audio-client-name=Mizly", `--gpu-shader-cache-dir=${this.cache}`,
      ...(this.own ? [`--include=${this.conf}`] : []),   // wins over all of the above. A mistake in it costs only that line. What follows, the app can't do without.
      "--input-default-bindings=no", "--input-vo-keyboard=no", "--input-cursor=no", "--cursor-autohide=no", "--no-terminal", "--load-unsafe-playlists=no", "--idle=yes", "--force-window=yes", "--keep-open=yes", `--wid=${this.window}`, `--input-ipc-server=${pipe}`, ...this.more], {stdio: "ignore", windowsHide: true})
    const gone = () => { if (this.run !== run) return; this.run = null; this.looking = false; this.line?.destroy(); this.line = null; this.waiting = []; if (this.playing) { this.playing = false; this.tell({name: "gone"}) } }
    run.on("error", gone); run.on("exit", gone)
    this.reach(pipe, run, 0)
    WATCHED.forEach((name, n) => this.send("observe_property", n + 1, name))
    for (const [name, value] of this.kept) this.send("set_property", name, value)
    this.shown = ""; this.white = "auto"; this.filter = ""; this.apply()
    this.send("request_log_messages", "v")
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

  private heard(m: {request_id?: number, error?: string, event?: string, name?: string, data?: unknown, reason?: string, prefix?: string, level?: string, text?: string}) {
    if (m.request_id === LOOK) return void this.looked(m.error === "success")
    // What went wrong, for the page to show. Never an address, because the sign-in is in there.
    if (m.event === "log-message" && m.text && (/HTTP error \d|certificate|timed out|refused|failed to resolve/i.test(m.text) || !this.why && /^(warn|error|fatal)$/.test(m.level ?? "") && /^(stream|lavf|cplayer)/.test(m.prefix ?? ""))) this.why = m.text.replace(/\S+:\/\/\S+|https?: /g, "").replace(/\s+/g, " ").trim().slice(0, 160)
    if (m.event === "file-loaded" || m.event === "video-reconfig") this.lift()
    // Before the first picture, mpv only knows a film's size. Taking that for a normal film would change the brightness, and switch the screen's HDR off and on between episodes.
    if (m.event === "property-change" && m.name === "video-params" && m.data && !(m.data as {gamma?: string}).gamma) return
    if (m.event === "property-change" && m.name === "video-params" && m.data) { this.film = /pq|hlg/.test((m.data as {gamma?: string}).gamma ?? ""); this.fit() }
    if (m.event === "property-change" && m.name?.endsWith("dolby-vision-profile")) { this.dolby = Number(m.data) || 0; this.fit() }
    if (m.event === "property-change" && m.name === "video-target-params" && m.data) { this.vivid = (m.data as {gamma?: string}).gamma === "pq"; this.fit() }
    // Headphones pulled out, or the computer slept: the film goes on in silence, and the sound comes back with the speakers.
    if (m.event === "property-change" && m.name === "current-ao") this.silent = m.data === "null"
    if (m.event === "property-change" && m.name === "audio-device-list" && this.silent && this.playing && !this.more.length) this.send("ao-reload")
    if (m.event === "file-loaded") { if (this.subs) this.send("sub-add", this.subs, "select"); this.tell({name: "loaded"}) }
    else if (m.event === "playback-restart") { this.toldAt = 0; this.tell({name: "ready"}) }
    else if (m.event === "end-file" && m.reason === "error") { this.playing = false; setTimeout(() => { if (!this.playing) this.tell({name: "failed", data: this.why}) }, 150) }   // the reason can come just after
    else if (m.event === "property-change" && m.name) {
      if (QUICK.includes(m.name)) { if (Date.now() - (this.lately.get(m.name) ?? 0) < 900) return; this.lately.set(m.name, Date.now()) }
      if (m.name === "time-pos") { if (Date.now() - this.toldAt < 200) return; this.toldAt = Date.now() }
      this.tell({name: m.name, data: m.data ?? null})
    }
  }

  /** What depends on whether the film is HDR. NVScaler isn't made for that, and the grain filter only for that. */
  private fit() {
    // Windows calls a normal screen's white 80, which shows HDR films 2.5 times as bright as Plex does, with gray shadows. 203 is what they are made for.
    const white = this.film ? 203 : "auto"
    if (white !== this.white && !this.theirs.has("hdr-reference-white")) this.send("set_property", "hdr-reference-white", this.white = white)
    // HDR10+ and Dolby Vision say how bright each scene is, which Silo and Plex don't follow. Dolby's profiles 7 and 8 have plain HDR underneath; 5 has only Dolby's own colors.
    // On a normal screen every film counts as made for 1000 nits, as in Silo, so one made for 4000 isn't darker. It also comes out within 8 of 255 of Plex. An HDR screen gets the film's own number.
    const filter = "format:hdr10plus=no" + (this.dolby === 7 || this.dolby === 8 ? ":dolbyvision=no" : "") + (this.film && !this.vivid ? ":max-luma=1000" : "")
    if (filter !== this.filter && !this.theirs.has("vf")) this.send("set_property", "vf", this.filter = filter)
    const use = this.values.shader === (this.film ? "nvscaler" : "grain") ? [] : shadersOf(this.values.shader)
    if (use.join() === this.shown || this.theirs.has("glsl-shaders")) return
    this.shown = use.join(); this.send("set_property", "glsl-shaders", use.map(f => join(this.shaders, f + ".glsl")))
  }
  change(values: Values) { const before = mpvOf(this.values); this.values = values; if (this.run) this.apply(before) }
  /** Tells mpv the settings, or only what's different from before. */
  private apply(before: Record<string, unknown> = {}) {
    for (const [name, value] of Object.entries(mpvOf(this.values))) if (JSON.stringify(value) !== JSON.stringify(before[name]) && !this.theirs.has(name) && !this.more.some(m => m.startsWith(`--${name}=`))) this.send("set_property", name, value)
    this.fit()
  }
  /** Stops the film for a moment, while the screen switches. */
  hold(seconds: number) { this.send("set_property", "pause", true); setTimeout(() => this.send("set_property", "pause", this.kept.get("pause") ?? false), seconds * 1000) }

  load(url: string, start: number, pick: {audio: number, sub: number} | null, subs: string) {
    if (this.run && this.read() !== this.own) this.quit()   // what changed in their file counts from the next film
    this.start(); this.subs = subs; this.playing = true; this.why = ""
    // A converted film comes in pieces, whose addresses don't repeat the sign-in.
    const at = new URL(url), pass = at.pathname.endsWith(".m3u8") ? [...at.searchParams].find(([k]) => /^(X-Plex-Token|ApiKey|api_key)$/.test(k)) : null
    this.send("set_property", "http-header-fields", pass ? [`${pass[0] === "X-Plex-Token" ? pass[0] : "X-Emby-Token"}: ${pass[1]}`] : [])
    this.send("set_property", "start", String(start)); this.send("set_property", "aid", pick?.audio || "auto"); this.send("set_property", "sid", pick?.sub || "no")
    this.send("loadfile", url, "replace")
  }
  lift() { if (this.run) lift(this.window) }
  stop() { this.playing = false; if (this.run) this.send("stop") }
  /** A tiny gray copy of the picture, in which the page looks for black bars that are part of the film. */
  glimpse() { if (this.playing && !this.looking) { this.looking = true; this.line?.write(JSON.stringify({command: ["screenshot-to-file", this.look, "video"], request_id: LOOK, async: true}) + "\n") ?? (this.looking = false) } }
  private looking = false; private look = join(tmpdir(), `mizly-${randomUUID()}.jpg`)
  private async looked(ok: boolean) {
    try {
      if (!ok) return
      const {nativeImage} = await import("electron"), b = nativeImage.createFromPath(this.look).resize({width: 40, height: 180, quality: "good"}).toBitmap()   // blue, green, red and see-through
      if (b.length === 40 * 180 * 4) this.tell({name: "glimpse", data: Buffer.from(Array.from({length: 40 * 180}, (_, n) => Math.max(b[n * 4], b[n * 4 + 1], b[n * 4 + 2]))).toString("base64")})
    } catch {} finally { this.looking = false; rmSync(this.look, {force: true}) }
  }
  seek(to: number) { this.send("seek", to, "absolute") }
  set(name: string, value: unknown) { this.kept.set(name, value); if (this.run) this.send("set_property", name, value) }
  quit() { const run = this.run; this.playing = false; this.run = null; this.line?.destroy(); this.line = null; this.waiting = []; run?.kill() }
}
