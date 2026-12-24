"""episode -> voice track, timing, mouth data"""
import sys,json,numpy as np,subprocess,soundfile as sf
sys.path.insert(0,'../voice')
from kokoro_onnx import Kokoro
from eps import E
from lips import align,track
k=Kokoro('../voice/kokoro-v1.0.onnx','../voice/voices-v1.0.bin');SR=48000
def say(t,sp=1.06):
    p=k.tokenizer.phonemize(t.replace('IFY','eye-fee').replace('Ify','eye-fee'),'en-us').replace('ˈaɪfˈiː','ˈaɪfi')
    x,sr=k.create(p,voice='af_heart',speed=sp,lang='en-us',is_phonemes=True);i=np.where(np.abs(x)>.012)[0];x=x[max(0,i[0]-600):i[-1]+1800]
    r=2**(2/12);o=subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(sr),'-ac','1','-i','-','-af',f'asetrate={int(sr*r)},aresample={SR},atempo={1/r}','-f','f32le','-'],input=x.astype(np.float32).tobytes(),capture_output=True,check=True).stdout
    x=np.frombuffer(o,np.float32);x=x*.16/np.sqrt((x[np.abs(x)>.02]**2).mean());return x,p
def run(n):
    e=E[n];t=.2;lp=[];v=[];tl=[];prev=None;items=[]
    for i,(shot,pose,sp,tx,ui,hold) in enumerate(e['lines']):
        x,p=say(sp);d=len(x)/SR
        if shot=='p' and prev!='p': t+=.35
        early=max([-(u['o'] if isinstance(u,dict) else u[0]) for u in ui]+[0])
        if prev=='p' and shot=='p': t+=max(0,early-.1)
        a=t;tl.append(dict(shot=shot,pose=pose,text=tx,a=a,b=a+d));v.append((a,x));lp.append((a,)+align(x,SR,p))
        for u in ui:
            if isinstance(u,dict): items.append(dict(kind='card',t=round(a+u['o'],3),h=u['c'],line=i))
            else: items.append(dict(kind=u[1],t=round(a+u[0],3),h=u[2],line=i))
        t=a+d+.22+hold;prev=shot
    cuts=[]
    for i,l in enumerate(tl):
        l['s']=0 if i==0 else (l['a']-.12 if l['shot']!='p' or tl[i-1]['shot']!='p' else l['a']-.05)
        if l['shot']=='p' and i and tl[i-1]['shot']!='p': l['s']=l['a']-.5
        if i: tl[i-1]['e']=l['s']
    end=tl[-1]['b']+.55;tl[-1]['e']=end;gn,gp=say('Good night!' if e['theme']=='night' else 'See you soon!',.95);lp.append((end+.35,)+align(gn,SR,gp));v.append((end+.35,gn));D=round(end+3.3,1)
    V=np.zeros(int(D*SR),np.float32)
    for a,x in v: i=int(a*SR);V[i:i+len(x)]+=x[:len(V)-i]
    lo,lw=track(D,[(a,o,w) for a,o,w,_ in lp]);np.save(f'{n}/lo.npy',lo);np.save(f'{n}/lw.npy',lw);json.dump([[round(a+b/100,3),c] for a,_,_,sg in lp for c,b,_ in sg],open(f'{n}/ph.json','w'))
    V.tofile(f'{n}/voice.f32');en=[];w=[]
    for q in range(int(round(D*30))+2):
        s=V[max(0,int((q/30-.03)*SR)):int((q/30+.04)*SR)]
        if len(s)<64: s=np.zeros(3000)
        en.append(np.sqrt((s**2).mean()));F=np.abs(np.fft.rfft(s*np.hanning(len(s))))**2;f=np.fft.rfftfreq(len(s),1/SR);lo=F[(f>200)&(f<1000)].sum()+1e-6;hi=F[(f>1500)&(f<5000)].sum();w.append(np.log10(hi/lo+1e-3) if en[-1]>.01 else -1.2)
    en=np.array(en);np.save(f'{n}/env.npy',np.clip(en/np.percentile(en[en>.01],88),0,1.1));np.save(f'{n}/wide.npy',np.convolve(np.clip((np.array(w)+2.2)/2.2,0,1),[.25,.5,.25],'same'))
    m=dict(name=n,D=D,end=end,lines=tl,items=items,**{q:e.get(q) for q in('series','tag','theme','clock','panel','notif','hook2','open')},endt=e['end'],key=e['key'],bpm=e['bpm'],talkend=[end+.35,end+.35+len(gn)/SR])
    json.dump(m,open(f'{n}/ep.json','w'),ensure_ascii=False,indent=1);sf.write(f'{n}/v16.wav',V[::3],16000)
    print(n,'D',D,'|',' '.join(f"{l['shot']}:{l['a']:.1f}-{l['b']:.1f}" for l in tl))
import os
for n in (sys.argv[1:] or E): os.makedirs(n,exist_ok=True);run(n)
