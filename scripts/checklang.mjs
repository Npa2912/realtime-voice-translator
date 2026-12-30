import {clean,safeCut,forTranslation} from '../public/language.js';
import assert from 'node:assert/strict';
for(const [a,b,l] of [['à ờ ừm','','vi'],['ờ tôi ở nhà','tôi ở nhà','vi'],['à tôi muốn ờ chia sẻ màn hình','tôi muốn chia sẻ màn hình','vi'],['bạn về rồi à','bạn về rồi à','vi'],['vâng','vâng','vi'],['ừ','ừ','vi'],['không','không','vi'],['uh um ah hmm','','en'],['um can you uh help me','can you help me','en'],['no','no','en'],['a meeting','a meeting','en']])assert.equal(clean(a,l),b);
assert.equal(safeCut('i want to share my screen'.split(' '),5,6,'en'),6);
assert.equal(safeCut('tôi muốn chia sẻ màn hình'.split(' '),4,6,'vi'),6);
assert.equal(forTranslation('can you speak vietnamese','en'),'Can you speak Vietnamese?');
assert.equal(forTranslation('bạn nói tiếng anh được không','vi'),'Bạn nói tiếng Anh được không?');
console.log('15 checks passed')
import {continuation} from '../public/language.js';
assert.equal(continuation('Chào bạn.','Chào bạn, hẹn gặp lại.'),'hẹn gặp lại.');
assert.equal(continuation('Xin chào','Tạm biệt bạn!'),'');
for(const [input,want,lang] of [
 ['ng','', 'vi'], ['ờ ch-','', 'vi'], ['[noise] à ờ','', 'vi'], ['ừm vâng','vâng','vi'],
 ['à tôi nghe rõ','tôi nghe rõ','vi'], ['không','không','vi'], ['có','có','vi'], ['đi','đi','vi'],
 ['ừ','ừ','vi'], ['dạ','dạ','vi'], ['ở','ở','vi'], ['ừm ừm','', 'vi'], ['0','0','vi'],
 ['[unk]','', 'en'], ['[noise] um sh','', 'en'], ['he-','', 'en'], ['yes','yes','en'],
 ['no','no','en'], ['OK','OK','en'], ['I','I','en'], ['a meeting','a meeting','en'],
 ['uh okay','okay','en'], ['hi','hi','en'], ['...','', 'en']
])assert.equal(clean(input,lang),want,input);
console.log('Short replies and unrecognizable fragments passed');
assert.equal(clean('à u','vi'),'');
assert.equal(clean('khu vực u','vi'),'khu vực u');

assert.equal(clean('kế hoạch b','vi'),'kế hoạch b');
assert.equal(clean('vitamin c','en'),'vitamin c');
