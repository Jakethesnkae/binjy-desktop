# Mizly for Windows, Mac and Linux

[Mizly](https://github.com/Mizlytv/Mizly) in a window of its own. It needs no account and no server: Mizly runs inside the app. You connect Plex, Jellyfin,
Emby or Silo, and the sign-ins stay on your computer, locked for your account there. **Watch together** makes a room with a link that you send to friends. It opens in the app.

## Install

Download the file for your computer from [Releases](https://github.com/Mizlytv/mizly-desktop/releases/latest):

| Computer | File | The first time |
|---|---|---|
| Windows 10 or 11 | `Mizly-win-x64.exe` | Windows warns about an unknown app: *More info*, then *Run anyway* |
| Mac with an Apple chip | `Mizly-mac-arm64.dmg` | Drag Mizly to Applications and open it. Then *System Settings*, *Privacy & Security*, *Open Anyway* |
| Mac with an Intel chip | `Mizly-mac-x64.dmg` | The same |
| Ubuntu, Debian | `Mizly-linux-amd64.deb` | |
| Other Linux | `Mizly-linux-x86_64.AppImage` | Allow it to run as a program |

The warnings appear because the app isn't signed with a paid certificate from Microsoft or Apple.

## Good to know

- On Windows and Linux, Alt shows the menu.
- **Windows plays films with [mpv](https://mpv.io)**, like Plex's and Plezy's own apps: 4K HEVC as it is, HDR when Windows has HDR switched on, and all soundtracks and
  subtitles of the file. Dolby Vision films show in their right colors, sent as HDR10 because Windows gives players like this no way to send Dolby Vision itself.
  *Settings, Video playback* has the same choices as Plezy, starting from the same values: HDR, matching the screen's refresh rate and dynamic range, sharper pictures (NVScaler,
  ArtCNN, Anime4K), passthrough of Dolby, Atmos and DTS, channels, loudness and subtitles. *Less film grain* is Mizly's own. How the
  picture is drawn (the curve that fits HDR to a normal screen, and the filters) is set to look like Plex. On a Mac the
  built-in browser engine plays them, as on the website.
- **Linux plays films with mpv too**, drawn the same way. HDR films are fitted to a normal screen for now, and the screen keeps its own refresh rate. On a Wayland desktop the app
  runs through XWayland for this. Where mpv can't lie behind the page (no compositor, or no XWayland), the browser engine plays films as before. `--ozone-platform=wayland` chooses that by hand.
- **Your own `mpv.conf`:** *Settings, Video playback, Advanced* opens it in a text editor. What's in there wins over Mizly's settings, from the next film. A mistake costs only its own line.
- **Updates:** Mizly's pages update quietly, and are used from the next start. The Windows app looks for a newer version of itself, fetches it in the background, and installs it when you close it or press
  *Restart to update* in Settings. On Mac and Linux, download it again.

## Build it yourself

With Node 24:

```sh
npm ci
npm run server # fetches Mizly itself, which goes inside
npm start      # opens the app
npm test       # uses the real app against a small stand-in for Mizly
npm run pack   # makes the installer for this computer, in release/
```

- `src/main.ts`: the window, the menu, and which pages may open in it
- `src/mpv.ts`, `src/preload.cts`: runs mpv and connects it to Mizly's page. `npm run mpv` fetches it on Windows, from the mpv project, and checks its fingerprint. `npm run mpv-linux` builds the same version from the project's source, because there is no official one for Linux
- `src/linux.ts`: whether mpv can play inside the app on this Linux computer
- `src/hdr.ts`: Windows' own HDR switch
- `src/rate.ts`: the screen's speed in full screen
- `shaders/grain.glsl`: takes out heavy grain. `test/colors.py` and `test/dolby-vision.py` make the test films
- `shaders/`, the rest: [NVScaler](https://gist.github.com/agyild/7e8951915b2bf24526a9343d951db214), [ArtCNN](https://github.com/Artoriuz/ArtCNN) and [Anime4K](https://github.com/bloc97/Anime4K), unchanged, MIT licenses
- `src/settings.ts`: what can be set, and what that is for mpv
- `src/near.ts`: finds Emby, Jellyfin and Silo on the same network
- `src/update.ts`: updates of the Windows app, from this repository's releases
- `src/signed.ts` and `scripts/sign.ts`: the signature on those updates. No key is on GitHub: a new version waits as a draft until the owner runs `sudo mizly-release` on their server ([how](https://github.com/Mizlytv/Mizly/blob/main/docs/development.md#signing))
- `src/address.ts`: which addresses are accepted, and whether Mizly answers there. The same file as in the Android app
- `src/server.ts`, `scripts/get-server.ts`: run [Mizly](https://github.com/Mizlytv/Mizly) inside the app. `npm run server` fetches that, and `npm run test-alone` tests it
- `page/`: the screen that asks for an address

Mizly's page gets no access to the computer: it runs in Chromium's sandbox, without Node, and links to other sites open in your browser.

mpv comes unchanged from [its own project](https://github.com/mpv-player/mpv/releases/tag/v0.42.0), on Linux built from its source with one bug fix (`scripts/mpv.patch`), and runs as a separate program under the GPL. Its license and the address of its source code lie next to it in the app's `resources/mpv` folder.

## License

[MIT](LICENSE)
