import numpy as np,subprocess,json,sys
n=sys.argv[1];m=json.load(open(f'{n}/ep.json'));sr=48000;D=m['D'];N=int(D*sr);L=np.zeros(N);R=np.zeros(N);rng=np.random.default_rng(1);night=m['theme']=='night';cu0=m['lines'][0]['e']
def add(at,s,g=1,pan=0):
    i=int(max(0,at)*sr);s=s[:max(0,N-i)];L[i:i+len(s)]+=s*g*(1-max(0,pan));R[i:i+len(s)]+=s*g*(1+min(0,pan))
tt=lambda d:np.arange(int(d*sr))/sr
f=lambda k:440*2**((k-69)/12)
def mar(k,d=.9):t=tt(d);x=f(k);return (np.sin(2*np.pi*x*t)*np.exp(-t*5)+.25*np.sin(2*np.pi*x*4*t)*np.exp(-t*18))*np.minimum(1,t/.004)
def pad(k,d):t=tt(d);x=f(k);e=np.minimum(1,np.minimum(t/.6,(d-t)/.6));return sum(np.sin(2*np.pi*x*(1+z)*t+z) for z in(-.002,0,.002))*e/3
def kick():t=tt(.28);return np.sin(2*np.pi*(48*t+(1-np.exp(-t*30))*3))*np.exp(-t*13)
def shk():t=tt(.06);return np.diff(rng.standard_normal(len(t)),prepend=0)*np.exp(-t*70)
def pop(a,b):t=tt(.16);return np.sin(2*np.pi*np.cumsum(np.linspace(a,b,len(t)))/sr)*np.exp(-t*24)*np.minimum(1,t/.003)
def bell(k):t=tt(1.2);x=f(k);return (np.sin(2*np.pi*x*t)+.35*np.sin(2*np.pi*2.76*x*t)*np.exp(-t*6))*np.exp(-t*4)
def wh():t=tt(.4);return np.convolve(rng.standard_normal(len(t)),np.ones(24)/24,'same')*np.sin(np.pi*t/.4)**2
bt=60/m['bpm'];k=m['key'];mn=[[0,3,7,10],[-4,0,3,7],[-9,-2,3,7],[-2,2,5,10]] if night else [[0,4,7,11],[-3,0,4,7],[-7,0,5,9],[-5,2,7,11]]
b=0
while b*bt<D-1.2:
    t=b*bt;c=[k+x for x in mn[(b//4)%4]]
    if b%4==0:
        for x in c:add(t,pad(x,4*bt+.6),.034)
        add(t,pad(c[0]-12,4*bt+.4),.055)
    if not(m.get('open') and t<cu0-.1):
        if b%2==0:add(t,kick(),.32)
        else:add(t,shk(),.03)
        for h in(0,.5):add(t+h*bt,shk(),.016,.3)
        for h,q in((0,0),(.5,2),(.75,1) if b%2 else (.5,3)):add(t+h*bt,mar(c[q]+12),.08,-.25+.17*q)
    b+=1
V=np.fromfile(f'{n}/voice.f32',np.float32)[:N];V=np.pad(V,(0,N-len(V)));en=np.repeat(np.convolve(np.minimum(1,np.load(f'{n}/env.npy')*2.5),np.ones(11)/11,'same'),sr//30)[:N];en=np.pad(en,(0,N-len(en)),'edge');du=(1-.62*en)*.8;L*=du;R*=du
g=.6
if m.get('open'):
    for t in (.35,1.05,1.75,2.45,3.1):add(t,pop(1500,700),.16*g,.3);add(t+.05,pop(500,900),.1*g,.3)
    q=tt(.8);ring=(np.sin(2*np.pi*440*q)+np.sin(2*np.pi*480*q))*np.minimum(1,np.minimum(q/.02,(.8-q)/.05))
    for t in(1.3,2.5):add(t,ring,.045,-.4)
else:add(.38,bell(84),.13*g);add(.5,bell(88),.13*g)
for x in m['items']:
    if x['kind']=='card':
        for i,z in enumerate((72,76,79,84)):add(x['t']+.15+i*.085,bell(z),.12*g)
    else:
        add(x['t'],pop(420,760) if x['kind']=='in' else pop(760,480),.26*g)
        import re
        for d,fx in re.findall(r'data-at="([\d.]+)" data-fx="(\w+)"',x['h']):
            if fx in('pop','bar'):add(x['t']+float(d),pop(900,1050),.12*g)
            if fx=='type':
                for i in range(20):add(x['t']+i*.072,pop(2200,1700),.03*g)
for i,l in enumerate(m['lines'][1:],1):
    if l['shot']!=m['lines'][i-1]['shot'] or l['shot']=='cu':add(l['s']-.15,wh(),.18*g)
for i,z in enumerate((67,72,76)):add(m['end']+.1+i*.1,bell(z),.1*g)
L+=V*1.15;R+=V*1.15;e=np.interp(np.arange(N)/sr,[0,.04,D-1,D],[0,1,1,0]);x=np.tanh(np.stack([L,R],1)*e[:,None]*1.25)
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(sr),'-ac','2','-i','-','-i',f'{n}/v.mp4','-map','1:v','-map','0:a','-c:v','copy','-c:a','aac','-b:a','192k','-af','loudnorm=I=-14:TP=-1.5','-ar','48000','-movflags','+faststart',f'{n}/reel.mp4'],input=x.astype(np.float32).tobytes(),check=True)
