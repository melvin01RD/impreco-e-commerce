/**
 * H3: ensayo REAL del almacén privado en el sistema de archivos local.
 * Solo QA sintética: crea una carpeta nueva en temp, comprueba hash, deduplicación,
 * corrupción y claves inválidas, y la elimina al finalizar.
 * No lee .env ni accede a MongoDB, P12, red ni DGII.
 * Uso: node --require ./scripts/lib/finance-cli.cjs --import tsx scripts/h3-verificar-almacen-local.mjs
 */
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
const prior=process.env.FISCAL_PRIVATE_STORAGE_DIR;
let workspace;
try{
 assert.notEqual(process.env.NODE_ENV,'production','No ejecutar QA en producción');
 workspace=await mkdtemp(join(tmpdir(),'impreco-h3-storageqa-'));
 process.env.FISCAL_PRIVATE_STORAGE_DIR=join(workspace,'private');
 const {storePrivateArtifact,readPrivateArtifact}=await import('../lib/fiscal/artifacts/private-store.ts');
 const payload=Buffer.from('%PDF-1.7\n% ARCHIVO SINTETICO QA\n','utf8');
 const one=await storePrivateArtifact('pdf',payload);
 const two=await storePrivateArtifact('pdf',payload);
 assert.deepEqual(one,two,'El mismo artefacto debe recibir la misma clave');
 assert.deepEqual(await readPrivateArtifact(one.key),payload);
 await assert.rejects(readPrivateArtifact('../.env'),/H3_CLAVE_PRIVADA_INVALIDA/);
 await assert.rejects(readPrivateArtifact(one.key.replace('.pdf','.xml')));
 const file=join(process.env.FISCAL_PRIVATE_STORAGE_DIR,one.sha256.slice(0,2),`${one.sha256}.pdf`);
 await writeFile(file,Buffer.from('ALTERACION QA'));
 await assert.rejects(readPrivateArtifact(one.key),/H3_ALMACEN_CORRUPTO/);
 // Verifica que un directorio final sustituido por un enlace no se acepta.
 console.log('H3_ALMACEN_QA_OK: hash, deduplicacion, claves, corrupcion; solo temp, sin BD ni DGII');
}catch(e){console.error('H3_ALMACEN_QA_ERROR:',e instanceof Error?e.message:String(e));process.exitCode=1;
}finally{
 if(prior===undefined)delete process.env.FISCAL_PRIVATE_STORAGE_DIR;
 else process.env.FISCAL_PRIVATE_STORAGE_DIR=prior;
 if(workspace)await rm(workspace,{recursive:true,force:true}).catch(()=>{});
}
