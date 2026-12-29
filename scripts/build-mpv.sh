#!/bin/bash
# Builds mpv for the Linux app from the mpv project's own source with one bug fixed (mpv.patch), because there is no official mpv for Linux: bash scripts/build-mpv.sh OUT
# The same version as in the Windows app. On an older system, such as in Docker's ubuntu:22.04, the result also runs on newer ones.
set -euo pipefail
MPV=v0.42.0 FFMPEG=n8.1.2 PLACEBO=v7.387.0 ASS=0.17.5 NVIDIA=n13.0.19.1 VA=2.24.1 DAV1D=1.5.3
OUT=$(mkdir -p "$1" && cd "$1" && pwd) WORK=${WORK:-$(mktemp -d)} HERE=$(cd "$(dirname "$0")" && pwd)
if [ "$(id -u)" = 0 ]; then
  export DEBIAN_FRONTEND=noninteractive; apt-get update -q >/dev/null
  apt-get install -qy --no-install-recommends git ca-certificates build-essential nasm ninja-build pkg-config python3-pip autoconf automake libtool patchelf libssl-dev zlib1g-dev libfreetype-dev libfribidi-dev libharfbuzz-dev libfontconfig-dev \
    libx11-dev libx11-xcb-dev libxcb-dri3-dev libxext-dev libxss-dev libxpresent-dev libxrandr-dev libxkbcommon-dev libxfixes-dev libegl-dev libgl-dev libdrm-dev libpulse-dev libasound2-dev >/dev/null
  pip3 install -q --break-system-packages meson==1.9.1 2>/dev/null || pip3 install -q meson==1.9.1
fi
cd "$WORK"; ROOT=$WORK/root; export PKG_CONFIG_PATH=$ROOT/lib/pkgconfig PATH=$HOME/.local/bin:$PATH
get() { [ -d "$1" ] || git -c advice.detachedHead=false clone -q --depth 1 --recurse-submodules --shallow-submodules -b "$3" "https://github.com/$2" "$1"; }
make_() { meson setup "$1/build" "$1" --prefix "$ROOT" --libdir lib --buildtype release --default-library static "${@:2}" >"$1.log" 2>&1 && ninja -C "$1/build" install >>"$1.log" 2>&1 || { tail -60 "$1.log"; exit 1; }; }

get nvidia FFmpeg/nv-codec-headers $NVIDIA; make -C nvidia install PREFIX="$ROOT" >/dev/null
# A graphics card's driver only works with a libva that is as new or newer, so the newest one goes along.
get va intel/libva $VA; make_ va --default-library shared -Ddriverdir=/usr/lib/x86_64-linux-gnu/dri:/usr/lib64/dri-nonfree:/usr/lib64/dri-freeworld:/usr/lib64/dri:/usr/lib/dri -Dwith_x11=yes -Dwith_glx=no -Dwith_wayland=no
get dav1d videolan/dav1d $DAV1D; make_ dav1d -Denable_tools=false -Denable_tests=false
get ffmpeg FFmpeg/FFmpeg $FFMPEG
(cd ffmpeg && ./configure --prefix="$ROOT" --enable-gpl --enable-version3 --enable-openssl --enable-libdav1d --disable-programs --disable-doc --disable-debug --disable-encoders --enable-encoder=png,mjpeg --disable-muxers --enable-muxer=spdif \
  --disable-devices --disable-vulkan --disable-vdpau --disable-bzlib --disable-lzma --extra-cflags=-fPIC && make -j"$(nproc)" install) >ffmpeg.log 2>&1 || { tail -60 ffmpeg.log; exit 1; }
get placebo haasn/libplacebo $PLACEBO; make_ placebo -Dvulkan=disabled -Dopengl=enabled -Ddemos=false -Dtests=false -Dlcms=disabled
sed -i 's/^Libs:.*/& -lstdc++/' "$ROOT/lib/pkgconfig/libplacebo.pc" # its number conversion is C++, which a static library doesn't say
get ass libass/libass $ASS; make_ ass
get mpv mpv-player/mpv $MPV; git -C mpv apply "$HERE/mpv.patch"   # without it, a film can stand still for 10 seconds on X11 when the kind of picture changes
make_ mpv -Dbuild-date=false -Dlua=disabled -Djavascript=disabled -Dcplugins=disabled -Dmanpage-build=disabled -Dlibavdevice=disabled -Dwayland=disabled -Ddrm=disabled -Dvulkan=disabled -Dpipewire=disabled -Djack=disabled \
  -Dx11=enabled -Degl-x11=enabled -Dvaapi=enabled -Dcuda-hwaccel=enabled -Dcuda-interop=enabled -Dpulse=enabled -Dalsa=enabled

# Only what an app like this can't count on goes along. Electron itself needs the rest, or it belongs to the graphics card or the sound server.
rm -rf "${OUT:?}"/*; mkdir "$OUT/lib"; install -s "$ROOT/bin/mpv" "$OUT/mpv"
LD_LIBRARY_PATH=$ROOT/lib ldd "$OUT/mpv" | awk '$1 ~ /^lib(ssl|crypto|va|Xss|Xpresent)[.-]/ {print $1, $3}' | while read -r name file; do
  install -m 644 "$file" "$OUT/lib/$name"; patchelf --set-rpath '$ORIGIN' "$OUT/lib/$name"
done
patchelf --set-rpath '$ORIGIN/lib' "$OUT/mpv"
cp mpv/LICENSE.GPL "$OUT"
cat >"$OUT/SOURCE.txt" <<S
mpv ${MPV#v}, built by Mizly with scripts/build-mpv.sh and one bug fix, scripts/mpv.patch, in https://github.com/Mizlytv/mizly-desktop
It is a program of its own under the license in LICENSE.GPL. Its source code, and that of what is built into it:
https://github.com/mpv-player/mpv/tree/$MPV
https://github.com/FFmpeg/FFmpeg/tree/$FFMPEG
https://github.com/haasn/libplacebo/tree/$PLACEBO
https://github.com/libass/libass/tree/$ASS
https://github.com/intel/libva/tree/$VA
https://github.com/videolan/dav1d/tree/$DAV1D
The other files in lib are from Ubuntu: https://packages.ubuntu.com
S
"$OUT/mpv" --version; du -sh "$OUT"; ls "$OUT/lib"; objdump -p "$OUT/mpv" | grep NEEDED
