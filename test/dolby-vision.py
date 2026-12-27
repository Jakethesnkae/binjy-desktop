# Two small Dolby Vision films. Profile 5: a flat green whose plain picture, without the Dolby part, is a quite different colour.
# Profile 8: colors.mkv, plain HDR10, with a Dolby part on top that asks for the same colors. Run it from the repository's folder.
import subprocess, numpy as np, zlib
Y=np.array([[8192,799,1681],[8192,-933,1091],[8192,267,-5545]]);L=np.array([[17081,-349,-349],[-349,17081,-349],[-349,-349,17081]])
back=np.array([[3.06441879,-2.16597676,.10155818],[-.65612108,1.78554118,-.12943749],[.01736321,-.04725154,1.03004253]])
rgb=np.array([4,90,6.])/10000
lms=np.linalg.inv(back@(L/16384))@rgb; m1,m2,c1,c2,c3=2610/16384,2523/32,3424/4096,2413/128,2392/128
p=lms**m1; pq=((c1+c2*p)/(1+c3*p))**m2; ycc=np.linalg.inv(Y/8192)@pq+[0,.5,.5]; code=np.round(ycc*1023).astype(int); print('code',code)
raw=b''.join(np.full(n,c,'<u2').tobytes() for n,c in((640*360,code[0]),(320*180,code[1]),(320*180,code[2])))
subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p10le','-s','640x360','-r','24000/1001','-i','-','-c:v','libx265','-x265-params','log-level=error:range=full:keyint=48:bframes=0:repeat-headers=1:aud=1:crf=30','-f','hevc','/tmp/bl.hevc'],input=raw*240,check=True)
def crc(x):
    c=0xffffffff
    for y in x:
        c^=y<<24
        for _ in range(8):c=((c<<1)^0x04c11db7 if c>>31 else c<<1)&0xffffffff
    return c
def dolby(p,Y,L,base,rate,to):
    b=[]
    u=lambda n,v:b.extend((v>>i)&1 for i in range(n-1,-1,-1))
    def ue(v): v+=1;n=v.bit_length();u(2*n-1,v)
    se=lambda v:ue(2*v-1 if v>0 else -2*v)
    u(6,2);u(11,18);u(4,int(p==8));u(4,6);u(1,1);u(1,0);u(2,0);ue(23);u(2,1);u(1,int(p==5));ue(2);ue(2);ue(4);u(1,0);u(3,0);u(1,0);u(1,1)
    u(1,1);u(1,0);ue(0);ue(0);ue(0)
    for _ in range(3): ue(0);u(10,0);u(10,1023)
    ue(0);ue(0)
    for _ in range(3): ue(0);ue(0);u(1,0);se(0);u(23,0);se(1);u(23,0)   # the picture as it is
    ue(0);ue(0);ue(1)
    for v in Y.flat:u(16,int(v)&65535)
    for v in(0 if p==5 else 1<<24,1<<27,1<<27):u(32,v)
    for v in L.flat:u(16,int(v)&65535)
    u(16,65535);u(16,0);u(16,0);u(32,0);u(5,12);u(2,2 if p==5 else 0);u(2,0);u(2,1);u(12,62);u(12,3079);u(10,42)
    if p==8:   # says that nothing here is brighter than 250 nits, which must not change the picture
        ue(1)
        while len(b)%8:b.append(0)
        ue(5);u(8,1);u(12,0);u(12,2466);u(12,1000);u(4,0)
    else: ue(0)
    while len(b)%8:b.append(0)
    d=bytes(int(''.join(map(str,b[i:i+8])),2) for i in range(0,len(b),8))
    d=b'\x19'+d+crc(d).to_bytes(4,'big')+b'\x80'
    e=bytearray();z=0
    for x in d:
        if z>=2 and x<=3:e.append(3);z=0
        e.append(x);z=z+1 if x==0 else 0
    nal=b'\0\0\0\1'+bytes([62<<1,1])+bytes(e)
    s=open(base,'rb').read();parts=s.split(b'\0\0\0\1\x46\1')   # one per picture
    open('/tmp/dv.hevc','wb').write(parts[0]+b''.join(b'\0\0\0\1\x46\1'+x+nal for x in parts[1:]));print('pictures',len(parts)-1)
    subprocess.run(['ffmpeg','-v','warning','-y','-fflags','+genpts','-r',rate,'-i','/tmp/dv.hevc','-c','copy','-tag:v','hvc1','-bsf:v',f'setts=pts=N/({rate})/TB:dts=N/({rate})/TB:duration=1/({rate})/TB','/tmp/dv.mp4'],check=True)
    # Real films also say outside of the picture which profile they are. MP4 has a box for that, which ffmpeg copies.
    m=open('/tmp/dv.mp4','rb').read();box=b'\0\0\0\x20dvcC\1\0'+(p<<9|1<<3|5).to_bytes(2,'big')+bytes([(p==8)<<4])+bytes(19)
    end=m.find(b'hvc1',m.find(b'stsd'))-4;end+=int.from_bytes(m[end:end+4],'big');m=bytearray(m[:end]+box+m[end:])
    for name in(b'moov',b'trak',b'mdia',b'minf',b'stbl',b'stsd',b'hvc1'):
        i=m.find(name,m.find(b'moov'))-4;m[i:i+4]=(int.from_bytes(m[i:i+4],'big')+32).to_bytes(4,'big')
    if m.find(b'moov')<m.find(b'mdat'):   # then the pictures have moved too
        i=m.find(b'stco')
        for k in range(i+12,i+12+4*int.from_bytes(m[i+8:i+12],'big'),4):m[k:k+4]=(int.from_bytes(m[k:k+4],'big')+32).to_bytes(4,'big')
    open('/tmp/dv.mp4','wb').write(m)
    subprocess.run(['ffmpeg','-v','warning','-y','-i','/tmp/dv.mp4','-c','copy','-strict','unofficial',to],check=True)
dolby(5,Y,L,'/tmp/bl.hevc','24000/1001','test/dolby-vision.mkv')
subprocess.run(['ffmpeg','-v','error','-y','-stream_loop','4','-i','test/colors.mkv','-c:v','libx265','-crf','16','-x265-params','log-level=error:hdr10=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,50):max-cll=1000,200:keyint=48:bframes=0:repeat-headers=1:aud=1','-f','hevc','/tmp/bl8.hevc'],check=True)
dolby(8,np.array([[9574,0,13802],[9574,-1540,-5348],[9574,17610,0]]),np.array([[7222,8771,390],[2654,12430,1300],[0,422,15962]]),'/tmp/bl8.hevc','24','test/dolby-vision-8.mkv')
