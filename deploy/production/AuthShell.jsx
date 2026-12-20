import Logo from '@/components/Logo';
import illustration from './_illustration.json';

const copy={
  login:['Your email workspace','Welcome back.','Manage campaigns, check deliveries and keep your domains in one place.'],
  signup:['Create a workspace','Make email yours.','Connect your domain, send a campaign or set up your first team mailbox.'],
  mail:['Webmail','Your inbox, anywhere.','Pick up a draft, find a conversation and reply from your own domain.'],
  forgot:['Account recovery','Back to your workspace.','Follow the steps to regain access to your account.']
};

export default function AuthShell({mode='login',children}){
  const [tag,title,text]=copy[mode]||copy.login;
  return <div className="dk-access" data-dakiya="workspace-v2">
    <header><a href="/" className="brand"><Logo />Dakiya</a>
      <a href={mode==='mail'?'/login':'/mail/login'}>{mode==='mail'?'Dashboard sign in':'Open webmail'} <span aria-hidden="true">↗</span></a>
    </header>
    <div className="dk-entry">
      <aside>
        <div className="dk-overline">{tag}</div>
        <h2>{title}</h2><p>{text}</p>
        <div aria-hidden="true" className="dk-planet" dangerouslySetInnerHTML={{__html:illustration.svg}} />
      </aside>
      <main><div className="auth-box">{children}</div></main>
    </div>
  </div>;
}
