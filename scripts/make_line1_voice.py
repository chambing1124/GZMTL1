"""Regenerate six-stop trilingual announcements from the repository root.
Requires espeakng-loader==0.2.4 at build time only. The game serves local PCM.
"""
import wave
from pathlib import Path

import espeakng_loader as e
from ctypes import CFUNCTYPE, c_int, POINTER, c_short, c_void_p, string_at
lib=e.load_library()
sr=lib.espeak_Initialize(2,0,str(Path(e.get_data_path()).parent).encode(),0)
if sr < 1: raise RuntimeError("eSpeak initialization failed")
audio=[]
@CFUNCTYPE(c_int,POINTER(c_short),c_int,c_void_p)
def append(p,n,_):
 if p and n: audio.append(string_at(p,n*2))
 return 0
lib.espeak_SetSynthCallback(append)
def say(lang,s):
 if lib.espeak_SetVoiceByName(lang.encode()) != 0: raise RuntimeError(lang)
 b=s.encode()
 if lib.espeak_Synth(b,len(b)+1,0,1,0,1,0,None) != 0: raise RuntimeError(s)
p=Path('web/public/audio/line1')
p.mkdir(exist_ok=True,parents=True)
for key,cn,hk,en in [('XL','西朗','西朗','Xilang'),('CJC','陈家祠','陳家祠','Chen Clan Academy'),('XMK','西门口','西門口','She men ko'),('LSLY','烈士陵园','烈士陵園','Martyrs Park'),('DSK','东山口','東山口','Dong shan ko'),('TYXL','体育西路','體育西路','Tee yu she loo')]:
 for phase,c,h,a in [('next','下一站，','下一站，','Next station, '),('approach','即将到达，','即將到達，','Arriving at '),('arrived','本站，','本站，','Now at ')]:
  audio.clear()
  for lang,s in [('yue',h+hk),('cmn',c+cn),('en-us',a+en)]:
   old=len(b''.join(audio))
   say(lang,s+'。' if lang!='en-us' else s+'.')
   print(lang,round((len(b''.join(audio))-old)/sr/2,1),end=' ')
  print(key)
  with wave.open(str(p/f'{key}-{phase}.wav'),'wb') as w:
   w.setparams((1,2,sr,0,'NONE','NONE'));w.writeframes(b''.join(audio))
