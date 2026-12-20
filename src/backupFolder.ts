import {db,exportAll} from './db.ts'
import {sealObject,protectionOn,isUnlocked} from './protect.ts'
type Folder=FileSystemDirectoryHandle & {
 queryPermission?:(o:{mode:'readwrite'})=>Promise<string>
 requestPermission?:(o:{mode:'readwrite'})=>Promise<string>
}
type PickerWindow=Window & {showDirectoryPicker?: (o:{mode:'readwrite'})=>Promise<Folder>}
export const folderSupported=()=>!!(window as PickerWindow).showDirectoryPicker
export async function chooseBackupFolder(){
 const picker=(window as PickerWindow).showDirectoryPicker
 if(!picker)throw Error('Folder selection is unavailable in this browser.')
 const folder=await picker.call(window,{mode:'readwrite'})
 await db.meta.put({key:'backup-folder-handle',value:folder})
 return folder.name
}
export async function backupFolderName(){
 const row=await db.meta.get('backup-folder-handle')
 return (row?.value as Folder|undefined)?.name??''
}
export async function saveFolderBackup(){
 const folder=(await db.meta.get('backup-folder-handle'))?.value as Folder|undefined
 if(!folder)throw Error('Choose a backup folder first.')
 if(folder.requestPermission && await folder.requestPermission({mode:'readwrite'})!=='granted')throw Error('Folder permission was denied.')
 if(protectionOn()&&!isUnlocked())throw Error('Unlock protection before saving a backup.')
 const content=await sealObject(await exportAll() as any)
 const file=await folder.getFileHandle('learnos-backup-'+new Date().toISOString().slice(0,10)+'.json',{create:true})
 const out=await file.createWritable()
 await out.write(content);await out.close()
}
export async function forgetBackupFolder(){await db.meta.delete('backup-folder-handle')}
