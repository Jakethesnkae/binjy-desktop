import {spawnSync} from "node:child_process"
import {mkdtempSync, readFileSync, readdirSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
const out: string[] = []
const run = (name: string, args: string[]) => {
  const d = mkdtempSync(join(tmpdir(), "try-"))
  for (const n of [1, 2]) {
    const log = join(d, n + ".log")
    spawnSync("vendor/mpv/mpv.exe", ["--no-config", "--vo=gpu-next", "--ao=null", "--hwdec=no", "--geometry=1000x600", "--frames=48", "--log-file=" + log, "--gpu-shader-cache-dir=" + join(d, "cache"), ...args, "test/dolby-vision.mkv"], {timeout: 60000})
    const l = readFileSync(log, "utf8"), at = (r: RegExp) => Number(l.split("\n").find(x => r.test(x))?.match(/\[\s*([\d.]+)\]/)?.[1] ?? -1)
    const hlsl = [...l.matchAll(/Spent ([\d.]+) ms translating HLSL/g)].map(m => Number(m[1])), t = [...l.matchAll(/^\[\s*([\d.]+)\]/gm)].map(m => Number(m[1]))
    out.push(`${name} #${n}: first picture ${at(/first video frame/)} s, end ${t.at(-1)} s, building ${Math.round(hlsl.reduce((a, b) => a + b, 0))} ms (worst ${Math.round(Math.max(0, ...hlsl))}), errors ${(l.match(/Failed creating pass|error X\d+/g) ?? []).length}`)
  }
}
run("nothing", []); run("ewa_lanczossharp", ["--scale=ewa_lanczossharp"]); run("ewa_lanczos4sharpest", ["--scale=ewa_lanczos4sharpest", "--scale-antiring=0.6"])
for (const f of readdirSync("test/try")) run(f, ["--glsl-shaders-append=test/try/" + f])
console.log("::notice::" + out.join("%0A"))
