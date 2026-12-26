# A plain SDR film like most 1080p ones: H.264, 8 bits, BT.709. The numbers are what the screen should show; run.ts knows them too.
import subprocess
C = [(230, 200, 180), (200, 140, 110), (150, 30, 25), (128, 128, 128), (40, 40, 40), (30, 160, 60), (30, 60, 180), (235, 235, 235)]
boxes = ",".join(f"drawbox={66 + i * 147}:140:120:420:0x{r:02x}{g:02x}{b:02x}:fill" for i, (r, g, b) in enumerate(C))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:1280x720:r=24:d=10,format=gbrp," + boxes + ",scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-crf", "10",
  "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "test/sdr.mkv"], check=True)
