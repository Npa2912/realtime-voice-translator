import {makePeer,localSDP,pack,unpack} from './rtc.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const enc=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const dec=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const algo={name:'ECDH',namedCurve:'P-256'};
export class Link{
 constructor(lang,handlers){
   this.lang=lang;this.cb=handlers;this.id=crypto.randomUUID();this.token=crypto.randomUUID();
   this.pending=Promise.resolve();this.after=0
 }
 async api(action,fields={}){
   let r;
   try{
    r=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
      body:JSON.stringify({action,code:this.code,token:this.token,...fields}),keepalive:action==='close',
      signal:AbortSignal.timeout(15000)});
   }catch{throw Error('Mất kết nối với phòng. Hãy kiểm tra mạng.')}
   const obj=await r.json().catch(()=>({error:'Mở bản web trực tuyến để dùng mã 6 số.'}));
   if(!r.ok||obj.error)throw Object.assign(Error(obj.error||'Kiểm tra lại mã phòng.'),{status:r.status});
   return obj;
 }
 async setKey(key){
   const remote=await crypto.subtle.importKey('raw',dec(key),algo,false,[]);
   this.secret=await crypto.subtle.deriveKey({name:'ECDH',public:remote},this.pair.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 }
 async encrypt(msg){
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},this.secret,new TextEncoder().encode(JSON.stringify(msg)));
   return enc(iv)+enc(data)
 }
 async poll(){
   let failures=0,last=Date.now();
   while(!this.closed&&this.relay){
     try{
       const {packets}=await this.api('receive',{after:this.after});
       failures=0;
       for(const e of packets){
         const b=dec(e.ciphertext);
         const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},this.secret,b.slice(12));
         this.after=e.id;
         last=Date.now();
         this.receive(JSON.parse(new TextDecoder().decode(decrypted)))
       }
       if(Date.now()-last>65000){this.cb.leave();return}
     }catch(e){if(!this.closed&&(e.status===404||++failures>=5)){this.cb.leave();return}}
     await sleep(480)
   }
 }
 send(obj){
   if(!this.live||this.closed)return;
   if(this.sameTab)this.bus.postMessage({id:this.id,packet:obj});
   else if(this.relay){
      this.pending=this.pending.then(async()=>{
       if(this.closed)return;
       const payload=await this.encrypt(obj);
       await this.api('send',{payload});
      }).catch(e=>{if(!this.closed)this.cb.fail(e.message)})
   }else if(this.dc?.readyState==='open')this.dc.send(JSON.stringify(obj))
 }
 open(mode){
   if(this.live||this.closed)return;
   this.live=true;clearTimeout(this.backup);
   this.sameTab=mode==='tab';this.relay=mode==='relay';
   if(this.sameTab||this.relay)this.pc?.close();
   if(this.relay){
     this.poll();this.heartbeat=setInterval(()=>this.send({type:'ping'}),14000)
   }else if(this.host)this.api('close').catch(()=>{});
   this.cb.open(this.sameTab,this.relay)
 }
 receive(obj){
   if(!obj||this.closed)return;
   if(obj.type==='bye')this.cb.leave();
   else if(obj.type==='camera')this.cb.camera(!!obj.enabled);
   else if(obj.type==='done')this.cb.done();
   else if(obj.type==='ready')this.cb.ready();
   else if(obj.type==='chunk'&&['vi','en'].includes(obj.lang)&&obj.lang!==this.lang&&typeof obj.source==='string'&&typeof obj.target==='string'&&obj.target.length<1500&&obj.source.length<1500)this.cb.chunk(obj);
 }
 channel(dc){
   this.dc=dc;
   dc.onopen=()=>this.open('rtc');
   dc.onclose=()=>{if(!this.closed&&!this.sameTab&&!this.relay&&this.live)this.cb.leave()};
   dc.onmessage=e=>{try{this.receive(JSON.parse(e.data))}catch{}};
   if(dc.readyState==='open')this.open('rtc')
 }
 tabRoute(){
   if(!('BroadcastChannel' in window))return;
   this.bus=new BroadcastChannel('nd2-'+this.id);
   this.bus.onmessage=({data:d})=>{
     if(this.closed||d?.id!==this.id)return;
     if(d.ask&&this.host&&!this.live){
       this.bus.postMessage({id:this.id,accept:true});this.open('tab')
     }else if(d.accept&&!this.host&&!this.live)this.open('tab');
     else if(this.sameTab)this.receive(d.packet)
   };
 }
 async description(offer){
   this.pc=makePeer(true);
   const pc=this.pc;
   pc.ontrack=e=>this.cb.track(e.track);
   pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'&&!this.closed&&this.live&&!this.sameTab&&!this.relay)this.cb.leave()};
   if(!offer){
     this.video=pc.addTransceiver('video',{direction:'sendrecv'}).sender;
     this.channel(pc.createDataChannel('nhipdoi'));
   }else{
     pc.ondatachannel=e=>this.channel(e.channel);
     await pc.setRemoteDescription(offer);
     const v=pc.getTransceivers().find(t=>t.receiver.track.kind==='video');
     if(v){v.direction='sendrecv';this.video=v.sender}
   }
   const sd=await localSDP(pc,!!offer);
   this.hasRoute=sd.sdp.includes('a=candidate:');
   return {lang:this.lang,sdp:await pack(sd,this.lang,this.id),key:enc(await crypto.subtle.exportKey('raw',this.pair.publicKey))}
 }
 async begin(code){
   this.host=!code;this.code=code;
   this.pair=await crypto.subtle.generateKey(algo,true,['deriveKey']);
   if(this.closed)return;
   if(this.host){
     this.tabRoute();
     const payload=await this.description(null);
     if(this.closed)return;
     const room=await this.api('create',{payload});
     this.code=room.code;
     if(this.closed){this.api('close').catch(()=>{});return}
     this.cb.room(this.code);
     let misses=0;
     for(;;){
       await sleep(1100);
       if(this.closed||this.live)return;
       let res;
       try{res=await this.api('wait');misses=0}
       catch(e){if(this.closed||this.live)return;if(e.status===404||++misses>=3)throw e;continue}
       if(this.closed||this.live)return;
       if(!res.answer)continue;
       const answer=await unpack(res.answer.sdp);
       if(answer.type!=='answer'||answer.id!==this.id||answer.lang===this.lang)throw Error('Kết nối sai phòng.');
       await this.setKey(res.answer.key);
       if(this.live||this.closed)return;
       const direct=this.hasRoute&&answer.sdp.includes('a=candidate:');
       if(direct)await this.pc.setRemoteDescription(answer);
       this.backup=setTimeout(()=>this.open('relay'),direct?8500:800);
       return
     }
   }
   const invite=await this.api('join');
   const offer=await unpack(invite.sdp);
   if(offer.type!=='offer')throw Error('Phòng không hợp lệ.');
   this.id=offer.id;this.lang=offer.lang==='en'?'vi':'en';this.cb.lang(this.lang);
   await this.setKey(invite.key);if(this.closed)return;
   this.tabRoute();
   const payload=await this.description(offer);
   if(this.closed)return;
   await this.api('answer',{payload});
   if(this.closed)return;
   this.bus?.postMessage({id:this.id,ask:true});
   this.backup=setTimeout(()=>this.open('relay'),this.hasRoute&&offer.sdp.includes('a=candidate:')?9900:1900);
 }
 async camera(track){
   if(!this.video||this.sameTab||this.relay)throw Error('Camera dành cho cuộc gọi trực tiếp giữa hai máy.');
   await this.video.replaceTrack(track);
   this.send({type:'camera',enabled:!!track})
 }
 close(){
   if(this.closed)return;
   this.send({type:'bye'});this.closed=true;
   clearTimeout(this.backup);clearInterval(this.heartbeat);
   if(this.code&&(!this.live||this.relay))this.api('close').catch(()=>{});
   this.live=false;this.bus?.close();this.pc?.close()
 }
}
