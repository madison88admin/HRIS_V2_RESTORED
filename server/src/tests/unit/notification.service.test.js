import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../modules/auth/user.model.js', () => ({
  default: {
    find: vi.fn(),
  },
}))

vi.mock('../../modules/notifications/notification.model.js', () => ({
  default: {
    create: vi.fn(),
  },
}))

vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}))

import User from '../../modules/auth/user.model.js'
import Notification from '../../modules/notifications/notification.model.js'
import { createNotificationSafe } from '../../modules/notifications/notification.service.js'

describe('Notification Service — createNotificationSafe', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    User.find.mockReset()
    Notification.create.mockReset()
  })

  it('retries when createNotification fails transiently and succeeds on a subsequent attempt', async () => {
    Notification.create
      .mockRejectedValueOnce(new Error('Transient DB error'))
      .mockResolvedValueOnce({ _id: 'notif-success' })

    const result = await createNotificationSafe({
      userId: 'user-1',
      type: 'general',
      title: 'Test',
      message: 'Retry test',
      link: '/test',
      eventKey: 'retry-event',
    })

    expect(Notification.create).toHaveBeenCalledTimes(2)
    expect(result).toEqual({ _id: 'notif-success' })
    expect(Notification.create.mock.calls[0][0].eventKey).toBe('retry-event')
  })

  it('notifies HR admins when createNotificationSafe fails after retries', async () => {
    const adminRecipients = [
      { _id: 'admin-1', email: 'admin1@test.local' },
      { _id: 'hr-1', email: 'hr1@test.local' },
    ]

    User.find.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(adminRecipients),
    }))

    Notification.create.mockImplementation(async (doc) => {
      if (doc.eventKey.startsWith('notification_failure_')) {
        return { ...doc, _id: `notif-${doc.userId}` }
      }
      throw new Error('Persistent DB failure')
    })

    const result = await createNotificationSafe({
      userId: 'user-2',
      type: 'general',
      title: 'Failure Test',
      message: 'Should alert HR admins',
      link: '/admin/notifications',
      eventKey: 'failure-event',
    })

    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(result).toBeNull()
    expect(Notification.create.mock.calls.length).toBeGreaterThanOrEqual(5)
    expect(Notification.create.mock.calls.slice(-2).map((call) => call[0].userId)).toEqual([
      'admin-1',
      'hr-1',
    ])
  })
})
