import { describe, expect, it } from 'vitest';
import { contactLinkedin, sameContact } from '@/lib/contact-identity';

describe('Duplicate contact identities', () => {
  it('matches trimmed, case-insensitive emails', () => {
    expect(sameContact({ email: ' Buyer@Example.com ' }, { email: 'buyer@example.com' })).toBe(true);
  });
  it('matches profile links across scheme, www, query and trailing slash differences', () => {
    expect(contactLinkedin('http://www.linkedin.com/in/buyer/?trk=abc')).toBe('linkedin.com/in/buyer');
    expect(sameContact({ linkedin_url: 'linkedin.com/in/buyer' }, { linkedin_url: 'https://www.linkedin.com/in/buyer/' })).toBe(true);
  });
  it('never matches two missing identities or different people', () => {
    expect(sameContact({}, {})).toBe(false);
    expect(sameContact({ linkedin_url: 'linkedin.com/in/a' }, { linkedin_url: 'linkedin.com/in/b' })).toBe(false);
  });
});