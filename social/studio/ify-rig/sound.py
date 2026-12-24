import numpy as np, subprocess
sr=48000;D=29.5;n=int(sr*D);L=np.zeros(n);R=np.zeros(n);rng=np.random.default_rng(1)
def add(at,s,g=1,pan=0):
    i=int(at*sr);s=s[:max(0,n-i)];L[i:i+len(s)]+=s*g*(1-max(0,pan));R[i:i+len(s)]+=s*g*(1+min(0,pan))
def tt(d):return np.arange(int(d*sr))/sr
def f(m):return 440*2**((m-69)/12)
def mar(m,d=.9):t=tt(d);x=f(m);return (np.sin(2*np.pi*x*t)*np.exp(-t*5)+.25*np.sin(2*np.pi*x*4*t)*np.exp(-t*18))*np.minimum(1,t/.004)
def pad(m,d):t=tt(d);x=f(m);e=np.minimum(1,np.minimum(t/.7,(d-t)/.7));return sum(np.sin(2*np.pi*x*(1+k)*t+k) for k in(-.002,0,.002))*e/3
def kick():t=tt(.28);return np.sin(2*np.pi*(48*t+ (1-np.exp(-t*30))*3))*np.exp(-t*13)
def shk():t=tt(.06);w=rng.standard_normal(len(t));return np.diff(w,prepend=0)*np.exp(-t*70)
def pop(a,b):t=tt(.16);return np.sin(2*np.pi*np.cumsum(np.linspace(a,b,len(t)))/sr)*np.exp(-t*24)*np.minimum(1,t/.003)
def bell(m):t=tt(1.2);x=f(m);return (np.sin(2*np.pi*x*t)+.35*np.sin(2*np.pi*2.76*x*t)*np.exp(-t*6))*np.exp(-t*4)
bt=60/100;ch=[[57,60,64,67],[53,57,60,64],[48,55,60,64],[55,59,62,67]]
b=0
while b*bt<D-1.2:
    t=b*bt;c=ch[(b//4)%4];main=3.9<=t<19.9 or t>=26
    if b%4==0:
        for m in c:add(t,pad(m,4*bt+.6),.035)
        add(t,pad(c[0]-12,4*bt+.4),.06)
    if main:
        if b%2==0:add(t,kick(),.34)
        for h in(0,.5):add(t+h*bt,shk(),.018,.3)
        for h,k in((0,0),(.5,2),(.75,1) if b%2 else (.5,3)):add(t+h*bt,mar(c[k]+12),.085,-.25+.17*k)
    b+=1
V=np.fromfile('../voice/voice.f32',np.float32)[:n];V=np.pad(V,(0,n-len(V)))
env=np.repeat(np.convolve(np.minimum(1,np.load('../voice/env.npy')*2.5),np.ones(11)/11,'same'),sr//30)[:n];env=np.pad(env,(0,n-len(env)),'edge');du=1-.62*env;L*=du*.8;R*=du*.8
_add=add
def add(at,s,g=1,pan=0):_add(at+.9,s,g*.6,pan)
for a in(.55,):add(a,bell(84),.15);add(a+.13,bell(88),.15)
for a in(5.35,7.6,16.6):add(a,pop(420,760),.28)
for a in(6.25,8.5,10.9,11.7):add(a,pop(760,480),.24)
for i in range(4):add(8.95+i*.32,pop(900,1000) if i%2 else pop(300,260),.13)
add(12.75,pop(1200,500),.25)
for i,m in enumerate((72,76,79,84)):add(13.45+i*.085,bell(m),.13)
for i in range(6):add(16.95+i*.13,mar(84+[0,4,7,12,7,16][i],.5),.05,(-1)**i*.4)
def wh():t=tt(.5);w=np.convolve(rng.standard_normal(len(t)),np.ones(24)/24,'same');return w*np.sin(np.pi*t/.5)**2
for a in(2.85,5.05,13.1,17.1,18.8,25.0):add(a,wh(),.22)
for i,m in enumerate((67,72,76)):add(25.5+i*.12,bell(m),.1)
L+=V*1.15;R+=V*1.15
e=np.interp(np.arange(n)/sr,[0,.05,28.5,D],[0,1,1,0]);x=np.tanh(np.stack([L,R],1)*e[:,None]*1.25)
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(sr),'-ac','2','-i','-','-i','v3.mp4','-map','1:v','-map','0:a','-c:v','copy','-c:a','aac','-b:a','192k','-af','loudnorm=I=-14:TP=-1.5','-ar','48000','-movflags','+faststart','AIfy-Reel-Ify-in-your-DMs-DRAFT-v2.mp4'],input=x.astype(np.float32).tobytes(),check=True)
