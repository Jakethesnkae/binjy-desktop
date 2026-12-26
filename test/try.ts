// temporary: what Windows says about white, and what mpv makes of known colors
import {spawnSync} from "node:child_process"
import {mkdtempSync, readFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import koffi from "koffi"
const u = koffi.load("user32.dll"), out: string[] = []
const sizes = u.func("long __stdcall GetDisplayConfigBufferSizes(uint32_t f, _Out_ uint32_t *p, _Out_ uint32_t *m)"), query = u.func("long __stdcall QueryDisplayConfig(uint32_t f, _Inout_ uint32_t *p, void *paths, _Inout_ uint32_t *m, void *modes, void *t)"), info = u.func("long __stdcall DisplayConfigGetDeviceInfo(void *h)")
const p = [0], m = [0]; out.push("sizes " + sizes(2, p, m) + " " + p + " " + m)
const paths = Buffer.alloc(72 * p[0]), modes = Buffer.alloc(64 * m[0]); out.push("query " + query(2, p, paths, m, modes, null))
for (let i = 0; i < p[0]; i++) { const b = Buffer.alloc(24); b.writeUInt32LE(11, 0); b.writeUInt32LE(24, 4); paths.copy(b, 8, i * 72 + 20, i * 72 + 28); paths.copy(b, 16, i * 72 + 28, i * 72 + 32); out.push(`white ${info(b)} ${b.readUInt32LE(20)}`) }
const d = mkdtempSync(join(tmpdir(), "try-"))
for (const more of [[], ["--hdr-reference-white=203"], ["--hdr-reference-white=80"]]) {
  const log = join(d, "l.log")
  spawnSync("vendor/mpv/mpv.exe", ["--no-config", "--vo=gpu-next", "--ao=null", "--hwdec=no", "--geometry=1000x562", "--frames=20", "--tone-mapping=mobius", "--msg-level=all=trace", "--log-file=" + log, "--term-playing-msg=x", ...more, "test/colors.mkv"], {timeout: 60000})
  out.push(more + ": " + readFileSync(log, "utf8").split("\n").filter(l => /max_luma|nits|white|peak|Tone|HDR peak|luminance|color space/i.test(l)).slice(0, 14).map(l => l.slice(0, 170)).join("\n   "))
}
console.log("::notice::" + out.join("\n").replaceAll("\n", "%0A"))
