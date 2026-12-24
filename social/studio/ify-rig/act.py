"""episode -> Ify animation frames"""
import sys,json,os,numpy as np,cv2,random
import rig as R
from rig import pulse,blinkv,spring,keyed,Felt
n=sys.argv[1];stills=[float(x) for x in sys.argv[2:]]
m=json.load(open(f'{n}/ep.json'));D=m['D'];L=m['lines']
R.ENV=np.load(f'{n}/env.npy');R.WD=np.load(f'{n}/wide.npy');R.LO=np.load(f'{n}/lo.npy');R.LW=np.load(f'{n}/lw.npy');R.TK=np.convolve((R.ENV>.12).astype(float),np.ones(9)/9,'same');R.SL=np.convolve(R.ENV,np.hanning(9)/np.hanning(9).sum(),'same')
rnd=random.Random(n)
# pose: yaw,pitch,roll,scale,lean,arm,fore,brow
P=dict(look=[(24,-16,5,1.0,8,-54,0,-6),(2,-1,-5,1.03,-6,-26,12,-5),(9,1,6,1.04,8,-8,-10,-9)],
 think=[(25,-18,7,1.0,8,-46,8,-8),(-9,-3,-6,1.02,-7,-16,-12,-9),(5,2,6,1.05,8,4,-8,-5)],
 excite=[(1,-9,4,1.075,6,18,0,-13),(-8,0,-7,1.03,-9,6,-8,-8),(8,-3,7,1.06,9,16,-6,-10)],
 proud=[(0,-7,-5,1.06,-6,14,-8,-10),(10,1,7,1.03,8,-22,14,-5),(-4,2,8,1.05,6,2,-12,-7)],
 oops=[(-8,-8,-7,1.05,-9,14,-6,-14),(8,4,7,1.02,8,-30,16,-12),(-3,3,-8,1.05,-6,-6,-10,-10)],
 lean=[(-6,2,-6,1.03,-8,-28,10,-3),(4,-2,6,1.09,10,10,-14,-9),(0,3,9,1.08,8,16,-8,-6)],
 shrug=[(-7,3,8,1.02,8,-10,18,-10),(7,-2,-8,1.04,-9,8,-6,-12),(1,1,7,1.07,8,14,-10,-8)],
 hi=[(-3,-3,-6,1.03,-8,10,0,-9),(5,2,7,1.05,8,-24,14,-5),(-6,0,-5,1.04,-6,2,-10,-8)],
 ask=[(5,-2,-6,1.03,-8,-14,12,-7),(-7,-4,6,1.06,8,8,-10,-10),(1,-1,8,1.09,9,16,-6,-8)],
 wait=[(12,6,-6,1.0,-8,-40,0,2),(-14,-6,6,1.02,8,-20,10,-6),(8,4,9,1.03,8,-34,0,0)],
 sleepy=[(3,10,10,1.0,8,-50,0,3),(6,13,13,.99,10,-54,0,5),(-3,-4,-7,1.05,-8,16,0,-10)])
P['open']=P['look'];K=[(0,)+P['look'][0]];wv=[];wink=[];bl=[];sp=[];hop=[];nap=[]
for i,l in enumerate(L):
    p=P[l['pose'] or 'look'];d=l['b']-l['a'];q=[(l['a']-.12,)+p[0],(l['a']+d*.42,)+p[1],(l['a']+d*.76,)+p[2]]
    if d<1.7:q=[q[0],(l['a']+d*.55,)+p[2]]
    if l['shot']=='p' and i and L[i-1]['shot']!='p': q=[(l['s'],)+P['look'][0]]+[(max(x[0],l['s']+.3),)+x[1:] for x in q]
    # look back up at the panel while waiting
    if l['e']-l['b']>.45 and l['shot']=='p': q.append((l['b']+.12,24,-16,5,1.0,8,-52,0,-7))
    K+=q;sp+=[x[0] for x in q];bl+=[x[0]+.02 for x in q if rnd.random()<.75]
    if l['pose'] in('hi','ask','excite'):wv.append((l['a']+(0 if l['pose']!='ask' else d*.7),l['a']+min(d,1.0) if l['pose']!='ask' else l['e']))
    if l['pose'] in('ask','proud'):wink.append((l['b']-.15,l['b']+.4))
    if l['pose']=='excite':hop.append(l['a'])
    if l['pose']=='sleepy':nap.append((l['a']+d*.35,l['a']+d*.62))
e=m['end'];K+=[(e-.02,-6,-2,-6,1.0,-10,10,0,-7),(e+.4,5,5,8,1.03,8,14,0,-5),(e+1.5,0,-2,-4,1.0,-4,10,0,-6)];K.sort(key=lambda x:x[0]);wv.append((e+.1,D));wink.append((e+1.6,e+2.25))
t=0
while t<D: t+=rnd.uniform(1.9,3.4);bl.append(t)
sp+=[e];bl=[b for b in bl if not any(w0-.35<b<w1+.1 for w0,w1 in wink)]
def q_(t):
    q=keyed(t,K,('yw','pt','hr','hs','ln','sh','fo','bw'));side=float(np.clip((q['yw']-13)/9,0,1))
    q['hx']=3*np.sin(t*1.7);q['yw']+=2.5*np.sin(t*2.1);q['ln']+=2.5*np.sin(t*1.6);q['cam']=1-side;q['px']=8*side*(1+.25*np.sin(t*7));q['py']=-9*side
    k=R.speech(t,q,.85);w=max(pulse(t,a,b,.14) for a,b in wv);q['fo']+=w*18*np.sin(t*14.5);q['sh']+=k*7*np.sin(t*6.1)*(1-w)+w*6
    z=max([pulse(t,a,b,.12) for a,b in nap]+[0]);b=max(blinkv(t,bl),z);q['bl']=min(1,b);q['br']=min(1,max([b]+[1.1*pulse(t,x,y,.1) for x,y in wink]))
    gr=max([.75*pulse(t,l['b']+.03,l['b']+.42,.10) for l in L if l['pose'] in('excite','proud','ask')]+[.8*pulse(t,m['talkend'][1]+.05,D+1,.16)]);q['lo']=max(q['lo'],gr)
    s=float(sum(spring(t,x) for x in sp));s=float(np.clip(s,-1.2,1.2));q['al']=-7*np.sin(t*2.7)-11*s;q['ar']=7*np.sin(t*2.7+.8)+11*s;return q
os.makedirs(f'{n}/cu',exist_ok=True);os.makedirs(f'{n}/fe',exist_ok=True);cu=Felt(-120,-90,1040,1240,1.32);fe=Felt()
def shot(t):
    for l in L:
        if l['s']<=t<l['e']:return l['shot']
    return 'end'
for i in ([round(x*30) for x in stills] or range(int(round(D*30)))):
    t=i/30;S={shot(t),shot(t-.07),shot(t+.07),shot(t-.35) if shot(t)=='end' else shot(t)};q=q_(t)
    if S&{'cu','hook','open'}: cv2.imwrite(f'{n}/cu/{i}.png',cu.frame(q),[cv2.IMWRITE_PNG_COMPRESSION,1])
    if S&{'p','end'}: cv2.imwrite(f'{n}/fe/{i}.png',fe.frame(q),[cv2.IMWRITE_PNG_COMPRESSION,1])
json.dump(dict(hop=hop),open(f'{n}/act.json','w'))
