const json = (body, status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default {async fetch(request,env) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/enquiry') return env.ASSETS.fetch(request);
  if (request.method !== 'POST') return json({ok:false},405);
  if (request.headers.get('Origin') !== url.origin) return json({ok:false},403);
  if (!env.GOOGLE_ENQUIRY_URL || !env.SSM_ENQUIRY_SECRET) return json({ok:false},503);
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(env.GOOGLE_ENQUIRY_URL.trim())) return json({ok:false},503);
  if (!(request.headers.get('Content-Type')||'').startsWith('application/json')) return json({ok:false},415);
  if (Number(request.headers.get('Content-Length'))>24000) return json({ok:false},413);
  let d;
  try {
    const reader=request.body.getReader();const parts=[];let size=0;
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>24000){await reader.cancel();return json({ok:false},413);}parts.push(value);}
    const buf=new Uint8Array(size);let pos=0;for(const part of parts){buf.set(part,pos);pos+=part.byteLength;}
    d=JSON.parse(new TextDecoder().decode(buf));
  } catch {return json({ok:false},400);}
  if (!d || typeof d!=='object' || Array.isArray(d)) return json({ok:false},400);
  const max={name:150,email:254,business:200,industry:40,goal:4000,reference:36};
  const data={};
  for(const [k,n] of Object.entries(max)){if(typeof d[k]!=='string'||!d[k].trim()||d[k].trim().length>n)return json({ok:false},400);data[k]=d[k].trim();}
  if(d.website || !['Real estate','Automobile','Other'].includes(data.industry)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(data.reference))return json({ok:false},400);
  try {
    const r=await fetch(env.GOOGLE_ENQUIRY_URL.trim(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,secret:env.SSM_ENQUIRY_SECRET}),redirect:'follow',signal:AbortSignal.timeout(25000)});
    const result=await r.json();
    if(!r.ok||result.ok!==true)return json({ok:false},502);
    let emailSent=false;
    if(result.duplicate!==true){
      try {
        await env.LEAD_EMAIL.send({
          from:{email:'contact@smartservemedia.in',name:'Smart Serve Media'},
          to:'smartservemedia@gmail.com',
          replyTo:data.email,
          subject:'New website enquiry | SSM | '+data.reference.slice(0,8),
          text:['New Smart Serve Media website enquiry','', 'Name: '+data.name,'Email: '+data.email,'Business: '+data.business,'Industry: '+data.industry,'Goals: '+data.goal,'Reference: '+data.reference,'','Lead recorded in your private Google Sheet.'].join('\n')
        });
        emailSent=true;
      } catch(error) {console.error('Lead notification failed',error?.code||'SEND_FAILED');}
    }
    return json({ok:true,reference:data.reference,emailSent,duplicate:result.duplicate===true});
  }catch{return json({ok:false},502);}
}};
