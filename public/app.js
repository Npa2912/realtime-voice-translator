import {icons,$,volume} from './ui.js';
import {Player,Interpreter,capture} from './engine.js?v=2';
import {Link} from './channel.js';
const label={vi:'Tiếng Việt',en:'English'},opp=lang=>lang==='vi'?'en':'vi';
const keep=['from','to','mic','sample','swap','call','file','download'];
for(const id of ['download','help'])$(id).setAttribute('aria-label',$(id).textContent.trim());
let lang='vi',session=null,historyRows=[],toastTimer,modalCancel=null;
const fmt=t=>[Math.floor(t/60),Math.floor(t%60)].map(x=>String(x).padStart(2,'0')).join(':');
function notice(m=''){$('notice').hidden=!m;$('notice').textContent=m}
function toast(m){clearTimeout(toastTimer);$('toast').hidden=false;$('toast').textContent=m;toastTimer=setTimeout(()=>$('toast').hidden=true,3600)}
function popup(title,body,cancel=null){
 $('title').textContent=title;$('panel').innerHTML=body;icons($('panel'));modalCancel=cancel;
 if(!$('popup').open)$('popup').showModal()
}
function hide(){modalCancel=null;$('popup').close()}
function dismiss(){const cb=modalCancel;hide();if(cb)cb()}
$('dismiss').onclick=dismiss;$('popup').oncancel=e=>{e.preventDefault();dismiss()};
const errMsg=e=>e?.name==='NotAllowedError'?'Trình duyệt chưa cấp quyền. Hãy cho phép thiết bị trong cài đặt trang rồi thử lại.':e?.name==='NotFoundError'?'Không thấy thiết bị. Bạn có thể nghe mẫu hoặc chọn tệp.':e?.message||String(e);
function fail(e){notice(errMsg(e));console.warn(errMsg(e))}
const names={vi:{male:'Quang Huy',female:'Ngọc Lan'},en:{male:'Ryan',female:'Alba'}};
const pref=(k,defaultValue)=>{try{return localStorage.getItem('nd2.'+k)||defaultValue}catch{return defaultValue}};
const savePref=(k,v)=>{try{localStorage.setItem('nd2.'+k,v)}catch{}};
const choices={vi:pref('voice.vi','female')==='male'?'male':'female',en:pref('voice.en','male')==='female'?'female':'male'};
const listening=()=>session?.link?lang:opp(lang);
function updateVoice(){
 const l=listening();
 $('voiceLang').textContent=label[l];$('man').textContent=names[l].male;$('woman').textContent=names[l].female;
 for(const v of ['male','female'])$(v).setAttribute('aria-pressed',String(choices[l]===v));
 $('audition').disabled=!!session;
 $('audition').title='Nghe thử '+names[l][choices[l]];
}
function stopPreview(){
 if(replay){replay.player.close();replay.ctx.close().catch(()=>{});replay=null}
 $('audition').classList.remove('busy');if(!session)$('phase').textContent='Sẵn sàng';
}
for(const v of ['male','female'])$(v).onclick=()=>{
 const l=listening();
 if(choices[l]===v)return;
 choices[l]=v;savePref('voice.'+l,v);stopPreview();updateVoice();
 if(session?.started)toast('Dùng giọng '+names[l][v]+' từ cụm tiếp theo.')
};
function setLang(l,remember=false){
 lang=l;$('flagA').className='flag '+l;$('flagB').className='flag '+opp(l);
 $('from').value=l;$('to').value=opp(l);updateVoice();
 if(remember)savePref('lang',l);
 $('privacy').textContent='AI chạy trên máy. Lần đầu cần tải gói dịch và giọng đã chọn.'
}
function changeLang(l){if(session)return;stopPreview();setLang(l,true);notice('')}
$('from').onchange=()=>changeLang($('from').value);
$('to').onchange=()=>changeLang(opp($('to').value));
$('swap').onclick=()=>changeLang(opp(lang));
function makePlayer(ctx,gain,onFail){
 const p=new Player(ctx,gain,onFail);
 p.gender=l=>choices[l];
 return p;
}
function playback(){
 if(!replay){
   const ctx=new AudioContext({sampleRate:22050}),gain=ctx.createGain();gain.connect(ctx.destination);
   replay={ctx,gain,player:makePlayer(ctx,gain,fail)};
 }
 replay.gain.gain.value=$('vol').value/100;return replay;
}
$('audition').onclick=async()=>{
 if(session)return;
 if($('audition').classList.contains('busy')){stopPreview();return}
 const l=listening(),name=names[l][choices[l]];
 let p;
 try{
  notice('');p=playback();p.player.clear();
  $('audition').classList.add('busy');$('phase').textContent='Đang chuẩn bị giọng '+name;
  p.player.onprogress=n=>{if(p===replay&&!session)$('phase').textContent='Đang tải '+name+' · '+Math.round(n*100)+'%'};
  await p.ctx.resume();
  const sample=l==='vi'?'Xin chào, bạn có nghe rõ tôi không? Hẹn gặp bạn vào sáng mai.':'Hello, can you hear me clearly? See you tomorrow morning.';
  const result=await p.player.say(sample,l,rate());
  if(!result||replay!==p)return;
  $('phase').textContent='Đang nghe '+name;
  await new Promise(resolve=>setTimeout(resolve,1000*(result.duration+result.lag)+80))
 }catch(e){if(replay===p)fail(e)}
 finally{if(replay===p&&!session){$('audition').classList.remove('busy');$('phase').textContent='Sẵn sàng'}}
};
function clearLog(){
 $('rows').replaceChildren();historyRows=[];$('empty').hidden=false;$('clear').disabled=$('copy').disabled=true
}

$('clear').onclick=clearLog;
$('original').onchange=()=>$('rows').classList.toggle('no-original',!$('original').checked);
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(historyRows.map(x=>'['+x.time+'] '+x.source+'\n'+x.target).join('\n\n'));toast('Đã sao chép hội thoại')}catch{toast('Không thể sao chép tự động trên thiết bị này.')}
};
function controls(s){
 updateVoice();
 keep.forEach(id=>$(id).disabled=!!s);
 $('idle').hidden=!!s;$('active').hidden=!s;$('timer').hidden=true;$('current').textContent='';
 $('meter').hidden=!s;$('bar').style.width='0%';
 $('mute').hidden=true;$('camera').hidden=true;$('sound').hidden=true;
 $('hint').hidden=!!s;$('receiver').textContent=s?.link?'Bên kia nghe':'Bạn nghe';
 $('stopText').textContent=s?.link?'Rời phòng':'Dừng';$('phase').textContent=s?'Đang chuẩn bị':'Sẵn sàng';
 $('intro').textContent=s?.link?'Bạn nói '+label[lang]+', đối phương nói '+label[opp(lang)]+'.':'Nói liên tục và nghe bản dịch theo từng cụm.';
 $('mute').classList.remove('off');$('timer').textContent='00:00';
 $('to').setAttribute('aria-label',s?.link?'Bên kia nghe':'Bạn nghe');
 if(!s){$('me').hidden=$('remote').hidden=true;$('me').srcObject=$('remote').srcObject=null}
}
let replay;
async function replayRow(msg){
 try{
   if(session?.player){session.player.clear();await session.player.say(msg.target,opp(msg.lang),rate());return}
   playback();
   replay.player.clear();await replay.ctx.resume();replay.gain.gain.value=$('vol').value/100;
   await replay.player.say(msg.target,opp(msg.lang),rate())
 }catch(e){fail(e)}
}
function showRow(s,msg,them=false){
 if(s!==session)return;
 const time=fmt(Math.max(0,s.ctx.currentTime-(s.start||s.ctx.currentTime)));
 const panel=$('transcript'),end=panel.scrollHeight-panel.scrollTop-panel.clientHeight<58;
 $('empty').hidden=true;$('clear').disabled=$('copy').disabled=false;
 const row=document.createElement('div');row.className='row';
 row.innerHTML='<small><b></b><span></span></small><button class="replay" title="Nghe lại" aria-label="Nghe lại"><i data-i="vol"></i></button><div class="src"></div><div class="dst"></div>';
 row.querySelector('b').textContent=(s.link?(them?'Đối phương · ':'Bạn · '):'')+label[msg.lang]+' → '+label[opp(msg.lang)];
 row.querySelector('b').classList.toggle('them',them);
 row.querySelector('span').textContent=time;row.querySelector('.src').textContent=msg.source;
 row.querySelector('.dst').textContent=msg.target;row.querySelector('button').onclick=()=>replayRow(msg);
 icons(row);$('rows').append(row);historyRows.push({...msg,time});
 if(historyRows.length>300){historyRows.shift();$('rows').firstChild.remove()}
 if(end||historyRows.length===1)panel.scrollTop=panel.scrollHeight;
 if(!s.link||them){
   s.player.say(msg.target,opp(msg.lang),rate()).catch(e=>{if(s===session)fail(e)})
 }
}
function rate(){return Math.round(186*Number($('speed').value))}
$('vol').oninput=()=>{const v=Number($('vol').value);$('amount').textContent=v+'%';if(session?.gain)session.gain.gain.value=v/100;if(replay)replay.gain.gain.value=v/100};
function finish(s=session,done=false){
 if(!s||session!==s)return;
 session=null;clearInterval(s.timer);clearInterval(s.endTimer);clearInterval(s.monitor);clearTimeout(s.wait);s.detach?.();
 s.stream?.getTracks().forEach(t=>t.stop());s.video?.stop();s.link?.close();s.engine?.close();s.player?.close();
 if(s.src?.stop)try{s.src.stop()}catch{}
 s.ctx?.close().catch(()=>{});volume(0);controls(null);
 if($('popup').open)hide();
 if(done&&s.first){
  $('phase').textContent='Đã phát xong';
  $('intro').textContent='Tiếng dịch đầu tiên sau '+s.first.toFixed(1).replace('.',',')+' giây trong đoạn '+Math.round(s.duration)+' giây.'
 }
}
$('stop').onclick=()=>finish();
function newSession(type){
 if(session)finish();
 stopPreview()
 if(!window.isSecureContext||!window.AudioWorkletNode||!window.WebAssembly)throw Error('Hãy mở trang bằng HTTPS hoặc localhost trong Chrome hay Edge bản mới.');
 const ctx=new AudioContext({sampleRate:16000,latencyHint:'interactive'});
 const s=session={type,ctx,gain:ctx.createGain(),muted:false};
 s.ctx.resume().catch(e=>{if(session===s)fail(e)});
 s.meter=ctx.createAnalyser();s.meter.fftSize=4096;
 s.gain.connect(s.meter);s.meter.connect(ctx.destination);s.gain.gain.value=Number($('vol').value)/100;
 s.player=makePlayer(ctx,s.gain,e=>{if(session===s)fail(e)});
 clearLog();notice('');return s
}
async function prepare(s){
 const playerLang=s.link?lang:opp(lang);
 let vp=0,ap=0;
 const progress=()=>{
   if(s!==session||s.prepared)return;
   const pct=Math.floor((vp*.18+ap*.82)*100);
   $('bar').style.width=pct+'%';$('phase').textContent=pct===100?'Đang khởi động AI':'Đang nạp AI · '+pct+'%';
 };
 s.player.onprogress=n=>{vp=n;progress()};
 const warm=s.player.render(playerLang==='vi'?'Xin chào':'Hello',playerLang);
 const e=s.engine=new Interpreter(lang,msg=>{
  if(s!==session)return;
  if(s.link)s.link.send({...msg,type:'chunk'});
  showRow(s,msg)
 },partial=>{if(s===session)$('current').textContent=partial},error=>{if(s===session)fail(error)});
 await Promise.all([warm,e.load((done,total)=>{
   if(s!==session)return;
   ap=done/total;progress();
 })]);
 if(s!==session)return;
 $('meter').hidden=true;s.prepared=true;
 s.player.onprogress=n=>{if(session===s&&n<1)$('phase').textContent='Đang nạp giọng · '+Math.round(100*n)+'%';else if(session===s)$('phase').textContent=s.stream?(s.link?'Đã kết nối':'Đang nghe'):'Đang dịch'};
}
async function microphone(s){
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Trình duyệt không hỗ trợ mic. Thử mở bằng Chrome hoặc Edge.');
 const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
 if(s!==session){stream.getTracks().forEach(t=>t.stop());return}
 s.stream=stream;s.src=s.ctx.createMediaStreamSource(stream);
 stream.getAudioTracks()[0].onended=()=>{if(session===s){finish(s);notice('Micro đã ngắt kết nối.')}}
}
function waitDone(s){
 if(s.wait)return;
 const check=()=>{
   if(session!==s)return;
   if(s.player.pending.size||s.player.next>s.ctx.currentTime){s.wait=setTimeout(check,400);return}
   $('phase').textContent='Đã dịch xong';clearInterval(s.timer)
 };
 s.wait=setTimeout(check,600)
}
function run(s){
 if(s!==session||s.started||!s.attached||!s.prepared||!s.src||s.link&&(!s.remoteReady||!s.link.live))return;
 s.started=true;
 const isMic=!!s.stream;
 $('phase').textContent=isMic?(s.link?'Đã kết nối':'Đang nghe'):'Đang dịch';
 $('mute').hidden=!isMic;$('camera').hidden=!s.link||s.link.sameTab||s.link.relay;
 $('timer').hidden=false;
 s.start=s.ctx.currentTime;
 const buf=new Float32Array(s.meter.fftSize);
 if(!isMic)s.monitor=setInterval(()=>{
   s.meter.getFloatTimeDomainData(buf);
   if(buf.some(v=>Math.abs(v)>.004)){
     s.first=Math.max(0,s.ctx.currentTime-s.start);
     clearInterval(s.monitor);
     const dir=s.link?opp(lang):lang;
     $('intro').textContent='Tiếng dịch đầu tiên sau '+s.first.toFixed(1).replace('.',',')+' giây · '+label[dir]+' → '+label[opp(dir)];
   }
 },40);
 s.timer=setInterval(()=>{
   const t=s.ctx.currentTime-s.start;$('timer').textContent=fmt(s.duration?Math.min(s.duration,t):t)+(s.duration?' / '+fmt(s.duration):'');
 },250);
 if(!isMic)s.src.start()
}
async function attach(s){
 s.detach=await capture(s.ctx,s.src,d=>{
   if(s!==session||!s.started||s.muted)return;
   let z=0;for(const x of d)z+=x*x;
   volume(Math.sqrt(z/d.length));s.engine.feed(d)
 });s.attached=true;
}
function original(s){
 $('sound').hidden=false;
 function update(){
   s.mix.gain.value=s.original ? .19 : 0;
   $('sound').querySelector('span').textContent=s.original?'Tắt tiếng gốc':'Bật tiếng gốc'
 }
 $('sound').onclick=()=>{s.original=!s.original;update()};
 s.original=true;update()
}
async function streamFile(s,bytes){
 const decoded=await s.ctx.decodeAudioData(bytes);
 if(s!==session)return;
 s.duration=decoded.duration;
 const b=s.ctx.createBuffer(1,decoded.length+32000,16000);
 const mono=b.getChannelData(0);
 for(let k=0;k<decoded.numberOfChannels;k++){const arr=decoded.getChannelData(k);for(let j=0;j<arr.length;j++)mono[j]+=arr[j]/decoded.numberOfChannels}
 s.src=s.ctx.createBufferSource();s.src.buffer=b;
 s.mix=s.ctx.createGain();s.src.connect(s.mix);s.mix.connect(s.ctx.destination);
 s.src.onended=()=>{
   if(s!==session)return;
   $('phase').textContent='Đang phát phần cuối';volume(0);
   let n=0;
   s.endTimer=setInterval(async()=>{
     if(s!==session)return;
     if(++n<4||s.engine.queued>1||s.player.pending.size||s.player.next>s.ctx.currentTime)return;
     if(s.link){
       clearInterval(s.endTimer);s.detach?.();s.detach=null;s.localDone=true;s.link.send({type:'done'});
       $('phase').textContent='Đang nghe đối phương';
       if(s.remoteDone)waitDone(s);
       return;
     }
     if(!historyRows.length)notice('Không nhận được lời nói rõ ràng. Kiểm tra ngôn ngữ và âm lượng.');
     finish(s,true)
   },350)
 }
}
async function solo(type,file){
 let s;
 try{
   s=newSession(type);controls(s);
   if(type==='mic'){$('phase').textContent='Chờ quyền micro';await microphone(s)}
   else{
     if(file&&file.size>35*1024*1024)throw Error('Chọn tệp thử dưới 35 MB.');
     const bytes=file?await file.arrayBuffer():await (await fetch('./test'+lang+'.wav')).arrayBuffer();
     await streamFile(s,bytes)
   }
   if(session!==s)return;
   await prepare(s);if(session!==s)return;
   if(!s.stream)original(s);
   await attach(s);run(s)
 }catch(e){if(s&&s!==session)return;finish(s);fail(e)}
}
$('mic').onclick=()=>solo('mic');$('sample').onclick=()=>solo('sample');
$('file').onclick=()=>$('pick').click();$('pick').onchange=()=>{const f=$('pick').files[0];if(f)solo('file',f);$('pick').value=''};
$('mute').onclick=()=>{
 const s=session;if(!s?.stream)return;
 s.muted=!s.muted;s.stream.getAudioTracks()[0].enabled=!s.muted;s.engine.mute();volume(0);
 $('phase').textContent=s.muted?'Đã tắt mic':s.link?'Đã kết nối':'Đang nghe';
 $('mute').classList.toggle('off',s.muted);$('mute').title=s.muted?'Bật mic':'Tắt mic';$('mute').setAttribute('aria-label',$('mute').title)
};
$('camera').onclick=async()=>{
 const s=session;if(!s?.link)return;
 try{
   if(s.video){await s.link.camera(null);s.video.stop();s.video=null}
   else{
    const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:15,max:20}},audio:false});
    if(s!==session){stream.getTracks().forEach(t=>t.stop());return}
    s.video=stream.getVideoTracks()[0];await s.link.camera(s.video);$('me').srcObject=stream;
   }
   $('me').hidden=!s.video;$('camera').title=s.video?'Tắt camera':'Bật camera';$('camera').setAttribute('aria-label',$('camera').title);
 }catch(e){s.video?.stop();s.video=null;fail(e)}
};
const menu=(id,icon,title,desc)=>'<button class="menu" id="'+id+'"><i data-i="'+icon+'"></i><div>'+title+'<small>'+desc+'</small></div></button>';
function roomMenu(error=''){
 popup('Gọi hai người','<div class="gate">'+
   menu('host','people','Tạo phòng','Bạn nói '+label[lang]+'. Người kia nói '+label[opp(lang)]+'.')+
   '<label for="code">Tham gia bằng mã phòng</label><div class="joinbox"><input id="code" placeholder="Mã 6 số" inputmode="numeric" maxlength="6" autocomplete="off" aria-label="Mã phòng 6 số"><button class="accent" id="join">Vào phòng</button></div><small>Nhập đủ 6 số để tự vào phòng.</small><div class="error" id="roomError" hidden></div></div>'+
   '<p class="secondarynote">Sau khi ghép phòng, chọn micro hoặc đoạn thu mẫu. Camera mặc định tắt. Nếu không kết nối trực tiếp được, hai bên vẫn có thể nghe dịch qua kênh chuyển tiếp văn bản đã mã hóa.</p>');
 if(error){$('roomError').hidden=false;$('roomError').textContent=error}
 $('host').onclick=()=>enter(null);
 const input=$('code');
 const join=()=>{if(!/^\d{6}$/.test(input.value)){$('roomError').textContent='Vui lòng nhập đủ 6 số.';$('roomError').hidden=false;input.focus();return}enter(input.value)};
 $('join').onclick=join;
 input.oninput=()=>{input.value=input.value.replace(/\D/g,'').slice(0,6);if(input.value.length===6)join()};
 input.onkeydown=e=>{if(e.key==='Enter')join()};
 input.onpaste=e=>{const value=e.clipboardData.getData('text').replace(/\D/g,'');if(value.length===6){e.preventDefault();input.value=value;join()}}
}
$('call').onclick=()=>roomMenu();
function showCode(s,code){
 if(s!==session)return;
 popup('Mã phòng của bạn','<div id="roomcode"></div><p>Gửi 6 số này cho người bạn muốn gọi. Giữ trang này mở trong khi chờ. Mã dùng một lần và hết hạn sau 5 phút.</p><button class="accent full" id="copyCode"><i data-i="copy"></i>Sao chép mã</button><button id="tab" class="secondary full">Mở tab thứ hai để thử</button>',()=>finish(s));
 $('roomcode').textContent=code;
 $('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(code);if($('copyCode'))$('copyCode').textContent='Đã sao chép mã'}catch{const range=document.createRange();range.selectNodeContents($('roomcode'));getSelection().removeAllRanges();getSelection().addRange(range)}};
 $('tab').onclick=()=>window.open(location.pathname+'#'+code,'_blank','noopener');
 $('phase').textContent='Đang đợi người thứ hai';
}
async function enter(code){
 if(session)return;
 hide();let s;
 try{
   s=newSession('call');
   s.link=new Link(lang,{
    lang:l=>{if(s===session){setLang(l);controls(s)}},
    room:c=>showCode(s,c),
    track:t=>{if(s===session)$('remote').srcObject=new MediaStream([t])},
    camera:value=>{if(s===session)$('remote').hidden=!value},
    leave:()=>{if(session===s){finish(s);toast('Người kia đã rời phòng hoặc mất kết nối.')}},fail:e=>{if(s===session)fail(e)},
    chunk:m=>showRow(s,m,true),
    ready:()=>{s.remoteReady=true;run(s)},
    done:()=>{s.remoteDone=true;if(s.localDone)waitDone(s)},
    open:(local,relay)=>{
      if(s!==session)return;
      hide();$('phase').textContent='Đã vào phòng';
      $('meter').hidden=false;
      const start=async file=>{
        hide();s.ctx.resume().catch(fail);
        try{
         if(file)await streamFile(s,await (await fetch('./test'+lang+'.wav')).arrayBuffer());
         else await microphone(s);
         if(s!==session)return;
         if(file)s.mix.gain.value=0;
         await prepare(s);if(s!==session)return;
         await attach(s);s.link.send({type:'ready'});$('phase').textContent='Đợi người kia sẵn sàng';run(s)
        }catch(e){if(session===s){finish(s);fail(e)}}
      };
      popup('Đã vào phòng '+s.link.code,'<p>Bạn nói và nghe '+label[lang]+'. Người kia nói và nghe '+label[opp(lang)]+'.</p>'+
      '<div class="inroom"><label for="roomVoice">Giọng bạn nghe</label><select id="roomVoice"><option value="male">Nam · '+names[lang].male+'</option><option value="female">Nữ · '+names[lang].female+'</option></select></div>'+
      menu('live','mic','Dùng micro','Dùng tai nghe để tránh tiếng vọng.')+menu('clip','play','Dùng đoạn thu mẫu','Thử phiên dịch hai chiều mà không bật micro.')+
      '<p class="secondarynote">'+(local?'Hai tab cùng máy. Camera chỉ dùng giữa hai máy.':relay?'Đang chuyển tiếp văn bản đã mã hóa do mạng chặn kết nối trực tiếp. Camera tạm tắt.':'Kết nối trực tiếp giữa hai máy.')+'</p>',()=>finish(s));
      $('roomVoice').value=choices[lang];$('roomVoice').onchange=()=>{$($('roomVoice').value).click()};
      $('live').onclick=()=>start(false);$('clip').onclick=()=>start(true)
    }
   });
   controls(s);$('phase').textContent=code?'Đang vào phòng':'Đang tạo phòng';$('meter').hidden=true;
   popup(code?'Đang vào phòng':'Đang tạo phòng','<p>Đang kết nối hai thiết bị…</p><progress></progress>',()=>finish(s));
   await s.link.begin(code)
 }catch(e){if(s&&s!==session)return;finish(s);roomMenu(errMsg(e))}
}
$('help').onclick=()=>popup('Dùng Nhịp Đôi Live','<ol><li>Chọn <b>Bạn nói</b> hoặc <b>Bạn nghe</b>. Hai ngôn ngữ tự đổi chỗ. Nút ở giữa cũng đổi chiều dịch.</li><li>Chọn Nam hoặc Nữ, bấm nút phát bên cạnh để nghe thử. Bấm <b>Nghe mẫu</b> để dịch tệp mẫu, hoặc <b>Bắt đầu nói</b> để bật mic.</li><li>Trong <b>Gọi hai người</b>, tạo phòng rồi gửi mã 6 số. Máy còn lại mở cùng trang và nhập mã. Ngôn ngữ người tham gia tự đổi sang chiều ngược lại.</li><li>Hai bên đã ở trong phòng có thể chọn nguồn âm thanh và giọng mình nghe. Bạn sẽ nghe lời người kia dịch sang tiếng bạn nói. Hãy dùng tai nghe.</li></ol><p>Mic thu cả lời nói nhỏ. Sau khi nhận dạng, ứng dụng bỏ tiếng đệm và âm chưa thành từ, vẫn giữ câu trả lời ngắn như “có” hay “không”. Giọng yếu, số, tên riêng và cụm thiếu ngữ cảnh vẫn có thể bị nhận sai.</p><p>Web dùng STUN của Cloudflare để thử kết nối trực tiếp. Khi mạng chặn, văn bản gốc và bản dịch được mã hóa rồi chuyển tiếp tạm thời, không có video. Ứng dụng không gửi âm thanh mic lên máy chủ. Chỉ chia sẻ mã với người bạn biết.</p>');
$('download').onclick=()=>{
 popup('Giữ bản dùng ngoại tuyến','<p>Tải web và cả hai gói ngôn ngữ cùng bốn giọng đọc thành một tệp ZIP khoảng 280 MB. Phòng mã 6 số cần bản trực tuyến. Sau khi giải nén, mở hướng dẫn đi kèm để chạy trên máy cá nhân.</p><p>Chế độ thử mic và dịch tệp chạy được khi mất mạng. Gọi giữa hai máy vẫn cần đường truyền.</p><button class="accent full" id="save">Tải bản đầy đủ</button><progress id="zipprogress" max="100" hidden></progress><div id="error" hidden class="error"></div>');
 $('save').onclick=async()=>{
   const b=$('save'),p=$('zipprogress');b.disabled=true;p.hidden=false;
   try{const {archive}=await import('./save.js');await archive(v=>{p.value=v;b.textContent='Đang đóng gói · '+v+'%'});b.textContent='Tải lại bản đầy đủ'}
   catch(e){panelError(e);b.textContent='Thử lại'}finally{b.disabled=false}
 }
};
function invitation(){const code=location.hash.slice(1);if(!/^\d{6}$/.test(code)||session)return;history.replaceState(null,'',location.pathname);enter(code)}
window.addEventListener('hashchange',invitation);
setLang(pref('lang','vi')==='en'?'en':'vi');invitation();
window.addEventListener('pagehide',()=>{finish();stopPreview()});
