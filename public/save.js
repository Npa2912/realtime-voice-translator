import {Zip,ZipPassThrough,strToU8} from './lib/fflate.js';
export async function archive(onProgress){
 const assets=await (await fetch('./assets.json')).json();
 const spec=await (await fetch('./packs.json')).json();
 const paths=[...assets,'assets.json',...Object.values(spec).flatMap(s=>Object.values(s).flat().map(([f])=>'packs/'+f))];
 let result=[],err;
 const zip=new Zip((e,chunk)=>{if(e)err=e;else result.push(chunk)});
 const add=(name,data)=>{const entry=new ZipPassThrough('Nhip-Doi/'+name);zip.add(entry);entry.push(data,true);if(err)throw err};
 const note='NHỊP ĐÔI · Bản ngoại tuyến\r\n\r\nGiải nén trước khi chạy. Cần trình duyệt Chrome hoặc Edge và Python 3.\r\nMở cửa sổ dòng lệnh ngay trong thư mục có index.html.\r\nWindows: py -m http.server 8098 --bind 127.0.0.1\r\nmacOS/Linux: python3 -m http.server 8098 --bind 127.0.0.1\r\nMở http://127.0.0.1:8098 trong trình duyệt. Giữ cửa sổ dòng lệnh mở, nhấn Ctrl+C khi xong.\r\nKhông cần khóa API, không tải mô hình bên ngoài. Dịch bằng mic và tệp chạy không cần mạng. Cuộc gọi trực tiếp yêu cầu kết nối mạng giữa hai máy. Nếu cả hai đều dùng bản ngoại tuyến, hãy mở cùng cổng 8098. Xem credits.html để biết nguồn và giấy phép.';
 add('HUONG-DAN.txt',strToU8(note));
 for(let i=0;i<paths.length;i++){
   const url=paths[i],r=await fetch('./'+url);
   if(!r.ok)throw Error('Không tải được '+url);
   const a=await r.arrayBuffer();
   if(url.startsWith('packs/')){
     const [,size,hash]=Object.values(spec).flatMap(s=>Object.values(s).flat()).find(([f])=>url==='packs/'+f);
     if(a.byteLength!==size||[...new Uint8Array(await crypto.subtle.digest('SHA-256',a))].map(v=>v.toString(16).padStart(2,'0')).join('')!==hash)throw Error('Tệp tải chưa đủ, hãy thử lại.');
   }
   add(url,new Uint8Array(a));onProgress(Math.round((i+1)/paths.length*100))
 }
 zip.end();if(err)throw err;
 const url=URL.createObjectURL(new Blob(result,{type:'application/zip'}));
 const link=document.createElement('a');link.href=url;link.download='Nhip-Doi.zip';link.click();setTimeout(()=>URL.revokeObjectURL(url),90000)
}
