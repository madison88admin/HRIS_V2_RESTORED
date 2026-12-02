import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { maintenanceIdentity, createMaintenanceService } from './peMaintenanceCloseout.core.mjs'

const root = '/var/backups/hris-maintenance-closeout'
const reason = 'Administrative closeout of pending evaluations for the explicitly approved 47-employee Manila roster, excluding Joseph. Preserve all ratings, approvals and employee acknowledgments; do not run disposition/PIP/regularization actions.'
const approvalReference = 'Requester explicitly authorized SSH maintenance in Codex chat on 2026-11-26 and stated HR/manager permission. Audit actor is root/maintenance, not an HR employee.'
const args = process.argv.slice(2)
const option = key => { const i = args.indexOf(key); return i < 0 ? null : args[i + 1] }
const mode = args[0]
const batchId = option('--batch-id')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const secureWrite = (file, content) => {
  const fd = fs.openSync(file, 'wx', 0o600)
  try { fs.writeFileSync(fd, content); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
const encode = data => JSON.stringify(mongoose.mongo.BSON.EJSON.serialize(data, { relaxed: false }), null, 2) + '\n'
const decode = bytes => mongoose.mongo.BSON.EJSON.deserialize(JSON.parse(bytes), { relaxed: false })

async function main() {
  const actor = maintenanceIdentity()
  if (!['--prepare', '--apply', '--verify', '--rollback'].includes(mode) || !/^[a-zA-Z0-9_-]{12,100}$/.test(batchId || '')) throw new Error('Use --prepare|--apply|--verify|--rollback --batch-id <explicit-batch-id>')
  if (!fs.existsSync(root)) fs.mkdirSync(root, { mode: 0o700 })
  const dir = fs.lstatSync(root)
  if (!dir.isDirectory() || dir.isSymbolicLink() || dir.uid !== 0 || (dir.mode & 0o077)) throw new Error('Backup directory must be root-owned and mode 700')
  const envResult = dotenv.config({ path: '/opt/hris/server/.env', override: true })
  if (envResult.error || !process.env.MONGO_URI) throw new Error('Cannot load the approved HRIS environment')
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 })
  const db = mongoose.connection.db
  if (db.databaseName !== 'hris_v2_dev') throw new Error('Unexpected database identity: stop')
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error('MongoDB replica-set transaction support is required')
  const service = createMaintenanceService(db)
  const backupPath = path.join(root, `${batchId}.ejson`)
  if (mode === '--prepare') {
    const snapshot = await service.snapshot()
    // Fixed expected plan from the reviewed live scope. No force override.
    if (snapshot.roster.length !== 47 || snapshot.records.length !== 55 || snapshot.pendingIds.length !== 45 || snapshot.counts.completed !== 10 || Object.keys(snapshot.counts).some(k => !['under-review', 'supervisor-rating', 'completed'].includes(k))) throw new Error('Reviewed 47-user/55-record/45-pending plan changed: stop and review')
    const payload = encode({ schemaVersion: 1, batchId, database: db.databaseName, createdAt: new Date(), actor, reason, approvalReference, snapshot })
    secureWrite(backupPath, payload)
    const bytes = fs.readFileSync(backupPath)
    if (sha(bytes) !== sha(Buffer.from(payload))) throw new Error('Backup read-back checksum failed')
    const roundTrip = decode(bytes)
    if (roundTrip.snapshot.records.length !== 55 || roundTrip.snapshot.roster.length !== 47) throw new Error('Backup BSON round-trip failed')
    const manifest = { batchId, backupPath, sha256: sha(bytes), users: 47, evaluations: 55, pending: 45, preserved: 10, statusCounts: snapshot.counts, mode: fs.statSync(backupPath).mode & 0o777, actor, createdAt: new Date().toISOString() }
    secureWrite(`${backupPath}.manifest.json`, JSON.stringify(manifest, null, 2) + '\n')
    console.log(JSON.stringify(manifest, null, 2))
    return
  }
  const stat = fs.lstatSync(backupPath)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== 0 || (stat.mode & 0o077)) throw new Error('Backup must be a root-owned private regular file')
  const bytes = fs.readFileSync(backupPath), expectedHash = option('--expected-sha')
  if (!/^[a-f0-9]{64}$/.test(expectedHash || '') || sha(bytes) !== expectedHash) throw new Error('Explicit verified backup checksum required')
  const backup = decode(bytes)
  if (backup.batchId !== batchId || backup.database !== db.databaseName || backup.snapshot.roster.length !== 47 || backup.snapshot.records.length !== 55 || backup.snapshot.pendingIds.length !== 45) throw new Error('Backup identity or reviewed scope mismatch')
  if (mode === '--rollback') {
    const rollbackReason = option('--reason')
    const result = await service.rollback(batchId, rollbackReason)
    secureWrite(path.join(root, `${batchId}-rollback-${Date.now()}.json`), JSON.stringify(result, null, 2) + '\n')
    console.log(JSON.stringify(result, null, 2))
    return
  }
  if (mode === '--apply') {
    const result = await service.close({ batchId, reason: backup.reason, approvalReference: backup.approvalReference, snapshot: backup.snapshot, backup: { path: backupPath, sha256: expectedHash } })
    console.log(JSON.stringify(result, null, 2))
  }
  const verification = await service.verify(backup.snapshot, batchId)
  secureWrite(path.join(root, `${batchId}-verification-${Date.now()}.json`), JSON.stringify(verification, null, 2) + '\n')
  console.log(JSON.stringify(verification, null, 2))
  if (!verification.ok) throw new Error('Post-closeout verification requires review; no automatic rollback of intervening edits')
}
main().catch(error => { console.error(error.message); process.exitCode = 1 }).finally(async () => { await mongoose.disconnect() })
