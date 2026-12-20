// First-party system messages. The existing customer brandShell and user HTML stay independent.
// As in the original system API, intro, body and note are server-rendered HTML fragments.
// Text, codes, URLs and all lifecycle values are escaped here. Never pass user HTML as a fragment.
export function emailShell({heading, intro='', body='', note='', preheader='', unsub='', verificationCode, kind='notice', paragraphs=[], cta, promo}){
  const esc=x=>escapeHtml(String(x??''));
  const base=config.appUrl.replace(/\/+$/,'');
  const site=base==='https://app.dakiya.io'?'https://dakiya.io':base;
  const label=brand();
  const word=/^dakiya$/i.test(label)?'Dakiya':label;
  const auth=verificationCode!==undefined;
  const types={welcome:'Getting started',offer:'Plan offer',checkout:'Checkout',security:'Security',notice:'Notification'};
  const mode=auth?'security':Object.hasOwn(types,kind)?kind:'notice';
  const title=auth&&heading==='Confirm your email address'?'Verify your email':heading;
  const lead=auth&&heading==='Confirm your email address'?'Enter this code on the sign-up page to confirm your email address.':intro;
  const link=(url,text)=>`<a class="dk-link" href="${esc(url)}" style="color:#5041ba;text-decoration:underline;text-underline-offset:2px">${esc(text)}</a>`;
  const help=config.supportEmail?'mailto:'+config.supportEmail:base+'/contact';
  const links=[link(site+'/contact','Help'),link(site+'/privacy','Privacy'),link(site+'/terms','Terms')];
  if(auth)links.push(link(site+'/anti-spam','Anti-spam'));
  const font="Arial,Helvetica,sans-serif";
  const block=fragment=>`<div class="dk-copy" style="margin:0 0 12px;font-family:${font};font-size:16px;line-height:25px;color:#41506b">${fragment}</div>`;
  const panel=(hint,value,detail,otp)=>`<table role="presentation" cellspacing="0" cellpadding="0" width="100%" border="0" style="width:100%;table-layout:fixed"><tr><td style="padding:7px 0 16px">
  <div align="center" class="dk-panel" style="background:#f3f1ff;border:1px ${otp?'solid':'dashed'} #b6aafa;border-radius:14px;padding:15px 5px">
    <div class="dk-caption" style="color:#5142b7;font-size:11px;font-weight:bold;letter-spacing:1.5px;line-height:16px">${hint}</div>
    <div dir="ltr" class="dk-value${otp?' dk-otp':''}" style="color:#302481;font:bold ${otp?'33px/45px':'23px/32px'} 'Courier New',monospace;letter-spacing:${otp?'4px':'1px'};padding:4px 0 2px ${otp?'4px':'0'};overflow-wrap:anywhere;word-break:break-all;user-select:all">${esc(value)}</div>
    ${detail?`<div class="dk-sub" style="color:#525d77;font-size:13px;line-height:19px">${esc(detail)}</div>`:''}
  </div></td></tr></table>`;
  const action=cta?`<table width="100%" role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:8px 0 4px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" bgcolor="#5542d8" style="border-radius:12px;background:#5542d8;mso-padding-alt:14px 10px">
  <a class="dk-action" href="${esc(base+(mode==='welcome'?'/dashboard':'/dashboard/billing'))}" style="display:block;text-align:center;font:bold 16px/22px ${font};padding:14px 10px;color:#ffffff;text-decoration:none;border-radius:12px">${esc(cta)} &nbsp;&#8594;</a>
  </td></tr></table></td></tr></table>`:'';
  const preview=preheader||paragraphs[0]||title;
  const legal=[config.companyName||word,config.companyAddress].filter(Boolean).map(esc).join('<br>');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
table{mso-table-lspace:0pt;mso-table-rspace:0pt}img{border:0;max-width:100%}
.dk-copy a,.dk-note a{color:#5041ba}.dk-body table{max-width:100%}.dk-body pre{white-space:pre-wrap;word-break:break-word}
@media only screen and (max-width:520px){
 .dk-outer{padding:10px 6px!important}.dk-head{padding:17px 19px!important}.dk-main{padding:20px 19px 18px!important}
 .dk-foot{padding:15px 16px!important}.dk-title{font-size:24px!important;line-height:30px!important}
 .dk-otp{font-size:29px!important;letter-spacing:3px!important}.dk-type{font-size:10px!important;letter-spacing:1px!important}
}
@media (prefers-color-scheme:dark){
 .dk-page{background:#101322!important}.dk-card{background:#1b2034!important;border-color:#373e59!important}
 .dk-word,.dk-title{color:#f6f7ff!important}.dk-copy,.dk-body{color:#d9def2!important}
 .dk-type,.dk-note,.dk-sub{color:#bac4df!important}.dk-foot{background:#161b2d!important;border-color:#383e5a!important}
 .dk-action{color:white!important}.dk-panel{background:#302859!important;border-color:#8574e5!important}
 .dk-value{color:#f3eeff!important}.dk-link,.dk-copy a,.dk-note a,.dk-caption{color:#c8beff!important}
}
</style></head>
<body class="dk-page" style="background:#f4f6fb;margin:0;padding:0;font-family:${font};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px">${esc(preview)}</div>
<table role="presentation" class="dk-page" width="100%" bgcolor="#f4f6fb" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;width:100%"><tr><td class="dk-outer" style="padding:26px 9px" align="center">
<!--[if mso]><table role="presentation" width="540" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" class="dk-card" bgcolor="#ffffff" border="0" cellpadding="0" cellspacing="0" style="background:#fff;width:100%;max-width:540px;border-collapse:separate;table-layout:fixed;border:1px solid #e1e5f1;border-radius:20px;text-align:left;overflow:hidden;overflow-wrap:anywhere">
<tr><td class="dk-head" style="padding:20px 30px;font-family:${font}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td width="37" valign="middle"><img alt="" src="${esc(site)}/dakiya-mail-v3.png" width="27" height="27" style="display:block;border:0;background:#f2f1ff;padding:2px;border-radius:8px"></td>
<td class="dk-word" valign="middle" style="font:bold 21px/26px ${font};color:#1c2141;letter-spacing:-.7px">${esc(word)}</td>
<td class="dk-type" align="right" valign="middle" style="font:bold 11px/16px ${font};color:#626d8c;letter-spacing:1.2px">${types[mode].toUpperCase()}</td></tr></table>
</td></tr>
<tr><td style="font-size:0;line-height:0"><img alt="" src="${esc(site)}/mail-v4/${mode}.png" width="538" style="display:block;width:100%;height:auto;border:0;max-width:538px"></td></tr>
<tr><td class="dk-main" style="padding:25px 32px 22px;font-family:${font};text-align:left;overflow-wrap:anywhere;word-wrap:break-word">
<h1 class="dk-title" dir="auto" style="font:bold 28px/35px ${font};color:#171e3c;letter-spacing:-.8px;margin:0 0 10px">${esc(title)}</h1>
${lead?block(lead):''}${paragraphs.map(p=>block(esc(p))).join('')}
${body?`<div class="dk-body" style="font:15px/23px ${font};color:#283553;margin:14px 0;overflow-wrap:anywhere">${body}</div>`:''}
${auth?panel('ONE-TIME CODE',verificationCode,'Expires in 15 minutes',true):''}
${promo?panel('PROMO CODE',promo,'',false):''}${action}
${note?`<div class="dk-note" style="color:#596783;margin:${action?'13px':'3px'} 0 0;font:14px/21px ${font}">${note}</div>`:''}
</td></tr>
<tr><td class="dk-foot dk-sub" bgcolor="#f9faff" style="border-top:1px solid #e6e9f3;background:#f9faff;text-align:center;padding:17px 24px;border-radius:0 0 20px 20px;font:13px/21px ${font};color:#5d6882;overflow-wrap:anywhere">
${unsub?`<div style="margin-bottom:8px">You chose to receive these emails.<br>${link(unsub,'Unsubscribe')} &nbsp;·&nbsp; ${link(base+'/dashboard/billing#email-preferences','Email preferences')}</div>`:''}
<div>${links.join(' &nbsp;·&nbsp; ')}</div>
<div style="font-size:12px;line-height:19px;margin-top:5px">&copy; ${new Date().getFullYear()} ${legal}${config.supportEmail?' · '+link(help,'Contact support'):''}</div>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
