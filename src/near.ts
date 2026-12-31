// Asks the network at home which media servers are there. Emby, Jellyfin and Plex answer a question sent to everyone; Silo announces itself over mDNS.
// These are only hints: Mizly checks each one before it's shown.
import {createSocket, type Socket} from "node:dgram"
import {networkInterfaces} from "node:os"
import {names} from "./address.ts"

export type Near = {type: "emby" | "jellyfin" | "silo" | "plex", address: string, id?: string, name?: string}
const PORT = 7359, MDNS = "224.0.0.251", ASK = {emby: "who is EmbyServer?", jellyfin: "who is JellyfinServer?"}
const label = (s: string) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)])
export const PLEX = "M-SEARCH * HTTP/1.0\r\n\r\n"
export const SILO = Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), label("_silo"), label("_tcp"), label("local"), Buffer.from([0, 0, 12, 0, 1])])
const ours = () => Object.values(networkInterfaces()).flat().filter(i => i!.family === "IPv4" && !i!.internal).map(i => i!)

export async function near(wait = 2500): Promise<Near[]> {
  const found = new Map<string, Near>(), open: Socket[] = [], homes = ours()
  const add = (type: Near["type"], address: unknown) => { if (typeof address === "string" && /^https?:\/\/[^\s"]{3,200}$/i.test(address)) found.set(type + address, {type, address}) }
  const socket = (hear: (data: Buffer, from: string) => void) => { const s = createSocket({type: "udp4", reuseAddr: true}); open.push(s); s.on("error", () => {}); s.on("message", (d, {address}) => { try { hear(d, address) } catch {} }); return s }
  const send = (s: Socket, what: string | Buffer, port: number, to: string) => s.send(what, port, to, () => {})   // some networks refuse it
  for (const home of homes) for (const type of ["emby", "jellyfin"] as const) {
    // In Docker a server may tell an address that only exists in there, so the one it answered from counts too.
    const s = socket((d, from) => { add(type, JSON.parse(d.toString()).Address); add(type, `http://${from}:8096`) })
    const all = home.address.split(".").map((n, i) => +n | 255 & ~+home.netmask.split(".")[i]).join(".")
    s.bind(0, home.address, () => { s.setBroadcast(true); const ask = () => { for (const to of ["255.255.255.255", all]) send(s, ASK[type], PORT, to) }; ask(); setTimeout(() => open.length && ask(), 350) })
  }
  for (const home of homes) {
    const s = socket((d, from) => { if (d.includes("plex/media-server")) add("plex", `http://${from}:${/^Port: *(\d+)/im.exec(d.toString())?.[1] ?? 32400}`) })
    s.bind(0, home.address, () => { s.setBroadcast(true); try { s.setMulticastInterface(home.address) } catch {}; const ask = () => { for (const to of ["239.0.0.250", "255.255.255.255"]) send(s, PLEX, 32414, to) }; ask(); setTimeout(() => open.length && ask(), 350) })
  }
  // Silo only answers questions from the mDNS port, to everyone. It tells the port of its own API; Mizly uses the one for Jellyfin apps.
  for (const home of homes) {
    const s = socket((d, from) => { if (d[2] & 128 && d.includes(label("_silo"))) add("silo", `http://${from}:8096`) })
    s.bind(5353, () => { try { s.addMembership(MDNS, home.address); s.setMulticastInterface(home.address) } catch { return }; send(s, SILO, 5353, MDNS); setTimeout(() => open.length && send(s, SILO, 5353, MDNS), 350) })
  }
  await new Promise(ok => setTimeout(ok, wait))
  for (const s of open.splice(0)) try { s.close() } catch {}
  return [...found.values()].sort((a, b) => +(a.type === "silo") - +(b.type === "silo")).slice(0, 24)   // a Jellyfin next to it on the same computer is no Silo
}

let last = {at: -Infinity, found: Promise.resolve<Near[]>([])}
/** What was heard lately, so a film doesn't wait for it every time. */
export const heard = () => { if (performance.now() - last.at > 300000) last = {at: performance.now(), found: near().catch(() => [])}; return last.found }

const PRIVATE = /^(https?:\/\/(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))(\.\d+)+(:\d+)?(\/[\w./-]*)?|https:\/\/(10-\d+|192-168|172-(1[6-9]|2\d|3[01]))-\d+-\d+\.[0-9a-f]+\.plex\.direct(:\d+)?)$/i   // Plex has names for such addresses, for servers that only take secure connections
const INFO = "/System/Info/Public"
const lately = new Map<string, {at: number, found: Promise<string>}>()
/** Where a server of someone's is on this network, or "". An address only counts if a server with this id answers there, because the sign-in goes to it next. */
export function home(o: {type?: unknown, id?: unknown, tried?: unknown}): Promise<string> {
  const id = String(o?.id ?? ""), path = o?.type === "plex" ? "/identity" : INFO, tried = Array.isArray(o?.tried) ? o.tried.map(String) : [], key = [path, id, ...tried].join(" "), known = lately.get(key)
  if (!/^[\w-]{6,80}$/.test(id)) return Promise.resolve("")
  if (known && performance.now() - known.at < 60000) return known.found
  const ask = async (at: string) => { const r = await fetch(at + path, {redirect: "error", signal: AbortSignal.timeout(1500)}); if (!names(await r.text(), id)) throw Error("another server"); return at }
  const first = (list: string[]) => Promise.any([...new Set(list)].filter(a => PRIVATE.test(a)).slice(0, 24).map(a => ask(a.replace(/\/+$/, "")))).catch(() => "")
  const found = first(tried).then(async at => at || first((await heard()).map(n => n.address)))
  lately.set(key, {at: performance.now(), found})
  return found
}

/** Which server answers at an address on this network, as someone typed it. */
export async function who(address: unknown): Promise<{id: string, name: string} | null> {
  const typed = String(address).trim(), at = (typed.includes("://") ? typed : "http://" + typed).replace(/\/+$/, "")
  if (!PRIVATE.test(at)) return null
  const {Id, ServerName} = await fetch(at + INFO, {redirect: "error", signal: AbortSignal.timeout(1500)}).then(r => r.json()).catch(() => ({})) as {Id?: unknown, ServerName?: unknown}
  return typeof Id === "string" && Id ? {id: Id, name: String(ServerName ?? "")} : null
}

const MOST = 16 << 20   // Mizly takes no more, because films don't go this way
/** Asks a server on this network what Mizly, which runs somewhere else, wants to know from it. Status 0: it isn't here. */
export async function carry(o: {id?: unknown, tried?: unknown, method?: unknown, path?: unknown, headers?: unknown, body?: unknown}) {
  const at = await home(o), method = String(o.method), path = String(o.path)
  if (!at || !["GET", "POST", "PUT", "DELETE"].includes(method) || !path.startsWith("/")) return {status: 0}
  const headers = Object.fromEntries(Object.entries(o.headers ?? {}).filter(([k, v]) => /^(accept|authorization|content-type|range|user-agent|x-[\w-]+)$/i.test(k) && typeof v === "string"))
  const r = await fetch(at + path, {method, headers, body: method === "POST" && o.body ? String(o.body) : undefined, redirect: "manual", signal: AbortSignal.timeout(18000)})
  const got = {type: r.headers.get("content-type") ?? "", location: r.headers.get("location") ?? "", range: r.headers.get("content-range") ?? ""}, parts: Uint8Array[] = []
  let size = 0
  for await (const part of r.body ?? []) { if ((size += part.length) > MOST) return {status: 413}; parts.push(part) }
  return {status: r.status, ...got, data: new Uint8Array(Buffer.concat(parts))}
}
