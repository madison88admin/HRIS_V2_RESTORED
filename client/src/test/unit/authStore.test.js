import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';

vi.mock('../../lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('authStore refreshUser', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      token: null,
      authReady: false,
      isRefreshing: false,
      lastRefresh: null,
      refreshFailureCount: 0,
      error: null,
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('restores the user from a direct /auth/me payload during refresh', async () => {
    const user = {
      _id: 'user-1',
      email: 'ada@example.com',
      role: 'employee',
      personalInfo: { firstName: 'Ada' },
    };

    api.get.mockResolvedValue({ data: user });
    useAuthStore.setState({ token: 'token-123' });

    await useAuthStore.getState().refreshUser();

    const storedUser = useAuthStore.getState().user;
    expect(storedUser).toMatchObject({ email: 'ada@example.com', role: 'employee' });
    expect(storedUser?.firstName).toBe('Ada');
    expect(localStorage.getItem('hris_user')).toContain('Ada');
  });
});
