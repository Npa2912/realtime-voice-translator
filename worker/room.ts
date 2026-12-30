const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'}});
const message=(error:string,status=400)=>json({error},status);
const absent=()=>message('Phòng đã đóng, hết hạn hoặc mã chưa đúng.',404);
const randomCode=()=>String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
export async function signal(req:Request,db:D1Database){
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return message('Yêu cầu không hợp lệ.',405);
 if(Number(req.headers.get('content-length'))>96000)return message('Dữ liệu quá lớn.',413);
 try{
  const str=await req.text();
  if(str.length>96000)return message('Dữ liệu quá lớn.',413);
  const {action,code,token,uid,key,lang,payload,to,after}=JSON.parse(str);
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
  }
  const ttl=now+100;
  const capacity=6;
  const language=['vi','en'].includes(lang);
  if(action==='create'||action==='join'){
   if(!language||typeof uid!=='string'||!/^[a-f0-9-]{36}$/.test(uid)||uid===token||
      typeof key!=='string'||!/^[A-Za-z0-9+/]{87}=$/.test(key))return message('Thông tin không hợp lệ.');
   try{
    await crypto.subtle.importKey('raw',Uint8Array.from(atob(key),c=>c.charCodeAt(0)),{name:'ECDH',namedCurve:'P-256'},false,[]);
   }catch{return message('Khóa không hợp lệ.')}
   await db.batch([q('DELETE FROM meetings WHERE expires<=?',now),q('DELETE FROM attempts WHERE expires<=?',now),q('DELETE FROM deliveries WHERE expires<=?',now)]);
   if(action==='create'){
    for(let i=0;i<6;i++){
     const c=randomCode();
     const result=await db.batch([
      q('INSERT OR IGNORE INTO meetings(code,host,expires) VALUES(?,?,?)',c,uid,ttl),
      q('INSERT INTO attendees(room,uid,token,pub,lang,seen) SELECT code,?,?,?,?,? FROM meetings WHERE code=? AND host=?',uid,token,key,lang,now,c,uid)
     ]);
     if(result[0].meta.changes)return json({code:c});
    }
    return message('Thử tạo lại phòng.',503)
   }
   const res=await run(`INSERT INTO attendees(room,uid,token,pub,lang,seen)
    SELECT code,?,?,?,?,? FROM meetings WHERE code=? AND started=0 AND expires>?
    AND (SELECT count(*) FROM attendees WHERE room=? AND seen>?)<?`,uid,token,key,lang,now,code,now,code,now-100,capacity);
   if(!res.meta.changes){
    const m=await one('SELECT started FROM meetings WHERE code=? AND expires>?',code,now);
    return m?message(m.started?'Cuộc gọi đã bắt đầu. Phòng đã khóa.':'Phòng đã đủ 6 người.',409):absent()
   }
   return json({code})
  }
  const me=await one(`SELECT a.uid,a.seen,a.ready,m.host,m.started,m.expires FROM attendees a JOIN meetings m ON m.code=a.room
   WHERE a.room=? AND a.token=? AND a.seen>? AND m.expires>?`,code,token,now-100,now);
  if(!me)return absent();
  const owner=me.host===me.uid;
  if(action==='close'){
   if(owner)await run('DELETE FROM meetings WHERE code=? AND host=?',code,me.uid);
   else await run('DELETE FROM attendees WHERE room=? AND token=?',code,token);
   return json({ok:true})
  }
  if(action==='start'){
   if(!owner)return message('Chỉ chủ phòng mới được bắt đầu.',403);
   const r=await run(`UPDATE meetings SET started=1 WHERE code=? AND host=? AND
    EXISTS(SELECT 1 FROM attendees WHERE room=? AND uid<>? AND seen>?)`,code,me.uid,code,me.uid,now-100);
   return r.meta.changes?json({ok:true}):message('Đợi ít nhất một người tham gia.',409)
  }
  if(action==='language'&&language){
   const r=await run('UPDATE attendees SET lang=? WHERE token=? AND room=? AND EXISTS(SELECT 1 FROM meetings WHERE code=? AND started=0)',lang,token,code,code);
   return r.meta.changes?json({ok:true}):message('Phòng đã bắt đầu.',409)
  }
  if(action==='poll'){
   if(!Number.isSafeInteger(after)||after<0)return absent();
   if(now-me.seen>=18){
    await run('UPDATE attendees SET seen=? WHERE room=? AND token=?',now,code,token);
    if(owner)await db.batch([q('UPDATE meetings SET expires=? WHERE code=? AND host=?',ttl,code,me.uid),
      q('DELETE FROM attendees WHERE room=? AND seen<=?',code,now-100),
      q('DELETE FROM deliveries WHERE room=? AND expires<=?',code,now)])
   }
   const members=await q('SELECT uid,lang,ready,pub FROM attendees WHERE room=? AND seen>? ORDER BY seat',code,now-100).all();
   const packets=me.started?(await q('SELECT id,src,packet FROM deliveries WHERE room=? AND dest=? AND id>? AND expires>? ORDER BY id LIMIT 40',code,me.uid,after,now).all()).results:[];
   return json({members:members.results,host:me.host,started:!!me.started,packets})
  }
  if(!me.started)return message('Hãy chờ chủ phòng bắt đầu.',403);
  if(action==='ready'){
   await run('UPDATE attendees SET ready=1 WHERE room=? AND token=?',code,token);
   return json({ok:true})
  }
  if(action==='send'){
   if(typeof to!=='string'||to===me.uid||typeof payload!=='string'||payload.length<40||payload.length>80000||!/^[a-zA-Z0-9+/=]+$/.test(payload))return message('Gói tin không hợp lệ.');
   await run('INSERT INTO deliveries(room,src,dest,packet,expires) SELECT room,?,uid,?,? FROM attendees WHERE room=? AND uid=? AND seen>?',me.uid,payload,now+60,code,to,now-100);
   return json({ok:true})
  }
  return absent()
 }catch{return message('Không liên lạc được với phòng. Hãy thử lại.',503)}
}
