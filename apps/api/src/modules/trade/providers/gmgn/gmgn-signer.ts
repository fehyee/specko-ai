import { createPrivateKey, randomUUID, sign as cryptoSign, constants } from 'crypto';

export type GmgnSignAlgorithm = 'Ed25519' | 'RSA-SHA256';

export function detectGmgnAlgorithm(pem: string): GmgnSignAlgorithm {
  const key = createPrivateKey(pem);
  switch (key.asymmetricKeyType) {
    case 'ed25519':
      return 'Ed25519';
    case 'rsa':
      return 'RSA-SHA256';
    default:
      throw new Error(`Unsupported GMGN private key type: ${key.asymmetricKeyType}`);
  }
}

export function buildGmgnAuthQuery() {
  return {
    timestamp: Math.floor(Date.now() / 1000),
    client_id: randomUUID(),
  };
}

export function buildGmgnMessage(
  subPath: string,
  queryParams: Record<string, string | string[] | number | undefined>,
  body: string,
  timestamp: number,
) {
  const sortedQs = Object.keys(queryParams)
    .sort()
    .flatMap((key) => {
      const encodedKey = encodeURIComponent(key);
      const value = queryParams[key];
      if (value === undefined) return [];
      if (Array.isArray(value)) {
        return [...value]
          .sort()
          .map((item) => `${encodedKey}=${encodeURIComponent(String(item))}`);
      }
      return [`${encodedKey}=${encodeURIComponent(String(value))}`];
    })
    .join('&');

  return `${subPath}:${sortedQs}:${body}:${timestamp}`;
}

export function signGmgnMessage(message: string, privateKeyPem: string, algorithm: GmgnSignAlgorithm) {
  const msgBuf = Buffer.from(message, 'utf-8');
  if (algorithm === 'Ed25519') {
    return cryptoSign(null, msgBuf, privateKeyPem).toString('base64');
  }
  return cryptoSign('sha256', msgBuf, {
    key: privateKeyPem,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: 32,
  }).toString('base64');
}

export function normalizeGmgnPrivateKey(raw: string) {
  return raw.replace(/\\n/g, '\n').trim();
}
