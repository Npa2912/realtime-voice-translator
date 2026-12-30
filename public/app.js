import {Group} from './group.js?v=3';
import {icons,$,volume} from './ui.js';
import {Player,Interpreter,capture} from './engine.js?v=4';
import {Link} from './channel.js';
import {unpack} from './rtc.js';
const label={vi:'Tiếng Việt',en:'English'},opp=lang=>lang==='vi'?'en':'vi';
const keep=['mic','sample','swap','call','file','download'];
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
function setLang(l){
 lang=l;$('flagA').className='flag '+l;$('flagB').className='flag '+opp(l);
 $('from').textContent=label[l];$('to').textContent=label[opp(l)];
 $('privacy').textContent='AI chạy trên máy. Lần đầu tải khoảng '+(l==='vi'?'122':'93')+' MB cho chiều này.'
}
function clearLog(){
 $('rows').replaceChildren();historyRows=[];$('empty').hidden=false;$('clear').disabled=$('copy').disabled=true
}
$('swap').onclick=()=>{setLang(opp(lang));notice('')};
$('clear').onclick=clearLog;
$('original').onchange=()=>$('rows').classList.toggle('no-original',!$('original').checked);
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(historyRows.map(x=>'['+x.time+'] '+x.source+'\n'+x.target).join('\n\n'));toast('Đã sao chép hội thoại')}catch{toast('Không thể sao chép tự động trên thiết bị này.')}
};
function controls(s){
 keep.forEach(id=>$(id).disabled=!!s);
 $('idle').hidden=!!s;$('active').hidden=!s;$('timer').hidden=true;$('current').textContent='';
 $('meter').hidden=!s;$('bar').style.width='0%';
 $('mute').hidden=true;$('camera').hidden=true;$('sound').hidden=true;
 $('hint').hidden=!!s;$('receiver').textContent=s?.link?'Bên kia nghe':'Bạn nghe';
 $('stopText').textContent=s?.link?'Rời phòng':'Dừng';$('phase').textContent=s?'Đang chuẩn bị':'Sẵn sàng';
 $('intro').textContent=s?.link?'Bạn nói '+label[lang]+', đối phương nói '+label[opp(lang)]+'.':'Nói liên tục và nghe bản dịch theo từng cụm.';
 $('mute').classList.remove('off');$('timer').textContent='00:00';
 if(!s){$('gallery').replaceChildren();$('me').hidden=$('remote').hidden=true;$('me').srcObject=$('remote').srcObject=null}
}
let replay;
async function replayRow(msg){
 try{
   if(session?.player){session.player.clear();await session.player.say(msg.target,opp(msg.lang),rate());return}
   if(!replay){
     const ctx=new AudioContext({sampleRate:16000}),gain=ctx.createGain();gain.connect(ctx.destination);
     replay={ctx,gain,player:new Player(ctx,gain,fail)}
   }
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
 row.querySelector('b').textContent=(s.link?(them?(msg.speaker||'Đối phương')+' · ':'Bạn · '):'')+label[msg.lang]+' → '+label[opp(msg.lang)];
 row.querySelector('b').classList.toggle('them',them);
 row.querySelector('span').textContent=time;row.querySelector('.src').textContent=msg.source;
 row.querySelector('.dst').textContent=msg.target;row.querySelector('button').onclick=()=>replayRow(msg);
 icons(row);$('rows').append(row);historyRows.push({...msg,time});
 if(historyRows.length>300){historyRows.shift();$('rows').firstChild.remove()}
 if(end||historyRows.length===1)panel.scrollTop=panel.scrollHeight;
 if(!s.link||them){
   s.player.say(them&&msg.lang===lang?msg.source:msg.target,them?lang:opp(msg.lang),rate()).catch(e=>{if(s===session)fail(e)})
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
 if(replay){replay.player.close();replay.ctx.close();replay=null}
 if(!window.isSecureContext||!window.AudioWorkletNode||!window.WebAssembly)throw Error('Hãy mở trang bằng HTTPS hoặc localhost trong Chrome hay Edge bản mới.');
 const ctx=new AudioContext({sampleRate:16000,latencyHint:'interactive'});
 const s=session={type,ctx,gain:ctx.createGain(),muted:false};
 s.ctx.resume().catch(e=>{if(session===s)fail(e)});
 s.meter=ctx.createAnalyser();s.meter.fftSize=4096;
 s.gain.connect(s.meter);s.meter.connect(ctx.destination);s.gain.gain.value=Number($('vol').value)/100;
 s.player=new Player(ctx,s.gain,e=>{if(session===s)fail(e)});
 clearLog();notice('');return s
}
async function prepare(s){
 const playerLang=s.link?lang:opp(lang);
 const warm=s.player.render(playerLang==='vi'?'Xin chào':'Hello',playerLang);
 const e=s.engine=new Interpreter(lang,msg=>{
  if(s!==session)return;
  if(s.link)s.link.send({...msg,type:'chunk'});
  showRow(s,msg)
 },partial=>{if(s===session)$('current').textContent=partial},error=>{if(s===session)fail(error)});
 await Promise.all([warm,e.load((done,total)=>{
   if(s!==session)return;
   const pct=Math.floor(done/total*100);
   $('bar').style.width=pct+'%';$('phase').textContent=pct===100?'Đang khởi động AI':'Đang nạp gói dịch · '+pct+'%';
 })]);
 if(s!==session)return;
 $('meter').hidden=true;s.prepared=true;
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
 $('mute').hidden=!isMic;$('camera').hidden=!s.link||s.link.sameTab;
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
 },s.stream?s.gain:null);s.attached=true;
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
function groupMenu(error=''){
 popup('Gọi nhóm',menu('host','people','Tạo phòng','Lấy mã 6 số để mời mọi người.')+
  '<div class="joinField"><label for="code">Hoặc nhập mã phòng</label><input type="text" id="code" placeholder="000000" autocomplete="off" inputmode="numeric" maxlength="6" aria-label="Mã phòng 6 số"><small>Nhập đủ 6 số để tự vào phòng chờ.</small></div><div id="error" class="error" hidden></div>');
 $('host').onclick=()=>joinGroup(null);
 const input=$('code');
 input.oninput=()=>{input.value=input.value.replace(/[^0-9]/g,'').slice(0,6);if(input.value.length===6)joinGroup(input.value)};
 input.onpaste=e=>{const digits=e.clipboardData.getData('text').replace(/\D/g,'');if(digits.length===6){e.preventDefault();joinGroup(digits)}};
 if(error)panelError(error)
}
function lobby(s,members){
 if(s!==session||s.link.live)return;
 const group=s.link;
 if(!$('roster')){
  popup('Phòng chờ','<div class="codeStrip"><div><small>Mã phòng</small><strong id="roomCode"></strong></div><button class="secondary" id="copyRoom"><i data-i="copy"></i>Sao chép</button></div>'+
   '<p id="waitingText" role="status"></p><div id="roster"></div>'+
   '<div class="setup" style="grid-template-columns:1fr"><label>Bạn nói<select id="speech"><option value="vi">Tiếng Việt</option><option value="en">English</option></select></label></div>'+
   '<small class="roomTip">Micro chỉ bật sau khi chủ phòng bắt đầu và bạn đã cấp quyền.</small>'+
   (group.host?'<button id="startRoom" class="accent full" disabled>Bắt đầu</button>':'')+
   '<button class="secondary full" id="exitRoom">Rời phòng</button><div class="error" id="error" hidden></div>',()=>finish(s));
  $('roomCode').textContent=group.code;
  $('copyRoom').onclick=async e=>{const b=e.currentTarget;try{await navigator.clipboard.writeText(group.code);b.textContent='Đã sao chép'}catch{const range=document.createRange();range.selectNodeContents($('roomCode'));getSelection().removeAllRanges();getSelection().addRange(range)}};
  $('exitRoom').onclick=()=>finish(s);
  $('speech').onchange=async e=>{
   const input=e.target;input.disabled=true;
   try{await group.api('language',{lang:input.value})}catch(e){if(s===session&&!group.live)panelError(e)}
   finally{input.disabled=false}
  };
  if(group.host)$('startRoom').onclick=async e=>{
   if(s.startRequested)return;
   const b=e.currentTarget;s.startRequested=true;b.disabled=true;b.textContent='Đang bắt đầu…';
   try{await group.api('start')}catch(e){if(session===s&&!group.live){s.startRequested=false;b.disabled=false;b.textContent='Bắt đầu';panelError(e)}}
  };
  $('phase').textContent='Phòng chờ'
 }
 if(!$('speech').disabled&&document.activeElement!==$('speech'))$('speech').value=group.lang;
 const signature=members.map(p=>p.uid+p.lang).join();
 if(signature===s.members)return;
 s.members=signature;
 const n=members.length;
 $('waitingText').textContent=n+'/6 người · '+(group.host?n===1?'Đang chờ người tham gia':'Bắt đầu khi mọi người đã đủ mặt':'Đang chờ chủ phòng bắt đầu');
 if(group.host)$('startRoom').disabled=n<2||!!s.startRequested;
 $('roster').replaceChildren(...members.map((m,i)=>{
  const row=document.createElement('div'),title=document.createElement('b'),sub=document.createElement('span');
  title.textContent=(i?'Khách '+i:'Chủ phòng')+(m.uid===group.uid?' (bạn)':'');
  sub.textContent=label[m.lang];row.append(title,sub);return row
 }))
}
async function startGroup(s){
 if(session!==s)return;
 setLang(s.link.lang);hide();controls(s);$('phase').textContent='Chờ quyền micro';
 try{
  s.ctx.resume().catch(fail);
  await microphone(s);
  if(s!==session)return;
  await prepare(s);if(s!==session)return;
  await attach(s);if(s!==session)return;
  $('phase').textContent='Chờ mọi người sẵn sàng';
  await s.link.api('ready')
 }catch(e){if(s===session){finish(s);fail(e)}}
}
async function joinGroup(code){
 if(session)return;
 hide();let s;
 try{
  s=newSession('call');s.queue=[];
  s.link=new Group(lang,{
   lobby:members=>lobby(s,members),
   open:()=>startGroup(s),
   ready:()=>{if(session!==s)return;s.remoteReady=true;run(s);for(const m of s.queue)showRow(s,m,true);s.queue=[]},
   count:n=>{if(session===s)$('intro').textContent='Phòng '+s.link.code+' · '+n+' người · Bạn nói '+label[lang]},
   chunk:m=>{if(s!==session)return;if(s.started)showRow(s,m,true);else if(s.queue.length<60)s.queue.push(m)},
   done:()=>{s.remoteDone=true;if(s.localDone)waitDone(s)},
   camera:(p,on)=>{
    if(s!==session)return;
    if(!on||!p.track){p.el?.remove();p.el=null;return}
    if(!p.el){const v=p.el=document.createElement('video');v.autoplay=v.playsInline=v.muted=true;v.title=p.name;$('gallery').append(v)}
    p.el.srcObject=new MediaStream([p.track])
   },
   drop:p=>{p.el?.remove();if(session===s)toast(p.name+' đã rời phòng.')},
   leave:reason=>{if(session===s){finish(s);toast(reason)}},fail:e=>{if(session===s)fail(e)}
  });
  controls(s);$('meter').hidden=true;
  popup(code?'Đang vào phòng chờ':'Đang tạo phòng','<progress></progress>',()=>finish(s));
  await s.link.begin(code)
 }catch(e){if(s&&s!==session)return;finish(s);groupMenu(e)}
}

const check='<label class="switch"><input id="stun" type="checkbox"><span></span>Khác mạng · dùng STUN của Cloudflare</label>';
const pasteBox=(label,btn)=>'<p>'+label+'</p><textarea id="response" aria-label="'+label+'" placeholder="Dán vào đây" rows="2"></textarea><button id="submit" class="accent full">'+btn+'</button><div id="error" class="error" hidden></div>';
function panelError(e){if($('error')){$('error').hidden=false;$('error').textContent=errMsg(e)}else fail(e)}
const offline=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&location.port==='8098';
$('call').onclick=()=>{
 if(!offline)return groupMenu();
 popup('Gọi hai người',menu('host','people','Tạo phòng','Tôi nói '+label[lang]+', người kia nói '+label[opp(lang)])+menu('join','link','Nhập lời mời','Mở hoặc dán liên kết đã nhận.')+check+'<p>Hai máy gửi bản dịch trực tiếp cho nhau. Camera mặc định tắt. Có thể thử bằng hai tab cùng trình duyệt.</p>');
 $('host').onclick=()=>enter(null,$('stun').checked);
 $('join').onclick=()=>{
  const remote=$('stun').checked;popup('Tham gia phòng',pasteBox('Liên kết mời','Kiểm tra lời mời'));
  $('submit').onclick=()=>unpack($('response').value).then(d=>confirmJoin(d,remote)).catch(panelError)
 }
};
function confirmJoin(d,stun=false){
 if(d.type!=='offer')throw Error('Hãy mở liên kết mời của người tạo phòng.');
 setLang(opp(d.lang));
 popup('Bạn được mời gọi', '<p>Bạn nói <b>'+label[lang]+'</b>. Đối phương nói <b>'+label[d.lang]+'</b>. Chỉ tham gia nếu bạn biết người gửi.</p>'+check+'<p>Phòng sẽ xin quyền mic sau khi kết nối. Có thể bật camera trong cuộc gọi.</p><button id="joinNow" class="accent full">Tham gia</button>');
 $('stun').checked=stun;$('joinNow').onclick=()=>enter(d,$('stun').checked)
}
function sharePanel(s,code,host){
 const route=s.link.hasRoute;
 popup(host?'Mời người thứ hai':'Gửi mã phản hồi', '<p>'+(host?'Gửi liên kết này cho người kia, giữ trang này mở rồi dán mã họ gửi lại.':'Sao chép mã và gửi lại cho người tạo phòng. Giữ trang này mở.')+'</p>'+
 '<textarea id="share" aria-label="Thông tin ghép phòng" rows="2" readonly></textarea><button class="secondary full" id="copyLink"><i data-i="copy"></i>'+(host?'Sao chép liên kết':'Sao chép mã')+'</button>'+
 (host?'<button id="tab" class="secondary full">Mở tab thứ hai để thử</button>':'')+(!route?'<div class="error">Mạng này chưa có đường kết nối WebRTC. Bạn vẫn thử được trên hai tab cùng trình duyệt.</div>':'')+
 (host?pasteBox('Mã phản hồi','Kết nối'):'<p>Đang chờ người tạo phòng…</p>'),()=>finish(s));
 $('share').value=code;
 $('copyLink').onclick=async()=>{
   try{await navigator.clipboard.writeText(code);$('copyLink').textContent='Đã sao chép'}catch{$('share').select();$('copyLink').textContent='Nhấn Ctrl+C để sao chép'}
 };
 if(host){
   $('tab').onclick=()=>window.open(code,'_blank','noopener');
   $('submit').onclick=async()=>{
     try{
       await s.link.connect($('response').value);
       if(session===s&&$('submit')){$('submit').textContent='Đang kết nối…';$('submit').disabled=true}
     }catch(e){panelError(e)}
   }
 }
}
async function enter(d,stun){
 hide();
 let s;
 try{
   s=newSession('call');
   s.link=new Link(lang,{
    track:t=>{$('remote').srcObject=new MediaStream([t])},
    camera:value=>{$('remote').hidden=!value},
    leave:()=>{if(session===s){finish(s);toast('Người kia đã rời phòng.')}},
    fail:e=>{if(session===s)panelError(e)},
    chunk:m=>showRow(s,m,true),
    ready:()=>{s.remoteReady=true;run(s)},
    done:()=>{s.remoteDone=true;if(s.localDone)waitDone(s)},
    open:async local=>{
      if(s!==session)return;
      hide();$('phase').textContent='Đã ghép phòng';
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
      popup(local?'Hai tab đã ghép':'Đã kết nối trực tiếp','<p>Bạn nói '+label[lang]+'. Bạn sẽ nghe bản dịch từ '+label[opp(lang)]+'.</p>'+menu('live','mic','Dùng micro','Nên dùng tai nghe để tránh tiếng vọng.')+menu('clip','play','Dùng đoạn thu mẫu','Gửi lời dịch từ tệp tiếng nói có sẵn.'),()=>finish(s));
      $('live').onclick=()=>start(false);$('clip').onclick=()=>start(true)
    }
   });
   controls(s);$('phase').textContent='Đang tạo kết nối';$('meter').hidden=true;
   const code=await s.link.begin(d,stun);
   if(s===session&&!s.link.live&&code)sharePanel(s,code,!d)
 }catch(e){if(s&&s!==session)return;finish(s);fail(e)}
}
$('help').onclick=()=>popup('Dùng Nhịp Đôi', '<ol><li>Chọn chiều dịch bằng nút đổi ngôn ngữ. Bấm <b>Nghe mẫu</b> để thử với một đoạn ghi âm thật, hoặc <b>Bắt đầu nói</b> để dùng mic.</li><li>Nói tự nhiên và dùng tai nghe. Phần mềm đọc từng cụm khi bạn vẫn đang nói. Cụm ngắn, số và tên riêng có thể bị sai.</li><li>Chọn <b>Gọi nhóm → Tạo phòng</b> rồi gửi mã 6 số. Người khác nhập mã để vào phòng chờ. Chọn tiếng mình nói trong khi chờ. Phòng nhóm chỉ dùng micro. Chỉ chủ phòng được bấm <b>Bắt đầu</b>. Phòng tối đa 6 người, khóa khi bắt đầu và đóng khi chủ phòng rời đi.</li></ol><p>Mỗi máy tự dịch và chỉ gửi văn bản gốc, bản dịch và video nếu bật. Camera cần kết nối trực tiếp. Nếu mạng chặn kết nối trực tiếp, văn bản được mã hóa và chuyển tiếp tạm thời. Chỉ chia sẻ mã với người bạn tin tưởng.</p><p>Nhịp Đôi không lưu hội thoại sau khi tải lại trang. Bạn có thể sao chép tối đa 300 cụm gần nhất. Dùng Chrome hoặc Edge trên máy tính để có trải nghiệm tốt nhất.</p>');
$('download').onclick=()=>{
 popup('Giữ bản dùng ngoại tuyến','<p>Tải web và cả hai gói ngôn ngữ thành một tệp ZIP khoảng 200 MB. Sau khi giải nén, mở hướng dẫn đi kèm để chạy trên máy cá nhân.</p><p>Chế độ thử mic và dịch tệp chạy được khi mất mạng. Gọi giữa hai máy vẫn cần đường truyền.</p><button class="accent full" id="save">Tải bản đầy đủ</button><progress id="zipprogress" max="100" hidden></progress><div id="error" hidden class="error"></div>');
 $('save').onclick=async()=>{
   const b=$('save'),p=$('zipprogress');b.disabled=true;p.hidden=false;
   try{const {archive}=await import('./save.js');await archive(v=>{p.value=v;b.textContent='Đang đóng gói · '+v+'%'});b.textContent='Tải lại bản đầy đủ'}
   catch(e){panelError(e);b.textContent='Thử lại'}finally{b.disabled=false}
 }
};
function invitation(){const code=location.hash.slice(1);if(!code||session)return;if(/^\d{6}$/.test(code)){history.replaceState(null,'',location.pathname);return joinGroup(code)}if(!offline)return;history.replaceState(null,'',location.pathname);unpack(code).then(d=>confirmJoin(d)).catch(fail)}
window.addEventListener('hashchange',invitation);
if(offline)$('call').lastChild.textContent=' Gọi hai người';setLang('vi');invitation();
window.addEventListener('pagehide',()=>{finish();replay?.ctx.close()});
