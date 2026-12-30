import * as ort from './lib/ort.wasm.bundle.min.mjs';
import Speak from './lib/espeak-ng.js';
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = {wasm:new URL('./lib/ort-wasm-simd-threaded.wasm',import.meta.url).href};

let module,pronounce;
export async function phonemes(text, config) {
  if(!module){module=await Speak();pronounce=new module.eSpeakNGWorker()}
  if(pronounce.set_voice('',config.espeak.voice)!==0) throw Error('Không nạp được phát âm.');
  const punctuation=text.match(/[,;:!?.…]+/gu)||[];
  let next=0;
  const ptr=pronounce.convert_to_phonemes(text.trim(),true).ptr;
  const buf=module.HEAPU8;
  const ipa=new TextDecoder().decode(buf.subarray(ptr,buf.indexOf(0,ptr)))
    .replaceAll('_','').replace(/\s*\|\s*/g,()=> (punctuation[next++]?.[0]||',')+' ')
    .replace(/\s+/g,' ').trim().normalize('NFD');
  const seq=[1,0], end=text.trim().match(/[.!?]$/u)?.[0]||'.';
  for(const ch of ipa+end){
    const ids=config.phoneme_id_map[ch];
    if(ids)seq.push(...ids,0);
  }
  seq.push(2);
  return seq;
}
// Keep the ONNX graph and small tensors intact. Reconstruct larger float tensors block by block.
export function decodeWeights(source,meta) {
  const dst=new Uint8Array(meta.size),int8=new Int8Array(source.buffer,source.byteOffset,source.length);
  const bytes=new DataView(source.buffer,source.byteOffset,source.length), floats=new DataView(dst.buffer);
  let r=0,w=0;
  for(const [pos,n] of meta.spans){
    dst.set(source.subarray(r,r+pos-w),w);r+=pos-w;w=pos;
    const scales=r;r+=4*n;
    for(let k=0;k<n;k++){
      const scale=bytes.getFloat32(scales+k*4,true);
      for(let j=0;j<64;j++,w+=4)floats.setFloat32(w,scale*int8[r++],true);
    }
  }
  if(source.length-r!==dst.length-w)throw Error('Dữ liệu giọng đọc không khớp.');
  dst.set(source.subarray(r),w);return dst;
}
export async function init(weights,meta) {
  const session=await ort.InferenceSession.create(decodeWeights(weights,meta),{executionProviders:['wasm'],graphOptimizationLevel:'all',enableCpuMemArena:false,enableMemPattern:false});
  const config=meta.config;
  const big=(values,dims)=>new ort.Tensor('int64',BigInt64Array.from(values,n=>BigInt(n)),dims);
  return {close:()=>session.release(),async say(text,gender,rate){
    const seq=await phonemes(text,config);
    if(seq.length<5)throw Error('Không có từ để đọc.');
    const inf=config.inference;
    const feed={input:big(seq,[1,seq.length]),input_lengths:big([seq.length],[1]),
      scales:new ort.Tensor('float32',Float32Array.of(inf.noise_scale,Math.max(.52,Math.min(1.45,(config.num_speakers>1?(gender==='male'?224:210):186)/rate)),inf.noise_w),[3])};
    if(config.num_speakers>1)feed.sid=big([gender==='male'?2:0],[1]);
    const res=await session.run(feed);
    const wav=res[session.outputNames[0]].data;
    let start=0,end=wav.length,peak=0;
    while(start<end&&Math.abs(wav[start])<.003)start++;
    while(end>start&&Math.abs(wav[end-1])<.003)end--;
    if(start===end)throw Error('Không có tín hiệu từ bộ đọc.');
    const pcm=wav.slice(Math.max(0,start-450),Math.min(wav.length,end+900));
    for(let i=0;i<pcm.length;i++)peak=Math.max(peak,Math.abs(pcm[i]));
    const gain=Math.min(4,.94/Math.max(.001,peak));
    for(let i=0;i<pcm.length;i++)pcm[i]*=gain*Math.min(1,i/80,(pcm.length-1-i)/120);
    return {pcm,rate:config.audio.sample_rate};
  }};
}
