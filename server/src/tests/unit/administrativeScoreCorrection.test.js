import { describe, expect, it, vi } from 'vitest'
import mongoose from 'mongoose'
import { createScoreCorrectionService } from '../../modules/performance/administrativeScoreCorrection.service.js'

describe('administrative score correction history', () => {
  it('returns the stored previousValues alongside afterValues', async () => {
    const actorId = new mongoose.Types.ObjectId()
    const evaluationId = new mongoose.Types.ObjectId()
    const storedRows = [{ previousValues: { 'scores.kpi1.hr': 70 }, afterValues: { 'scores.kpi1.hr': 75 } }]
    const toArray = vi.fn().mockResolvedValue(storedRows)
    const sort = vi.fn().mockReturnValue({ toArray })
    const correctionsFind = vi.fn().mockReturnValue({ sort })
    const usersFindOne = vi.fn().mockResolvedValue({ _id: actorId, role: 'hr', isActive: true })
    const service = createScoreCorrectionService({
      collection(name) {
        if (name === 'users') return { findOne: usersFindOne }
        if (name === 'pe_score_corrections') return { find: correctionsFind }
        if (name === 'performanceevaluations' || name === 'logs') return {}
        throw new Error('Unexpected collection')
      },
    })

    await expect(service.list(String(actorId), String(evaluationId))).resolves.toEqual(storedRows)
    expect(correctionsFind).toHaveBeenCalledWith(
      { evaluationId },
      { projection: expect.objectContaining({ previousValues: 1, afterValues: 1 }) }
    )
  })
})
