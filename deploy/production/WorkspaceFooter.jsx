import Logo from '@/components/Logo';
export default function WorkspaceFooter(){
  return <footer className="dk-foot">
    <a className="dk-foot-brand" href="/"><Logo/>Dakiya</a>
    <nav aria-label="Footer">
      <a href="/docs">API docs</a>
      <a href="/contact">Support</a>
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
    </nav>
    <small>© {new Date().getFullYear()} Dakiya</small>
  </footer>;
}
