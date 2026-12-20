// Only used for first-party verification, sign-in and password reset messages.
// The authentication module escapes dynamic intro and note fields before rendering.
function verificationEmail({heading,intro,note,preheader,verificationCode}){
  const esc=v=>escapeHtml(String(v??''));
  const name=esc(brand()),base=config.appUrl.replace(/\/$/,'');
  const href=path=>esc(base+path);
  const label=heading==='Confirm your email address'?'Verify your email':heading;
  const description=heading==='Confirm your email address'?'Enter this code on the sign-up page to confirm your email address.':intro;
  const family='Arial,Helvetica,sans-serif';
  const link=(path,text)=>`<a class="link" style="color:#4c40bf;text-decoration:underline" href="${href(path)}">${text}</a>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<meta name="x-apple-disable-message-reformatting"><title>${esc(label)} · ${name}</title>
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media only screen and (max-width:480px){
 .outer{padding:14px 8px!important}.inset{padding:22px 18px!important}.bottom{padding:16px 18px!important}
 .title{font-size:23px!important;line-height:29px!important}.digits{font-size:32px!important;letter-spacing:5px!important;padding-left:5px!important}
}
@media (prefers-color-scheme:dark){
 .canvas{background:#0f1422!important}.card{background:#192035!important;border-color:#36405c!important}
 .title,.word{color:#f2f4ff!important}.copy{color:#d3daf0!important}.secondary{color:#b6c1dc!important}
 .code{background:#2d2b53!important;border-color:#645990!important}.digits{color:#eeeaff!important}
 .link,.codehint{color:#c8bfff!important}.bottom{border-color:#35405d!important;background:#141b2d!important}
}
</style></head>
<body class="canvas" style="margin:0;padding:0;background:#f3f5fc;font-family:${family};-webkit-text-size-adjust:100%">
<div style="display:none;font-size:1px;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(preheader)}</div>
<table role="presentation" class="canvas" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f3f5fc"><tr><td align="center" class="outer" style="padding:32px 12px">
<!--[if mso]><table role="presentation" width="520" border="0" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" class="card" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:520px;background:#fff;border:1px solid #e1e5f1;border-radius:20px;border-collapse:separate;overflow:hidden">
<tr><td class="inset" style="padding:32px 36px 26px;text-align:left;font-family:${family};overflow-wrap:anywhere">
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
<td width="36" valign="middle" style="padding-right:9px"><img src="${href('/dakiya-mail-v3.png')}" width="32" height="32" alt="" style="background:#f2f1ff;border:0;border-radius:10px;padding:5px;display:block"></td>
<td valign="middle" class="word" style="color:#152044;font-family:${family};font-size:18px;line-height:24px;font-weight:bold;letter-spacing:1px">${name}</td>
</tr></table>
<h1 class="title" style="margin:24px 0 8px;font-family:${family};color:#111b38;font-size:27px;font-weight:bold;letter-spacing:-.7px;line-height:34px">${esc(label)}</h1>
<p class="copy" style="margin:0;font-size:16px;line-height:24px;color:#485571">${description}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%"><tr><td style="padding:20px 0 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f2f0ff" class="code" style="border:1px solid #dcd7ff;background:#f2f0ff;border-radius:15px">
<tr><td align="center" style="padding:17px 6px;font-family:${family}">
<div class="codehint" style="font-size:11px;line-height:16px;letter-spacing:1.6px;color:#5142c2;font-weight:bold">ONE-TIME CODE</div>
<div dir="ltr" class="digits" style="font-family:'Courier New',Courier,monospace;font-weight:bold;font-size:36px;letter-spacing:6px;line-height:48px;color:#36269b;white-space:nowrap;padding:3px 0 3px 6px;user-select:all">${esc(verificationCode)}</div>
<div class="copy" style="font-size:13px;line-height:20px;color:#495274">Expires in 15 minutes</div>
</td></tr></table>
</td></tr></table>
<p class="secondary" style="margin:0;color:#596681;font-size:14px;line-height:21px">${note}</p>
</td></tr>
<tr><td class="bottom secondary" bgcolor="#fafbff" style="border-top:1px solid #e6e9f5;padding:18px 36px 22px;background:#fafbff;border-radius:0 0 20px 20px;color:#606c85;font-family:${family};font-size:12px;line-height:20px;overflow-wrap:anywhere">
${link('/contact','Help')}&nbsp; · &nbsp;${link('/privacy','Privacy')}&nbsp; · &nbsp;${link('/terms','Terms')}&nbsp; · &nbsp;${link('/anti-spam','Anti-spam')}<br>
${config.supportEmail?`<a class="link" style="color:#4c40bf" href="mailto:${esc(config.supportEmail)}">${esc(config.supportEmail)}</a><br>`:''}
&copy; ${new Date().getFullYear()} ${esc(config.companyName||brand())} · ${link('/',esc(base.replace(/^https?:\/\//,'')))}
${config.companyAddress?`<br>${esc(config.companyAddress)}`:''}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
