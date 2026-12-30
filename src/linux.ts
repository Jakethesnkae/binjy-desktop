// Whether mpv can play inside the app on this Linux computer. If not, the page plays films itself, as before.
import {spawnSync} from "node:child_process"
import {existsSync} from "node:fs"

/** mpv draws into an X11 window, and the page lies on top in a see-through one. That needs X11, or a Wayland desktop with XWayland, and something that blends windows. */
export async function canLayer(player: string) {
  try {
    const x11 = (await import("koffi")).default.load("libX11.so.6")
    const display = x11.func("void *XOpenDisplay(const char *name)")(null)
    if (!display) return false
    const blends = x11.func("unsigned long XGetSelectionOwner(void *display, unsigned long name)")(display, x11.func("unsigned long XInternAtom(void *display, const char *name, int only)")(display, "_NET_WM_CM_S0", 0))
    x11.func("int XCloseDisplay(void *display)")(display)
    return !!blends && spawnSync(player, ["--version"], {stdio: "ignore", timeout: 5000}).status === 0   // a library it needs could be missing
  } catch { return false }
}

/** Where this kind of Linux keeps the certificates that servers are checked with. mpv's own SSL library only looks where Ubuntu has them. */
export const certificates = ["/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/ca-bundle.pem", "/etc/ssl/cert.pem"].find(f => existsSync(f))
