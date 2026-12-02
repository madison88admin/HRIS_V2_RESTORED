import express from 'express'
import mongoose from 'mongoose'
import { verifyToken, requireRole } from '../../middleware/auth.js'
import { createCloseoutService } from './administrativeCloseout.service.js'

export const createCloseoutRouter = (getService = () => createCloseoutService(mongoose.connection.db)) => {
  const router = express.Router()
  router.use(verifyToken, requireRole(['hr', 'super-admin']))
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  const run = fn => async (req, res, next) => {
    try { res.json(await fn(getService(), req)) } catch (err) { next(err) }
  }
  router.get('/preview', run((service, req) => service.preview(req.user.id)))
  router.post('/', run((service, req) => service.close(req.user.id, req.body)))
  router.get('/:batchId', run((service, req) => service.audit(req.user.id, req.params.batchId)))
  router.post('/:batchId/rollback', run((service, req) => service.rollback(req.user.id, req.params.batchId, req.body.reason)))
  return router
}
export default createCloseoutRouter()
