// What a person can set for the player: the same choices as Plezy's app for Windows, starting from the same values, except for how the picture is drawn: that's as in Plex (mpv.ts). Mizly's page draws them from this list.
export type Value = boolean | number | string
export type Setting = {name: string, group: string, title: string, sub: string, value: Value, choices?: [Value, string][], range?: [number, number], unit?: string, windows?: true}   // windows: there is only a way to do this there

const SHARPER: [string, string, string[]][] = [["none", "Off", []], ["nvscaler", "NVScaler", ["NVScaler"]]]
for (const model of ["C4F16", "C4F32"]) for (const [end, name] of [["", ""], ["_DN", " Denoise"], ["_DS", " Denoise + Sharpen"]]) SHARPER.push([`artcnn_${model}${end}`, `ArtCNN ${model}${name}`, [`ArtCNN_${model}${end}`]])
for (const [quality, size] of [["Fast", "M"], ["HQ", "VL"]]) {
  const restore = `Anime4K_Restore_CNN_${size}`, upscale = `Anime4K_Upscale_CNN_x2_${size}`, down = "Anime4K_AutoDownscalePre_x2"
  for (const [mode, parts] of Object.entries({"A": [restore], "B": [restore, upscale, down], "C": [upscale, down], "A+A": [restore, restore], "B+B": [restore, restore, upscale, down], "C+A": [upscale, restore, down]}))
    SHARPER.push([`anime4k_${quality}_${mode}`, `Anime4K ${quality} ${mode}`, ["Anime4K_Clamp_Highlights", ...parts]])
}
SHARPER.push(["grain", "Less film grain", ["grain"]])   // Mizly's own
export const shadersOf = (preset: Value) => SHARPER.find(([id]) => id === preset)?.[2] ?? []

const PICTURE = "Video and display", SOUND = "Audio", WORDS = "Subtitles"
export const SETTINGS: Setting[] = [
  {name: "hwdec", group: PICTURE, title: "Hardware decoding", sub: "Lets the graphics card do the work. Off only if the picture is broken", value: true},
  {name: "hdr", group: PICTURE, title: "HDR", sub: "Sends HDR to the screen when Windows has HDR on. Off: always fitted to a normal screen", value: true, windows: true},
  {name: "refresh", group: PICTURE, title: "Match refresh rate", sub: "In full screen, sets the screen to the film's own speed", value: false, windows: true},
  {name: "dynamic", group: PICTURE, title: "Match dynamic range", sub: "In full screen, switches Windows' HDR on for an HDR film, and back after", value: false, windows: true},
  {name: "delay", group: PICTURE, title: "Display switch delay", sub: "How long the film waits after either of these two", value: 0, range: [0, 10], unit: "s", windows: true},
  {name: "shader", group: PICTURE, title: "Sharper picture", sub: "Needs a good graphics card. ArtCNN can take half a minute or more to start the first time. Less film grain is for HDR films", value: "none", choices: SHARPER.map(([id, name]) => [id, name])},
  {name: "deinterlace", group: PICTURE, title: "Deinterlacing", sub: "Removes the comb lines of old TV recordings", value: "off", choices: [["off", "Off"], ["video", "Video"]]},
  {name: "passthrough", group: SOUND, title: "Audio passthrough", sub: "Sends Dolby, Atmos and DTS as they are to a receiver or TV. Turn it off if you hear nothing", value: false},
  {name: "channels", group: SOUND, title: "Audio channels", sub: "Mixes down for speakers that can't play every channel. Stereo turns passthrough off", value: "original", choices: [["original", "Original"], ["surround", "Up to 5.1"], ["stereo", "Stereo"]]},
  {name: "center", group: SOUND, title: "Center channel boost", sub: "Clearer voices, with Audio channels on Stereo", value: 0, range: [0, 12], unit: "dB"},
  {name: "gentle", group: SOUND, title: "Normalize volume on downmix", sub: "Lowers the mix so loud scenes don't distort", value: true},
  {name: "loudness", group: SOUND, title: "Loudness normalization", sub: "Evens out quiet and loud scenes. Turns passthrough off", value: false},
  {name: "loudest", group: SOUND, title: "Maximum volume", sub: "Above 100 makes quiet films louder", value: 100, range: [100, 300], unit: "%"},
  {name: "size", group: WORDS, title: "Text size", sub: "", value: 38, range: [10, 80]},
  {name: "color", group: WORDS, title: "Text color", sub: "", value: "#ffffff"},
  {name: "edge", group: WORDS, title: "Outline size", sub: "", value: 3, range: [0, 5]},
  {name: "edgeColor", group: WORDS, title: "Outline color", sub: "", value: "#000000"},
  {name: "back", group: WORDS, title: "Background", sub: "How solid the box behind the text is", value: 0, range: [0, 100], unit: "%"},
  {name: "backColor", group: WORDS, title: "Background color", sub: "", value: "#000000"},
  {name: "bold", group: WORDS, title: "Bold", sub: "", value: false},
  {name: "italic", group: WORDS, title: "Italic", sub: "", value: false},
  {name: "place", group: WORDS, title: "Position", sub: "100 is at the bottom", value: 100, range: [0, 150]},
  {name: "margins", group: WORDS, title: "Use the black bars", sub: "Text subtitles may lie below the film", value: true},
]
export type Values = Record<string, Value>
/** Whether a value may be kept: of the right kind, and one of those offered. */
export const fits = (s: Setting, v: unknown): v is Value => typeof v === typeof s.value && (!s.choices || s.choices.some(([c]) => c === v)) && (!s.range || Number.isInteger(v) && (v as number) >= s.range[0] && (v as number) <= s.range[1]) && (!/color$/i.test(s.name) || /^#[0-9a-f]{6}$/i.test(v as string))
/** All values: what the person chose, and otherwise what they start from. */
export const valuesOf = (kept: unknown): Values => Object.fromEntries(SETTINGS.map(s => { const v = (kept as Values | undefined)?.[s.name]; return [s.name, fits(s, v) ? v : s.value] }))

/** Which of mpv's options a person's own mpv.conf sets, so Mizly leaves those alone. Lines under a [profile] only count while that is on, so Mizly doesn't. */
export const namedIn = (conf: string) => new Set(conf.replace(/^\uFEFF/, "").split(/^\s*\[(?!default\])/m)[0].split(/\r?\n/).flatMap(l => {
  const name = /^\s*(?:--)?([\w-]+)/.exec(l)?.[1]
  return name ? [name.replace(/^no-/, "").replace(/-(append|add|pre|set|clr|remove|toggle)$/, "").replace(/^glsl-shader$/, "glsl-shaders").replace(/^sub-outline-(size|color)$/, "sub-border-$1").replace(/^sub-shadow-color$/, "sub-back-color")] : []
}))

/** The same in mpv's own words. The order matters: mpv reads how to mix when the channels change. */
export function mpvOf(v: Values): Record<string, unknown> {
  const raw = v.passthrough && !v.loudness && !v.night && v.channels !== "stereo", mix = v.channels !== "original", back = Math.floor(Number(v.back) * 255 / 100).toString(16).padStart(2, "0")
  return {
    hwdec: v.hwdec ? "auto" : "no", "target-colorspace-hint": v.hdr ? "auto" : "no", deinterlace: v.deinterlace === "video" ? "auto" : "no",
    // Night mode: everything above a whisper is held down, and then all of it comes up, so voices stay where they are and explosions don't.
    af: v.night ? "lavfi=[acompressor=threshold=0.03:ratio=6:knee=6:attack=5:release=250:makeup=5],lavfi=[alimiter=limit=0.9:level=0]" : v.loudness ? "loudnorm=I=-14:TP=-3:LRA=4,format=srate=48000:format=floatp" : "",
    "audio-swresample-o": v.channels === "stereo" ? {center_mix_level: (10 ** ((Number(v.center) - 3) / 20)).toFixed(4)} : {}, "audio-normalize-downmix": mix && !!v.gentle,
    "audio-channels": v.channels === "stereo" ? "stereo" : v.channels === "surround" ? "stereo,5.1" : "auto-safe",
    "audio-spdif": raw ? "ac3,eac3,dts-hd,truehd" : "", "audio-exclusive": !!raw, "volume-max": v.loudest,
    "sub-font-size": v.size, "sub-color": v.color, "sub-border-size": v.edge, "sub-border-color": v.edgeColor, "sub-back-color": `#${back}${String(v.backColor).slice(1)}`, "sub-border-style": v.back ? "background-box" : "outline-and-shadow",
    "sub-bold": v.bold, "sub-italic": v.italic, "sub-pos": v.place, "sub-use-margins": v.margins,
  }
}
