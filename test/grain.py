# A gray HDR picture with heavy film grain: test/grain.mkv
import subprocess, numpy as np, cv2
r=np.random.default_rng(3);pq=lambda n:((3424/4096+2413/128*(n/1e4)**(2610/16384))/(1+2392/128*(n/1e4)**(2610/16384)))**(2523/32)
def frame():
    g=cv2.GaussianBlur(r.normal(size=(1080,1920)),(0,0),.9);y=pq(12)+g/g.std()*.022
    return np.clip(np.round(64+876*y),0,1023).astype('<u2').tobytes()+np.full(1920*1080//2,512,'<u2').tobytes()
subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p10le','-s','1920x1080','-r','24','-i','-','-c:v','libx265','-crf','30','-x265-params','log-level=error:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc','/tmp/one.mkv'],input=frame(),check=True)
subprocess.run(['ffmpeg','-v','error','-y','-stream_loop','3','-i','/tmp/one.mkv','-c','copy','test/grain.mkv'],check=True)
