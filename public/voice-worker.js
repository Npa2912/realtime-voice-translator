import Speak from './lib/espeak-ng.js';
const ready = Speak().then(module => new module.eSpeakNGWorker());
self.onmessage = async ({data}) => {
  const {id, text, lang, rate} = data;
  try {
    const synth = await ready;
    if(synth.set_voice('',lang==='vi'?'vi':'en-us')!==0)throw Error('Không tìm thấy giọng đọc');
    synth.set_rate(rate);
    const pieces = [];
    let length=0;
    synth.synthesize(text, (samples) => {
      if(samples.length){pieces.push(samples);length+=samples.length}
      return 0;
    });
    const pcm = new Float32Array(length);
    let offset=0;
    for(const arr of pieces)for(const n of arr)pcm[offset++]=n/32768;
    let end=length;
    while(end>0&&Math.abs(pcm[end-1])<.002)end--;
    if(!end) throw Error('Bộ đọc không tạo được âm thanh');
    self.postMessage({id,pcm:pcm.subarray(0,Math.min(end+450,length)),rate:synth.get_samplerate()},[pcm.buffer]);
  }catch(e){self.postMessage({id,error:e.message||String(e)})}
};
