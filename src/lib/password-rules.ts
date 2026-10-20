export function validRecoveryPassword(password: string, confirmation: string) { return password.length >= 8 && password === confirmation; }
export function hasRecoveryHash(hash: string) { return new URLSearchParams(hash.replace(/^#/, '')).get('type') === 'recovery'; }
