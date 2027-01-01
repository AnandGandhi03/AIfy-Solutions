"""Ify walking on a real bench: planted feet, weight shift, shadows, reflections, matched light"""
import cv2,numpy as np,sys,subprocess
import rig as R
from rig import rot,sm,pulse,blinkv,spring,keyed,Felt,FH,FW
W,H=1080,1920;FPS=30;HIP=(395,890)
class Walker(Felt):
    def __init__(s):
        super().__init__(-190,-150,1180,1370,1.0)
        for L in (s.body,s.arm):
            # see-through gap between arm and body (white in the original picture)
            r=L[690:762,490:556];g0=cv2.GaussianBlur(r[...,:3].min(2).astype(np.float32),(0,0),1.5);dk=cv2.GaussianBlur(cv2.dilate((g0>112).astype(np.float32),np.ones((7,7))),(0,0),2.2)[...,None];r[...,:3]=(r[...,:3]*(1-dk)+(np.float32([46,42,44])+np.random.default_rng(3).normal(0,4,r.shape[:2]+(1,)))*dk).astype(np.uint8);r[...,3]=np.maximum(r[...,3],(dk[...,0]*255*(L is s.body)).astype(np.uint8))
            # pull the studio's white edge light off the outline
            a=L[...,3];inn=cv2.erode((a>250).astype(np.uint8),cv2.getStructuringElement(2,(13,13)));y=np.arange(FH)[:,None];x=np.arange(FW)[None]
            band=(a>0)&(inn==0)&(y>175);lum=L[...,:3].max(2);band&=(lum>62)&~((lum>150)&(L[...,0].astype(int)-L[...,2]>40))
            if s.body is L:
                blue=(L[...,0].astype(int)-L[...,2]>35);band&=~blue
            m=cv2.GaussianBlur(cv2.dilate(band.astype(np.uint8)*255,np.ones((3,3),np.uint8)),(0,0),1.2)[...,None]/255.
            k=4;sml=cv2.resize(L[...,:3],None,fx=1/k,fy=1/k,interpolation=cv2.INTER_AREA);bm=(cv2.resize(inn,None,fx=1/k,fy=1/k,interpolation=cv2.INTER_NEAREST)==0).astype(np.uint8)*255
            ip=cv2.resize(cv2.inpaint(sml,bm,3,cv2.INPAINT_TELEA),(FW,FH),interpolation=cv2.INTER_LINEAR)
            g=np.random.default_rng(1).normal(0,5,(FH,FW,1));L[...,:3]=np.clip(L[...,:3]*(1-m)+(ip+g)*m,0,255).astype(np.uint8)
            aa=cv2.GaussianBlur(cv2.erode(a,np.ones((3,3),np.uint8)),(0,0),.8);L[...,3]=np.where(y>175,np.minimum(a,aa),a)
        f=s.body;yy,xx=np.mgrid[0:FH,0:FW].astype(np.float32)
        belly=((xx-385)/131)**2+((yy-775)/161)**2<1   # egg-shaped body sits in front of the legs
        belly=belly|(yy<880)
        def poly(p):m=np.zeros((FH,FW),np.uint8);cv2.fillPoly(m,[np.int32(p)],255);return m
        pl=poly([(296,870),(385,870),(372,945),(366,1000),(385,1060),(385,1140),(150,1140),(150,1010),(262,1000)])
        pr=poly([(440,870),(505,868),(532,905),(574,1008),(600,1010),(670,1060),(670,1145),(455,1145),(462,1040),(478,1020),(470,985),(452,928)])
        s.legs=[]
        for p,ankle in ((pl,(318,1010)),(pr,(522,1015))):
            l=f.copy();al=cv2.min(l[...,3],cv2.GaussianBlur(p,(0,0),1));
            # drop the baked floor shadow: soles end where the felt ends
            cx,cy,rx,ry=(273,1060,92,55) if p is pl else (561,1068,86,57);dd=(np.abs(xx-cx)/rx)**2.7+(np.abs(yy-cy)/ry)**2.7;al=np.where(yy>cy,np.minimum(al,np.clip((1.02-dd)*28,0,1)*255),al).astype(np.uint8)
            l[...,3]=al;x0=(296 if p is pl else 440);
            # continue the thigh up behind the belly
            row=l[905:935].copy();
            for i in range(60):
                src=row[29-(i%30)] if (i//30)%2==0 else row[i%30]
                sh=round((i)*(.12 if p is pl else -.45));l[904-i]=np.roll(src,sh,0)
            l[:844]=0;eg=((xx-385)/126)**2+((yy-775)/160)**2;kp=np.clip((1.0-eg)*18,0,1);kp=np.maximum(kp,np.clip((yy-896)/16,0,1));kp=kp if p is pl else kp*np.maximum(np.clip((508+(yy-870)*.62-xx)/4,0,1),np.clip((yy-915)/20,0,1));l[...,3]=(l[...,3]*kp).astype(np.uint8);s.legs.append((s.pm(l),ankle))
        # rebuild the round tail where the right leg covered it
        cx,cy,r=555.,869.,143.;ball=np.hypot(xx-cx,yy-cy)<r;hole=((pl>0)|(pr>0))&~belly
        mir=cv2.remap(f,2*cx-xx,yy,cv2.INTER_LINEAR);tail=(xx>575)&(yy>820)&(yy<1010)&ball&(f[...,3]>250)
        ip=cv2.inpaint(cv2.resize(f[...,:3],None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA),cv2.resize((~(tail)).astype(np.uint8)*255,None,fx=.25,fy=.25,interpolation=cv2.INTER_NEAREST),4,cv2.INPAINT_TELEA);ip=cv2.resize(ip,(FW,FH))
        okm=(2*cx-xx>585);tx=np.where(okm[...,None],mir[...,:3],np.clip(ip+np.random.default_rng(2).normal(0,5,(FH,FW,1)),0,255));shade=(.62+.38*np.clip((xx-430)/170,0,1))[...,None]
        ba=np.clip(r-np.hypot(xx-cx,yy-cy),0,1);f[...,:3]=np.where((hole&ball)[...,None],tx*shade,f[...,:3]).astype(np.uint8);f[...,3]=np.where(hole,np.where(ball,ba*255,0),f[...,3]).astype(np.uint8);f[1012:,:,3]=0
        s.f0=f
    def frame(s,q,bx,by,br,sq,feet):
        """bx,by,br: body offset and roll; sq: squash; feet: [(dx,dy,rot)]*2 in source px"""
        b=s.f0.copy();s.eyes[0].draw(b,q['bl']);s.eyes[1].draw(b,q['br']);s.mouth.draw(b,q['lo'],q['lw']);bp=s.pm(b)
        X,Y=rot(s.X-bx,s.Y-by,HIP[0],HIP[1]+130,br);X=HIP[0]+(X-HIP[0])*sq;Y=1020+(Y-1020)/sq
        X1,Y1=s.rig.field(X,Y,q);rm=lambda im,x,y:cv2.remap(im,s.up(x),s.up(y),cv2.INTER_LINEAR,borderValue=(0,0,0,0))
        out=None
        for (l,(ax,ay)),(dx,dy,fr) in zip(s.legs,feet):
            u,v=s.X.copy(),s.Y.copy()
            for _ in range(5):
                w=sm((v-885)/(ay-885));u=s.X-(bx*(1-w)+dx*w);v=s.Y-(by*(1-w)+dy*w)
            ru,rv=rot(u,v,ax,ay+60,fr);w=sm((v-940)/80);u,v=u+(ru-u)*w,v+(rv-v)*w
            o=rm(l,u,v);out=o if out is None else over(o,out)
        # tail and body in front, waving arm behind the body as before
        Xs=X-q['ln']*(1120-Y)/1120;ax,ay=rot(Xs,Y,318,644,q['sh']);w=sm((655-ay)/85)*sm((262-ax)/50);fx,fy=rot(ax,ay,178,640,q['fo']);ax,ay=ax+(fx-ax)*w,ay+(fy-ay)*w
        bo=rm(bp,X1,Y1);ao=rm(s.armp,ax,ay)
        # legs sit in front of the tail but behind the belly
        t=np.clip((X1-470)/30,0,1)*np.clip((Y1-855)/30,0,1);t=np.maximum(t,np.clip((Y1-928)/8,0,1));t=s.up(t.astype(np.float32))
        d=((X1-385)/131)**2+((Y1-775)/161)**2;t=t*np.clip((s.up(d.astype(np.float32))-1)*40,0,1)
        back=bo;front=(bo*(1-t[...,None])).astype(np.uint8)
        return over(front,over(out,over(back,ao)))
def over(a,b): return cv2.add(a,cv2.merge([cv2.multiply(c,255-a[...,3],scale=1/255) for c in cv2.split(b)]))
U='/mnt/user-data/uploads/'
def plate(f):
    p=cv2.imread(U+f);k=W/941;p=cv2.resize(p,(W,H),interpolation=cv2.INTER_LANCZOS4);p=cv2.addWeighted(p,1.25,cv2.GaussianBlur(p,(0,0),1.6),-.25,0);return p[:H]
EDGE=1272;YH=640.
size=lambda y:.93*(y-YH)/(1690-YH)
# gains are B,G,R; rims: (direction x,y),(B,G,R),strength
SC={'day':dict(f='43b9ffd3-image.png',gain=(.98,1.03,1.08),con=1.04,rim=[((-9,-5),(205,235,255),.42),((8,-6),(190,215,235),.12)],sh=(14,.62),ref=.30,wrap=.20),
 'night':dict(f='908e0804-image.png',gain=(.66,.58,.60),con=1.08,rim=[((-9,-4),(255,130,50),.50),((9,-5),(60,165,255),.85)],sh=(-16,.70),ref=.26,wrap=.14),
 'snow':dict(f='bb1f4a74-image.png',gain=(1.10,1.02,.95),con=1.05,rim=[((-9,-5),(255,235,215),.40),((9,-7),(200,220,240),.22)],sh=(12,.62),ref=.28,wrap=.18)}
def ease(u): u=np.clip(u,0,1);return u*u*(3-2*u)
class Path:
    """body path + planted footsteps"""
    T=.30
    def __init__(s,keys,D):
        s.k=keys;s.D=D;s.steps=[[],[]]   # (land time, x, y)
        for i in (0,1):s.steps[i].append((-9,)+s.foot(i,0))
        n=0;t=0.
        for (t0,*a),(t1,*b) in zip(keys,keys[1:]):
            if a==b: continue
            m=max(2,round((t1-t0)/s.T))
            dt=(t1-t0)/m
            for j in range(m+1):
                i=n%2;n+=1;l=t0+dt*(j+1);s.steps[i].append((l,)+s.foot(i,min(t1,l+dt*.5)))
    def pos(s,t):
        for (t0,x0,y0),(t1,x1,y1) in zip(s.k,s.k[1:]):
            if t<=t1:
                u=(t-t0)/(t1-t0);e=.5*np.clip(u,0,1)+.5*ease(u);return x0+(x1-x0)*e,y0+(y1-y0)*e
        return s.k[-1][1:]
    def foot(s,i,t): return tuple(s.pos(t))
    def at(s,i,t,dur=.27):
        """foot target (path coords), lift 0..1"""
        st=s.steps[i];p=st[0]
        for q in st[1:]:
            if t<q[0]-dur: break
            u=np.clip((t-(q[0]-dur))/dur,0,1);e=ease(u);
            if u<1: return p[1]+(q[1]-p[1])*e,p[2]+(q[2]-p[2])*e,float(np.sin(np.pi*u))
            p=q
        return p[1],p[2],0.
    def lands(s): return sorted(l[0] for a in s.steps for l in a[1:])
def hopf(t,hs):
    h=0;sq=1.
    for a,d,amp in hs:
        u=(t-a)/d
        if -.35<u<0: sq*=1-.07*np.sin(np.pi*(u+.35)/.35)
        elif 0<=u<1: h=max(h,amp*4*u*(1-u));sq*=1+.05*(1-abs(2*u-1))
        elif 1<=u<1.7: sq*=1-.08*np.sin(np.pi*min(1,(u-1)/.45))*np.exp(-(u-1)*2)
    return h,sq
#    t, yaw,pitch,roll,scale,lean,arm,fore,brow
NM=('yw','pt','hr','hs','ln','sh','fo','bw')
CH={'day':dict(D=6.4,keys=[(0,770,1350),(3.3,540,1690),(6.4,540,1690)],hops=[(4.95,.42,95)],wave=[(3.75,4.85)],wink=[(5.75,6.15)],smile=[(3.6,6.4)],
   K=[(0,-8,2,0,1,0,-52,10,-4),(1.2,22,-10,4,1,0,-50,12,-6),(2.1,-4,1,0,1,0,-54,8,-3),(3.4,0,-3,-6,1.03,-8,14,0,-10),(4.8,6,-4,6,1.04,8,-20,8,-8),(5.0,0,-10,0,1.05,0,22,0,-13),(5.5,-6,0,-7,1.03,-8,-6,-6,-8)]),
 'night':dict(D=6.8,keys=[(0,690,1640),(1.5,690,1640),(3.7,440,1680),(6.8,440,1680)],hops=[(.85,.34,55)],wave=[(5.45,6.6)],wink=[(5.95,6.4)],smile=[(4.9,6.8)],phone=[(.6,4.7)],
   K=[(0,12,4,8,1,8,-52,0,2),(.8,-24,4,-6,1.03,-8,10,0,-14),(1.6,-20,6,0,1,-4,-52,10,-6),(3.8,-24,14,-9,1.0,-16,-22,-8,-5),(4.75,-2,-3,7,1.05,8,8,-10,-11),(5.4,4,-2,-6,1.04,-6,12,0,-8)]),
 'snow':dict(D=7.2,keys=[(0,-330,1640),(2.7,560,1660),(7.2,560,1660)],hops=[(4.6,.34,60),(5.05,.34,60),(5.5,.40,90)],wave=[(5.0,6.9)],wink=[(6.4,6.85)],smile=[(4.4,7.2)],shiver=[(3.25,4.3)],
   K=[(0,20,-2,3,1,6,-52,10,-4),(2.8,-24,-10,-5,1,-6,-46,0,-9),(3.6,-8,4,6,.99,4,-6,-20,2),(4.5,0,-6,-7,1.05,-8,16,0,-12),(5.05,0,-6,7,1.05,8,4,0,-12),(5.6,2,-8,0,1.06,0,20,0,-13),(6.2,-3,0,-7,1.03,-8,6,0,-8)])}
class Shop:
    def __init__(s,n):
        s.n=n;s.c=SC[n];s.h=CH[n];s.D=s.h['D'];s.P=plate(s.c['f']);s.path=Path(s.h['keys'],s.D);R.ENV=np.zeros(9);R.LO=np.zeros(9);R.LW=np.ones(9);R.TK=np.zeros(9);R.SL=np.zeros(9)
        s.bl=[.4];r=np.random.default_rng(len(n))
        while s.bl[-1]<s.D:s.bl.append(s.bl[-1]+r.uniform(1.4,2.8))
        s.amb=cv2.GaussianBlur(s.P,(0,0),60)
        if n=='snow':
            k=W/941;m=np.zeros((H,W),np.uint8);cv2.fillPoly(m,[(np.float32([(66,303),(257,309),(257,762),(250,765),(250,868),(76,868),(70,480),(63,475)])*k).astype(np.int32)],255);s.door=cv2.GaussianBlur(m,(0,0),2).astype(np.float32)/255
            g=np.random.default_rng(5);s.fl=[(g.uniform(60,310),g.uniform(330,1010),g.uniform(90,240),g.uniform(1.3,4.2),g.uniform(0,6)) for _ in range(120)]
    def q(s,t):
        h=s.h;q=keyed(t,h['K'],NM,.3);q['hx']=2*np.sin(t*1.7);q['yw']+=2*np.sin(t*2.1);q['cam']=float(np.clip(1-(abs(q['yw'])-13)/9,0,1));sd=np.sign(q['yw'])*(1-q['cam']);q['px']=8*sd;q['py']=-6*(1-q['cam'])*(1 if q['pt']<4 else -1)
        q['lo']=0;q['lw']=1;q['mw']=1;q['mo']=1;q['hy']=0;q['lo']=max(.8*pulse(t,a,b,.15) for a,b in h['smile'])
        wv=max(pulse(t,a,b,.15) for a,b in h['wave']);q['fo']+=wv*20*np.sin(t*14);q['sh']=q['sh']*(1-wv)+wv*12
        b=blinkv(t,s.bl);q['bl']=min(1,b);q['br']=min(1,max([b]+[1.1*pulse(t,x,y,.1) for x,y in h['wink']]));return q
    def render(s,wk,t):
        c,h=s.c,s.h;P=s.P.astype(np.float32);ring=max([pulse(t,a,b,.08) for a,b in h.get('phone',[])]+[0])*(1 if (t%1.0)<.62 else .25)
        if s.n=='night' and ring>0:
            k=W/941;m=np.zeros((H,W),np.float32);j=2.5*np.sin(t*70) if ring>.9 else 0
            cv2.fillPoly(m,[(np.float32([(-4,1203),(112,1207),(48,1271),(-4,1271)])*k+[j,0]).astype(np.int32)],1.);m=cv2.GaussianBlur(m,(0,0),1.5)[...,None];P=P*(1-m*ring)+np.float32([255,190,120])*m*ring
            gl=cv2.GaussianBlur(m[...,0],(0,0),70)[...,None];P=P+gl*ring*np.float32([330,190,80])
        if s.n=='snow':
            L=np.zeros((H,W),np.float32)
            for x,y,v,r,ph in s.fl:
                yy=330+(y-330+v*t)%690;xx=x+14*np.sin(t*1.3+ph)+t*10;cv2.circle(L,(int(xx*8),int(yy*8)),int(r*8),1.,-1,cv2.LINE_AA,3)
            L=cv2.GaussianBlur(L,(0,0),1.1)*s.door;P=P+(255-P)*(L*.8)[...,None]
        x,y=s.path.pos(t);q=s.q(t);hp,sq=hopf(t,h['hops']);S=size(y);F=[s.path.at(i,t) for i in (0,1)]
        shv=max([pulse(t,a,b,.12) for a,b in h.get('shiver',[])]+[0])*7*np.sin(t*75)
        walking=min(1.,sum(abs(f[2]) for f in F)+.0);d=F[0][2]-F[1][2]   # which foot is up
        feet=[((fx-x)/S,(fy-y)/S-34*l-hp,(-9 if i==0 else 9)*l) for i,(fx,fy,l) in enumerate(F)]
        bx=13*d+shv;by=-9*(1-max(F[0][2],F[1][2]))*walking+7*max(F[0][2],F[1][2])*.6-hp*1.0;br=4.2*d
        q['hr']+=-3.2*d;q['al']=-7*np.sin(t*2.7)-10*d-.10*hp;q['ar']=7*np.sin(t*2.7+.8)-10*d+.10*hp;q['sh']+=9*d;q['ln']+=3*d
        L=wk.frame(q,bx,by+2.5*np.sin(t*2.4),br,sq,feet);A=np.float32([[S,0,x-405*S-190*S],[0,S,y-1118*S-150*S]])
        im=cv2.warpAffine(L,A,(W,H),flags=cv2.INTER_AREA if S<.6 else cv2.INTER_LINEAR);a=im[...,3].astype(np.float32)/255;C=im[...,:3].astype(np.float32)
        # match the light
        col=C/np.maximum(a,.02)[...,None];self=np.maximum(np.clip((col[...,0]-col[...,2]-70)/60,0,1),np.clip((col.min(-1)-200)/25,0,1))[...,None]*(np.arange(H)[:,None,None]<y-880*S)   # glowing tips keep their light
        g=np.float32(c['gain']);lit=(np.clip(col,0,255)/255)**c['con']*255*g;sy=np.clip((np.arange(H)-(y-700*S))/(700*S),0,1)[:,None,None];lit*=1-.22*sy
        for (dx,dy),rc,st in c['rim']:
            sh=cv2.warpAffine(a,np.float32([[1,0,-dx*S*.8],[0,1,-dy*S*.8]]),(W,H));e=cv2.GaussianBlur(np.clip(a-sh,0,1),(0,0),1.5*S+.5)*st;e=np.clip(e,0,1)[...,None];lit=255-(255-lit)*(1-e*np.float32(rc)/255)
        if ring>0:
            sh=cv2.GaussianBlur(cv2.warpAffine(a,np.float32([[1,0,14],[0,1,0]]),(W,H)),(0,0),5);e=np.clip(a-sh,0,1)[...,None]*ring*np.clip(1-(x-300)/420,.15,1);lit=255-(255-lit)*(1-e*np.float32([255,190,110])/255*.8)
        wr=cv2.GaussianBlur(1-a,(0,0),7)[...,None]*c['wrap']*1.6;lit=lit*(1-wr)+s.amb*wr;lit=np.clip(lit,0,255)*(1-self)+col*self
        # bench: soft reflection, then shadows
        fl=cv2.flip(im,0);yb=y;Mx=np.float32([[1,0,0],[0,.55,yb-.55*(H-1-yb)+2]]);rf=cv2.warpAffine(fl,Mx,(W,H)).astype(np.float32);rf=cv2.GaussianBlur(rf,(0,0),sigmaX=5,sigmaY=22);ra=rf[...,3:]/255*c['ref']*np.clip((np.arange(H)-EDGE)/8,0,1)[:,None,None]*np.clip(1-(np.arange(H)-yb)/(430*S),0,1)[:,None,None]
        P=P*(1-ra)+rf[...,:3]*g*c['ref']*(ra/np.maximum(rf[...,3:]/255*c['ref'],1e-3))
        sdw=np.zeros((H,W),np.float32);ox,st=c['sh']
        for i,(fx,fy,l) in enumerate(F):
            cx=fx+((275 if i==0 else 565)-405)*S;cy=fy-(10 if i==0 else 2)*S;up=l*34+hp;k=max(.18,1-up/150)
            z=np.zeros((H,W),np.float32);cv2.ellipse(z,(int(cx+ox*.3),int(cy)),(int(98*S),int(15*S)),0,0,360,1.,-1,cv2.LINE_AA);sdw=np.maximum(sdw,cv2.GaussianBlur(z,(0,0),4+up*.16)*k*1.15)
            z[:]=0;cv2.ellipse(z,(int(cx+ox*2.2*S),int(cy+4)),(int(135*S),int(30*S)),0,0,360,1.,-1);sdw=np.maximum(sdw,cv2.GaussianBlur(z,(0,0),20)*k*.75)
        z=np.zeros((H,W),np.float32);cv2.ellipse(z,(int(x+20*S+ox*5*S),int(y-8*S)),(int(280*S),int(46*S)),0,0,360,1.,-1);sdw=np.maximum(sdw,cv2.GaussianBlur(z,(0,0),34)*.55*max(.4,1-hp/260))
        sdw=np.clip(sdw,0,1)*np.clip((np.arange(H)-EDGE)/10,0,1)[:,None]*st;P*=(1-sdw)[...,None]
        o=P*(1-a[...,None])+lit*a[...,None]
        # slow handheld push-in and matching grain
        z=1.03+.035*t/s.D;cx,cy=540+3*np.sin(t*.9),1180+3*np.sin(t*1.3+1);o=cv2.warpAffine(np.clip(o,0,255),np.float32([[z,0,540-cx*z],[0,z,1180-cy*z]]),(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
        o+=np.random.default_rng(int(t*30)).normal(0,1.6,(H,W,1));return np.clip(o,0,255).astype(np.uint8)
if __name__=='__main__':
    wk=Walker();n=sys.argv[1];s=Shop(n)
    if len(sys.argv)>2:
        ims=[s.render(wk,float(t)) for t in sys.argv[2:]];cv2.imwrite(f'walk/{n}_big.jpg',ims[-1],[1,92]);cv2.imwrite(f'walk/{n}.jpg',np.hstack([cv2.resize(i,None,fx=.4,fy=.4,interpolation=cv2.INTER_AREA) for i in ims]),[1,88]);sys.exit()
    f=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r','30','-i','-','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p',f'walk/{n}.mp4'],stdin=subprocess.PIPE)
    for i in range(round(s.D*30)):f.stdin.write(s.render(wk,i/30).tobytes())
    f.stdin.close();f.wait();print(n,'done',[round(x,2) for x in s.path.lands()])
