import Logo from '@/components/Logo';
import Appearance from '@/components/Appearance';

export const metadata={title:'404 · Page not found',robots:{index:false}};

function ReturnedLetter(){
 return <svg className="dk-letter" viewBox="0 0 600 276" aria-hidden="true" fill="none">
  <defs>
   <linearGradient id="dk-purple" x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#9f95ff"/><stop offset="1" stopColor="#5341d7"/></linearGradient>
   <linearGradient id="dk-front" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fafbff"/><stop offset="1" stopColor="#d9dcff"/></linearGradient>
   <path id="dk-four" fill="url(#dk-purple)" fillRule="evenodd" d="M76 0h44v94h22v32h-22v32H83v-32H0V96zm7 45L45 94h38Z"/>
  </defs>
  <path d="M12 154C-4 28 185 7 259 91S460 259 532 222s49-104 15-85-4 54 34 12" stroke="currentColor" opacity=".5" strokeWidth="2" strokeDasharray="6 8" strokeLinecap="round"/>
  <use href="#dk-four" x="42" y="65"/><use href="#dk-four" x="413" y="65"/>
  <circle cx="300" cy="144" r="85" stroke="url(#dk-purple)" strokeWidth="35"/>
  <g transform="rotate(-12 300 148)">
   <rect x="213" y="99" width="174" height="117" rx="13" fill="#352895" opacity=".4"/>
   <rect x="213" y="91" width="174" height="117" rx="13" fill="#b3b9f7"/>
   <path d="M216 201l74-58q10-8 20 0l74 58q-2 7-12 7H228q-10 0-12-7" fill="url(#dk-front)"/>
   <path d="M214 100q2-9 12-9h148q10 0 12 9l-77 62q-9 7-18 0Z" fill="white" stroke="#e1e4ff" strokeWidth="2"/>
   <circle cx="300" cy="156" r="18" fill="#5440ce"/><path d="M302 149l-7 7 7 7m-7-7h13" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
  </g>
  <g fill="#28c3ac"><path d="M193 18q0 19 19 19-19 0-19 19 0-19-19-19 19 0 19-19M400 210q0 15 15 15-15 0-15 15 0-15-15-15 15 0 15-15"/><circle cx="493" cy="38" r="5"/><circle cx="66" cy="230" r="4"/></g>
 </svg>;
}

export default function NotFound(){
 return <div className="dk-lost">
  <header><a className="brand" href="/"><Logo/>Dakiya</a><Appearance/></header>
  <main>
   <ReturnedLetter/>
   <h1><span>404 · </span>Page not found</h1>
   <p>This link may be out of date. Check the address or head back to Dakiya.</p>
   <nav aria-label="Return to Dakiya">
    <a href="/"><span aria-hidden="true">←</span> Back to home</a>
    <a href="/dashboard">Open dashboard</a>
   </nav>
  </main>
  <footer><a href="/docs">API docs</a><a href="/pricing">Pricing</a><a href="/contact">Contact support</a></footer>
 </div>;
}
