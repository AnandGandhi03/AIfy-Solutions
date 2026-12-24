"""Real mouth for Ify: lips that meet, driven by the phonemes in the audio."""
import cv2,numpy as np
SHAPE=dict(
 felt=dict(U=[(365,471),(378,480),(390,488),(400,492),(420,497.5),(440,499.5),(455,498.5),(466,496),(474,494.5),(478,497)],L=[(365,473),(367,492),(372,508),(380,522),(390,533),(400,540),(418,545),(435,541.5),(450,533),(462,521),(470,510),(476,500),(478,498)],patch=(382,292,120,165),lw=4.2),
 scene=dict(U=[(532,1216),(545,1227),(560,1236),(575,1243),(590,1247),(605,1250.5),(622,1252.5),(640,1250),(655,1247.5),(668,1244),(676,1242),(684,1248)],L=[(532,1219),(538,1245),(545,1262),(555,1281),(568,1298),(582,1310),(595,1314.5),(608,1315),(625,1310),(645,1296),(660,1279),(672,1262),(680,1252),(684,1250)],patch=(566,900,175,190),lw=5.6))
class Mouth:
    def __init__(s,img,kind):
        c=SHAPE[kind];U,L=np.array(c['U'],float),np.array(c['L'],float);p=26;s.lw=c['lw']
        s.x0,s.x1=int(U[0,0]-p),int(U[-1,0]+p);s.y0,s.y1=int(U[:,1].min()-p),int(L[:,1].max()+p);s.w,s.h=s.x1-s.x0,s.y1-s.y0
        s.a,s.b=U[0,0],U[-1,0];s.cx=(s.a+s.b)/2;g=np.arange(s.a,s.b+.01,.5);k=np.ones(9)/9
        sm=lambda v:np.convolve(np.pad(v,4,'edge'),k,'valid');s.g=g;s.U=sm(np.interp(g,U[:,0],U[:,1]));s.L=np.maximum(sm(np.interp(g,L[:,0],L[:,1])),s.U+.5)
        s.src=img[...,:3].copy();r=s.src[s.y0:s.y1,s.x0:s.x1].copy()
        X,Y=np.meshgrid(np.arange(s.w)+s.x0,np.arange(s.h)+s.y0);s.X,s.Y=X.astype(np.float32),Y.astype(np.float32)
        u,l=np.interp(X,g,s.U),np.interp(X,g,s.L);m=((X>=s.a-1)&(X<=s.b+1)&(Y>=u-1)&(Y<=l+1)).astype(np.uint8)*255;d=int(s.lw*2.4);mk=cv2.dilate(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*d+1,2*d+1)))
        lo=cv2.GaussianBlur(cv2.inpaint(cv2.medianBlur(r,5),mk,9,cv2.INPAINT_TELEA),(0,0),7).astype(np.float32)
        px,py,pw,ph=c['patch'];t=s.src[py:py+ph,px:px+pw].astype(np.float32);t=t-cv2.GaussianBlur(t,(0,0),6);t=np.concatenate([t,t[:,::-1]],1);t=np.concatenate([t,t[::-1]],0)[:s.h,:s.w]
        f=cv2.GaussianBlur(mk,(0,0),3).astype(np.float32)[...,None]/255;s.base=np.clip(r*(1-f)+(lo+t)*f,0,255)
    def draw(s,img,o,w):
        """o: 0 lips together .. 1 wide open; w: 1 normal, <1 rounded, >1 wide"""
        o=float(np.clip(o,0,1.08));w=float(np.clip(w,.5,1.12));xs=s.cx+(s.X-s.cx)/w
        u,l=np.interp(xs,s.g,s.U).astype(np.float32),np.interp(xs,s.g,s.L).astype(np.float32);H=l-u;ins=np.clip(np.minimum(xs-s.a,s.b-xs)*w+.5,0,1)
        rise=max(0,1-o/.45);top=u+.34*H*rise;bot=u+H*(.34+.66*o);gap=bot-top
        r=float(np.clip((.92-w)/.3,0,1))
        if r>0:
            n=np.clip((s.X-s.cx)/(.5*(s.b-s.a)*w),-1,1);el=np.sqrt(1-n*n);Hm=float(np.interp(s.cx,s.g,s.L-s.U));cy=float(np.interp(s.cx,s.g,s.U))+Hm*.42;hh=Hm*(.72*o)*.62
            top=top*(1-r)+(cy-hh*el-1.5*(1-el))*r;bot=bot*(1-r)+(cy+hh*el-1.5*(1-el))*r;gap=bot-top
        # rounded lips keep some height in the middle
        out=s.base.copy();v=np.clip((s.Y-top)/np.maximum(gap,1e-3),0,1);sy=u+v*H
        inn=cv2.remap(s.src,xs.astype(np.float32),sy.astype(np.float32),cv2.INTER_LINEAR).astype(np.float32);inn*=(.62+.38*min(1,o/.5))
        a=np.clip(s.Y-top+.5,0,1)*np.clip(bot-s.Y+.5,0,1)*ins*np.clip(gap/2.5,0,1)
        # soft lower-lip volume and shade under the mouth
        q=s.Y-bot;lip=np.exp(-((q-s.lw*1.5)/(s.lw*1.25))**2)*ins;sh=np.exp(-((q-s.lw*4.4)/(s.lw*1.9))**2)*ins;out*=(1+.17*lip-.10*sh)[...,None]
        out+=(inn-out)*a[...,None]
        # lip line: full smile line when shut, thin rim when open
        ta=np.clip(np.minimum(xs-s.a,s.b-xs)/(.16*(s.b-s.a)),0,1)**.6;dk=np.array([22,18,22],np.float32)
        for yy,th in((bot,s.lw*(.30+.36*(1-min(1,o/.35)))),(top,s.lw*(.22+.40*(1-min(1,o/.35))))):
            k=np.clip(th*(.35+.65*ta)-np.abs(s.Y-yy)+.7,0,1)*ins;out+=(dk-out)*(.93*k)[...,None]
        # corners tuck in
        for cx,cy in((s.a,s.U[0]),(s.b,s.U[-1])):
            X=s.cx+(cx-s.cx)*w;e=np.exp(-(((s.X-X)/(s.lw*2.3))**2+((s.Y-cy-1)/(s.lw*1.7))**2));out*=(1-.55*e)[...,None]
        img[s.y0:s.y1,s.x0:s.x1,:3]=np.clip(out,0,255).astype(np.uint8)
# ---- phoneme alignment ----
PH={}
def _p(chars,e,h,o,w,d):
    for c in chars:PH[c]=(e,h,o,w,d)
_p('ɑa',.95,.25,1.0,1.0,9);_p('æ',.9,.3,.9,1.06,9);_p('ʌ',.85,.25,.68,1.0,7);_p('ɐə',.6,.25,.45,1.0,5);_p('ɚɜ',.7,.25,.45,.86,8);_p('ɛ',.85,.35,.7,1.05,7);_p('e',.85,.4,.55,1.08,7);_p('ɪᵻ',.65,.45,.42,1.06,6);_p('i',.75,.5,.36,1.12,8);_p('ɔ',.9,.12,.8,.82,8);_p('o',.85,.1,.62,.70,8);_p('ʊ',.65,.1,.42,.72,6);_p('u',.65,.08,.34,.60,8)
_p('mbp',.18,.1,0,1.0,6);_p('fv',.2,.6,.07,1.02,6);_p('w',.5,.05,.18,.56,5);_p('ɹr',.55,.15,.30,.80,5);_p('sz',.28,.95,.16,1.08,8);_p('ʃʒ',.3,.9,.22,.74,8);_p('td',.15,.6,.18,1.0,5);_p('nl',.5,.2,.26,1.0,6);_p('ɾ',.45,.3,.25,1.0,3);_p('θð',.2,.6,.2,1.0,5);_p('kɡgŋ',.2,.35,.28,1.0,6);_p('hʔ',.2,.5,.42,1.0,4);_p('j',.55,.45,.25,1.08,4)
def align(x,sr,ph):
    """returns open/wide targets at 100 Hz for one spoken line"""
    hop=sr//100;T=len(x)//hop;E=np.zeros(T);Hh=np.zeros(T);win=np.hanning(int(.025*sr))
    f=np.fft.rfftfreq(len(win),1/sr);lo=(f>150)&(f<1100);hi=(f>2600)&(f<9000)
    pad=np.pad(x,(len(win)//2,len(win)))
    for t in range(T):
        s=pad[t*hop:t*hop+len(win)]*win;F=np.abs(np.fft.rfft(s))**2;E[t]=np.sqrt((s**2).mean());Hh[t]=np.sqrt(F[hi].sum())/(np.sqrt(F[hi].sum())+np.sqrt(F[lo].sum())+1e-6)
    E=np.clip((E/np.percentile(E,95)),0,1.2)**.55
    seq=[]
    for i,c in enumerate(ph):
        if c in PH: seq.append((c,)+PH[c])
        elif c in ',.?!' : seq.append(('|',0,.3,0,1,0))
        elif c=='ː' and seq: s=list(seq[-1]);s[5]+=4;seq[-1]=tuple(s)
    seq=[('|',0,.3,0,1,0)]+seq+[('|',0,.3,0,1,0)];N=len(seq);INF=1e9
    typ=np.array([s[5] for s in seq],float);sc=T/max(1,typ.sum()+.0);typ*=min(1.25,max(.7,sc))
    em=np.stack([(E-(s[1]**.55))**2*2.2+(Hh-s[2])**2*(1.0 if s[0]!='|' else .1) for s in seq],1)
    cs=np.vstack([np.zeros(N),np.cumsum(em,0)]);D=np.full((N+1,T+1),INF);D[0,0]=0;bk=np.zeros((N+1,T+1),int)
    for n in range(N):
        pse=seq[n][0]=='|';mx=60 if pse else int(typ[n]*2.6+4);mn=0 if pse else 2
        for d in range(mn,mx+1):
            c=0 if pse else .35*np.log((d+1)/(typ[n]+1))**2*3
            v=D[n,:T+1-d]+(cs[d:,n]-cs[:T+1-d,n])+c;tgt=D[n+1,d:];b=v<tgt;tgt[b]=v[b];bk[n+1,d:][b]=d
    t=T if D[N,T]<INF else int(np.argmin(D[N]));o=np.zeros(T);w=np.ones(T);clo=np.zeros(T);seg=[]
    for n in range(N,0,-1):
        d=bk[n,t];s=seq[n-1];o[t-d:t]=s[3];w[t-d:t]=s[4]
        if s[3]==0:clo[t-d:t]=1
        seg.append((s[0],t-d,t));t-=d
    o=o*(.72+.38*np.clip(np.convolve(E,np.ones(7)/7,'same'),0,1));k=np.hanning(9);k/=k.sum();o=np.convolve(o,k,'same');kw=np.hanning(15);kw/=kw.sum();w=np.convolve(np.pad(w,7,'edge'),kw,'valid');c=np.convolve(clo,np.ones(3)/3,'same');o*=1-np.clip(c*1.4-.35,0,1)
    return o,w,seg[::-1]
def track(D,lines,fps=30,lead=.035):
    """lines: [(start seconds, open, wide)] -> per-frame arrays"""
    n=int(round(D*100))+20;O=np.zeros(n);W=np.ones(n)
    for a,o,w in lines:
        i=int(round((a-lead)*100));i=max(i,0);m=min(len(o),n-i);O[i:i+m]=o[:m];W[i:i+m]=w[:m]
    F=int(round(D*fps))+3;idx=np.clip((np.arange(F)/fps*100).astype(int),0,n-2);fo=np.array([O[j:j+2].mean() for j in idx]);return fo,W[idx]
