const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'}});
const message=(error:string,status=400)=>json({error},status);
const absent=()=>message('Mã phòng không đúng, đã được dùng hoặc hết hạn.',404);
const randomCode=()=>String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
export async function signal(req:Request,db:D1Database){
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return message('Yêu cầu không hợp lệ.',405);
 if(Number(req.headers.get('content-length'))>44000)return message('Dữ liệu quá lớn.',413);
 try{
  const str=await req.text();
  if(str.length>44000)return message('Dữ liệu quá lớn.',413);
  const {action,code,token,payload,after}=JSON.parse(str);
  const now=Math.floor(Date.now()/1000);
  if(typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token))return absent();
  if(action!=='create'&&!(typeof code==='string'&&/^\d{6}$/.test(code)))return absent();
  const q=(sql:string,...args:any[])=>db.prepare(sql).bind(...args);
  const run=(sql:string,...args:any[])=>q(sql,...args).run();
  const one=(sql:string,...args:any[])=>q(sql,...args).first<any>();
  if(action==='create'||action==='join'){
   const ip=req.headers.get('CF-Connecting-IP')||'local';
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip+':'+Math.floor(now/60)));
   const key=Array.from(new Uint8Array(hash).slice(0,16)).join('.');
   const limit=await one('INSERT INTO attempts(key,total,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET total=total+1 RETURNING total',key,now+65);
   if(limit.total>25)return message('Bạn đã thử nhiều lần. Hãy đợi một phút rồi thử lại.',429);
   if(action==='create'||Math.random()<.1)await db.batch([q('DELETE FROM rooms WHERE expires<=?',now),q('DELETE FROM attempts WHERE expires<=?',now),q('DELETE FROM signals WHERE expires<=?',now)]);
  }
  if(action==='create'||action==='answer'){
   if(!payload||typeof payload.sdp!=='string'||payload.sdp.length>28000||!['vi','en'].includes(payload.lang)||typeof payload.key!=='string'||payload.key.length!==88)return message('Mã kết nối không hợp lệ.');
   const encoded=JSON.stringify({sdp:payload.sdp,key:payload.key,lang:payload.lang});
   if(action==='create'){
    for(let i=0;i<6;i++){
     const c=randomCode();
     const save=await run('INSERT OR IGNORE INTO rooms(code,owner,offer,expires) VALUES(?,?,?,?)',c,token,encoded,now+300);
     if(save.meta.changes)return json({code:c});
    }
    return message('Chưa tạo được phòng. Thử lại sau.',503)
   }
   const save=await run('UPDATE rooms SET answer=?,guest=?,expires=? WHERE code=? AND guest IS NULL AND owner<>? AND expires>?',encoded,token,now+300,code,token,now);
   return save.meta.changes?json({ok:true}):absent()
  }
  if(action==='join'){
   const room=await one('SELECT offer FROM rooms WHERE code=? AND guest IS NULL AND expires>?',code,now);
   return room?json(JSON.parse(room.offer)):absent()
  }
  if(action==='wait'){
   const room=await one('SELECT answer FROM rooms WHERE code=? AND owner=? AND expires>?',code,token,now);
   return room?json({answer:room.answer?JSON.parse(room.answer):null}):absent()
  }
  if(action==='close'){
   await db.batch([q('DELETE FROM signals WHERE room=? AND EXISTS(SELECT 1 FROM rooms WHERE code=? AND (owner=? OR guest=?))',code,code,token,token),q('DELETE FROM rooms WHERE code=? AND (owner=? OR guest=?)',code,token,token)]);
   return json({ok:true})
  }
  // For networks blocking peer-to-peer transport, only short-lived encrypted packets are queued.
  if(action!=='send'&&action!=='receive')return absent();
  const room=await one('SELECT owner,guest,expires FROM rooms WHERE code=? AND (owner=? OR guest=?) AND guest IS NOT NULL AND expires>?',code,token,token,now);
  if(!room)return absent();
  if(room.expires-now<180)await run("UPDATE rooms SET expires=?,offer='',answer='' WHERE code=? AND owner=?",now+300,code,room.owner);
  if(action==='send'){
   if(typeof payload!=='string'||payload.length<40||payload.length>15000||!/^[a-zA-Z0-9+/=]+$/.test(payload))return message('Gói tin không hợp lệ.');
   const recipient=room.owner===token?room.guest:room.owner;
   await run('INSERT INTO signals(room,destination,ciphertext,expires) VALUES (?,?,?,?)',code,recipient,payload,now+45);
   return json({ok:true})
  }
  if(!Number.isSafeInteger(after)||after<0)return absent();
  const packets=await q('SELECT id,ciphertext FROM signals WHERE room=? AND destination=? AND id>? AND expires>? ORDER BY id LIMIT 12',code,token,after,now).all();
  if(after&&packets.results.length)await run('DELETE FROM signals WHERE room=? AND destination=? AND id<=?',code,token,after);
  return json({packets:packets.results})
 }catch{return message('Không liên lạc được với phòng. Hãy thử lại.',503)}
}
