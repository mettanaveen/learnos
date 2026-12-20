import {useEffect,useState} from 'react'
type InstallPrompt=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
export default function InstallApp(){
 const [prompt,setPrompt]=useState<InstallPrompt|null>(null)
 const [installed,setInstalled]=useState(()=>(typeof matchMedia==='function'&&matchMedia('(display-mode: standalone)').matches) || !!(navigator as Navigator & {standalone?:boolean}).standalone)
 useEffect(()=>{const ready=(e:Event)=>{e.preventDefault();setPrompt(e as InstallPrompt)};const done=()=>{setInstalled(true);setPrompt(null)};window.addEventListener('beforeinstallprompt',ready);window.addEventListener('appinstalled',done);return()=>{window.removeEventListener('beforeinstallprompt',ready);window.removeEventListener('appinstalled',done)}},[])
 return <section><h3 className="shelfh">Install LearnOS</h3>{installed?<p>LearnOS is running as an installed app.</p>:<><p>On your iPad, open LearnOS in Safari. Tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap Add.</p>{prompt&&<button onClick={async()=>{await prompt.prompt();await prompt.userChoice;setPrompt(null)}}>Install LearnOS</button>}</>}<p className="small">Notes, scratchpads, planning and saved lessons stay on this device. AI requests need a connection to your LearnOS server and provider. Installing does not copy data from another device.</p>{!window.isSecureContext&&<p className="small">This address uses an insecure connection. Open LearnOS over HTTPS to enable offline installation.</p>}</section>
}
