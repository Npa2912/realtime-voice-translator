export const waitFor=(predicate,limit=10000)=>new Promise((resolve,reject)=>{
 let start=Date.now();
 const poll=()=>{
   if(predicate())resolve();
   else if(Date.now()-start>limit)reject(Error('Không kết nối được hai máy. Kiểm tra mạng và thử lại.'));
   else setTimeout(poll,60);
 };poll()
});
export function makePeer(stun=false){
 return new RTCPeerConnection({iceServers:stun?[{urls:'stun:stun.cloudflare.com:3478'}]:[],bundlePolicy:'max-bundle'})
}
export async function localSDP(pc,answer=false){
 await pc.setLocalDescription(answer?await pc.createAnswer():await pc.createOffer());
 await waitFor(()=>pc.iceGatheringState==='complete',12000).catch(()=>{});
 return pc.localDescription;
}
export async function pack(sdp,lang,id){
 const data=new Blob([JSON.stringify({type:sdp.type,sdp:sdp.sdp,lang,id})]);
 const buf=await new Response(data.stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
 return btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('/','_').replaceAll('+','-').replace(/=+$/,'');
}
export async function unpack(str){
 try{
  const s=str.trim().split('#').pop().replaceAll('_','/').replaceAll('-','+');
  if(s.length>28000)throw Error();
  const data=new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))]);
  const reader=data.stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks=[];let length=0;
  while(true){const {value,done}=await reader.read();if(done)break;if((length+=value.length)>65536){await reader.cancel();throw Error()}chunks.push(value)}
  const d=JSON.parse(await new Blob(chunks).text());
  if(!['offer','answer'].includes(d.type)||!['vi','en'].includes(d.lang)||typeof d.sdp!=='string'||!d.sdp.startsWith('v=0')||typeof d.id!=='string'||d.id.length!==36)throw Error();
  return d;
 }catch{throw Error('Mã không hợp lệ. Hãy sao chép lại đầy đủ.')}
}
