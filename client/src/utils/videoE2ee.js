const PROTOCOL_VERSION = 'skillxchange-e2ee-v1';

function getSubtleCrypto() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto subtle API is unavailable in this environment');
  }
  return subtle;
}

export function assertBrowserE2eeSupport(env = globalThis) {
  if (!env?.crypto?.subtle) {
    throw new Error('Your browser does not support WebCrypto for end-to-end encryption.');
  }
  if (typeof env.Worker === 'undefined') {
    throw new Error('Your browser does not support Web Workers required for E2EE.');
  }
  const rtpSenderProto = env.RTCRtpSender?.prototype;
  const hasScriptTransform =
    Boolean(rtpSenderProto) &&
    'transform' in rtpSenderProto &&
    typeof env.RTCRtpScriptTransform !== 'undefined';
  const hasEncodedStreams =
    Boolean(rtpSenderProto) && 'createEncodedStreams' in rtpSenderProto;

  if (!hasScriptTransform && !hasEncodedStreams) {
    throw new Error(
      'Your browser does not support WebRTC Encoded Streams required for mandatory E2EE.'
    );
  }
}

export async function generateEphemeralKeyPair() {
  const subtle = getSubtleCrypto();
  return subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
}

export async function exportPublicKeyBase64(publicKey) {
  const subtle = getSubtleCrypto();
  const raw = await subtle.exportKey('raw', publicKey);
  const bytes = new Uint8Array(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function importPublicKeyBase64(base64) {
  if (typeof base64 !== 'string' || base64.trim() === '') {
    throw new Error('Invalid public key');
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const subtle = getSubtleCrypto();
  return subtle.importKey(
    'raw',
    bytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

export function encodeCanonicalTranscript(fields) {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error('Transcript fields must be a non-empty array');
  }
  const encoder = new TextEncoder();
  const chunks = fields.map((field) => {
    if (typeof field !== 'string' || field.trim() === '') {
      throw new Error('All transcript fields must be non-empty strings');
    }
    return encoder.encode(field);
  });
  const totalLength = chunks.reduce((sum, chunk) => sum + 4 + chunk.length, 0);
  const buffer = new Uint8Array(totalLength);
  const view = new DataView(buffer.buffer);

  let offset = 0;
  for (const chunk of chunks) {
    view.setUint32(offset, chunk.length, false);
    offset += 4;
    buffer.set(chunk, offset);
    offset += chunk.length;
  }
  return buffer;
}

export async function deriveE2eeMaterial({
  privateKey,
  peerPublicKey,
  exchangeId,
  roomName,
  teacherIdentity,
  learnerIdentity,
  teacherPublicKeyBase64,
  learnerPublicKeyBase64,
}) {
  const subtle = getSubtleCrypto();
  const transcript = encodeCanonicalTranscript([
    PROTOCOL_VERSION,
    exchangeId,
    roomName,
    teacherIdentity,
    learnerIdentity,
    teacherPublicKeyBase64,
    learnerPublicKeyBase64,
  ]);

  let sharedBits = null;
  let safetyBytes = null;

  try {
    sharedBits = await subtle.deriveBits(
      { name: 'ECDH', public: peerPublicKey },
      privateKey,
      256
    );

    const ikm = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveBits']);
    const encoder = new TextEncoder();
    const saltInput = encoder.encode(`${roomName}:${exchangeId}`);
    const salt = new Uint8Array(await subtle.digest('SHA-256', saltInput));

    const mediaInfoPrefix = encoder.encode(`${PROTOCOL_VERSION}:media:`);
    const mediaInfo = new Uint8Array(mediaInfoPrefix.length + transcript.length);
    mediaInfo.set(mediaInfoPrefix, 0);
    mediaInfo.set(transcript, mediaInfoPrefix.length);

    const safetyInfoPrefix = encoder.encode(`${PROTOCOL_VERSION}:safety:`);
    const safetyInfo = new Uint8Array(safetyInfoPrefix.length + transcript.length);
    safetyInfo.set(safetyInfoPrefix, 0);
    safetyInfo.set(transcript, safetyInfoPrefix.length);

    const mediaKeyBits = await subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info: mediaInfo },
      ikm,
      256
    );
    const safetyBits = await subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info: safetyInfo },
      ikm,
      64
    );

    safetyBytes = new Uint8Array(safetyBits);
    const safetyNumber = Array.from(safetyBytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 15)
      .toUpperCase();

    return {
      mediaKeyBytes: new Uint8Array(mediaKeyBits),
      safetyNumber,
    };
  } finally {
    if (sharedBits) {
      zeroizeBytes(new Uint8Array(sharedBits));
    }
    if (safetyBytes) {
      zeroizeBytes(safetyBytes);
    }
  }
}

export function zeroizeBytes(bytes) {
  if (bytes && typeof bytes.fill === 'function') {
    bytes.fill(0);
  }
}
