import fs from 'node:fs'
import {createHash} from 'node:crypto'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import {maintenanceIdentity} from './peMaintenanceCloseout.core.mjs'
import {createH2SetupService,ASSIGNMENT_FIXES} from './peH2Setup.core.mjs'

const root='/var/backups/hris-maintenance-closeout'
const args=process.argv.slice(2),mode=args[0],option=k=>{const i=args.indexOf(k);return i<0?null:args[i+1]}
const batchId=option('--batch-id'),sha=x=>createHash('sha256').update(x).digest('hex')
const write=(p,bytes)=>{const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
const decode=x=>mongoose.mongo.BSON.EJSON.deserialize(JSON.parse(x),{relaxed:false})
async function main(){
  const actor=maintenanceIdentity()
  if(!['--prepare','--apply','--verify','--rollback'].includes(mode)||!/^[a-zA-Z0-9_-]{12,100}$/.test(batchId||''))throw new Error('Explicit mode and batch ID required')
  const stat=fs.lstatSync(root);if(!stat.isDirectory()||stat.isSymbolicLink()||stat.uid!==0||(stat.mode&0o077))throw new Error('Private root-owned backup directory required')
  const config=dotenv.config({path:'/opt/hris/server/.env',override:true});if(config.error||!process.env.MONGO_URI)throw new Error('Approved HRIS environment required')
  await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:15000})
  const db=mongoose.connection.db;if(db.databaseName!=='hris_v2_dev')throw new Error('Unexpected database identity')
  const service=createH2SetupService(db),file=`${root}/${batchId}.ejson`
  if(mode==='--prepare'){
    const snapshot=await service.snapshot()
    if(snapshot.users.length!==47||snapshot.evaluations.length!==55||snapshot.existingGrants.length||snapshot.evaluations.some(e=>!['completed','administratively-closed'].includes(e.status)))throw new Error('Reviewed 47-user/55-record plan changed; stop')
    const body=JSON.stringify(mongoose.mongo.BSON.EJSON.serialize({batchId,database:db.databaseName,createdAt:new Date(),actor,approvalReference:'Requester explicitly approved a 2026-second-half-only exception for six named non-Regular employees and delegated active evaluator replacement selection in Codex chat on 2026-11-26. No classification, existing rating or approval changes authorized.',snapshot},{relaxed:false}),null,2)+'\n'
    write(file,body);const bytes=fs.readFileSync(file),round=decode(bytes)
    if(round.snapshot.users.length!==47||round.snapshot.evaluations.length!==55||sha(bytes)!==sha(Buffer.from(body)))throw new Error('Backup verification failed')
    const result={batchId,backup:file,sha256:sha(bytes),employees:47,evaluations:55,cycleExceptionEmployees:6,assignmentFixes:ASSIGNMENT_FIXES,actor}
    write(`${file}.manifest.json`,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));return
  }
  const fileStat=fs.lstatSync(file);if(!fileStat.isFile()||fileStat.isSymbolicLink()||fileStat.uid!==0||(fileStat.mode&0o077))throw new Error('Protected backup file required')
  const bytes=fs.readFileSync(file),expected=option('--expected-sha')
  if(!/^[a-f0-9]{64}$/.test(expected||'')||sha(bytes)!==expected)throw new Error('Explicit verified backup checksum required')
  const before=decode(bytes);if(before.batchId!==batchId||before.database!==db.databaseName||before.snapshot.users.length!==47||before.snapshot.evaluations.length!==55)throw new Error('Backup identity mismatch')
  if(mode==='--rollback'){
    const result=await service.rollback(batchId,option('--reason'));write(`${root}/${batchId}-rollback-${Date.now()}.json`,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));return
  }
  if(mode==='--apply')console.log(JSON.stringify(await service.apply({batchId,snapshot:before.snapshot,approvalReference:before.approvalReference,backup:{path:file,sha256:expected}}),null,2))
  const report=await service.verify(before.snapshot,batchId)
  write(`${root}/${batchId}-verification-${Date.now()}.json`,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2))
  if(!report.ok)throw new Error('Post-change verification requires review; no forced overwrite or automatic rollback')
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await mongoose.disconnect()})
