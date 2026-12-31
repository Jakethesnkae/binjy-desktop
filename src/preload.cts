// What Mizly's page may ask of the player on this computer. The app checks every request again.
import {contextBridge, ipcRenderer} from "electron"

const device = ipcRenderer.sendSync("device")   // what this computer is called, so the media server's dashboard can show it. "" for any page that isn't Mizly's
if (device) contextBridge.exposeInMainWorld("mizlyDevice", device)
const settings = ipcRenderer.sendSync("own-settings")   // null for any page that isn't Mizly's
if (settings) contextBridge.exposeInMainWorld("mizlyPlayer", {
  settings, zoom: true,   // the picture can be bigger than the window, so no black border is left
  night: true, late: true, corner: (at: unknown) => ipcRenderer.send("own", "set", {name: "corner", value: at}),
  load: (o: unknown) => ipcRenderer.send("own", "load", o), stop: () => ipcRenderer.send("own", "stop"),
  set: (name: string, value: unknown) => ipcRenderer.send("own", "set", {name, value}),
  change: (name: string, value: unknown) => ipcRenderer.send("own", "change", {name, value}),
  update: (what: "look" | "install") => ipcRenderer.send("own", "update", what),
  discord: (o: unknown) => ipcRenderer.send("own", "discord", o),
  conf: () => ipcRenderer.send("own", "conf"),
  near: () => ipcRenderer.invoke("near"), home: (o: unknown) => ipcRenderer.invoke("home", o),
  who: (address: string) => ipcRenderer.invoke("who", address), carry: (o: unknown) => ipcRenderer.invoke("carry", o),
  on: (tell: (what: unknown) => void) => { ipcRenderer.on("own", (_, what) => tell(what)) },
})
