const $=s=>document.querySelector(s);
const MOCK=new URLSearchParams(location.search).has('mock');
const SR=24000;
const PRESETS={
 'Roblox narrator':{voice:'bm_george',pitch:.86,speed:1.1,gap:.25,robot:.14,echo:0},
 'Deadpan deep':{voice:'am_michael',pitch:.8,speed:1.0,gap:.35,robot:0,echo:0},
 'Creepy whisper-ish':{voice:'bf_emma',pitch:.78,speed:.88,gap:.6,robot:.08,echo:.28},
 'Robot':{voice:'am_adam',pitch:.95,speed:1.05,gap:.2,robot:.7,echo:0},
 'Storyteller':{voice:'bm_fable',pitch:.95,speed:.95,gap:.4,robot:0,echo:.1},
 'Normal':{voice:'af_heart',pitch:1,speed:1,gap:.3,robot:0,echo:0}
};
const VOICES={af_heart:'Heart (US female)',af_bella:'Bella (US female)',af_nicole:'Nicole (US female, soft)',af_sky:'Sky (US female)',am_michael:'Michael (US male)',am_adam:'Adam (US male, deep)',am_onyx:'Onyx (US male, deep)',am_fenrir:'Fenrir (US male)',am_puck:'Puck (US male)',am_eric:'Eric (US male)',bm_george:'George (UK male)',bm_fable:'Fable (UK male, storyteller)',bm_lewis:'Lewis (UK male)',bm_daniel:'Daniel (UK male)',bf_emma:'Emma (UK female)',bf_isabella:'Isabella (UK female)'};
const S=Object.assign({text:$('#text').value,preset:'Roblox narrator'},PRESETS['Roblox narrator']);
try{Object.assign(S,JSON.parse(localStorage.getItem('vlab')||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem('vlab',JSON.stringify(S))}catch(e){}};
$('#voice').innerHTML=Object.entries(VOICES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
$('#presets').innerHTML=Object.keys(PRESETS).map(k=>`<button class="chip" data-p="${k}">${k}</button>`).join('');
const fmt={pitch:v=>v.toFixed(2)+'×',speed:v=>v.toFixed(2)+'×',gap:v=>v.toFixed(2)+' s',robot:v=>Math.round(v*100)+'%',echo:v=>Math.round(v/.6*100)+'%'};
const ids={pitch:'pV',speed:'sV',gap:'gV',robot:'rV',echo:'eV'};
function paint(){
 $('#text').value=S.text;$('#voice').value=S.voice;
 for(const k in ids){$('#'+k).value=S[k];$('#'+ids[k]).textContent=fmt[k](+S[k])}
 document.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c.dataset.p===S.preset));
}
paint();
$('#text').oninput=e=>{S.text=e.target.value;save()};
$('#voice').onchange=e=>{S.voice=e.target.value;S.preset='';paint();save()};
for(const k in ids)$('#'+k).oninput=e=>{S[k]=+e.target.value;S.preset='';paint();save()};
$('#presets').onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;Object.assign(S,PRESETS[b.dataset.p],{preset:b.dataset.p});paint();save()};

/* engine */
let tts=null;
async function loadEngine(){
 $('#load').disabled=true;$('#engBar').hidden=false;const bar=$('#engBar i');
 try{
  if(MOCK){tts={generate:async(t,o)=>{const n=Math.round(SR*Math.max(.4,t.length*.06/o.speed));const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=Math.sin(i/SR*2*Math.PI*(140+30*Math.sin(i/SR*6)))*.4*(.6+.4*Math.sin(i/SR*14));return {audio:a,sampling_rate:SR}}}}
  else{
   const {KokoroTTS}=await import('./kokoro.web.js');
   const files={};
   tts=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm',progress_callback:p=>{
     if(p.status==='progress'&&p.total){files[p.file]=[p.loaded,p.total];let l=0,t=0;for(const f in files){l+=files[f][0];t+=files[f][1]}
       bar.style.width=(l/t*100)+'%';$('#engSt').textContent=`Downloading voice engine… ${Math.round(l/1e6)} / ${Math.round(t/1e6)} MB`}
     else if(p.status==='ready'||p.status==='done')$('#engSt').textContent='Starting engine…'}});
  }
  bar.style.width='100%';$('#engSt').textContent='Voice engine ready ✓';$('#load').hidden=true;$('#gen').disabled=false;setTimeout(()=>$('#engBar').hidden=true,600);
 }catch(e){console.error(e);$('#engSt').textContent='Could not load the engine ('+(e.message||e)+'). Check your internet connection and try again.';$('#load').disabled=false;$('#load').textContent='Try again'}
}
$('#load').onclick=loadEngine;

/* synth */
const wait=()=>new Promise(r=>setTimeout(r,0));
function splitText(t){
 const parts=t.replace(/\r/g,'').split(/\n+/).flatMap(l=>l.match(/[^.!?…]+(?:\.{3}|[.!?…]+)?["')\]]*\s*/g)||[]).map(s=>s.trim()).filter(s=>/\w/.test(s));
 return parts;
}
function resample(x,f){ // f>1: higher pitch & shorter
 const n=Math.floor(x.length/f),y=new Float32Array(n);
 for(let i=0;i<n;i++){const p=i*f,a=p|0,u=p-a,x0=x[a],x1=x[Math.min(a+1,x.length-1)],xm=x[Math.max(a-1,0)],x2=x[Math.min(a+2,x.length-1)];
  y[i]=x0+.5*u*(x1-xm+u*(2*xm-5*x0+4*x1-x2+u*(3*(x0-x1)+x2-xm)))}
 return y}
function effects(y,robot,echo){
 if(robot>0){const f=60+robot*40,lv=Math.round(256-robot*200);for(let i=0;i<y.length;i++){const rm=y[i]*(1-robot*.6+robot*.6*Math.sin(2*Math.PI*f*i/SR));y[i]=Math.round(rm*lv)/lv}}
 if(echo>0){const d=Math.round(.23*SR);const out=new Float32Array(y.length+d*4);out.set(y);for(let i=d;i<out.length;i++)out[i]+=out[i-d]*echo*1.4;return out}
 return y}
function wav(y){
 let pk=0;for(let i=0;i<y.length;i++)pk=Math.max(pk,Math.abs(y[i]));const g=pk>0?.92/pk:1;
 const b=new ArrayBuffer(44+y.length*2),v=new DataView(b),w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
 w(0,'RIFF');v.setUint32(4,36+y.length*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,SR,true);v.setUint32(28,SR*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,y.length*2,true);
 for(let i=0;i<y.length;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,y[i]*g))*32767,true);
 return new Blob([b],{type:'audio/wav'})}
let blob=null,url=null;
$('#gen').onclick=async()=>{
 const sents=splitText(S.text);if(!sents.length){$('#genSt').textContent='Type or paste a script first.';return}
 $('#gen').disabled=true;$('#genBar').hidden=false;const bar=$('#genBar i');bar.style.width='0';$('#out').hidden=true;
 try{
  const pitch=+S.pitch,tempo=+S.speed,gs=clamp(tempo/pitch,.45,2.4),chunks=[];
  for(let i=0;i<sents.length;i++){
   $('#genSt').textContent=`Speaking ${i+1} of ${sents.length}…`;await wait();
   const r=await tts.generate(sents[i],{voice:S.voice,speed:gs});chunks.push(r.audio);
   const ell=/(\.{3}|…)$/.test(sents[i]);
   chunks.push(new Float32Array(Math.round(SR*(+S.gap+(ell?.5:0))*pitch/tempo)));
   bar.style.width=((i+1)/sents.length*100)+'%'}
  let n=0;for(const c of chunks)n+=c.length;const all=new Float32Array(n);let o=0;for(const c of chunks){all.set(c,o);o+=c.length}
  let y=pitch!==1?resample(all,pitch):all;y=effects(y,+S.robot,+S.echo);
  blob=wav(y);if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);$('#player').src=url;$('#out').hidden=false;
  $('#len').textContent=`Length: ${(y.length/SR).toFixed(1)} seconds`;$('#genSt').textContent='Done ✓';
 }catch(e){console.error(e);$('#genSt').textContent='Something went wrong: '+(e.message||e)}
 $('#gen').disabled=false;setTimeout(()=>$('#genBar').hidden=true,500)};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
$('#dl').onclick=()=>{if(!blob)return;const a=document.createElement('a');a.href=url;a.download='voice.wav';a.click()};
$('#share').onclick=async()=>{if(!blob)return;const f=new File([blob],'voice.wav',{type:'audio/wav'});if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){}}else $('#dl').click()};
window.__vl={S,loadEngine};
