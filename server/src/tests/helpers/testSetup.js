import { vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.VITEST = 'true';
process.env.MOCK_EMAILS = 'true';
// Keep tests deterministic and ensure encryption tests use a synthetic key,
// never a developer or production secret from the surrounding environment.
process.env.ENCRYPTION_KEY = 'a'.repeat(64);

vi.mock('../../utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue({ messageId: 'mocked-test-email' }),
  sendWelcomeEmail: vi.fn().mockResolvedValue({ messageId: 'mocked-test-email' }),
  sendRejectionEmail: vi.fn().mockResolvedValue({ messageId: 'mocked-test-email' }),
  generateOfferLetterPDF: vi.fn().mockResolvedValue(Buffer.from('')),
}));

vi.mock('../../config/supabase.js', () => {
  const storageBucket = {
    upload: vi.fn().mockResolvedValue({ data: { path: 'mock/path' }, error: null }),
    remove: vi.fn().mockResolvedValue({ data: {}, error: null }),
    getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://example.com/mock' } }),
  };

  const storage = {
    from: vi.fn().mockReturnValue(storageBucket),
  };

  const auth = {
    admin: {
      createUser: vi.fn().mockResolvedValue({
        data: { user: { id: 'mock-supabase-user' } },
        error: null,
      }),
    },
  };

  return {
    initSupabase: vi.fn().mockReturnValue({ storage, auth }),
    getSupabaseClient: vi.fn().mockReturnValue({ storage, auth }),
  };
});
