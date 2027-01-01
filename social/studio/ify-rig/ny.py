import sys,os,cv2,numpy as np,subprocess,json,soundfile as sf
import walk as W,rig as R
from rig import pulse,sm
from PIL import Image,ImageDraw,ImageFont
SR=48000;LINES=[(1.85,"Happy New Year!"),(None,"Enjoy the day off. I'll get the phones."),(None,"From all of us at A-I-fie, have a great twenty twenty-seven!")]
os.makedirs('ny',exist_ok=True)
if not os.path.exists('ny/t.json') or 'voice' in sys.argv:
    sys.argv=[sys.argv[0]]+[a for a in sys.argv[1:] if a!='voice'];keep=sys.argv;sys.argv=['x','none_'];src=open('prep.py').read().split('import os\nfor n in')[0];g={};exec(src,g);sys.argv=keep
    _p=g['k'].tokenizer.phonemize;g['k'].tokenizer.phonemize=lambda x,l:_p(x,l).replace('æɾəaɪfˈaɪ','æt ˈeɪ ˈaɪ fˌaɪ')
    t=0;v=[];lp=[];tl=[]
    for a,tx in LINES:
        x,p=g['say'](tx);a=a or t;v.append((a,x));lp.append((a,)+g['align'](x,SR,p));tl.append((a,a+len(x)/SR));t=a+len(x)/SR+.38;print(tx,p)
    D=round(tl[-1][1]+2.9,1);V=np.zeros(int(D*SR),np.float32)
    for a,x in v:i=int(a*SR);V[i:i+len(x)]+=x
    lo,lw=g['track'](D,[(a,o,w) for a,o,w,_ in lp]);en=np.array([np.sqrt((V[max(0,int((q/30-.03)*SR)):int((q/30+.04)*SR)]**2).mean()) for q in range(int(D*30)+2)]);en=np.clip(np.nan_to_num(en)/np.percentile(en[en>.01],88),0,1.1)
    np.savez('ny/v.npz',V=V,lo=lo,lw=lw,en=en);json.dump(dict(D=D,tl=tl),open('ny/t.json','w'));sf.write('ny/v16.wav',V[::3],16000)
T=json.load(open('ny/t.json'));D=T['D'];tl=T['tl'];z=np.load('ny/v.npz');(a1,b1),(a2,b2),(a3,b3)=tl;END=b3+.35
W.SC['ny']=dict(W.SC['night'],gain=(.74,.66,.68))
W.CH['ny']=dict(D=D,keys=[(0,790,1390),(1.6,540,1690),(D,540,1690)],hops=[(a1+.02,.40,62),(a1+.60,.34,44)],wave=[(a1,b1+.25),(END,D)],wink=[(b2-.15,b2+.35),(END+.9,END+1.45)],smile=[(.9,a1-.05),(b1+.02,a2-.03),(b2+.02,a3-.03),(b3+.05,D+1)],
 K=[(0,-10,2,2,1,0,-50,10,-4),(.8,14,-6,4,1,0,-50,10,-6),(a1-.1,0,-10,0,1.05,0,20,0,-14),(b1+.05,4,-4,-6,1.04,-6,10,0,-9),(a2,-5,2,6,1.03,7,-30,14,-6),((a2+b2)/2+.1,6,-3,-7,1.06,-8,8,-12,-11),(a3-.05,-4,1,6,1.03,8,-20,8,-6),((a3+b3)/2,7,-1,-6,1.05,-8,-8,-6,-9),(b3-.2,0,-6,5,1.07,6,12,0,-12),(END+.3,0,-2,-5,1.04,-6,8,0,-8)])
cv2.setNumThreads(1)
S=W.Shop('ny');R.LO,R.LW=z['lo'],z['lw'];R.ENV=z['en'];R.TK=np.convolve((R.ENV>.12).astype(float),np.ones(9)/9,'same');R.SL=np.convolve(R.ENV,np.hanning(9)/np.hanning(9).sum(),'same')
q0=S.q
def q(t):
    q=q0(t);sm_=q['lo'];k=R.speech(t,q,.8);q['lo']=max(q['lo'],sm_);q['sh']+=k*6*np.sin(t*6.1);return q
S.q=q
WK=W.Walker()
def hat(L):
    """felt party hat between the antennae"""
    h,w=L.shape[:2];yy,xx=np.mgrid[0:h,0:w].astype(np.float32);bx,by,ax,ay=497.,243.,516.,78.;ux,uy=ax-bx,ay-by;ln=np.hypot(ux,uy);ux,uy=ux/ln,uy/ln
    v=((xx-bx)*ux+(yy-by)*uy);u=((xx-bx)*-uy+(yy-by)*ux)*-1;hw=60*(1-v/ln);n=np.clip(u/np.maximum(hw,1),-1,1);v2=v+9*np.sqrt(np.clip(1-n*n,0,1))
    a=np.clip(hw-np.abs(u)+.5,0,1)*np.clip(v2+.5,0,1)*np.clip(ln-v,0,1);nz=cv2.GaussianBlur(np.random.default_rng(4).normal(0,1,(h,w)),(0,0),.8)*14
    col=np.zeros((h,w,3),np.float32)+np.float32([255,98,34]);st=((v2+n*16)%52)<15;stm=cv2.GaussianBlur(st.astype(np.float32),(0,0),1)[...,None];col=col*(1-stm)+np.float32([240,240,240])*stm
    sh=(.60+.52*np.clip(1-((n+.35)/1.15)**2,0,1))*np.clip(.80+v2/60,.7,1);col=col*sh[...,None]+nz[...,None]
    trim=np.clip(1-np.abs(v2-4)/8,0,1)*(np.abs(u)<62);tr=cv2.GaussianBlur((trim>0).astype(np.float32),(0,0),1.2);col=col*(1-tr[...,None])+(np.float32([235,235,238])*(.75+.25*np.clip(1-n*n,0,1))[...,None]+nz[...,None]*1.6)*tr[...,None];a=np.maximum(a,tr*(np.abs(u)<62))
    d=np.hypot(xx-ax,yy-ay);rr=17+2.2*np.sin(np.arctan2(yy-ay,xx-ax)*11);pm=np.clip(rr-d,0,1);ps=np.clip(1.08-.45*np.clip((xx-ax+yy-ay+10)/36,0,1),.6,1.1);col=col*(1-pm[...,None])+(np.float32([244,244,246])*ps[...,None]+nz[...,None]*2)*pm[...,None];a=np.maximum(a,pm)
    # small contact shadow on the headband, then the hat
    s=cv2.GaussianBlur(a,(0,0),7)*.45*(L[...,3]>200);L[...,:3]=(L[...,:3]*(1-s[...,None])).astype(np.uint8);a=cv2.GaussianBlur(a.astype(np.float32),(0,0),.7)[...,None];L[...,:3]=np.clip(L[...,:3]*(1-a)+np.where(col.min(-1,keepdims=True)>150,np.minimum(col,194),col)*a,0,255).astype(np.uint8);L[...,3]=np.maximum(L[...,3],(a[...,0]*255).astype(np.uint8))
HL=np.zeros_like(WK.f0);HS=WK.f0.copy();hat(HS);HB=WK.f0
def hat_layer():
    d=(np.abs(HS.astype(int)-HB.astype(int)).sum(2)>0);L=np.zeros_like(HB);hat(L);return WK.pm(L)
HP=hat_layer()
# contact shadow stays on the head
yy=np.arange(W.FH)[:,None];m=(HP[...,3]==0)&(HB[...,3]>200);HB[m]=HS[m]
fr0=WK.frame
def frame(q,bx,by,br,sq,feet):
    o=fr0(q,bx,by,br,sq,feet);q2=dict(q);q2['al']=q2['ar']=0;X,Y=W.rot(WK.X-bx,WK.Y-by,W.HIP[0],W.HIP[1]+130,br);X=W.HIP[0]+(X-W.HIP[0])*sq;Y=1020+(Y-1020)/sq;x,y=WK.rig.field(X,Y,q2)
    return W.over(cv2.remap(HP,WK.up(x),WK.up(y),cv2.INTER_LINEAR,borderValue=(0,0,0,0)),o)
WK.frame=frame
k=W.W/941;BASE=S.P.copy();g=np.random.default_rng(8);MID=1.35
wm=np.zeros((W.H,W.W),np.uint8)
for p in ([(-3,376),(109,382),(109,466),(-3,463)],[(128,385),(242,393),(242,472),(128,468)]):cv2.fillPoly(wm,[(np.float32(p)*k).astype(np.int32)],255)
wm=cv2.GaussianBlur(wm,(0,0),1.2).astype(np.float32)[...,None]/255
COL=[(255,170,70),(90,190,255),(255,240,235),(120,120,255),(255,120,190)]
FW=[(t0,g.uniform(18,112) if i%4 else g.uniform(140,235),g.uniform(398,436),COL[i%5],g.uniform(26,44),g.integers(1e6)) for i,t0 in enumerate([MID,MID+.3,MID+.75,2.6,3.2,3.9,4.4,5.2,5.9,6.5,7.3,8,8.6,9.3,10,10.6])if t0<D-.5]
CC=[(255,95,31),(245,245,245),(255,185,120),(70,175,250)]
CF=[dict(x=g.uniform(-40,1120),y0=g.uniform(-900,-20),v=g.uniform(520,820),yl=g.uniform(1300,1800),s=g.uniform(8,15),c=CC[g.integers(4)],ph=g.uniform(0,6),w=g.uniform(5,11),t=MID+.1+g.uniform(0,.5)) for _ in range(95)]
def conf(im,t,front):
    o=im.astype(np.float32);l=np.zeros_like(o);al=np.zeros(im.shape[:2],np.float32)
    for c in CF:
        if (c['yl']>1700)!=front or t<c['t']: continue
        y=c['y0']+c['v']*(t-c['t']);land=y>=c['yl'];tt=min(t,c['t']+(c['yl']-c['y0'])/c['v']);y=min(y,c['yl']);x=c['x']+26*np.sin(tt*2.2+c['ph']);f=abs(np.cos(tt*c['w']+c['ph']));r=tt*c['w']*.6;s=c['s']*(1.25 if front else .95)
        h=s*(.42 if land else max(.15,f));a=np.array([[-s,-h*.6],[s,-h*.6],[s,h*.6],[-s,h*.6]]);ca,sa=np.cos(r),np.sin(r);a=np.stack([a[:,0]*ca-a[:,1]*sa*(.5 if land else 1),(a[:,0]*sa*(.45 if land else 1)+a[:,1]*ca)],1)+[x,y];pt=(a*16).astype(np.int32)
        if land:cv2.fillPoly(o,[pt+np.int32([32,64])],(20,20,24),cv2.LINE_AA,4)
        sh=.42+.45*(.5+.5*np.sin(tt*c['w']+c['ph']));cv2.fillPoly(o,[pt],tuple(float(v*sh) for v in c['c']),cv2.LINE_AA,4)
    return o
def fw(t):
    l=np.zeros((W.H,W.W,3),np.float32);glow=np.zeros(3)
    for t0,x,y,c,r,sd in FW:
        u=(t-t0)/1.25
        if 0<u<1:
            q=np.random.default_rng(sd);e=1-(1-u)**3;f=(1-u)**1.3;glow+=np.float32(c)*max(0,1-u*2.2)
            for i in range(34):
                a=i/34*6.283+q.uniform(-.1,.1);rr=r*q.uniform(.55,1)
                p=lambda e:(int((x+np.cos(a)*rr*e)*k*16),int((y+np.sin(a)*rr*e+14*u*u)*k*16));cv2.line(l,p(max(0,e-.25)),p(e),tuple(float(v*f*1.5) for v in c),2,cv2.LINE_AA,4)
    l=l+cv2.GaussianBlur(l,(0,0),9)*1.3;return l*wm,glow/255.
gy=np.linspace(0,1,W.H)[:,None];gx=np.linspace(1,0,W.W)[None];POOL=(np.exp(-((gx-.86)/.30)**2)*np.clip((gy-.42)/.25,0,1)*np.where(gy>.66,.9,1)).astype(np.float32)[...,None]
RIM=W.SC['ny']['rim']
def font(w,s): return ImageFont.truetype(f'Geist-{w}.ttf',s)
def logo():
    import cairosvg,io;return Image.open(io.BytesIO(cairosvg.svg2png(url='aify-logo-reversed.svg',output_height=150))).convert('RGBA')
LG=logo()
def label(lines,al,dy):
    im=Image.new('RGBA',(W.W,W.H),(0,0,0,0));d=ImageDraw.Draw(im)
    for tx,w,s,y in lines:
        if tx=='LOGO':im.alpha_composite(LG,((W.W-LG.width)//2,int(y+dy)));continue
        f=font(w,s);d.text((W.W/2,y+dy),tx,font=f,fill=(255,255,255,255),anchor='mm')
    a=np.array(im).astype(np.float32);sh=cv2.GaussianBlur(a[...,3],(0,0),16)*.75;return a[...,2::-1],a[...,3]/255*al,sh/255*al
def put(o,lines,al,dy=0):
    if al<=.01:return o
    c,a,s=label(lines,al,dy);o=o*(1-s[...,None]);return o*(1-a[...,None])+c*a[...,None]
def render(t):
    l,gl=fw(t);gl=np.clip(gl,0,1.3);fl=BASE.astype(np.float32);fl=fl*(1-wm*0)+l;fl+=POOL*gl*np.float32([46,46,46]);S.P=np.clip(conf(np.clip(fl,0,255),t,False),0,255).astype(np.uint8)
    m=gl.max();c0=np.float32(RIM[0][1])*(1-min(1,m))+255*gl/max(m,1e-3)*min(1,m);W.SC['ny']['rim']=[(RIM[0][0],tuple(c0),RIM[0][2]+.25*min(1,m)),RIM[1]]
    o=S.render(WK,t);zz=1.03+.035*t/D;cx,cy=540+3*np.sin(t*.9),1180+3*np.sin(t*1.3+1)
    f=conf(np.zeros_like(o),t,True);mk=conf(np.full_like(o,255),t,True);A=np.float32([[zz,0,540-cx*zz],[0,zz,1180-cy*zz]]);f=cv2.warpAffine(f,A,(W.W,W.H));mk=cv2.warpAffine(mk,A,(W.W,W.H));a=np.clip(1-(mk-f)/255,0,1);o=o*(1-a)+f
    e=lambda x,d=.22:float(sm((t-x)/d))
    o=put(o,[('11:59',600,250,400)],1-e(MID-.04,.06)) if t<MID+.1 else o
    if MID-.04<t<a1+.1:
        p=1+.0;o=put(o,[('12:00',600,250,400)],e(MID-.04,.06)*(1-e(a1-.1,.14)))
    al=e(a1-.02,.2)*(1-e(END-.05,.2));o=put(o,[('Happy',700,164,300),('New Year',700,164,456)],al,26*(1-e(a1-.02,.35)))
    o=put(o,[('LOGO',0,0,225),('AIfy Solutions',500,46,408),('aify.solutions',600,62,492),('info@aify.solutions',500,42,562)],e(END+.05,.25),18*(1-e(END+.05,.4)))
    return np.clip(o,0,255).astype(np.uint8)
def main():
    if sys.argv[1]=='s':
        ims=[render(float(t)) for t in sys.argv[2:]];cv2.imwrite('ny/big.jpg',ims[-1],[1,92]);cv2.imwrite('ny/s.jpg',np.hstack([cv2.resize(i,None,fx=.4,fy=.4,interpolation=cv2.INTER_AREA) for i in ims]));return
    if sys.argv[1]=='v':
        p,N=int(sys.argv[2]),2;F=round(D*30);a,b=p*F//N,(p+1)*F//N
        f=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1080x1920','-r','30','-i','-','-c:v','libx264','-crf','14','-preset','veryfast','-pix_fmt','yuv420p',f'ny/p{p}.mp4'],stdin=subprocess.PIPE)
        for i in range(a,b):f.stdin.write(render(i/30).tobytes())
        f.stdin.close();f.wait();print('part',p,'ok',flush=True)
if __name__=='__main__':main()
