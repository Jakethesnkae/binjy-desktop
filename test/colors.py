import numpy as np, subprocess
m1,m2,c1,c2,c3=2610/16384,2523/32,3424/4096,2413/128,2392/128
pq=lambda n:((c1+c2*(np.clip(n,0,None)/1e4)**m1)/(1+c3*(np.clip(n,0,None)/1e4)**m1))**m2
M=np.array([[.6274,.3293,.0433],[.0691,.9195,.0114],[.0164,.0880,.8956]])   # 709 -> 2020
# linear nits in ordinary (709) colors: skin, orange skin, red robe, gray, blue gray, bright wall, yellow, white
C=[(40,20,12),(17,4.5,1.8),(4,.5,.3),(8,8,8),(8,9,11),(48,30,22),(40,25,2),(150,150,150)]
# teals, greens and blues that an ordinary screen can't show, and a gray
T=[(-.9,14,14),(-.1,.8,.5),(3,20,20),(-1,10,10),(8,8,8),(-3,45,40),(-1,20,3),(-.5,12,30)]
# a dark room with a large window, in a film made for screens of 4000 nits
D=[(5,8,11),(9,20,28),(22,55,78),(50,80,95),(80,120,145),(110,170,205),(150,200,235),(190,225,250)]
def patches(C):
    im=np.zeros((720,1280,3),np.float32)+pq(.05)
    for i,c in enumerate(C): im[140:560,66+i*147:186+i*147]=pq(M@np.array(c,float))
    return im
r=np.random.default_rng(2)
import cv2
def frame(im,noise):
    Y=im@np.array([.2627,.6780,.0593],np.float32);Cb=(im[...,2]-Y)/1.8814;Cr=(im[...,0]-Y)/1.4746
    if noise: Y=Y+cv2.GaussianBlur(r.normal(size=Y.shape).astype(np.float32),(0,0),1.1)*3.9*.022*(Y>.15)
    q=lambda x,a,b:np.clip(np.round(a+b*x),0,1023).astype('<u2')
    h=lambda x:cv2.resize(x,(640,360),interpolation=cv2.INTER_AREA)
    n=lambda:cv2.GaussianBlur(r.normal(size=(360,640)).astype(np.float32),(0,0),1)*3.5*.004 if noise else 0
    return q(Y,64,876).tobytes()+q(h(Cb)+n(),512,896).tobytes()+q(h(Cr)+n(),512,896).tobytes()
for name,C,noise in(('colors',C,0),('teal',T,0),('window',D,0)):
    subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p10le','-s','1280x720','-r','24','-i','-','-c:v','libx265','-crf','16','-preset','medium','-x265-params','log-level=error:hdr10=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,50):max-cll=1000,200'.replace('L(1000','L(4000' if name=='window' else 'L(1000'),f'/tmp/{name}.mkv'],input=b''.join(frame(patches(C),noise) for _ in range(48)),check=True)
np.save('/tmp/C.npy',np.array(C,float))
