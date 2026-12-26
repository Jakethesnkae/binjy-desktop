# Six color patches that stay the same in HDR, for 6 s in a dark room and then 6 s in front of a bright wall with a lamp.
import subprocess, numpy as np
m1, m2, c1, c2, c3 = 2610 / 16384, 2523 / 32, 3424 / 4096, 2413 / 128, 2392 / 128
pq = lambda n: ((c1 + c2 * (np.array(n, float) / 1e4) ** m1) / (1 + c3 * (np.array(n, float) / 1e4) ** m1)) ** m2
wide = np.array([[.6274, .3293, .0433], [.0691, .9195, .0114], [.0164, .0880, .8956]])   # BT.709 to BT.2020
nits = [(60, 30, 18), (12, 5, 3), (5, 10, 40), (20, 40, 130), (15, 15, 15), (100, 100, 100)]   # skin, dark skin, dark blue, blue, gray, light gray
def picture(wall, lamp):
    im = np.zeros((720, 1280, 3)) + pq([wall] * 3)
    im[20:110, 20:200] = pq([lamp] * 3)
    for i, c in enumerate(nits): im[140:560, 66 + i * 147:186 + i * 147] = pq(wide @ np.array(c))
    y = im @ [.2627, .6780, .0593]; q = lambda x, a, b: np.round(a + b * x).astype("<u2").tobytes()
    return q(y, 64, 876) + q(((im[..., 2] - y) / 1.8814)[::2, ::2], 512, 896) + q(((im[..., 0] - y) / 1.4746)[::2, ::2], 512, 896)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p10le", "-s", "1280x720", "-r", "24", "-i", "-", "-c:v", "libx265", "-crf", "12", "-x265-params",
  "log-level=error:keyint=24:hdr10=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,50):max-cll=1000,200", "test/scenes.mkv"],
  input=picture(.05, .05) * 144 + picture(150, 900) * 144, check=True)
