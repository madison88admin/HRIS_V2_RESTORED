import assert from 'node:assert/strict'
import { before, after, beforeEach, test } from 'node:test'
import mongoose from 'mongoose'
import { createRequire } from 'node:module'
import express from 'express'
import jwt from 'jsonwebtoken'
import { createCloseoutService, CLOSED, SCOPE, digest } from '../modules/performance/administrativeCloseout.service.js'
import { createCloseoutRouter } from '../modules/performance/administrativeCloseout.routes.js'
import PE from '../modules/performance/performanceEvaluation.model.js'
const require = createRequire(import.meta.url)
const testPackage = name => require(process.env.CLOSEOUT_TEST_TOOLS && process.env.CLOSEOUT_TEST_TOOLS !== 'undefined' ? `${process.env.CLOSEOUT_TEST_TOOLS}/node_modules/${name}` : name)
const { MongoMemoryReplSet } = testPackage('mongodb-memory-server')
const request = testPackage('supertest')

// This suite never loads .env, never imports the app or starts jobs, never sends email.
// All documents are synthetic and all database operations use a disposable loopback replica set.
let repl, db, service, hr, staff, inactive, rows, app
const scope = Array.from({ length: 47 }, (_, i) => `synthetic${i}@example.test`)
const oid = () => new mongoose.Types.ObjectId()
const secret = 'isolated-closeout-test-secret-not-a-production-credential'
const reason = 'Synthetic HR-approved period administrative closeout'
const approvalReference = 'SYNTHETIC-APPROVAL-001'
const rejected = async (promise, code) => assert.rejects(promise, e => e.status === code)

before(async () => {
  process.env.NODE_ENV = 'test'
  process.env.JWT_SECRET = secret
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1', storageEngine: 'wiredTiger' }, binary: { version: '7.0.24' } })
  const uri = repl.getUri('hris_closeout_synthetic')
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/)
  assert.ok(uri.includes('/hris_closeout_synthetic'))
  await mongoose.connect(uri)
  db = mongoose.connection.db
  service = createCloseoutService(db, () => {}, scope)
  app = express(); app.use(express.json())
  app.use('/closeouts', createCloseoutRouter(() => service))
  app.use((err, req, res, next) => res.status(err.status || 500).json({ message: err.message }))
}, { timeout: 180000 })
after(async () => { await mongoose.disconnect(); if (repl) await repl.stop() })
beforeEach(async () => {
  for (const name of ['users', 'performanceevaluations', 'pe_administrative_closeouts', 'logs']) await db.collection(name).deleteMany({})
  hr = { _id: oid(), email: 'hr@example.test', role: 'hr', isActive: true }
  staff = { _id: oid(), email: 'staff@example.test', role: 'employee', isActive: true }
  inactive = { _id: oid(), email: 'disabled@example.test', role: 'hr', isActive: false }
  rows = scope.map(email => ({ _id: oid(), email, role: 'employee', isActive: true }))
  await db.collection('users').insertMany([hr, staff, inactive, ...rows])
  await db.collection('performanceevaluations').insertMany(rows.map((u, i) => ({ _id: oid(), employeeId: u._id, evaluator1Id: hr._id, evaluatorCount: 1, evaluationType: '1st-half', periodFrom: new Date('2026-01-01'), periodTo: new Date('2026-06-30'), status: i === 0 ? 'completed' : i === 1 ? 'acknowledged' : 'under-review', scores: { kpi1: { self: 5, supervisor: 4, hr: 3 } }, totalScore: 91, overallRating: 'A+', disposition: 'next-pe', acknowledgedBy: i < 2 ? u._id : null, acknowledgedAt: i < 2 ? new Date('2026-07-01') : null, evaluator2AgreedWithEvaluator1: false, deliberationConfirmedBy: null, createdAt: new Date('2026-01-01'), updatedAt: new Date('2026-01-01'), __v: 2 })))
})
async function input(batchId = 'synthetic-batch-001') { return { batchId, previewHash: (await service.preview(hr._id)).previewHash, reason, approvalReference } }
const auth = actor => `Bearer ${jwt.sign({ id: String(actor._id), role: actor.role }, secret, { expiresIn: '5m' })}`
const protectedData = doc => Object.fromEntries(Object.entries(doc).filter(([k]) => !['status', 'updatedAt', '__v', 'administrativeCloseout'].includes(k)))

test('production scope is unique, exactly 47, excludes Joseph', () => { assert.equal(SCOPE.length, 47); assert.equal(new Set(SCOPE).size, 47); assert.ok(!SCOPE.some(e => /joseph|tubera/.test(e))) })
test('preview is read-only and reports preserved and actionable rows', async () => { const p = await service.preview(hr._id); assert.equal(p.pendingCount, 45); assert.equal(p.preservedCount, 2); assert.equal(await db.collection('pe_administrative_closeouts').countDocuments(), 0) })
test('anonymous API request is rejected', async () => { assert.equal((await request(app).get('/closeouts/preview')).status, 401) })
test('employee cannot preview, close, audit or rollback', async () => {
  for (const [method, path] of [['get','/preview'],['post','/'],['get','/synthetic-batch-001'],['post','/synthetic-batch-001/rollback']]) assert.equal((await request(app)[method](`/closeouts${path}`).set('Authorization', auth(staff)).send({})).status, 403)
})
test('inactive HR is rejected by current database role check', async () => rejected(service.preview(inactive._id), 403))
test('stale JWT HR claim cannot elevate an employee', async () => { const token = jwt.sign({ id: String(staff._id), role: 'hr' }, secret); assert.equal((await request(app).get('/closeouts/preview').set('Authorization', `Bearer ${token}`)).status, 403) })
test('ordinary admin is not silently granted HR permission', async () => { await db.collection('users').updateOne({ _id: staff._id }, { $set: { role: 'admin' } }); await rejected(service.preview(staff._id), 403) })
test('incomplete roster fails closed', async () => { await db.collection('users').deleteOne({ _id: rows[0]._id }); await rejected(service.preview(hr._id), 409) })
test('stale preview rejects entire batch', async () => { const i = await input(); await db.collection('performanceevaluations').updateOne({ employeeId: rows[3]._id }, { $set: { totalScore: 89 } }); await rejected(service.close(hr._id, i), 409); assert.equal(await db.collection('performanceevaluations').countDocuments({ status: CLOSED }), 0) })
test('close is atomic, preserves all other fields and outside-scope records, and records audit', async () => {
  const outside = { _id: oid(), employeeId: staff._id, status: 'under-review' }; await db.collection('performanceevaluations').insertOne(outside)
  const before = await db.collection('performanceevaluations').find({}).sort({ _id: 1 }).toArray()
  const b = await service.close(hr._id, await input()); assert.equal(b.affectedEvaluations, 45)
  const afterDocs = await db.collection('performanceevaluations').find({}).sort({ _id: 1 }).toArray()
  for (let j = 0; j < before.length; j++) { assert.equal(digest(protectedData(before[j])), digest(protectedData(afterDocs[j]))); if (before[j]._id.equals(outside._id) || ['completed','acknowledged'].includes(before[j].status)) assert.equal(digest(before[j]), digest(afterDocs[j])) }
  assert.equal(await db.collection('logs').countDocuments({ resource: 'PE_ADMINISTRATIVE_CLOSEOUT' }), 1)
  const batch = await db.collection('pe_administrative_closeouts').findOne({ _id: b.batchId }); assert.equal(batch.records.length, 45)
  assert.ok(batch.records.every(r => r.before.status === 'under-review' && r.before.periodFrom instanceof Date && r.before.employeeId instanceof mongoose.Types.ObjectId))
})
test('same request retry is idempotent and creates only one audit event', async () => { const i = await input(); await service.close(hr._id, i); await service.close(hr._id, i); assert.equal(await db.collection('logs').countDocuments(), 1) })
test('batch ID reuse with different approval is rejected', async () => { const i = await input(); await service.close(hr._id, i); await rejected(service.close(hr._id, { ...i, approvalReference: 'different' }), 409) })
test('rollback restores statuses and protected BSON fields with monotonic versions', async () => {
  const before = await db.collection('performanceevaluations').find({}).sort({ _id: 1 }).toArray(); const b = await service.close(hr._id, await input())
  await service.rollback(hr._id, b.batchId, 'Synthetic rollback verification requested')
  const afterDocs = await db.collection('performanceevaluations').find({}).sort({ _id: 1 }).toArray()
  for (let j = 0; j < before.length; j++) { assert.equal(before[j].status, afterDocs[j].status); assert.equal(digest(protectedData(before[j])), digest(protectedData(afterDocs[j]))); assert.ok(afterDocs[j].__v >= before[j].__v) }
  assert.equal(await db.collection('logs').countDocuments(), 2)
})
test('rollback retry is idempotent', async () => { const b = await service.close(hr._id, await input()); await service.rollback(hr._id, b.batchId, 'Synthetic rollback verification requested'); await service.rollback(hr._id, b.batchId, 'Synthetic rollback verification requested'); assert.equal(await db.collection('logs').countDocuments(), 2) })
test('rollback refuses intervening changes atomically', async () => { const b = await service.close(hr._id, await input()); await db.collection('performanceevaluations').updateOne({ employeeId: rows[46]._id }, { $set: { remarks: 'Intervening edit' } }); await rejected(service.rollback(hr._id, b.batchId, 'Synthetic rollback verification requested'), 409); assert.equal(await db.collection('performanceevaluations').countDocuments({ status: CLOSED }), 45) })
test('audit failure rolls back the entire close operation', async () => {
  await db.command({ collMod: 'logs', validator: { $jsonSchema: { bsonType: 'object', required: ['deliberatelyMissing'] } }, validationLevel: 'strict', validationAction: 'error' })
  try { await assert.rejects(service.close(hr._id, await input())); assert.equal(await db.collection('performanceevaluations').countDocuments({ status: CLOSED }), 0); assert.equal(await db.collection('pe_administrative_closeouts').countDocuments(), 0) }
  finally { await db.command({ collMod: 'logs', validator: {} }) }
})
test('concurrent closeouts cannot duplicate closures', async () => { const i = await input(); const results = await Promise.allSettled([service.close(hr._id, i), service.close(hr._id, { ...i, batchId: 'synthetic-batch-002' })]); assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal(await db.collection('logs').countDocuments(), 1) })
test('closed evaluations reject ordinary model save and query updates', async () => { await service.close(hr._id, await input()); const doc = await PE.findOne({ status: CLOSED }); doc.remarks = 'Blocked edit'; await assert.rejects(doc.save(), e => e.status === 409); const result = await PE.updateOne({ _id: doc._id }, { $set: { status: 'under-review' } }); assert.equal(result.matchedCount, 0) })
test('audit API returns metadata only, never backup preimages', async () => { const b = await service.close(hr._id, await input()); const r = await request(app).get(`/closeouts/${b.batchId}`).set('Authorization', auth(hr)); assert.equal(r.status, 200); assert.equal(r.body.records, undefined); assert.equal(r.body.actor.email, hr.email) })
test('HR route preview works and uses no-store', async () => { const r = await request(app).get('/closeouts/preview').set('Authorization', auth(hr)); assert.equal(r.status, 200); assert.equal(r.headers['cache-control'], 'no-store') })
test('authenticated HR can close and roll back through HTTP', async () => {
  const i = await input()
  const closed = await request(app).post('/closeouts').set('Authorization', auth(hr)).send(i)
  assert.equal(closed.status, 200); assert.equal(closed.body.affectedEvaluations, 45)
  const restored = await request(app).post(`/closeouts/${i.batchId}/rollback`).set('Authorization', auth(hr)).send({ reason: 'Synthetic HR HTTP rollback verification' })
  assert.equal(restored.status, 200); assert.equal(restored.body.state, 'rolled-back')
})
test('missing reason and approval cannot change data', async () => { const i = await input(); await rejected(service.close(hr._id, { ...i, approvalReference: '' }), 400); await rejected(service.close(hr._id, { ...i, reason: 'short' }), 400); assert.equal(await db.collection('performanceevaluations').countDocuments({ status: CLOSED }), 0) })
test('unknown status fails closed', async () => { await db.collection('performanceevaluations').updateOne({ employeeId: rows[3]._id }, { $set: { status: 'unknown-legacy' } }); await rejected(service.preview(hr._id), 409) })
test('close, rollback, and new closeout remain valid without resetting versions', async () => { const one = await service.close(hr._id, await input()); await service.rollback(hr._id, one.batchId, 'Synthetic HR rollback and reclose validation'); const two = await service.close(hr._id, await input('synthetic-new-batch-003')); assert.equal(two.affectedEvaluations, 45); assert.equal(await db.collection('logs').countDocuments(), 3) })
