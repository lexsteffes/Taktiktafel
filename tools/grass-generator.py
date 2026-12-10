# Erzeugt eine nahtlos kachelbare Rasen-Textur (Draufsicht)
import numpy as np, random, math
from PIL import Image, ImageDraw, ImageFilter
S=512; SS=2; N=S*SS
rng=np.random.default_rng(4); random.seed(4)

def periodic_noise(scale, seed):
    r=np.random.default_rng(seed).standard_normal((N,N))
    f=np.fft.fft2(r); ky=np.fft.fftfreq(N)[:,None]; kx=np.fft.fftfreq(N)[None,:]
    k=np.sqrt(kx**2+ky**2); f*=np.exp(-(k*scale)**2)
    n=np.real(np.fft.ifft2(f)); n=(n-n.mean())/n.std(); return n

base=np.array([58,114,38],float)
low=periodic_noise(60,1)*0.06+periodic_noise(14,2)*0.05
img=np.clip(base[None,None,:]*(1+low[...,None]),0,255).astype(np.uint8)
im=Image.fromarray(img,'RGB')
d=ImageDraw.Draw(im,'RGBA')
pal=[(44,96,28),(52,108,32),(60,120,38),(70,132,44),(82,146,52),(96,160,62),(112,172,74),(38,84,24)]
w=[0.12,0.18,0.2,0.18,0.13,0.08,0.04,0.07]
for i in range(int(S*S*0.55)):
    x=random.uniform(0,N); y=random.uniform(0,N)
    L=random.uniform(4,11)*SS; a=math.radians(random.gauss(-90,32))
    c=random.choices(pal,w)[0]; alpha=random.randint(150,235)
    dx=math.cos(a)*L; dy=math.sin(a)*L
    for ox in (-N,0,N):
        for oy in (-N,0,N):
            X=x+ox; Y=y+oy
            if -20<X<N+20 and -20<Y<N+20 or (-20<X+dx<N+20 and -20<Y+dy<N+20):
                d.line([(X,Y),(X+dx,Y+dy)],fill=c+(alpha,),width=SS)
im=im.resize((S,S),Image.LANCZOS)
im=im.filter(ImageFilter.UnsharpMask(radius=1,percent=60,threshold=2))
im.save('/home/claude/gen/grass.jpg',quality=86)
# 2x2 Kachel-Test
t=Image.new('RGB',(S*2,S*2))
for i in range(2):
    for j in range(2): t.paste(im,(i*S,j*S))
t.save('/home/claude/gen/tile_test.jpg',quality=85)
print('ok')
