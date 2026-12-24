import {useEffect,useState} from 'react'
import {INSTALL_EVENT,install,installPrompt} from '../pwa.ts'
export default function InstallApp(){
 const [offered,setOffered]=useState(()=>!!installPrompt)
 const [installed,setInstalled]=useState(()=>(typeof matchMedia==='function'&&matchMedia('(display-mode: standalone)').matches) || !!(navigator as Navigator & {standalone?:boolean}).standalone)
 useEffect(()=>{const change=()=>setOffered(!!installPrompt);const done=()=>setInstalled(true);window.addEventListener(INSTALL_EVENT,change);window.addEventListener('appinstalled',done);return()=>{window.removeEventListener(INSTALL_EVENT,change);window.removeEventListener('appinstalled',done)}},[])
 return <section><h3 className="shelfh">Install LearnOS</h3>{installed?<p>LearnOS is running as an installed app.</p>:<><p>On your iPad, open LearnOS in Safari. Tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap Add.</p>{offered&&<button onClick={()=>void install().catch(()=>{})}>Install LearnOS</button>}</>}<p className="small">Notes, scratchpads, planning and saved lessons are saved on this device, so they open without a connection. AI requests need a connection to your LearnOS server and provider. Installing does not copy data from another device.</p>{!window.isSecureContext&&<p className="small">This address uses an insecure connection. Open LearnOS over HTTPS to enable offline installation.</p>}</section>
}
