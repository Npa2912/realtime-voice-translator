export async function readPack(lang,progress=()=>{}){
 const spec=(await (await fetch('./packs.json')).json())[lang];
 const total=Object.values(spec).flat().reduce((a,b)=>a+b[1],0);
 let cache=null,done=0;
 try{cache=await caches.open('nhipdoi-packs-live')}catch{}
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
