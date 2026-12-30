import {makePeer,pack,unpack} from './rtc.js';
const enc=data=>btoa(String.fromCharCode(...new Uint8Array(data)));
const dec=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const algo={name:'ECDH',namedCurve:'P-256'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export class Group {
 constructor(lang,cb){
  this.lang=lang;this.cb=cb;this.uid=crypto.randomUUID();this.token=crypto.randomUUID();
  this.peers=new Map();this.after=0;this.sequence=0;this.live=false;
 }
 async api(action,data={}){
  const res=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
   body:JSON.stringify({action,token:this.token,code:this.code,...data}),keepalive:action==='close',signal:AbortSignal.timeout(12000)});
  const obj=await res.json().catch(()=>({error:'Không liên lạc được với phòng.'}));
  if(!res.ok||obj.error)throw Object.assign(Error(obj.error||'Kiểm tra lại mã phòng.'),{status:res.status});
  return obj
 }
 async begin(code){
  this.host=!code;this.code=code;
  this.pair=await crypto.subtle.generateKey(algo,true,['deriveKey']);
  const key=enc(await crypto.subtle.exportKey('raw',this.pair.publicKey));
  if(this.closed)return;
  const result=await this.api(code?'join':'create',{uid:this.uid,key,lang:this.lang});
  this.code=result.code;
  if(this.closed){this.api('close').catch(()=>{});return}
  await this.sync();this.loop()
 }
 async loop(){
  let fails=0;
  while(!this.closed){
   await sleep(this.live&&[...this.peers.values()].some(p=>p.dc?.readyState!=='open')?470:this.live&&this.started?2400:900);
   if(this.closed)return;
   try{await this.sync();fails=0}
   catch(e){if(!this.closed&&(e.status===404||++fails>=4)){this.cb.leave(e.status===404?'Phòng đã đóng hoặc hết hạn.':e.message);return}}
  }
 }
 async sync(){
  const {members,started,packets,host}=await this.api('poll',{after:this.after});
  if(this.closed)return;
  const self=members.find(m=>m.uid===this.uid);
  if(!self||!members.some(m=>m.uid===host))return this.cb.leave('Phòng đã đóng.');
  this.lang=self.lang;
  if(!started){this.cb.lobby(members);return}
  if(!this.live){
   this.live=true;
   for(const [i,m] of members.entries()){
    if(m.uid===this.uid)continue;
    const p={id:m.uid,lang:m.lang,name:i?'Khách '+i:'Chủ phòng',queue:Promise.resolve(),seq:0,waiting:new Map()};
    this.peers.set(p.id,p);
    const pub=await crypto.subtle.importKey('raw',dec(m.pub),algo,false,[]);
    p.secret=await crypto.subtle.deriveKey({name:'ECDH',public:pub},this.pair.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    if(this.closed)return;
    if(this.uid<p.id)this.connect(p).catch(()=>{});
   }
   this.cb.open()
  }
  for(const [id,p] of this.peers)if(!members.some(m=>m.uid===id)){
   this.peers.delete(id);this.drop(p);this.cb.drop(p)
  }
  if(!this.peers.size)return this.cb.leave('Những người khác đã rời phòng.');
  this.cb.count(members.length);
  const ready=members.filter(m=>m.ready).length;
  if(self.ready&&!this.started){
   this.readySince??=Date.now();
   if(ready===members.length||(ready>=2&&Date.now()-this.readySince>12000)){
    this.started=true;this.cb.ready()
   }
  }
  for(const event of packets){
   const p=this.peers.get(event.src);
   this.after=event.id;
   if(!p)continue;
   try{
    const b=dec(event.packet),raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},p.secret,b.slice(12));
    const msg=JSON.parse(new TextDecoder().decode(raw));
    if(msg.sdp){
     const d=await unpack(msg.sdp);
     if(d.id!==p.id)continue;
     if(d.type==='offer'&&p.id<this.uid&&!p.pc)this.connect(p,d).catch(()=>{});
     else if(d.type==='answer'&&p.id>this.uid)await p.pc?.setRemoteDescription(d);
    }else this.receive(p,msg)
   }catch{}
  }
 }
 async relay(p,msg){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},p.secret,new TextEncoder().encode(JSON.stringify(msg)));
  if(!this.closed&&!p.gone)await this.api('send',{to:p.id,payload:enc(iv)+enc(data)})
 }
 async connect(p,offer){
  if(this.closed||p.gone)return;
  const pc=p.pc=makePeer(true);
  const channel=dc=>{
   p.dc=dc;
   dc.onmessage=e=>{try{this.receive(p,JSON.parse(e.data))}catch{}};
   dc.onopen=()=>{if(this.track)this.setVideo(p,this.track).catch(()=>{})};
   dc.onclose=()=>this.cb.camera(p,false);
  };
  pc.ontrack=e=>{p.track=e.track;this.cb.camera(p,p.enabled)};
  if(!offer){
   p.video=pc.addTransceiver('video',{direction:'sendrecv'}).sender;
   channel(pc.createDataChannel('translation'));
  }else{
   pc.ondatachannel=e=>channel(e.channel);
   await pc.setRemoteDescription(offer);
   const v=pc.getTransceivers().find(t=>t.receiver.track.kind==='video');
   if(v){v.direction='sendrecv';p.video=v.sender}
  }
  await pc.setLocalDescription(offer?await pc.createAnswer():await pc.createOffer());
  if(pc.iceGatheringState!=='complete')await Promise.race([sleep(3200),new Promise(resolve=>{pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve()}})]);
  if(!this.closed&&!p.gone)await this.relay(p,{sdp:await pack(pc.localDescription,this.lang,this.uid)})
 }
 receive(p,msg){
  if(this.closed||p.gone||!msg)return;
  if(msg.type==='camera'){p.enabled=!!msg.enabled;this.cb.camera(p,p.enabled);return}
  if(!Number.isSafeInteger(msg.seq)||msg.seq<=p.seq||msg.seq>p.seq+100)return;
  p.waiting.set(msg.seq,msg);
  const flush=()=>{
   if(this.closed||p.gone)return;
   clearTimeout(p.timer);
   while(p.waiting.has(p.seq+1)){
    const m=p.waiting.get(++p.seq);p.waiting.delete(p.seq);
    if(m.type==='done'){p.done=true;if([...this.peers.values()].every(x=>x.done))this.cb.done()}
    if(m.type==='chunk'&&m.lang===p.lang&&typeof m.source==='string'&&typeof m.target==='string'&&m.source.length<1500&&m.target.length<1500)
     this.cb.chunk({source:m.source,target:m.target,lang:p.lang,speaker:p.name})
   }
   if(p.waiting.size)p.timer=setTimeout(()=>{p.seq=Math.min(...p.waiting.keys())-1;flush()},1800)
  };flush()
 }
 send(data){
  if(!this.live||this.closed||!this.started)return;
  const msg={...data,seq:++this.sequence};
  for(const p of this.peers.values()){
   p.queue=p.queue.then(async()=>{
    if(this.closed||p.gone)return;
    if(p.dc?.readyState==='open'){try{p.dc.send(JSON.stringify(msg));return}catch{}}
    await this.relay(p,msg)
   }).catch(e=>{if(!this.closed)this.cb.fail(e.message)})
  }
 }
 async setVideo(p,track){
  await p.video.replaceTrack(track);
  if(p.dc?.readyState==='open')p.dc.send(JSON.stringify({type:'camera',enabled:!!track}))
 }
 async camera(track){
  const peers=[...this.peers.values()].filter(p=>p.video&&p.dc?.readyState==='open');
  if(track&&!peers.length)throw Error('Camera cần kết nối trực tiếp. Hãy thử lại sau vài giây.');
  this.track=track;
  await Promise.allSettled(peers.map(p=>this.setVideo(p,track)))
 }
 drop(p){p.gone=true;clearTimeout(p.timer);p.pc?.close()}
 close(){
  if(this.closed)return;
  this.closed=true;this.live=false;
  for(const p of this.peers.values())this.drop(p);
  if(this.code)this.api('close').catch(()=>{})
 }
}
