import {makePeer,localSDP,pack,unpack} from './rtc.js';
export class Link{
 constructor(lang,handlers){
   this.lang=lang;this.cb=handlers;this.id=crypto.randomUUID();this.sender=crypto.randomUUID();
 }
 send(obj){
   if(!this.live)return;
   if(this.sameTab)this.bus.postMessage({id:this.id,who:this.sender,to:this.peer,packet:obj});
   else if(this.dc?.readyState==='open')this.dc.send(JSON.stringify(obj))
 }
 open(local){
   if(this.live||this.closed)return;
   this.live=true;this.sameTab=local;
   if(local)this.pc?.close();
   this.cb.open(local)
 }
 receive(obj){
   if(!obj||this.closed)return;
   if(obj.type==='bye')this.cb.leave();
   else if(obj.type==='camera')this.cb.camera(!!obj.enabled);
   else if(obj.type==='done')this.cb.done();
   else if(obj.type==='ready')this.cb.ready();
   else if(obj.type==='chunk'&&['vi','en'].includes(obj.lang)&&obj.lang!==this.lang&&typeof obj.source==='string'&&typeof obj.target==='string'&&obj.target.length<1500&&obj.source.length<1500)this.cb.chunk(obj);
 }
 data(dc){
   this.dc=dc;
   dc.onopen=()=>this.open(false);
   dc.onclose=()=>{if(!this.closed&&!this.sameTab&&this.live)this.cb.leave()};
   dc.onmessage=e=>{try{this.receive(JSON.parse(e.data))}catch{}};
   if(dc.readyState==='open')this.open(false)
 }
 async begin(offer,useSTUN){
   if(offer)this.id=offer.id;
   this.host=!offer;
   if('BroadcastChannel' in window){
     this.bus=new BroadcastChannel('nd1-'+this.id);
     this.bus.onmessage=({data:d})=>{
       if(!d||d.id!==this.id||this.closed||d.who===this.sender||d.to&&d.to!==this.sender||this.peer&&this.peer!==d.who)return;
       if(d.request&&this.host&&!this.live){
         this.peer=d.who;this.bus.postMessage({id:this.id,who:this.sender,to:this.peer,accept:true});this.open(true)
       }else if(d.accept&&!this.host&&!this.live){this.peer=d.who;this.open(true)}
       else if(this.sameTab&&this.peer===d.who&&d.packet)this.receive(d.packet);
     };
     if(offer)this.bus.postMessage({id:this.id,who:this.sender,request:true})
   }
   const pc=this.pc=makePeer(useSTUN);
   pc.ontrack=e=>this.cb.track(e.track);
   pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'&&!this.closed&&!this.sameTab)this.cb.fail('Không có đường kết nối trực tiếp. Thử trên cùng Wi-Fi hoặc hai tab cùng trình duyệt.')};
   try{
     if(!offer){
       this.video=pc.addTransceiver('video',{direction:'sendrecv'}).sender;
       this.data(pc.createDataChannel('nhipdoi'));
     }else{
       pc.ondatachannel=e=>this.data(e.channel);
       await pc.setRemoteDescription(offer);
       const v=pc.getTransceivers().find(t=>t.receiver.track.kind==='video');
       if(v){v.direction='sendrecv';this.video=v.sender}
     }
     const sd=await localSDP(pc,!!offer);
     this.hasRoute=sd.sdp.includes('a=candidate:');
     const code=await pack(sd,this.lang,this.id);
     return this.host?location.origin+location.pathname+'#'+code:code
   }catch(e){if(!this.closed&&!this.live)throw e}
 }
 async connect(code){
   const d=await unpack(code);
   if(d.id!==this.id||d.type!=='answer'||d.lang===this.lang)throw Error('Mã phản hồi không thuộc cuộc gọi này.');
   if(!d.sdp.includes('a=candidate:')||!this.hasRoute)throw Error('Trình duyệt không cho phép kết nối trực tiếp. Hãy thử hai tab cùng trình duyệt.');
   await this.pc.setRemoteDescription(d)
 }
 async camera(track){
   if(!this.video||this.sameTab)throw Error('Camera dành cho cuộc gọi trực tiếp giữa hai máy.');
   await this.video.replaceTrack(track);
   this.send({type:'camera',enabled:!!track})
 }
 close(){
   if(this.closed)return;
   this.send({type:'bye'});this.closed=true;this.live=false;
   this.bus?.close();this.dc?.close();this.pc?.close()
 }
}
