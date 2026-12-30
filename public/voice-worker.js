import {init} from './neural.js';
import {readPack} from './loader.js';
let previous='',model,config,queue=Promise.resolve();
async function run({id,text,lang,rate,gender}){
 try{
   const key=lang==='vi'?'vi':gender==='female'?'alba':'ryan';
   if(previous!==key){
     if(model)await model.close();
     model=null;previous='';
     config??=await (await fetch('./voices.json')).json();
     const {weights}=await readPack('tts-'+key,(done,total)=>self.postMessage({progress:done/total,id}));
     model=await init(new Uint8Array(await new Blob(weights).arrayBuffer()),config[key]);
     previous=key;
   }
   const data=await model.say(text,gender,rate);
   self.postMessage({id,...data},[data.pcm.buffer]);
 }catch(e){self.postMessage({id,error:e.message||String(e)})}
}
self.onmessage=({data})=>{queue=queue.then(()=>run(data))};
