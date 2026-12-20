import {smtpWindows} from './network.mjs';
import {SMTPServer} from 'smtp-server';
import {simpleParser} from 'mailparser';
import {api,digest,id} from './platform.mjs';

export function smtp({store,domainFor,domainsFor,key,cert,origin,permitted=()=>true,proxyProtocol=false}){
 if(!key||!cert)throw Error('TLS certificate and private key required');
 const credentials=new WeakMap(),within=smtpWindows();
 const deny=(code,msg)=>Object.assign(new Error(msg),{responseCode:code});
 return new SMTPServer({
  secure:true,minVersion:'TLSv1.2',key,cert,authOptional:false,allowInsecureAuth:false,
  authMethods:['PLAIN','LOGIN'],size:128000,rejectOversized:true,disableReverseLookup:true,
  useProxy:proxyProtocol?['127.0.0.1','::1']:false,useXClient:false,useXForward:false,
  logger:false,maxClients:32,socketTimeout:30000,
  async onAuth(auth,session,cb){
   try{
    if(!within(session.remoteAddress,'auth'))return cb(deny(454,'Try again later'));
    if(auth.username!=='dakiya'||!/^dk_[a-f0-9]{64}$/.test(auth.password))return cb(deny(535,'Invalid credential'));
    const k=store.db.prepare("SELECT id,owner FROM api_keys WHERE scope='send' AND digest=? AND revoked IS NULL").get(await digest(auth.password));
    if(!k||!permitted(k.owner,'smtp',session.remoteAddress))return cb(deny(535,'Invalid credential'));
    credentials.set(session,auth.password);
    return cb(null,{user:k.id});
   }catch{return cb(deny(454,'Authentication unavailable'))}
  },
  onRcptTo(addr,session,cb){
   cb(session.envelope.rcptTo.length?deny(452,'Use one recipient per submission'):null);
  },
  async onData(stream,session,cb){
   try{
    if(!within(session.remoteAddress,'submit')){stream.resume();return cb(deny(451,'Try again later'))}
    const chunks=[];let size=0;
    for await(const chunk of stream){size+=chunk.length;if(size<=128000)chunks.push(chunk)}
    if(size>128000||stream.sizeExceeded)return cb(deny(552,'Message too large'));
    const parsed=await simpleParser(Buffer.concat(chunks),{skipHtmlToText:true,skipTextToHtml:true,skipImageLinks:true});
    if(parsed.attachments.length||!parsed.subject)return cb(deny(550,'Subject required. Attachments unsupported.'));
    const {mailFrom,rcptTo}=session.envelope;
    if(!mailFrom?.address||rcptTo.length!==1)return cb(deny(550,'Invalid envelope'));
    const body={from:mailFrom.address,to:rcptTo[0].address,subject:parsed.subject,...(parsed.html?{html:parsed.html}:{text:parsed.text})};
    const key=credentials.get(session);
    if(!key)return cb(deny(530,'Authentication required'));
    const unique=parsed.messageId?'smtp-'+await digest(parsed.messageId+'|'+body.to):id();
    const response=await api(new Request(origin+'/v1/emails',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key,'idempotency-key':unique},body:JSON.stringify(body)}),store,null,{domainFor,domainsFor,sourceAllowed:owner=>permitted(owner,'smtp',session.remoteAddress)});
    if(!response.ok)return cb(deny(response.status>=500||response.status===429?451:550,'Submission refused'));
    return cb(null,'Queued '+(await response.json()).id);
   }catch{return cb(deny(451,'Submission unavailable'))}
  }
 });
}
