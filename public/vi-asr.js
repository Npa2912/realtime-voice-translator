// The recognizer only reads local model files in the worker's in-memory filesystem.
function normalize(path){
 const abs=path.startsWith('/'),out=[];
 for(const name of path.split('/')){
  if(!name||name==='.')continue;
  if(name==='..'){if(out.length&&out.at(-1)!=='..')out.pop();else if(!abs)out.push(name)}
  else out.push(name);
 }
 return (abs?'/':'')+out.join('/')||'.'
}
self.memPaths={
 normalize,isAbsolute:p=>p.startsWith('/'),join:(...p)=>normalize(p.join('/')),
 dirname:p=>normalize(p).split('/').slice(0,-1).join('/')||(p.startsWith('/')?'/':'.'),
 basename:p=>normalize(p).split('/').at(-1),
 posix:{
  resolve:(...ps)=>normalize(ps.reduce((a,p)=>p.startsWith('/')?p:a+'/'+p,'/')),
  relative:(a,b)=>{const x=normalize(a).split('/'),y=normalize(b).split('/');while(x.length&&x[0]===y[0]){x.shift();y.shift()}return Array(x.length).fill('..').concat(y).join('/')||'.'}
 }
};
importScripts('./lib/sherpa.js','./lib/sherpa-api.js');
let recognizer,stream,current='';
async function init(parts){
 const response=await fetch(new URL('./lib/sherpa-wasm.bin',location.href));
 if(!response.ok)throw Error('Không tải được bộ nhận dạng tiếng Việt.');
 const wasmBinary=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const M=await Module({wasmBinary:new Uint8Array(wasmBinary),locateFile:name=>new URL('./lib/'+name,location.href).href});
 const paths=[];
 for(const name of ['encoder','decoder','joiner','tokens']){
   const p='/'+name+(name==='tokens'?'.txt':'.onnx');
   paths.push(p);
   const file=M.FS.open(p,'w');
   for(const a of parts[name]) M.FS.write(file,new Uint8Array(a),0,a.byteLength);
   M.FS.close(file);
 }
 recognizer=createOnlineRecognizer(M,{
  featConfig:{sampleRate:16000,featureDim:80},
  modelConfig:{transducer:{encoder:paths[0],decoder:paths[1],joiner:paths[2]},tokens:paths[3],debug:0,numThreads:1,provider:'cpu',modelType:'zipformer2'},
  decodingMethod:'greedy_search',enableEndpoint:1,rule1MinTrailingSilence:2.4,rule2MinTrailingSilence:.68,rule3MinUtteranceLength:55
 });
 paths.forEach(p=>M.FS.unlink(p));
 stream=recognizer.createStream();
 self.postMessage({ready:true});
}
self.onmessage=async({data:d})=>{
 try{
  if(d.parts){await init(d.parts);return}
  if(d.reset){stream.free();stream=recognizer.createStream();current='';return}
  stream.acceptWaveform(16000,d.audio);
  let last=false;
  while(recognizer.isReady(stream)){
   recognizer.decode(stream);
   current=recognizer.getResult(stream).text.trim().toLowerCase();
   if(recognizer.isEndpoint(stream)){recognizer.reset(stream);last=true;break}
  }
  self.postMessage({partial:current,last,epoch:d.epoch});
  if(last)current='';
 }catch(e){self.postMessage({error:e.message||String(e)})}
}
