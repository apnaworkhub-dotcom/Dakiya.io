export default {
 async fetch(req,env){
  const url=new URL(req.url),path=url.pathname;
  const owner=req.headers.get('oai-authenticated-user-id');
  if(path.startsWith('/v1/')){
   if(!owner)return result({error:'Sign in required'},401);
   if(req.headers.has('authorization'))return result({error:'Use the standalone server for external API access.'},403);
   return api(req,env.DB,owner);
  }
  if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405});
  if(path==='/local-prices.json'){
   const values=await getRates();
   return Response.json(values||{},{status:values?200:503,headers:{'Cache-Control':values?'public, max-age=3600':'no-store'}});
  }
  if(!['/','/index.html','/pricing','/dashboard'].includes(path))return new Response('Not found',{status:404});
  const dashboard=path==='/dashboard';
  if(dashboard&&!owner)return new Response('Sign in required',{status:401});
  const html=dashboard?workspace:regionalPage(page,req.cf?.country||req.headers.get('CF-IPCountry'));
  const nonce=crypto.randomUUID().replaceAll('-','');
  return new Response(req.method==='HEAD'?null:html.replace('<script>','<script nonce="'+nonce+'">'),{headers:{
   'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
   'Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; object-src 'none'; form-action 'self'"
  }});
 }
};
