import {MicFilter,meaningful} from './mic.js?v=4';

import {LatencyOptimisedTranslator,TranslatorBacking} from './lib/translator.js';
const other=lg=>lg==='vi'?'en':'vi';
export const timeout=(promise,ms,message)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(new Error(message)),ms);
 promise.then(resolve,reject).finally(()=>clearTimeout(timer));
});
async function readPack(lang,progress){
 const spec=(await (await fetch('./packs.json')).json())[lang];
 const total=Object.values(spec).flat().reduce((a,b)=>a+b[1],0);
 let cache=null,done=0;
 try{cache=await caches.open('nhipdoi-packs-v1')}catch{}
 const result={},queue=[];
 for(const [kind,files] of Object.entries(spec)){
   const array=result[kind]=[];let index=0;
   for(const [file,size,hash] of files){
     const position=index++;
     queue.push(async()=>{
       const url=new URL('./packs/'+file+'?rev='+hash.slice(0,10),location.href);
       const saved=await cache?.match(url).catch(()=>null);
       const res=saved||await fetch(url);
       if(!res.ok) throw Error('Thiếu tệp '+file+' ('+res.status+')');
       const data=await res.arrayBuffer();
       const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');
       if(digest!==hash || data.byteLength!==size) {
         await cache?.delete(url);
         throw Error('Gói ngôn ngữ tải chưa đủ. Hãy tải lại.');
       }
       if(!saved&&cache) try{await cache.put(url,new Response(data))}catch{}
       array[position]=data;
       done+=size;progress(done,total);
     });
   }
 }
 await Promise.all(Array.from({length:3},async()=>{while(queue.length)await queue.shift()()}));
 return result;
}
class LocalMT extends TranslatorBacking{
 async loadModelRegistery(){return [{from:'vi',to:'en'},{from:'en',to:'vi'}]}
 async loadTranslationModel(){return this.data}
}
export class Player{
 constructor(ctx,output,fail){
   this.ctx=ctx;this.out=output||ctx.destination;this.next=0;this.pending=new Map();this.index=0;this.live=new Set();this.fail=fail;
   this.worker=new Worker(new URL('./voice-worker.js',import.meta.url),{type:'module'});
   this.worker.onmessage=({data})=>{
     const item=this.pending.get(data.id);if(!item)return;
     this.pending.delete(data.id);
     if(data.error)item.reject(Error(data.error));else item.resolve(data)
   };
   this.worker.onerror=e=>{this.pending.forEach(p=>p.reject(Error(e.message||'Lỗi khởi động giọng đọc')));this.pending.clear();this.fail(e.message||'Lỗi bộ đọc')};
 }
 render(text,lang,rate=183){
   const id=++this.index;
   return timeout(new Promise((resolve,reject)=>{
     this.pending.set(id,{resolve,reject});
     this.worker.postMessage({text,lang,rate,id})
   }),25000,'Quá thời gian chuẩn bị giọng nói');
 }
 async say(text,lang,rate=181){
   const version=this.version;
   const backlog=Math.max(0,this.next-this.ctx.currentTime);
   const {pcm,rate:sampleRate}=await this.render(text,lang,Math.min(255,Math.round(rate+backlog*14)));
   if(this.closed||version!==this.version)return;
   const b=this.ctx.createBuffer(1,pcm.length,sampleRate); b.copyToChannel(pcm,0);
   const source=this.ctx.createBufferSource();source.buffer=b;source.connect(this.out);
   const at=Math.max(this.next,this.ctx.currentTime+.008);
   this.next=at+b.duration+.025;this.live.add(source);
   source.onended=()=>{this.live.delete(source);source.disconnect()};
   source.start(at);
   return {duration:b.duration,at,lag:at-this.ctx.currentTime};
 }
 clear(){this.version=(this.version||0)+1;this.live.forEach(s=>{try{s.stop()}catch{}});this.live.clear();this.next=0}
 close(){this.closed=true;this.clear();this.worker.terminate();this.pending.forEach(p=>p.reject(Error('Đã đóng')));this.pending.clear()}
}
// Reconcile interim ASR revisions with the most recently spoken boundary.
function boundary(prev,words){
 if(prev.length===0)return 0;
 const n=prev.length;
 for(let k=Math.min(4,n);k>0;k--){
   for(const delta of [0,-1,1,-2,2,-3,3]){
     const i=n+delta;
     if(i>=k&&i<=words.length&&prev.slice(n-k).join(' ')===words.slice(i-k,i).join(' '))return i
   }
 }
 return Math.min(n,words.length)
}
const connectors={vi:/^(nhưng|và|hoặc|vì|nếu|để|rồi|khi|nên|tuy|còn|thì|tôi|chúng|hôm|bạn|sau)$/i,en:/^(and|but|because|when|if|then|while|so|or|that|we|you|today|i|the|they|now)$/i};
const dangling={vi:/^(những|của|sẽ|cho|và|tại|với|đang|về|rất|được|không|đã|có|để|một|các|là|trong|chúng)$/i,en:/^(the|in|a|to|an|and|very|of|our|their|will|would|are|is|for|i|you|we|has|by|this|my|can|have|with|on|your)$/i};
export class Interpreter{
 constructor(lang,onChunk,onPartial,onFail){
  this.lang=lang;this.target=other(lang);this.onChunk=onChunk;this.onPartial=onPartial;this.fail=onFail;
  this.serial=Promise.resolve();this.epoch=0;this.reset()
 }
 async load(progress){
   const files=await readPack(this.lang,progress);
   if(this.lang==='vi'){
     const response=await fetch('./lib/Viet74K.txt');
     if(response.ok)this.terms=new Set((await response.text()).normalize('NFC').toLowerCase().split(/\r?\n/).filter(v=>v.includes(' ')))
   }
   if(this.closed)return;
   const blob=files.voice?URL.createObjectURL(new Blob(files.voice,{type:'application/gzip'})):null;
   if(blob) await import('./lib/vosk.js');
   const backing=new LocalMT({});backing.onerror=e=>this.fail(e.message||'Lỗi dịch cục bộ');
   const concat=xs=>new Blob(xs).arrayBuffer();
   backing.data={model:await concat(files.model),shortlist:await concat(files.lex),vocabs:[files.vocab[0]],config:{}};
   this.translator=new LatencyOptimisedTranslator({},backing);
   const asr=new Promise((ok,bad)=>{
    if(this.lang==='vi'){
      const w=this.vi=new Worker(new URL('./vi-asr.js',import.meta.url));
      w.onmessage=({data})=>{
        if(data.error){bad(Error(data.error));if(this.ready)this.fail(data.error);return}
        if(data.ready)return ok();
        if(this.epoch===data.epoch){this.queued=Math.max(0,this.queued-1);this.partial(data.partial,data.last)}
      };
      w.onerror=e=>{bad(Error(e.message));if(this.ready)this.fail(e.message)};
      const {encoder,decoder,joiner,tokens}=files;
      w.postMessage({parts:{encoder,decoder,joiner,tokens}},[...encoder,...decoder,...joiner,...tokens]);return
    }
    const m=this.model=new Vosk.Model(blob,-1);m.on('load',x=>x.result?ok():bad(Error(x.error||'Không đọc được gói giọng nói')));
    m.on('error',x=>{bad(Error(x.error));if(this.ready)this.fail(x.error)});
    m.worker.addEventListener('error',e=>bad(Error(e.message||'Lỗi khởi động nhận dạng')));
   });
   try{
     await timeout(Promise.all([asr,this.translate(this.lang==='vi'?'Xin chào':'Hello')]),65000,'Máy chưa khởi động được gói dịch. Hãy tải lại.');
   }finally{if(blob)URL.revokeObjectURL(blob)}
   if(this.closed)return;
   backing.data=null;backing.buffers.clear();this.ready=true;
   this.startRecognition()
 }
 startRecognition(){
   this.rec?.remove();this.reset();this.queued=0;
   if(this.vi){this.vi.postMessage({reset:true});return}
   const r=this.rec=new this.model.KaldiRecognizer(16000);
   const receive=(str,last)=>{if(r!==this.rec||this.closed)return;this.queued=Math.max(0,this.queued-1);this.partial(str||'',last)};
   r.on('partialresult',m=>receive(m.result.partial,false));
   r.on('result',m=>receive(m.result.text,true));
   r.on('error',m=>this.fail(m.error));
 }
 async translate(text){
   const result=await this.translator.translate({from:this.lang,to:this.target,text:text[0].toUpperCase()+text.slice(1),html:false});
   return result.target.text.trim()
 }
 reset(){this.spoken=[];this.before=[];this.since=0}
 partial(text,last){
   const all=text.trim().split(/\s+/).filter(Boolean);
   if(!last&&!all.length)return;
   let offset=boundary(this.spoken,all);
   const pending=all.slice(offset);
   const first=!this.spoken.length;
   let common=0;while(common<all.length&&all[common]===this.before[common])common++;
   const stable=common-offset;
   this.before=all;
   if(!this.since&&pending.length)this.since=performance.now();
   const elapsed=performance.now()-this.since;
   let n=last?pending.length:0;
   if(!last){
     const minimum=first?3:5;
     if(first&&stable===2&&pending.length===2&&/^(xin chào|cảm ơn|tạm biệt|thank you|good morning|good evening|good afternoon|hello everyone)$/i.test(pending.join(' '))&&elapsed>=440)n=2;
     const ceiling=first?7:11;
     for(let j=minimum;j<=Math.min(stable,ceiling);j++){
       if(pending[j]&&connectors[this.lang].test(pending[j])&&!dangling[this.lang].test(pending[j-1])){n=j;break}
     }
     if(!n&&stable>=minimum&&((first&&elapsed>=460)||stable>=ceiling||elapsed>=1900)){
       n=Math.min(stable,ceiling);
       while(n>minimum&&dangling[this.lang].test(pending[n-1]))n--;
       if(dangling[this.lang].test(pending[n-1])&&elapsed<2250)n=0;
       if(this.lang==='vi'&&/^(trí|nhân|sản|nghiên|chào|công|kế|tự|khoa|ngoại|quyết|bắt|thảo|thời|gặp)$/i.test(pending[n-1])&&n>2&&elapsed<2300)n=0;
     }
   }
   if(n&&!last&&elapsed<2800){
     // Wait for a little right context if a phrase might cross the cut.
     // Never split a Vietnamese dictionary word when its continuation is visible.
     if(this.lang==='vi'){
       const tail=pending.slice(0,n).join(' ');
       if(!pending[n]&&/(^| )(trí tuệ|trung|vùng|tự|tất|hàng|sản|thủ|kinh|cuộc|hiện|tương|miễn|công|thực|vấn|bắt|phần|điện|thông|mặt|thế|ngôn|thời|chính|sức|cảm|đồng|hoạt|quốc|thảo|bất|tác|thành|trải|bắc|địa|hội|nội|tinh|nghệ|thành phố hồ chí)$/i.test(tail))n=0;
       if(!first&&n===pending.length&&elapsed<2200)n=0;
       if(this.terms&&n>0){
         for(let i=Math.max(0,n-4);i<n;i++){
           for(let j=Math.min(pending.length,i+5);j>n;j--){
             if(this.terms.has(pending.slice(i,j).join(' '))){
               n=j<=stable?j:0;break
             }
           }
           if(!n)break;
         }
       }
     }else{
       const tail=pending.slice(0,n).join(' ');
       if(/(^| )(thousands|hundreds|millions|very|each|every|would|could|will|many|much|out|our|have|some|should|going to|next|last|off|has|not|at|by|into|east|west|young|old|special|new|other|united|such|these|those|different|important|good|best|more|most|very|both|little|several|local)$/i.test(tail))n=0;
     }
   }
   if(n){
     const source=meaningful(pending.slice(0,n).join(' '));
     this.spoken=all.slice(0,offset+n);this.since=0;
     const epoch=this.epoch;
     this.serial=this.serial.then(async()=>{
       if(!source||this.closed||this.epoch!==epoch)return;
       const target=await this.translate(source);
       if(target&&!this.closed&&this.epoch===epoch)this.onChunk({source,target,lang:this.lang})
     }).catch(e=>this.fail(e.message||String(e)));
   }
   this.onPartial(pending.slice(n).join(' '));
   if(last)this.reset()
 }
 feed(data){
   if(!this.ready||this.closed)return;
   if(++this.queued>60){this.fail('Máy đang nhận dạng chậm hơn tốc độ nói. Thử tắt camera.');this.queued=0}
   if(this.vi)this.vi.postMessage({audio:data,epoch:this.epoch},[data.buffer]);
   else this.rec.acceptWaveformFloat(data,16000)
 }
 mute(){++this.epoch;this.onPartial('');if(this.ready&&!this.closed)this.startRecognition()}
 close(){this.closed=true;this.ready=false;this.rec?.remove();this.vi?.terminate();this.model?.terminate();this.translator?.delete().catch(()=>{})}
}
export async function capture(ctx,source,onframe,reference=null){
 if(ctx.sampleRate!==16000)throw Error('Thiết bị không hỗ trợ âm thanh 16 kHz.');
 await ctx.audioWorklet.addModule(new URL('./capture.js?v=4',import.meta.url));
 const work=new AudioWorkletNode(ctx,'capture16',{numberOfInputs:reference?2:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});
 const mic=reference?new MicFilter():null;
 let input=source;
 if(mic){
  input=ctx.createBiquadFilter();input.type='highpass';input.frequency.value=70;input.Q.value=-3;
  source.connect(input);reference.connect(work,0,1)
 }
 work.port.onmessage=({data})=>onframe(mic?mic.process(data.frame,data.ref):data.frame);
 input.connect(work);work.connect(ctx.destination);
 return ()=>{
  work.port.onmessage=null;
  if(mic){reference.disconnect(work);source.disconnect(input)}
  input.disconnect(work);work.disconnect()
 }
}
