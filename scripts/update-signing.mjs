// Called only by sign-update.ps1 over a local pipe. No private key in arguments or on disk.
import { generateKeyPairSync, createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

function rawPublic(key) {
  return Buffer.from(key.export({ format: 'jwk' }).x, 'base64url').toString('hex')
}

const [, , action, folder] = process.argv
if (action === 'init') {
  if (process.stdout.isTTY) throw new Error('Use sign-update.ps1')
  const pair = generateKeyPairSync('ed25519')
  process.stdout.write(JSON.stringify({
    private: pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    public: rawPublic(pair.publicKey),
  }))
} else if (action === 'sign' && folder) {
  const key = createPrivateKey({
    key: Buffer.from(readFileSync(0, 'ascii').trim(), 'base64'),
    type: 'pkcs8', format: 'der',
  })
  const pub = createPublicKey(key)
  const pinned = readFileSync(new URL('../src-tauri/update-key.hex', import.meta.url), 'ascii').trim()
  if (key.asymmetricKeyType !== 'ed25519' || rawPublic(pub) !== pinned) throw new Error('Key mismatch')
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw new Error('Stable version required')
  const zip = join(folder, `BuildBay-${version}-windows-x64.zip`)
  const size = statSync(zip).size
  if (!size || size > 128 * 1024 * 1024) throw new Error('Invalid size')
  const sha256 = createHash('sha256').update(readFileSync(zip)).digest('hex')
  const bytes = Buffer.from(`BuildBay windows-x64\n${version}\n${size}\n${sha256}\n`)
  const signature = sign(null, bytes, key)
  if (!verify(null, bytes, pub, signature)) throw new Error('Signature verification failed')
  const doc = { version, size, sha256, signature: signature.toString('hex') }
  writeFileSync(join(folder, 'buildbay-update.json'), JSON.stringify(doc, null, 2) + '\n', { flag: 'wx' })
} else throw new Error('Use sign-update.ps1')
