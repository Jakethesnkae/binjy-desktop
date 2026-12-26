// In full screen, sets the screen to the film's own speed, so movement is even. Windows only.
// Windows says 23 for 23.976, 59 for 59.94, and so on.
const real = (hz: number) => [23, 29, 47, 59, 71, 119, 143, 239].includes(hz) ? (hz + 1) / 1.001 : hz
/** How far a screen speed is from showing every picture of the film equally long. */
const off = (hz: number, fps: number) => { const times = Math.round(real(hz) / fps); return times ? Math.abs(real(hz) / fps / times - 1) : 1 }

/** The speed to set for a film, out of those the screen has, or 0 when the one it has now is right or none is better.
 * It goes up only if it must, because a fast screen can leave no room on the cable for HDR. */
export function rateFor(fps: number, now: number, all: number[]) {
  if (!(fps > 20 && fps < 61) || off(now, fps) < .002) return 0
  const good = all.filter(hz => off(hz, fps) < .002), exact = good.filter(hz => off(hz, fps) < .0003), fit = exact.length ? exact : good, lower = fit.filter(hz => hz <= now)
  return lower.length ? Math.max(...lower) : fit.length ? Math.min(...fit) : 0
}

/** The screen that a window is on: its speed now, those it has at this size, and a way to set one. 0 puts back what the person chose. */
export const speedOf = process.platform !== "win32" ? null : await import("koffi").then(({default: koffi}) => {
  const user32 = koffi.load("user32.dll")
  const nearest = user32.func("intptr_t __stdcall MonitorFromWindow(intptr_t window, uint32_t how)"), about = user32.func("bool __stdcall GetMonitorInfoW(intptr_t monitor, void *info)")
  const read = user32.func("bool __stdcall EnumDisplaySettingsW(void *screen, uint32_t which, void *mode)")
  const write = user32.func("long __stdcall ChangeDisplaySettingsExW(void *screen, void *mode, intptr_t window, uint32_t how, void *more)")
  return (window: string) => {
    const info = Buffer.alloc(104); info.writeUInt32LE(104)   // MONITORINFOEXW
    if (!about(nearest(BigInt(window), 2), info)) return null
    const screen = info.subarray(40), mode = (which: number) => { const m = Buffer.alloc(220); m.writeUInt16LE(220, 68); return read(screen, which, m) ? m : null }   // DEVMODEW
    const [BITS, WIDTH, HEIGHT, FLAGS, HZ] = [168, 172, 176, 180, 184], now = mode(0xffffffff)
    if (!now) return null
    const all = new Map<number, Buffer>()
    for (let n = 0, m; (m = mode(n)); n++) if ([BITS, WIDTH, HEIGHT].every(at => m!.readUInt32LE(at) === now.readUInt32LE(at)) && !(m.readUInt32LE(FLAGS) & 2)) all.set(m.readUInt32LE(HZ), m)   // 2: every other line only
    return {now: now.readUInt32LE(HZ), all: [...all.keys()],
      // Only for now: Windows itself puts it back when the app ends. Waits elsewhere, because Windows tells every window about it first, this app's too.
      set: (hz: number) => new Promise<boolean>(ok => write.async(screen, hz ? all.get(hz) ?? null : null, 0, hz ? 4 : 0, null, (e: unknown, answer: number) => ok(!e && answer === 0)))}
  }
})
