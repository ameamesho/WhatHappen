import {createPublicKey, verify} from 'node:crypto'
import {pack, unpack} from './whp.mjs'

export const publisher = createPublicKey(`-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEa9VL4JSt3jbVJVzvueYiK0iaOs2J
ceo9HSOZfG+q8mrzBJLlmxgmA2gsRIVuMeLmCxH5kP5Ap5gFjn9FUas2ww==
-----END PUBLIC KEY-----`)
export const signatureName = 'publisher.sig'
export const signingData = payload => Buffer.concat([Buffer.from('WhatHappen/WHP/v1\0'),payload])

// Sign the canonical ZIP without the signature. Reject changes to ZIP metadata too.
export function verifiedFiles(bytes, files=unpack(bytes)) {
  const sig = files.get(signatureName)
  if (sig?.length === 64 && pack(files).equals(bytes)) {
    const payload = new Map(files)
    payload.delete(signatureName)
    if (verify('sha256',signingData(pack(payload)),{key:publisher,dsaEncoding:'ieee-p1363'},sig))
      return payload
  }
  throw Error('插件签名无效或缺失，请重新下载官方插件包')
}
