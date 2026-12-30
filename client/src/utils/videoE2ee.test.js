import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertBrowserE2eeSupport,
  generateEphemeralKeyPair,
  exportPublicKeyBase64,
  importPublicKeyBase64,
  deriveE2eeMaterial,
} from './videoE2ee.js';

test('both participants derive identical mediaKeyBytes and 15-hex safetyNumber', async () => {
  const teacherKP = await generateEphemeralKeyPair();
  const learnerKP = await generateEphemeralKeyPair();

  const pubT = await exportPublicKeyBase64(teacherKP.publicKey);
  const pubL = await exportPublicKeyBase64(learnerKP.publicKey);

  const importedPubT = await importPublicKeyBase64(pubT);
  const importedPubL = await importPublicKeyBase64(pubL);

  const common = {
    exchangeId: 'ex_123',
    roomName: 'room_abc',
    teacherIdentity: 'usr_t',
    learnerIdentity: 'usr_l',
    teacherPublicKeyBase64: pubT,
    learnerPublicKeyBase64: pubL,
  };

  const teacherMat = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: importedPubL,
    ...common,
  });

  const learnerMat = await deriveE2eeMaterial({
    privateKey: learnerKP.privateKey,
    peerPublicKey: importedPubT,
    ...common,
  });

  assert.deepEqual(teacherMat.mediaKeyBytes, learnerMat.mediaKeyBytes);
  assert.equal(teacherMat.safetyNumber, learnerMat.safetyNumber);
  assert.match(teacherMat.safetyNumber, /^[0-9A-F]{15}$/);
});

test('different roomName, exchangeId, or transcript ordering produce different keys', async () => {
  const teacherKP = await generateEphemeralKeyPair();
  const learnerKP = await generateEphemeralKeyPair();
  const pubT = await exportPublicKeyBase64(teacherKP.publicKey);
  const pubL = await exportPublicKeyBase64(learnerKP.publicKey);
  const importedPubL = await importPublicKeyBase64(pubL);

  const base = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: importedPubL,
    exchangeId: 'ex_1',
    roomName: 'room_1',
    teacherIdentity: 'usr_t',
    learnerIdentity: 'usr_l',
    teacherPublicKeyBase64: pubT,
    learnerPublicKeyBase64: pubL,
  });

  const diffRoom = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: importedPubL,
    exchangeId: 'ex_1',
    roomName: 'room_2',
    teacherIdentity: 'usr_t',
    learnerIdentity: 'usr_l',
    teacherPublicKeyBase64: pubT,
    learnerPublicKeyBase64: pubL,
  });

  const swappedOrder = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: importedPubL,
    exchangeId: 'ex_1',
    roomName: 'room_1',
    teacherIdentity: 'usr_l',
    learnerIdentity: 'usr_t',
    teacherPublicKeyBase64: pubL,
    learnerPublicKeyBase64: pubT,
  });

  assert.notDeepEqual(base.mediaKeyBytes, diffRoom.mediaKeyBytes);
  assert.notDeepEqual(base.mediaKeyBytes, swappedOrder.mediaKeyBytes);
});

test('rejects invalid public keys and unsupported browsers', async () => {
  await assert.rejects(() => importPublicKeyBase64(''), /Invalid public key/);
  await assert.rejects(() => importPublicKeyBase64('not-valid-key'));

  assert.throws(
    () => assertBrowserE2eeSupport({ crypto: globalThis.crypto, Worker: class {} }),
    /WebRTC Encoded Streams/
  );
});

test('different exchangeId and peer public keys produce different keys, and missing transcript fields are rejected', async () => {
  const teacherKP = await generateEphemeralKeyPair();
  const learnerKP1 = await generateEphemeralKeyPair();
  const learnerKP2 = await generateEphemeralKeyPair();
  const pubT = await exportPublicKeyBase64(teacherKP.publicKey);
  const pubL1 = await exportPublicKeyBase64(learnerKP1.publicKey);
  const pubL2 = await exportPublicKeyBase64(learnerKP2.publicKey);

  const mat1 = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: await importPublicKeyBase64(pubL1),
    exchangeId: 'ex_1',
    roomName: 'room_1',
    teacherIdentity: 'usr_t',
    learnerIdentity: 'usr_l',
    teacherPublicKeyBase64: pubT,
    learnerPublicKeyBase64: pubL1,
  });

  const diffEx = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: await importPublicKeyBase64(pubL1),
    exchangeId: 'ex_2',
    roomName: 'room_1',
    teacherIdentity: 'usr_t',
    learnerIdentity: 'usr_l',
    teacherPublicKeyBase64: pubT,
    learnerPublicKeyBase64: pubL1,
  });

  const diffPeer = await deriveE2eeMaterial({
    privateKey: teacherKP.privateKey,
    peerPublicKey: await importPublicKeyBase64(pubL2),
    exchangeId: 'ex_1',
    roomName: 'room_1',
    teacherIdentity: 'usr_t',
    learnerIdentity: 'usr_l',
    teacherPublicKeyBase64: pubT,
    learnerPublicKeyBase64: pubL2,
  });

  assert.notDeepEqual(mat1.mediaKeyBytes, diffEx.mediaKeyBytes);
  assert.notDeepEqual(mat1.mediaKeyBytes, diffPeer.mediaKeyBytes);

  await assert.rejects(
    () =>
      deriveE2eeMaterial({
        privateKey: teacherKP.privateKey,
        peerPublicKey: learnerKP1.publicKey,
        exchangeId: '',
        roomName: 'room_1',
        teacherIdentity: 'usr_t',
        learnerIdentity: 'usr_l',
        teacherPublicKeyBase64: pubT,
        learnerPublicKeyBase64: pubL1,
      }),
    /All transcript fields must be non-empty strings/
  );
});
