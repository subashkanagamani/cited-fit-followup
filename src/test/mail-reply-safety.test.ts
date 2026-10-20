import { expect, it, vi } from 'vitest';
vi.mock('@/lib/secure-box.server', () => ({ open: vi.fn(async () => ({ kind: 'smtp' })) }));
import { contactReplied } from '@/lib/mail-senders.server';
it('does not treat unsupported SMTP reply checking as no reply', async () => {
  await expect(contactReplied({ provider: 'SMTP', email: 'test@example.invalid', name: '', secret_ciphertext: 'test' }, 'lead@example.invalid', '2026-10-20')).rejects.toThrow('Automatic reply checks are unavailable');
});
it('does not treat missing mailbox credentials as no reply', async () => {
  await expect(contactReplied({ provider: 'GOOGLE', email: 'test@example.invalid', name: '', secret_ciphertext: null }, 'lead@example.invalid', '2026-10-20')).rejects.toThrow('reconnected');
});