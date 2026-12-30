import html from './home.html?raw';
import {signal} from './room';
export default {
  async fetch(req: Request, env: {DB:D1Database}) {
    const url = new URL(req.url);
    if (url.pathname === '/api/room') return signal(req,env.DB);
    if (url.pathname === '/' || url.pathname==='/index.html')
      return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'}});
    return new Response('Not found',{status:404})
  }
}
