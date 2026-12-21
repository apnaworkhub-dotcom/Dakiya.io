"""Upgrade a copy of production. Only system templates and new public artwork change."""
from pathlib import Path
import shutil, sys
here=Path(__file__).resolve().parent

def install(dest):
    lib=dest/'api/src/lib'
    tpl=lib/'emailtpl.js'
    lifecycle=lib/'lifecycle.js'
    old=tpl.read_text()
    life=lifecycle.read_text()
    marker='// A release boundary prevents'
    if marker not in life or not (dest/'web/public/dakiya-mail-v3.png').exists():
        raise ValueError('Expected the existing mobile-v3.1 account email integration')
    # Remove the appended v3 auth-only renderer if present. Keep all pre-existing
    # helper exports, user-defined branding code and plain-text footer functions.
    sentinel='// Only used for first-party verification, sign-in and password reset messages.'
    if sentinel in old:
        tail=old[old.index(sentinel):]
        if 'export ' in tail or 'function verificationEmail(' not in tail:
            raise ValueError('Check extra content after verificationEmail')
        old=old[:old.index(sentinel)]
    start=old.index('export function emailShell(')
    end=old.index('\n}',start)+2
    current=old[start:end]
    replacement=(here/'maildesign.inc').read_text().rstrip()
    if current!=replacement and not ('</html>' in current and 'heading' in current and 'unsub' in current):
        raise ValueError('Check emailShell layout before upgrading')
    rendered=old[:start]+replacement+old[end:]
    if 'textFooter' not in rendered or 'brandShell' not in rendered or 'verificationEmail(' in rendered:
        raise ValueError('Check template helpers')
    prefix=life[:life.index(marker)]
    imp="import {emailShell as renderDakiyaNotice} from './emailtpl.js';"
    if imp not in prefix:
        prefix=imp+'\n'+prefix
    new_life=prefix+(here/'lifecycle.inc').read_text()
    if new_life.count('function runAccountMessages(')!=1:
        raise ValueError('Unexpected lifecycle version')
    art=dest/'web/public/mail-v4'
    art.mkdir(exist_ok=True)
    for name in ['welcome','checkout','offer','security','notice']:
        src=here/'mail-art'/(name+'.png')
        if src.read_bytes()[:8]!=b'\x89PNG\r\n\x1a\n':
            raise ValueError('Invalid artwork '+name)
        shutil.copyfile(src,art/src.name)
    shutil.copyfile(art/"offer.png",art/"story.png")
    tpl.write_text(rendered)
    lifecycle.write_text(new_life)
    print('System messages use mail-v4. Customer templates and existing settings preserved.')

if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('Provide a candidate build directory')
    install(Path(sys.argv[1]).resolve())
