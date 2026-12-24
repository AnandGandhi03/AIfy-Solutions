import cv2, numpy as np, sys, os
from lips import Mouth
LO=np.zeros(9);LW=np.ones(9)
FPS=30
sm=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
def rot(px,py,cx,cy,deg):
    a=np.deg2rad(deg);c,s=np.cos(a),np.sin(a);dx,dy=px-cx,py-cy
    return cx+c*dx+s*dy, cy-s*dx+c*dy          # inverse rotation: +deg turns clockwise on screen
def spring(t,t0,f=3.2,d=3.0): return np.where(t>t0,np.sin((t-t0)*2*np.pi*f)*np.exp(-(t-t0)*d),0.)
def pulse(t,a,b,f=.18): return float(sm((t-a)/f)*sm((b-t)/f))
def blinkv(t,times,w=.2):
    return max([float(np.sin(np.pi*np.clip((t-k)/w,0,1))**.7) for k in times]+[0.])
class Eye:
    def __init__(s,img,cx,cy,rx,ry,patch,line):
        s.cx,s.cy,s.rx,s.ry,s.line=cx,cy,rx,ry,line
        m=18;s.x0,s.y0=int(cx-rx-m),int(cy-ry-m);s.w,s.h=int(2*(rx+m)),int(2*(ry+m))
        X,Y=np.meshgrid(np.arange(s.w)+s.x0,np.arange(s.h)+s.y0);s.X,s.Y=X.astype(np.float32),Y.astype(np.float32)
        px,py=patch;p=img[py:py+s.h,px:px+s.w,:3].astype(np.float32)
        r=np.hypot((X-cx)/(rx+4),(Y-cy)/(ry+4));ring=(r>1.10)&(r<1.2);roi=img[s.y0:s.y0+s.h,s.x0:s.x0+s.w,:3].astype(np.float32)
        lo=cv2.GaussianBlur(p,(0,0),18);p=p-lo+np.median(roi[ring],axis=0)
        s.p=p*(.96-.07*((Y-cy)/ry)[...,None]);s.el=sm((1.17-r)/.13)
    def draw(s,img,b):
        if b<=.02:return
        u=np.clip((s.X-s.cx)/(s.rx+4),-1,1);c=np.sqrt(1-u*u);meet=s.cy+.10*s.ry+.36*s.ry*c
        yu=(s.cy-c*(s.ry+8))*(1-b)+meet*b;k=np.clip((b-.35)/.65,0,1);yd=(s.cy+c*(s.ry+8))*(1-k)+meet*k
        a=np.maximum(np.clip((yu-s.Y)/2+.5,0,1),np.clip((s.Y-yd)/2+.5,0,1))*s.el
        roi=img[s.y0:s.y0+s.h,s.x0:s.x0+s.w];o=roi[...,:3].astype(np.float32);o+=(s.p-o)*a[...,None]
        th=s.line*(.45+.55*c)*(.6+.4*b);l=np.clip(th/2+.7-np.abs(s.Y-yu),0,1)*np.clip((.93-np.abs(u))*14,0,1)*min(1,b*2.5);o+=(np.array([16,14,16],np.float32)-o)*(l*.95)[...,None]
        roi[...,:3]=np.clip(o,0,255).astype(np.uint8)
class Rig:
    """local fields in source space, evaluated on a coarse grid then upsampled"""
    def __init__(s,c):s.c=c
    def field(s,X,Y,q):
        c=s.c
        X=X-q['ln']*(c['gy']-Y)/c['gy'];hx,hy=c['neck'];w=sm((c['w0']-Y)/(c['w0']-c['w1']))
        rx,ry=rot(X,Y-q['hy'],hx,hy,q['hr']);rx=hx+(rx-hx)/q['hs'];ry=hy+(ry-hy)/q['hs'];X1=X+(rx-X)*w-q['hx']*w;Y1=Y+(ry-Y)*w
        fx,fy,fr,fq=c['face'];d=np.hypot((X1-fx)/fr,(Y1-fy)/fq);fb=np.clip(1-d*d,0,1)
        X1=X1-q['yw']*(fb*c['ps']+.25*w*c['ps']);Y1=Y1-q['pt']*(fb*c['ps']+.2*w*c['ps'])
        for (bx,by,ya,yb,side),ang in zip(c['ant'],(q['al'],q['ar'])):
            wa=sm((ya-Y1)/(ya-yb))*((X1<c['mid']) if side<0 else (X1>=c['mid']))
            ax,ay=rot(X1,Y1,bx,by,ang);X1,Y1=X1+(ax-X1)*wa,Y1+(ay-Y1)*wa
        for (ex,ey,erx,ery),ox in zip(c['eyes'],c['gz']):
            r=np.hypot((X1-ex)/erx,(Y1-ey)/ery);we=sm((1.0-r)/.45);X1=X1-(q['px']+ox*q['cam'])*we;Y1=Y1-q['py']*we
        for (bx,by) in c['brow']:
            r=np.hypot((X1-bx)/c['br'],(Y1-by)/(c['br']*.62));Y1=Y1-q['bw']*sm((1-r)/.7)
        mx,mt,mw,mh=c['mouth'];v=(Y1-mt)/mh;f=sm(v/1.0)*sm((1.78-v)/.8);wx=sm((1.35-np.abs(X1-mx)/mw)/.8)
        X1=X1+(X1-mx)*(1/q['mw']-1)*np.clip(1-((X1-mx)/(mw*1.7))**2,0,1)**2*np.clip(1-((v-.4)/1.4)**2,0,1)
        Y1=Y1+(1-q['mo'])*mh*.85*f*wx
        return X1,Y1
# ---------- scene ----------
S=cv2.imread('scene.jpg');SH,SW=S.shape[:2]
SC=dict(gy=1700,face=(655,1130,400,300),ps=1.45,gz=(0,17),neck=(720,1400),w0=1500,w1=1370,mid=740,ant=[(626,845,800,640,-1),(858,890,832,690,1)],eyes=[(474,1100,66,80),(798,1160,80,80)],brow=[(512,940),(840,1005)],br=70,mouth=(610,1232,82,88))
def scene_layers():
    if os.path.exists('smask.png'): m=cv2.imread('smask.png',0)
    else:
        k=.5;s=cv2.resize(S,None,fx=k,fy=k,interpolation=cv2.INTER_AREA);g=np.full(s.shape[:2],cv2.GC_BGD,np.uint8);d=lambda *a:tuple(int(v*k) for v in a)
        cv2.ellipse(g,d(690,1090),d(425,330),8,0,360,cv2.GC_PR_FGD,-1)
        for p in ([(626,850),(610,760),(560,680),(510,640),(465,655)],[(850,890),(880,800),(930,730),(1000,705),(1045,718)]):
            cv2.polylines(g,[np.int32([[x*k,y*k] for x,y in p])],False,cv2.GC_PR_FGD,48)
        cv2.circle(g,d(475,655),42,cv2.GC_PR_FGD,-1);cv2.circle(g,d(1035,712),42,cv2.GC_PR_FGD,-1)
        for p in ([(626,850),(612,765),(565,690),(520,645),(470,655)],[(850,890),(878,810),(925,740),(990,700),(1040,718)]):
            cv2.polylines(g,[np.int32([[x*k,y*k] for x,y in p])],False,cv2.GC_FGD,12)
        cv2.circle(g,d(475,650),22,cv2.GC_FGD,-1);cv2.circle(g,d(1040,718),22,cv2.GC_FGD,-1)
        cv2.ellipse(g,d(690,1110),d(330,265),8,0,360,cv2.GC_FGD,-1);cv2.ellipse(g,d(335,1060),d(25,90),10,0,360,cv2.GC_FGD,-1);cv2.ellipse(g,d(1040,1180),d(35,100),8,0,360,cv2.GC_FGD,-1)
        g[int(1395*k):]=np.where(g[int(1395*k):]==0,0,0)
        cv2.grabCut(s,g,None,np.zeros((1,65)),np.zeros((1,65)),6,cv2.GC_INIT_WITH_MASK)
        m=np.where((g==1)|(g==3),255,0).astype(np.uint8);n,l,st,_=cv2.connectedComponentsWithStats(m);m=np.where(l==1+st[1:,4].argmax(),255,0).astype(np.uint8)
        m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8));m=cv2.GaussianBlur(cv2.resize(m,(SW,SH),interpolation=cv2.INTER_CUBIC),(0,0),4)
        m=np.clip((m.astype(np.float32)-105)*255/60,0,255).astype(np.uint8);cv2.imwrite('smask.png',m)
    # body below the chin belongs to the character layer too (it does not move there, so reuse the photo)
    big=cv2.dilate(m,np.ones((45,45),np.uint8));cv2.circle(big,(458,652),140,255,-1);cv2.circle(big,(1050,718),140,255,-1);k=8;sm_=cv2.resize(S,(SW//k,SH//k),interpolation=cv2.INTER_AREA);bm=(cv2.resize(big,(SW//k,SH//k))>20).astype(np.uint8)*255
    ip=cv2.GaussianBlur(cv2.resize(cv2.inpaint(sm_,bm,6,cv2.INPAINT_TELEA),(SW,SH),interpolation=cv2.INTER_CUBIC),(0,0),9)
    rng=np.random.default_rng(0);ip=np.clip(ip+rng.normal(0,2.2,ip.shape),0,255).astype(np.uint8)
    a=cv2.GaussianBlur(big,(0,0),7).astype(np.float32)/255;Y=np.arange(SH)[:,None];a=a*np.clip((1405-Y)/20,0,1);plate=(ip*a[...,None]+S*(1-a[...,None])).astype(np.uint8)
    return plate,m
class Scene:
    def __init__(s):
        s.plate,m=scene_layers();Y=np.arange(SH)[:,None];s.m=m
        s.rig=Rig(SC);s.mouth=Mouth(S,'scene');s.eyes=[Eye(S,474,1100,63,78,(570,970),13),Eye(S,798,1160,77,78,(570,970),13)]
        s.X,s.Y=np.meshgrid(np.arange(0,SW+4,4,dtype=np.float32),np.arange(0,SH+4,4,dtype=np.float32))
        yy,xx=np.mgrid[0:220,0:220].astype(np.float32);s.gl=np.clip(1-np.hypot(xx-110,yy-110)/110,0,1)**2.2
    def frame(s,t,q):
        img=S.copy()
        for (x,y) in ((458,652),(1050,718)):
            r=img[y-110:y+110,x-110:x+110].astype(np.float32);g=s.gl[:r.shape[0],:r.shape[1],None]*q['gl']*np.array([255,170,60],np.float32);img[y-110:y+110,x-110:x+110]=(255-(255-r)*(255-g)/255).astype(np.uint8)
        s.eyes[0].draw(img,q['bl']);s.eyes[1].draw(img,q['br']);s.mouth.draw(img,q['lo'],q['lw'])
        X1,Y1=s.rig.field(s.X,s.Y,q);up=lambda a:cv2.resize(a.astype(np.float32),(a.shape[1]*4,a.shape[0]*4),interpolation=cv2.INTER_LINEAR)
        M=np.float32([[4,0,1.5],[0,4,1.5]]);mx=cv2.warpAffine(X1.astype(np.float32),np.float32([[4,0,0],[0,4,0]]),(SW,SH),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE);my=cv2.warpAffine(Y1.astype(np.float32),np.float32([[4,0,0],[0,4,0]]),(SW,SH),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        c=cv2.remap(img,mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE);a=cv2.remap(s.m,mx,my,cv2.INTER_LINEAR);a=cv2.cvtColor(a,cv2.COLOR_GRAY2BGR)
        out=s.plate.copy();y1=1500;# alpha blend in uint8
        A=a.astype(np.uint16);out=((c.astype(np.uint16)*A+s.plate.astype(np.uint16)*(255-A)+127)//255).astype(np.uint8)
        # body and chin overlap: everything under the chin line follows the same field directly
        yb=np.arange(SH);w=np.clip((yb-1330)/50,0,1)[1330:1560,None,None]*np.clip((np.arange(SW)-470)/40,0,1)[None,:,None]*np.clip((880-np.arange(SW))/40,0,1)[None,:,None]
        out[1330:1560]=(c[1330:1560]*w+out[1330:1560]*(1-w)).astype(np.uint8)
        # typing hands
        x0,y0,x1,y1=300,1500,760,1760;X,Y=np.meshgrid(np.arange(x0,x1,dtype=np.float32),np.arange(y0,y1,dtype=np.float32));Yo=Y.copy()
        for cx,cy,rx,ry,k in ((500,1625,95,95,q['h1']),(600,1640,75,75,q['h2']),(395,1610,60,80,q['h3'])):
            Yo+=k*sm((1-np.hypot((X-cx)/rx,(Y-cy)/ry))/.7)
        out[y0:y1,x0:x1]=cv2.remap(out,X,Yo,cv2.INTER_LINEAR);return out
ENV=np.load('../voice/env.npy');TK=np.convolve((ENV>.12).astype(float),np.ones(9)/9,'same')
def ev(a,t): return float(a[min(len(a)-1,max(0,round(t*FPS)))])
def mouth(t):
    k=min(1,ev(TK,t)*1.6);return k,1+k*(-.36+.62*ev(ENV,t))
WD=np.load('../voice/wide.npy');SL=np.convolve(ENV,np.hanning(9)/np.hanning(9).sum(),'same')
def keyed(tt,K,names,d=.26):
    """hold poses, move between them quickly with a little overshoot"""
    v=dict(zip(names,K[0][1:]))
    for a,b in zip(K,K[1:]):
        u=(tt-b[0])/d
        if u<=0:break
        u=min(u,1.6);e=1-np.exp(-5.2*u)*np.cos(4.6*u) if u<1.6 else 1.
        if u<.12:e*=u/.12
        for n,x0,x1 in zip(names,a[1:],b[1:]): v[n]=x0+(x1-x0)*e
    return v
def speech(tt,q,amp):
    k,_=mouth(tt);q['lo']=ev(LO,tt);q['lw']=ev(LW,tt);q['mw']=1+.35*(min(1,q['lw'])-1);q['mo']=1+.10*(q['lo']-.35)*k;e=ev(SL,tt)*k;q['pt']+=amp*9*e;q['hy']=amp*(9*e-3*k);q['ln']+=amp*4*np.sin(tt*5.1)*k;q['bw']-=9*max(0,ev(SL,tt+.05)-.45)*k*amp;return k
SK=[(0,8,-4,-3,1.03,1,0),(1.15,-9,3,6,1.03,1,0),(1.62,-10,-24,-5,1.01,0,-16),(2.42,9,-2,7,1.085,1,-10),(3.35,-20,20,1,1.0,0,2),
    (19.4,-20,20,1,1.0,0,2),(19.95,8,-3,-5,1.03,1,-4),(21.2,-4,-7,8,1.115,1,-15),(21.85,10,12,13,1.05,1,-3),(22.8,-9,-5,-6,1.07,1,-13),(24.05,9,-1,5,1.10,1,-6),(25.35,3,3,10,1.09,1,-12)]
def qscene(tt):
    q=keyed(tt,SK,('yw','pt','hr','hs','cam','bw'));late=tt>10;q['ln']=0
    q['hx']=5*np.sin(tt*1.7);q['yw']+=3*np.sin(tt*2.3);q['hr']+=1.2*np.sin(tt*1.9+1);c=np.clip(q['cam'],0,1)
    up=pulse(tt,1.6,2.45,.14);q['px']=-5*(1-c);q['py']=9*(1-c)*(1-up)-13*up
    k=speech(tt,q,1.15);nap=pulse(tt,22.0,22.72,.13);win=pulse(tt,25.4,26.05,.12)
    b=max(blinkv(tt,(1.1,2.4,3.4,19.95,21.15,24.0)),nap);q['bl']=min(1,b);q['br']=min(1,max(b,win*1.1))
    w=float(sum(spring(tt,z) for z in (1.62,2.42,19.95,21.2,22.8,25.35)));q['al']=-7*np.sin(tt*3)-13*w;q['ar']=7*np.sin(tt*3+.7)+13*w;q['gl']=.4+.35*k+.15*np.sin(tt*5)
    ty=(1-c)+.18;q['h1']=12*ty*max(0,np.sin(tt*21));q['h2']=12*ty*max(0,np.sin(tt*21+2.6));q['h3']=10*ty*max(0,np.sin(tt*17+1));return q
# ---------- felt toy ----------
F=cv2.imread('ify-felt.png',cv2.IMREAD_UNCHANGED);FH,FW=F.shape[:2]
FC=dict(gy=1120,face=(430,430,235,190),ps=.92,gz=(-3,6),neck=(420,622),w0=668,w1=575,mid=500,ant=[(410,225,200,100,-1),(588,262,222,130,1)],eyes=[(322,393,53,55),(558,444,54,57)],brow=[(348,283),(587,340)],br=46,mouth=(422,487,62,58))
OX,OY,OW,OH=-110,-70,1000,1230;K=.7
class Felt:
    def __init__(s,OX=OX,OY=OY,OW=OW,OH=OH,K=K):
        f=F.copy();a=f[...,3].astype(np.float32);b=cv2.GaussianBlur(a,(0,0),5);y=np.arange(FH)[:,None];a2=np.clip((b-105)*255/60,0,255);w=np.clip((y-985)/20,0,1);f[...,3]=(a*(1-w)+np.minimum(a2,255)*w).astype(np.uint8)
        # solid colour under transparent pixels so edges never go white
        op=(f[...,3]>250).astype(np.uint8);n=cv2.inpaint(cv2.resize(f[...,:3],None,fx=.25,fy=.25,interpolation=cv2.INTER_NEAREST),(1-cv2.erode(cv2.resize(op,None,fx=.25,fy=.25,interpolation=cv2.INTER_NEAREST),np.ones((3,3),np.uint8)))*255,3,cv2.INPAINT_NS)
        n=cv2.resize(n,(FW,FH));k=(f[...,3]<215);k&=~((np.arange(FH)[:,None]<190));f[...,:3][k]=n[k]
        yy,xx=np.mgrid[0:FH,0:FW]
        for tx,ty,sd in ((317,68,1),(738,122,-1)):
            d=np.hypot(xx-tx,yy-ty);mn=F[...,:3].min(2).astype(np.float32);h=(d<80)&(d>33)&((xx-tx)*sd<24)&(mn>60)&((F[...,0].astype(int)-F[...,2]>14)|(mn>205));al=np.clip((255-mn)/195,0,1)*np.clip((62-d)/22,0,1);f[...,3]=np.where(h,np.minimum(f[...,3],al*255),f[...,3]).astype(np.uint8);f[...,:3][h]=(255,190,60)
        arm=np.zeros((FH,FW),np.uint8);cv2.fillPoly(arm,[np.int32([(0,420),(168,430),(178,468),(211,472),(212,560),(228,590),(262,601),(345,603),(322,625),(302,654),(287,684),(274,716),(0,716)])],255);arm=cv2.GaussianBlur(arm,(0,0),2)
        aw=np.zeros((FH,FW),np.uint8);cv2.fillPoly(aw,[np.int32([(0,420),(168,430),(178,468),(211,472),(212,560),(228,590),(262,601),(318,603),(318,640),(288,681),(262,692),(0,700)])],255);cv2.circle(aw,(318,644),40,255,-1)
        s.arm=f.copy();s.arm[...,3]=cv2.bitwise_and(f[...,3],aw);s.body=f;s.body[...,3]=cv2.bitwise_and(f[...,3],255-arm)
        cap=np.zeros((FH,FW),np.uint8);cv2.circle(cap,(318,644),39,255,-1,cv2.LINE_AA)
        q=s.arm[590:700,270:362];src=F[612:612+68,232:232+46,:3];tile=np.tile(np.vstack([src,src[::-1]]),(1,2,1))[:110,:92];g=cv2.GaussianBlur(((q[...,:3].min(2)>95)).astype(np.float32),(0,0),2.2);g=np.clip(g*3,0,1)[...,None];q[...,:3]=(q[...,:3]*(1-g)+tile*g).astype(np.uint8);q[...,3]=np.maximum(q[...,3],cap[590:700,270:362])
        s.rig=Rig(FC);s.mouth=Mouth(F,'felt');s.eyes=[Eye(F,322,393,50,54,(388,285),9),Eye(F,558,444,51,56,(388,285),9)]
        g=np.arange(0,OW*K+4,4)/K+OX;h=np.arange(0,OH*K+4,4)/K+OY;s.X,s.Y=np.meshgrid(g.astype(np.float32),h.astype(np.float32));s.w,s.h=round(OW*K),round(OH*K)
        s.pm=lambda i:cv2.merge([cv2.multiply(c,i[...,3],scale=1/255) for c in cv2.split(i)[:3]]+[i[...,3]])
        s.armp=s.pm(s.arm)
    def up(s,a):return cv2.warpAffine(a.astype(np.float32),np.float32([[4,0,0],[0,4,0]]),(s.w,s.h),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    def frame(s,q):
        b=s.body.copy();s.eyes[0].draw(b,q['bl']);s.eyes[1].draw(b,q['br']);s.mouth.draw(b,q['lo'],q['lw']);bp=s.pm(b)
        X1,Y1=s.rig.field(s.X,s.Y,q);bo=cv2.remap(bp,s.up(X1),s.up(Y1),cv2.INTER_AREA if 0 else cv2.INTER_LINEAR,borderValue=(0,0,0,0))
        Xs=s.X-q['ln']*(1120-s.Y)/1120;ax,ay=rot(Xs,s.Y,318,644,q['sh']);w=sm((655-ay)/85)*sm((262-ax)/50);fx,fy=rot(ax,ay,178,640,q['fo']);ax,ay=ax+(fx-ax)*w,ay+(fy-ay)*w
        ao=cv2.remap(s.armp,s.up(ax),s.up(ay),cv2.INTER_LINEAR,borderValue=(0,0,0,0))
        ia=255-bo[...,3];o=cv2.add(bo,cv2.merge([cv2.multiply(c,ia,scale=1/255) for c in cv2.split(ao)]))
        a=o[...,3].astype(np.float32);o[...,:3]=np.clip(o[...,:3]*(255/np.maximum(a,1))[...,None],0,255).astype(np.uint8);return o
#    t,  yaw,pitch,roll,scale,lean,arm,fore,brow
FK=[(3.9,-10,0,-5,1.0,-8,-20,0,-3),(4.7,8,-3,3,1.0,6,-34,14,-4),(5.2,2,-4,7,1.05,12,14,-12,-10),(6.15,24,-15,5,1.0,6,-55,0,-6),(6.4,3,0,7,1.03,8,-30,12,-5),(7.2,-8,-3,-4,1.03,-6,-18,-8,-9),
    (8.3,24,-17,6,1.0,8,-55,0,-7),(9.45,26,-18,3,1.0,10,-44,8,-3),(10.55,1,-3,-5,1.055,-4,6,-8,-10),(11.9,-14,0,-8,1.02,-12,-28,10,-4),(12.85,13,-2,8,1.04,12,2,-10,-9),(13.6,25,-16,5,1.0,8,-50,0,-6),
    (14.3,0,-8,3,1.075,6,16,0,-12),(15.0,-9,1,-6,1.02,-8,-30,14,-4),(15.75,7,3,5,1.03,6,-8,-10,-6),(16.5,25,-17,6,1.0,8,-55,0,-8),(18.15,-4,-4,-6,1.03,-8,0,0,-8),(18.95,4,4,10,1.06,10,12,0,-5),
    (26.0,-6,-2,-6,1.0,-10,10,0,-7),(26.6,5,6,8,1.03,8,14,0,-4),(27.6,0,-2,-4,1.0,-4,10,0,-6)]
def qfelt(tt):
    q=keyed(tt,FK,('yw','pt','hr','hs','ln','sh','fo','bw'));side=float(np.clip((q['yw']-13)/9,0,1))
    q['hx']=3*np.sin(tt*1.7);q['yw']+=2.5*np.sin(tt*2.1);q['ln']+=2.5*np.sin(tt*1.6);q['cam']=1-side;q['px']=8*side+5*pulse(tt,9.6,10.5)*np.sin(tt*9);q['py']=-9*side
    k=speech(tt,q,.8);wv=max(pulse(tt,14.35,15.0,.12),pulse(tt,18.2,19.9,.15),pulse(tt,26.1,28.6,.15));q['fo']+=wv*18*np.sin(tt*14.5);q['sh']+=k*7*np.sin(tt*6.1)*(1-wv)
    joy=pulse(tt,18.75,19.55,.12);b=max(blinkv(tt,(4.65,6.2,8.35,10.55,12.8,14.25,15.7,17.3,26.6)),joy);q['bl']=min(1,b);q['br']=min(1,max(b,1.1*pulse(tt,5.65,6.12,.1),1.1*pulse(tt,27.7,28.35,.12)))
    w=float(sum(spring(tt,z) for z in (4.0,5.2,6.4,10.55,14.3,18.15,18.95,26.0)));q['al']=-7*np.sin(tt*2.7)-12*w;q['ar']=7*np.sin(tt*2.7+.8)+12*w;return q
if __name__=='__main__':
    D=29.5;N=round(D*FPS);sc=Scene();fe=Felt()
    if len(sys.argv)>1:
        a=[]
        for x in (0.7,1.4,2.0,2.8,20.6,21.5,22.4,23.6,25.6): a.append(cv2.resize(sc.frame(x,qscene(x))[430:1800],None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA))
        cv2.imwrite('ts.jpg',np.hstack(a));a=[]
        for x in (4.4,5.4,5.9,6.9,8.8,11.0,12.3,13.2,14.6,15.4,18.5,19.2):
            f=cv2.resize(fe.frame(qfelt(x)),None,fx=.55,fy=.55,interpolation=cv2.INTER_AREA).astype(np.float32);k=f[...,3:]/255;a.append((f[...,:3]*k+245*(1-k)).astype(np.uint8))
        cv2.imwrite('tf.jpg',np.vstack([np.hstack(a[:6]),np.hstack(a[6:])]));sys.exit()
    cu=Felt(-120,-90,1040,1240,1.32);os.makedirs('cu4',exist_ok=True)
    os.makedirs('sc4',exist_ok=True);os.makedirs('fe4',exist_ok=True)
    for i in range(N):
        t=i/FPS
        if 0: cv2.imwrite(f'sc4/{i}.jpg',sc.frame(t,qscene(t)),[cv2.IMWRITE_JPEG_QUALITY,95])
        if 3.85<t<6.35 or 18.1<t<20.05: cv2.imwrite(f'cu4/{i}.png',cu.frame(qfelt(t)),[cv2.IMWRITE_PNG_COMPRESSION,1])
        if 6.0<t<18.4 or t>26: cv2.imwrite(f'fe4/{i}.png',fe.frame(qfelt(t)),[cv2.IMWRITE_PNG_COMPRESSION,1])
