import numpy as np, soundfile as sf, subprocess, json, sys
from kokoro_onnx import Kokoro
k=Kokoro('kokoro-v1.0.onnx','voices-v1.0.bin')
L=[("a","It's eleven oh four. Salon's closed. Ooh... a message!",1.12),
("b","Maya wants Saturday. I've got this!",1.1),
("c","Quick question. How long is your hair?",1.1),
("d","Let me check the calendar. Two spots left!",1.1),
("e","Eleven thirty, or two fifteen?",1.05),
("f","Booked! And I'll remind her on Friday.",1.08),
("g","Aww! You're welcome, Maya.",1.0),
("h","One more chair filled. And you? Fast asleep.",1.02),
("i","Want me in your inbox? Comment, eye-fye.",1.0),
("j","Good night!",.95)]
def shift(x,sr,st):
    if not st: return x
    r=2**(st/12);p=subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(sr),'-ac','1','-i','-','-af',f'asetrate={int(sr*r)},aresample={sr},atempo={1/r}','-f','f32le','-'],input=x.astype(np.float32).tobytes(),capture_output=True,check=True).stdout
    return np.frombuffer(p,np.float32)
def line(t,v,sp,st):
    x,sr=k.create(t,voice=v,speed=sp,lang='en-us');i=np.where(np.abs(x)>.012)[0];x=x[max(0,i[0]-600):i[-1]+1800]
    return shift(x,sr,st),sr
if __name__=='__main__':
    out={}
    for n,t,sp in L:
        x,sr=line(t,'af_heart',sp,2);sf.write(f'{n}.wav',x,sr);out[n]=round(len(x)/sr,2)
    print(out,sr);print(k.tokenizer.phonemize(L[8][1],'en-us'),'|',k.tokenizer.phonemize(L[0][1],'en-us'))
