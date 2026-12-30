// Keep short replies and words carrying meaning. Reject isolated hesitation sounds.
const filler={
  vi:/^(?:ờ+|ừm+|ừ+m*ờ+|ờm+|ừhm+|ưm+|à+|àh+|ừmm+|ừh+|hừm+|uh+|um+|h?m{2,}|ờờ+)$/iu,
  en:/^(?:u+h+|u+m+|ah+|er+m*|h+m+|m{2,}|eh+|uhm+|uh+uh+)$/i
};
// Filter non-lexical fragments after recognition. The microphone has no volume cutoff.
function isCandidate(token){
 if(!token||/^(?:\[(?:unk|noise|silence|music)\]|<(?:unk|noise|sil)>|[^\p{L}\p{N}]+)$/iu.test(token))return false;
 if(/[\p{L}][-‐‑]$/u.test(token))return false;
 return true;
}
function hasWord(token,lang){
 const t=token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
 if(lang==='vi'&&/^(?:b|ch?|d|đ|g[h]?|h|kh?|l|m|n(?:g[h]?|h)?|ph?|qu|r|s|t[hr]?|v|x)$/u.test(t))return false;
 if(lang==='en'&&/^(?:[bcdfghjklmnpqrstvwxz]|th|sh|ch|wh|st|tr|br|fr|pr|str)$/u.test(t))return false;
 return true;
}
export function clean(text,lang){
 const words=text.normalize('NFC').trim().split(/\s+/u).filter(isCandidate);
 if(!words.some(w=>hasWord(w,lang)&&!filler[lang].test(w)))return '';
 if(lang==='vi'&&words.every(w=>/^(?:à+|ờ+|ừm+|um+|àh+|ừh+|ư+|ơ+|a+|u+|ô+|ờm+|hm+|hừm+)[.,?!…]*$/iu.test(w)))return '';
 return words.filter((w,i)=>{
   const t=w.replace(/[.,!?:;…]/gu,'');
   if(!t)return false;
   if(lang==='vi'&&/^à$/i.test(t)&&i===words.length-1&&i>0&&words.slice(0,i).some(x=>!filler.vi.test(x)))return true;
   if(lang==='vi'&&words.length===1&&/^(ư|ơ|a|ô|ờ|ừm)$/iu.test(t))return false;
   return !filler[lang].test(t)
 }).join(' ');
}
const terms={
 vi:['họp trực tuyến','cùng nhau','sản phẩm thủ công','hàng hóa','sản phẩm mới','bao giờ','sản phẩm này','sản phẩm của','tất cả mọi người','tất cả chúng ta','các bạn','các anh chị','xin chào mọi người','gửi cho tôi','các vấn đề','làm việc','quản lý dự án','an toàn thông tin','kết quả tìm kiếm','họp trực tiếp','cuộc họp','bắt đầu','kết thúc','chia sẻ màn hình','màn hình','tài liệu','kế hoạch','dự án','thành phố hồ chí minh','ngày mai','sáng mai','chiều nay','việt nam','tiếng việt','tiếng anh','trí tuệ nhân tạo','bạn có thể','có nghe rõ','nghe thấy','làm ơn','cảm ơn','thời gian thực','kết nối','phần mềm','bao nhiêu','chúng ta','chúng tôi','được không'],
 en:['stay at home','turn off','turn on','pick up','let me know','look into','of course','new york','united states','united kingdom','viet nam','ho chi minh city','thank you','a lot of','as soon as','would like to','could you','can you','are going to','going to','at the moment','in the morning','in the afternoon','next week','this morning','this afternoon','right now','real time','artificial intelligence','share my screen','share your screen','online meeting','see you','a few','how much','how many','good morning','good evening','credit card','have to','need to','do not','can not','look forward to','a number of','in order to','because of','for example']
};
export function safeCut(words,n,stable,lang){
 if(!n)return n;
 for(let i=Math.max(0,n-5);i<n;i++){
   for(const term of terms[lang]){
     const j=i+term.split(' ').length;
     if(j<=n)continue;
     const part=words.slice(i,j).join(' ').toLowerCase();
     if(part===term)return j<=stable?j:(i>=4?i:0);
     if(j>words.length&&term.startsWith(part+' '))return i>=4?i:0;
   }
 }
 return n
}
export function forTranslation(text,lang){
 let s=text[0].toUpperCase()+text.slice(1);
 const proper=lang==='vi'?['Việt Nam','Hà Nội','Hồ Chí Minh','Đà Nẵng','Nhật Bản','Hoa Kỳ','tiếng Anh','tiếng Việt','tiếng Nhật']:['English','Vietnamese','Vietnam','Japan','Hanoi','Ho Chi Minh City','New York','United States','Japanese','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday','I'];
 for(const term of proper)s=s.replace(new RegExp('(^|\\s)'+term+'(?=\\s|$)','giu'),(_,before)=>before+(before?term:term[0].toUpperCase()+term.slice(1)));
 if((lang==='en'?/^(?:are you|do you|did you|how|what|when|where|why|who|could you|can you|will you|would you)\b/i:/ (?:được không|phải không|đúng không|ở đâu|bao giờ|thế nào|bao nhiêu|chưa)$/i).test(s)&&!/[?!.]$/.test(s))s+='?';
 return s
}
// Use longer-context translations only when the audible prefix is unchanged.
export function continuation(before,complete){
 if(!before||!complete)return '';
 const words=s=>s.trim().split(/\s+/u);
 const norm=s=>s.normalize('NFC').toLowerCase().replace(/^[\p{P}]+|[\p{P}]+$/gu,'');
 const old=words(before), now=words(complete);
 if(now.length<=old.length||old.some((word,i)=>norm(word)!==norm(now[i])))return '';
 return now.slice(old.length).join(' ').replace(/^[,;:.\s]+/u,'')
}
