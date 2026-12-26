// Temporary: finds out which layer hides mpv's picture on Windows.
import {execFileSync} from "node:child_process"
import {createServer} from "node:http"
import {mkdtempSync, readFileSync, writeFileSync} from "node:fs"
import type {AddressInfo} from "node:net"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {_electron} from "playwright"
const lines: string[] = [], say = (...a: unknown[]) => { const t = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); lines.push(t); console.log(t) }
const s = createServer((q, r) => {
  if (q.url === "/api/auth/options") { r.setHeader("Content-Type", "application/json"); return r.end(`{"setup":false}`) }
  if (q.url === "/film.mkv") { const f = readFileSync("test/film.mkv"), [, a] = q.headers.range?.match(/bytes=(\d+)-/) ?? []; r.writeHead(a ? 206 : 200, {"Accept-Ranges": "bytes", "Content-Length": f.length - Number(a ?? 0), ...(a && {"Content-Range": `bytes ${a}-${f.length - 1}/${f.length}`})}); return r.end(f.subarray(Number(a ?? 0))) }
  r.setHeader("Content-Type", "text/html"); r.end("<h1>Hi</h1>")
}).listen(0, "127.0.0.1", async () => {
  const at = "http://127.0.0.1:" + (s.address() as AddressInfo).port
  process.env.BINJY_MPV = join(process.cwd(), "vendor/mpv/mpv.exe")
  const CHILDREN = `Add-Type @"
using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;
public class W{public delegate bool F(IntPtr h,IntPtr l);[DllImport("user32.dll")]public static extern bool EnumWindows(F f,IntPtr l);[DllImport("user32.dll")]public static extern bool EnumChildWindows(IntPtr p,F f,IntPtr l);[DllImport("user32.dll")]public static extern int GetClassName(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll")]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);public struct R{public int l,t,r,b;}[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int n);
static string D(IntPtr h){var c=new StringBuilder(99);var t=new StringBuilder(99);GetClassName(h,c,99);GetWindowText(h,t,99);R r;GetWindowRect(h,out r);return c+" '"+t+"' vis="+IsWindowVisible(h)+" "+r.l+","+r.t+","+r.r+","+r.b+" style="+GetWindowLong(h,-16).ToString("x")+" ex="+GetWindowLong(h,-20).ToString("x");}
public static string All(){var o=new StringBuilder();EnumWindows((h,l)=>{var c=new StringBuilder(99);GetClassName(h,c,99);if(IsWindowVisible(h)&&(c.ToString().StartsWith("Chrome_W")||c.ToString().StartsWith("mpv"))){o.Append("TOP "+D(h)+"|");EnumChildWindows(h,(k,m)=>{o.Append("  - "+D(k)+"|");return true;},IntPtr.Zero);}return true;},IntPtr.Zero);return o.ToString();}}
"@
[W]::All()`
  for (const more of ["", "--vo=gpu", "--vo=gpu-next --d3d11-flip=no", "--vo=gpu-next --gpu-api=vulkan", "--vo=direct3d", "HIDE"]) try {
    process.env.BINJY_MPV_MORE = "--ao=null --log-file=" + join(process.cwd(), "mpv.log") + (more && more !== "HIDE" ? " " + more : "")
    const data = mkdtempSync(join(tmpdir(), "why-")); writeFileSync(join(data, "binjy.json"), JSON.stringify({server: at}))
    const app = await _electron.launch({args: [".", "--user-data-dir=" + data]}), page = await app.firstWindow()
    await page.waitForURL(at + "/")
    await page.evaluate(u => { document.documentElement.innerHTML = `<body style="margin:0"><div style="position:fixed;left:0;top:0;width:25%;height:25%;background:#fff"></div>`; const p = (window as any).binjyPlayer; p.set("pause", false); p.load({url: u, start: 0}) }, at + "/film.mkv")
    await page.waitForTimeout(6000)
    if (more === "HIDE") await app.evaluate(({BaseWindow}) => BaseWindow.getAllWindows().find(w => w.getParentWindow())!.hide())
    await page.waitForTimeout(1000).catch(() => {})
    const see = await app.evaluate(async ({desktopCapturer, screen, BaseWindow}) => {
      const {size} = screen.getPrimaryDisplay(), b = BaseWindow.getAllWindows().find(w => !w.getParentWindow())!.getContentBounds(), [{thumbnail: t}] = await desktopCapturer.getSources({types: ["screen"], thumbnailSize: size}), p = t.toBitmap(), {width: w, height: h} = t.getSize()
      return [[.1, .1], [.6, .6], [.3, .8]].map(([x, y]) => { const i = (Math.round((b.y + b.height * y) / size.height * h) * w + Math.round((b.x + b.width * x) / size.width * w)) * 4; return [p[i + 2], p[i + 1], p[i]].join(",") }).join("  ")
    })
    say(`[${more || "as it is"}] page/film/film:`, see)
    if (!more) say(execFileSync("powershell", ["-NoProfile", "-Command", CHILDREN], {encoding: "utf8"}).split("|").join("\n"))
    say(readFileSync("mpv.log", "utf8").split("\n").filter(l => /\[(vo|gpu|cplayer)[^\]]*\]/.test(l) && /(rror|ail|dapter|VO:|Using|swapchain|flip|warp|feature level|window|parent)/i.test(l) && !/option|Run command|Set property/.test(l)).slice(0, 14).map(l => l.slice(0, 170)).join("\n"))
    await app.close()
  } catch (e) { say(`[${more}] broke:`, String(e).slice(0, 300)) }
  const text = lines.join("\n"); for (let n = 0; n < text.length; n += 3500) console.log("::error::" + text.slice(n, n + 3500).replaceAll("%", "%25").replaceAll("\r", "").replaceAll("\n", "%0A"))
  process.exit(1)
})
