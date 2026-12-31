import { createRemoteJWKSet, jwtVerify } from 'jose';

// Pinned on this host during installation. Never derive the key URL from a request.
export function ownerAccess({ issuer, audience, owner }, keys) {
  if (
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
    !/^[a-f0-9]{64}$/.test(audience) ||
    !owner?.includes('@')
  )
    throw Error('Missing Access settings');
  keys ??= createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'email'],
    });
    return payload.type === 'app' && payload.email === owner;
  };
}
