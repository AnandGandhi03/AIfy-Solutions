import numpy as np,json,subprocess,sys
sys.argv=['x','s','0'];T=json.load(open('ny/t.json'));D=T['D'];(a1,b1),(a2,b2),(a3,b3)=T['tl'];END=b3+.35;sr=48000;N=int(D*sr);L=np.zeros(N);Rr=np.zeros(N);g=np.random.default_rng(3)
V=np.load('ny/v.npz')['V'][:N];V=np.pad(V,(0,N-len(V)))
def add(t,x,v=1,p=0):
    i=int(max(0,t)*sr);x=x[:max(0,N-i)];L[i:i+len(x)]+=x*v*(1-max(0,p));Rr[i:i+len(x)]+=x*v*(1+min(0,p))
tt=lambda d:np.arange(int(d*sr))/sr
f=lambda k:440*2**((k-69)/12)
def lp(x,c):X=np.fft.rfft(x);F=np.fft.rfftfreq(len(x),1/sr);return np.fft.irfft(X/(1+(F/c)**4),len(x))
def bell(k,d=1.3):t=tt(d);x=f(k);return (np.sin(2*np.pi*x*t)+.35*np.sin(2*np.pi*2.76*x*t)*np.exp(-t*6))*np.exp(-t*4)
def mar(k):t=tt(.9);x=f(k);return (np.sin(2*np.pi*x*t)*np.exp(-t*5)+.25*np.sin(8*np.pi*x*t)*np.exp(-t*18))*np.minimum(1,t/.004)
def pad(k,d):t=tt(d);x=f(k);e=np.minimum(1,np.minimum(t/.4,(d-t)/.5));return sum(np.sin(2*np.pi*x*(1+z)*t+z) for z in(-.002,0,.002))*e/3
def tap():t=tt(.16);x=lp(g.normal(0,1,len(t)),900)*np.exp(-t*48)*2.2+np.sin(2*np.pi*(150-240*t)*t)*np.exp(-t*38)*.55;return x
def boom():t=tt(1.3);x=lp(g.normal(0,1,len(t)),240)*np.exp(-t*5)*5;c=lp(g.normal(0,1,len(t)),3000)*(g.random(len(t))>.997).astype(float)*6;return x+lp(np.convolve(c,np.exp(-tt(.01)*600),'same'),2500)*np.exp(-np.maximum(0,t-.15)*3)*(t>.12)*.8
MID=1.35
for i in range(5):add(.32*(i+1)-.02,tap(),.17)
add(.25,bell(96,.3),.03);add(.8,bell(96,.3),.03)
for a,h in((a1+.02,.40),(a1+.60,.34)):add(a+h,tap(),.30)
for i,x in enumerate((72,76,79,84,88)):add(MID+i*.07,bell(x),.085,-.3+.15*i)
for t in(MID,MID+.3,MID+.75,2.6,3.2,3.9,4.4,5.2,5.9,6.5,7.3,8,8.6,9.3,10,10.6):
    if t<D-.5:add(t+.08,boom(),.10 if t>2 else .16,.45)
bt=60/112;mn=[[0,4,7,11],[-3,0,4,7],[-7,0,5,9],[-5,2,7,11]];b=0
while MID+b*bt<D-.8:
    t=MID+b*bt;c=[62+x for x in mn[(b//4)%4]]
    if b%4==0:
        for x in c:add(t,pad(x,min(4*bt+.4,D-t)),.028)
        add(t,pad(c[0]-12,min(4*bt+.3,D-t)),.05)
    k=tt(.28);add(t,np.sin(2*np.pi*(48*k+(1-np.exp(-k*30))*3))*np.exp(-k*13),.22 if b%2==0 else 0)
    for h,q in((0,0),(.5,2),(.75,1) if b%2 else (.5,3)):add(t+h*bt,mar(c[q]+12),.065,-.25+.17*q)
    b+=1
for i,x in enumerate((74,78,81,86)):add(END+.05+i*.09,bell(x),.08)
en=np.sqrt(np.convolve(V**2,np.ones(4800)/4800,'same'));du=1-.5*np.clip(en/.08,0,1);e=np.interp(np.arange(N)/sr,[0,.04,D-.7,D],[0,1,1,0]);x=np.tanh(np.stack([(L*du+V*1.15)*e,(Rr*du+V*1.15)*e],1)*1.2)
open('ny/l.txt','w').write("file 'p0.mp4'\nfile 'p1.mp4'\n")
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(sr),'-ac','2','-i','-','-f','concat','-i','ny/l.txt','-map','1:v','-map','0:a','-c:v','libx264','-crf','19','-maxrate','12M','-bufsize','18M','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-af','loudnorm=I=-14:TP=-1.5','-ar','48000','-movflags','+faststart','ny/reel.mp4'],input=x.astype(np.float32).tobytes(),check=True)
