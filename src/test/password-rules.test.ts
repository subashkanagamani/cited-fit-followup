import {describe,it,expect} from 'vitest';
import {validRecoveryPassword,hasRecoveryHash} from '@/lib/password-rules';
describe('Password recovery',()=>{it('requires matching passwords of at least 8 characters',()=>{expect(validRecoveryPassword('1234567','1234567')).toBe(false);expect(validRecoveryPassword('12345678','87654321')).toBe(false);expect(validRecoveryPassword('12345678','12345678')).toBe(true);});it('recognizes only recovery hashes',()=>{expect(hasRecoveryHash('#type=recovery&access_token=example')).toBe(true);expect(hasRecoveryHash('#type=signup')).toBe(false);});});
