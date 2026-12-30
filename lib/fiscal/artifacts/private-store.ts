import 'server-only';
import {createHash,randomUUID} from 'node:crypto';
import {open,mkdir,lstat,link,unlink,readFile,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {isAbsolute,resolve,join,relative,sep} from 'node:path';
/** Almacén inmutable local de contenido. Sin bucket público ni URLs firmadas. */
function rootPath():string{
 const raw=process.env.FISCAL_PRIVATE_STORAGE_DIR?.trim();
 if(!raw||!isAbsolute(raw))throw new Error('H3_ALMACEN_PRIVADO_ABSOLUTO_REQUERIDO');
 const root=resolve(/*turbopackIgnore: true*/ raw),cwd=resolve(/*turbopackIgnore: true*/ process.cwd());
 const rel=relative(cwd,root);
 if(rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))throw new Error('H3_ALMACEN_DENTRO_DEL_REPOSITORIO');
 return root;
}
async function safeDirectory(dir:string,create=true){
 if(create)await mkdir(dir,{recursive:true,mode:0o700});
 const info=await lstat(dir);
 if(info.isSymbolicLink()||!info.isDirectory())throw new Error('H3_ALMACEN_ENLACE_NO_PERMITIDO');
 // En Windows el modo Unix no representa ACL NTFS: comprobar con icacls en despliegue.
 if(process.platform!=='win32'&&(info.mode & 0o077)!==0)throw new Error('H3_ALMACEN_PERMISOS_ABIERTOS');
}
async function safeRoot(create=true){
 const root=rootPath();await safeDirectory(root,create);
 const canonical=await realpath(root);
 const cwd=await realpath(/*turbopackIgnore: true*/ process.cwd());const rel=relative(cwd,canonical);
 if(rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))throw new Error('H3_ALMACEN_DENTRO_DEL_REPOSITORIO');
 return root;
}
function hashOf(bytes:Buffer){return createHash('sha256').update(bytes).digest('hex')}
export async function storePrivateArtifact(ext:'xml'|'pdf',input:Buffer|string){
 const bytes=Buffer.isBuffer(input)?input:Buffer.from(input,'utf8');
 if(!bytes.length||bytes.length>8*1024*1024)throw new Error('H3_ARTEFACTO_TAMANO_INVALIDO');
 const root=await safeRoot();
 const hash=hashOf(bytes),prefix=hash.slice(0,2),dir=join(/*turbopackIgnore: true*/ root,prefix);
 await safeDirectory(dir);
 const key=`sha256/${prefix}/${hash}.${ext}`;
 const final=join(/*turbopackIgnore: true*/ dir,`${hash}.${ext}`),temp=join(/*turbopackIgnore: true*/ dir,`.${randomUUID()}.tmp`);
 let fh;
 try{
  fh=await open(/*turbopackIgnore: true*/ temp,'wx',0o600);await fh.writeFile(bytes);await fh.sync();await fh.close();fh=undefined;
  try{await link(temp,final)}
  catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;
   const info=await lstat(final);
   if(info.isSymbolicLink()||!info.isFile())throw new Error('H3_ALMACEN_OBJETO_NO_REGULAR');
   const old=await readFile(/*turbopackIgnore: true*/ final);
   if(hashOf(old)!==hash||!old.equals(bytes))throw new Error('H3_ALMACEN_COLISION_O_CORRUPCION');}
 }finally{if(fh)await fh.close().catch(()=>{});await unlink(temp).catch(()=>{})}
 return Object.freeze({key,sha256:hash,size:bytes.length});
}
/** Verifica integridad de cada descarga del servidor; NUNCA URL pública. */
export async function readPrivateArtifact(key:string){
 const match=/^sha256\/([a-f0-9]{2})\/([a-f0-9]{64})\.(xml|pdf)$/.exec(key);
 if(!match||match[1]!==match[2].slice(0,2))throw new Error('H3_CLAVE_PRIVADA_INVALIDA');
 const root=await safeRoot(false);
 const dir=join(/*turbopackIgnore: true*/ root,match[1]);await safeDirectory(dir,false);
 const file=join(/*turbopackIgnore: true*/ dir,`${match[2]}.${match[3]}`);
 // O_NOFOLLOW donde existe, lstat en todas las plataformas y fd abierto antes de leer.
 const info=await lstat(/*turbopackIgnore: true*/ file);
 if(info.isSymbolicLink()||!info.isFile())throw new Error('H3_ALMACEN_OBJETO_NO_REGULAR');
 const fh=await open(/*turbopackIgnore: true*/ file,constants.O_RDONLY | (constants.O_NOFOLLOW??0));
 try{
  const state=await fh.stat();
  if(!state.isFile()||state.size>8*1024*1024||state.size===0)throw new Error('H3_ALMACEN_TAMANO_INVALIDO');
  const bytes=await fh.readFile();
  if(hashOf(bytes)!==match[2])throw new Error('H3_ALMACEN_CORRUPTO');
  return bytes;
 }finally{await fh.close();}
}
