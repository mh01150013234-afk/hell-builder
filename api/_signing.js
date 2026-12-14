// Per-app signing keys.
//
// One key is created per generated app, once. The private key never goes into the
// public app repo: it lives in the private builder repo and reaches the build only
// through that repo's Actions secrets. If the key is missing at build time the
// build fails loudly instead of shipping an app that can never be updated.
const forge = require('node-forge');
const sodium = require('tweetsodium');
const { gh, putFile, OWNER, CATALOG_REPO } = require('./_gh');

function randomPassword(len) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*';
  let out = '';
  for (let i = 0; i < len; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

function createKey(appName) {
  const pair = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = pair.publicKey;
  cert.serialNumber = '01' + Date.now().toString(16);
  cert.validity.notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  cert.validity.notAfter = new Date(Date.now() + 30 * 365 * 24 * 3600 * 1000);
  const attrs = [
    { name: 'commonName', value: String(appName).replace(/[^\x20-\x7E]/g, '').trim() || 'Hell App' },
    { name: 'organizationName', value: 'Hell Builder' },
    { name: 'organizationalUnitName', value: 'Apps' }
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(pair.privateKey, forge.md.sha256.create());

  const keyAsn1 = forge.pki.privateKeyToAsn1(pair.privateKey);
  const keyPkcs8 = forge.pki.wrapRsaPrivateKey(keyAsn1);
  const keyDer = Buffer.from(forge.asn1.toDer(keyPkcs8).getBytes(), 'binary');
  const certPem = forge.pki.certificateToPem(cert);
  const certDer = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), 'binary');
  const fingerprint = forge.md.sha256.create().update(certDer.toString('binary')).digest().toHex().toUpperCase();

  const backupPassword = randomPassword(20);
  const p12 = forge.pkcs12.toPkcs12Asn1(pair.privateKey, [cert], backupPassword, { algorithm: '3des' });
  const p12Der = Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');

  return {
    keyB64: keyDer.toString('base64'),
    certB64: certDer.toString('base64'),
    certPem: certPem,
    fingerprint: fingerprint,
    backupPassword: backupPassword,
    backupP12B64: p12Der.toString('base64'),
    createdAt: new Date().toISOString()
  };
}

async function setRepoSecret(repo, name, value) {
  const pub = await gh('/repos/' + repo + '/actions/secrets/public-key');
  const messageBytes = Buffer.from(String(value));
  const keyBytes = Buffer.from(pub.key, 'base64');
  const encryptedBytes = sodium.seal(messageBytes, keyBytes);
  await gh('/repos/' + repo + '/actions/secrets/' + name, {
    method: 'PUT',
    body: JSON.stringify({ encrypted_value: Buffer.from(encryptedBytes).toString('base64'), key_id: pub.key_id })
  });
}

async function loadKey(repoName) {
  try {
    const file = await gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/keys/' + repoName + '.json?ref=main');
    return JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
  } catch (e) {
    return null;
  }
}

async function ensureKey(repoName, appName) {
  let record = await loadKey(repoName);
  let created = false;
  if (!record) {
    const key = createKey(appName);
    record = {
      app: repoName,
      appName: appName,
      fingerprint: key.fingerprint,
      createdAt: key.createdAt,
      backupPassword: key.backupPassword,
      keyB64: key.keyB64,
      certB64: key.certB64,
      certPem: key.certPem,
      backupP12B64: key.backupP12B64
    };
    await putFile(
      OWNER + '/' + CATALOG_REPO,
      'keys/' + repoName + '.json',
      JSON.stringify(record, null, 2) + '\n',
      'Signing key for ' + appName
    );
    created = true;
  }
  if (!record.keyB64 || !record.certB64) {
    throw new Error('سجل مفتاح التوقيع ناقص للتطبيق ده');
  }
  // Push the key into the app repo's Actions secrets so the workflow can sign,
  // without the key ever sitting in the repo itself.
  await setRepoSecret(OWNER + '/' + repoName, 'HELL_SIGN_KEY_B64', record.keyB64);
  await setRepoSecret(OWNER + '/' + repoName, 'HELL_SIGN_CERT_B64', record.certB64);
  return { fingerprint: record.fingerprint, createdAt: record.createdAt, created: created };
}

module.exports = { ensureKey, loadKey, createKey };
