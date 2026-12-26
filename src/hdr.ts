// Windows' own HDR switch, for the screen that a window is on. Windows only.
export type Hdr = {can: boolean, on: boolean, set: (on: boolean) => Promise<boolean>, setNow: (on: boolean) => boolean}

export const hdrOf: ((window: string) => Hdr | null) | null = process.platform !== "win32" ? null : await import("koffi").then(({default: koffi}) => {
  const user32 = koffi.load("user32.dll")
  const nearest = user32.func("intptr_t __stdcall MonitorFromWindow(intptr_t window, uint32_t how)"), about = user32.func("bool __stdcall GetMonitorInfoW(intptr_t monitor, void *info)")
  const sizes = user32.func("long __stdcall GetDisplayConfigBufferSizes(uint32_t which, _Out_ uint32_t *paths, _Out_ uint32_t *modes)")
  const query = user32.func("long __stdcall QueryDisplayConfig(uint32_t which, _Inout_ uint32_t *count, void *paths, _Inout_ uint32_t *more, void *modes, void *topology)")
  const get = user32.func("long __stdcall DisplayConfigGetDeviceInfo(void *question)"), put = user32.func("long __stdcall DisplayConfigSetDeviceInfo(void *order)")
  /** A question or order for one screen: what it's about, its size, and the screen's address. */
  const ask = (type: number, size: number, screen: Buffer) => { const b = Buffer.alloc(size); b.writeUInt32LE(type); b.writeUInt32LE(size, 4); screen.copy(b, 8, 0, 12); return b }
  return window => {
    const info = Buffer.alloc(104); info.writeUInt32LE(104)
    if (!about(nearest(BigInt(window), 2), info)) return null
    const count = [0], more = [0]
    if (sizes(2, count, more)) return null
    const paths = Buffer.alloc(72 * count[0]), modes = Buffer.alloc(64 * more[0])   // DISPLAYCONFIG_PATH_INFO and _MODE_INFO
    if (query(2, count, paths, more, modes, null)) return null
    for (let n = 0; n < count[0]; n++) {
      const path = paths.subarray(72 * n), name = ask(1, 84, path)   // GET_SOURCE_NAME
      if (get(name) || !name.subarray(20, 84).equals(info.subarray(40, 104))) continue
      const screen = path.subarray(20, 32), now = ask(15, 36, screen), before = ask(9, 32, screen)   // GET_ADVANCED_COLOR_INFO_2 since Windows 11 24H2, GET_ADVANCED_COLOR_INFO before
      const recent = get(now) === 0
      if (!recent && get(before)) return null
      const bits = (recent ? now : before).readUInt32LE(20), order = (on: boolean) => { const b = ask(recent ? 16 : 10, 24, screen); b.writeUInt32LE(on ? 1 : 0, 20); return b }
      return {
        can: recent ? !!(bits & 16) && !(bits & 8) : !!(bits & 1) && !(bits & 4) && !(bits & 8),   // not for a normal screen with better colors, or where a policy forbids it
        on: recent ? now.readUInt32LE(32) === 2 : !!(bits & 1) && !(bits & 4) && !!(bits & 2),
        set: on => new Promise(ok => put.async(order(on), (e: unknown, answer: number) => ok(!e && answer === 0))),
        setNow: on => put(order(on)) === 0,
      }
    }
    return null
  }
})
