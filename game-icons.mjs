import fs from 'node:fs'
import path from 'node:path'
import { crc32, inflateRawSync, deflateSync } from 'node:zlib'
// The index2 entries are sorted by the inverted CRC32 of the full asset path.
export function openSqPack(base, readModel) {
  if (fs.statSync(base + 'index2').size > 32 * 1024 * 1024) throw Error('invalid index')
  const idx = fs.readFileSync(base + 'index2')
  const header = idx.readUInt32LE(12)
  const start = idx.readUInt32LE(header + 8),
    size = idx.readUInt32LE(header + 12)
  if (size % 8 || start + size > idx.length) throw Error('invalid index')
  function read(name) {
    const hash = ~crc32(Buffer.from(name.toLowerCase())) >>> 0
    let lo = 0,
      hi = size / 8
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (idx.readUInt32LE(start + 8 * mid) < hash) lo = mid + 1
      else hi = mid
    }
    if (lo >= size / 8 || idx.readUInt32LE(start + lo * 8) !== hash) return
    const ref = idx.readUInt32LE(start + lo * 8 + 4)
    if (ref & 1) return
    const fd = fs.openSync(base + 'dat' + ((ref >>> 1) & 7), 'r')
    const pos = (ref >>> 4) * 128
    try {
      const get = (at, len) => {
        const b = Buffer.alloc(len)
        if (fs.readSync(fd, b, 0, len, pos + at) !== len) throw Error('short')
        return b
      }
      const first = get(0, 24),
        baseOffset = first.readUInt32LE(),
        type = first.readUInt32LE(4),
        count = first.readUInt32LE(20)
      if (
        baseOffset > 65536 ||
        (type !== 3 && count > 1024) ||
        first.readUInt32LE(8) > 16000000 ||
        !(type === 2 || type === 4 || (type === 3 && readModel))
      )
        throw Error('header')
      const h = get(0, baseOffset),
        parts = []
      const block = (offset) => {
        const header = get(baseOffset + offset, 16)
        const compressed = header.readUInt32LE(8),
          raw = header.readUInt32LE(12)
        if (compressed > 32000 || raw > 32000) throw Error('block')
        const b = get(baseOffset + offset + 16, compressed === 32000 ? raw : compressed)
        return compressed === 32000 ? b : inflateRawSync(b, { maxOutputLength: 32000 })
      }
      if (type === 3) return readModel(h, block)
      if (type === 2) {
        for (let i = 0; i < count; i++) parts.push(block(h.readUInt32LE(24 + i * 8)))
      } else {
        parts.push(get(baseOffset, 80))
        let pos = h.readUInt32LE(24)
        for (let j = 0; j < h.readUInt32LE(40); j++) {
          parts.push(block(pos))
          pos += h.readUInt16LE(24 + count * 20 + j * 2)
        }
      }
      return Buffer.concat(parts)
    } finally {
      fs.closeSync(fd)
    }
  }
  return read
}
function sheet(ex, name, visit) {
  const h = ex('exd/' + name + '.exh'),
    size = h.readUInt16BE(6)
  if (h.toString('ascii', 0, 4) !== 'EXHF' || h.readUInt16BE(10) > 256) throw Error('invalid table')
  const pages = 32 + 4 * h.readUInt16BE(8)
  for (let page = 0; page < h.readUInt16BE(10); page++) {
    const stem = 'exd/' + name + '_' + h.readUInt32BE(pages + 8 * page)
    const d = ex(stem + '_chs.exd') || ex(stem + '_en.exd') || ex(stem + '.exd')
    if (d.toString('ascii', 0, 4) !== 'EXDF' || 32 + d.readUInt32BE(8) > d.length)
      throw Error('invalid sheet')
    for (let i = 32; i < 32 + d.readUInt32BE(8); i += 8) {
      const off = d.readUInt32BE(i + 4) + 6
      const text = off + size + d.readUInt32BE(off)
      visit(d.readUInt32BE(i), d.subarray(off, off + size), () =>
        d.toString('utf8', text, d.indexOf(0, text)),
      )
    }
  }
}
// Shared with the offline arena builder. UI PNG scanlines have a leading filter byte.
export function decodeBC1(tex, pixels, padding = 0) {
  const w = tex.readUInt16LE(8), h = tex.readUInt16LE(10), stride = 4 * w + padding
  let pos = tex.readUInt32LE(28)
  if (tex.readUInt32LE(4) !== 0x3420 || pixels.length !== h * stride ||
      pos + Math.ceil(w / 4) * Math.ceil(h / 4) * 8 > tex.length) throw Error('invalid BC1 texture')
  // BC1 blocks use two RGB565 endpoints and two-bit indices.
  const color = (v) =>
    [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31].map(Math.round)
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4, pos += 8) {
      const lo = tex.readUInt16LE(pos),
        hi = tex.readUInt16LE(pos + 2)
      const a = color(lo),
        b = color(hi)
      const palette =
        lo > hi
          ? [
              a,
              b,
              a.map((c, i) => Math.floor((2 * c + b[i]) / 3)),
              b.map((c, i) => Math.floor((2 * c + a[i]) / 3)),
            ]
          : [a, b, a.map((c, i) => Math.floor((c + b[i]) / 2)), [0, 0, 0]]
      const indices = tex.readUInt32LE(pos + 4)
      for (let i = 0; i < 16; i++) {
        const xx = x + (i % 4),
          yy = y + (i >> 2)
        if (xx >= w || yy >= h) continue
        const offset = yy * stride + padding + 4 * xx
        const idx = (indices >>> (2 * i)) & 3
        pixels.set(palette[idx], offset)
        pixels[offset + 3] = lo <= hi && idx === 3 ? 0 : 255
      }
    }
}

// Read the first mip of UI textures. Output is RGBA with one PNG filter byte per row.
function png(tex) {
  const w = tex.readUInt16LE(8),
    h = tex.readUInt16LE(10),
    format = tex.readUInt32LE(4)
  if (!w || !h || w > 512 || h > 512 || ![0x1450, 0x1440, 0x1441, 0x3420].includes(format)) return
  const stride = 1 + 4 * w
  const pixels = Buffer.alloc(h * stride)
  let pos = tex.readUInt32LE(28)
  if (format === 0x3420) {
    decodeBC1(tex, pixels, 1)
  } else {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const offset = y * stride + 1 + x * 4
        if (format === 0x1450) {
          pixels[offset] = tex[pos + 2]
          pixels[offset + 1] = tex[pos + 1]
          pixels[offset + 2] = tex[pos]
          pixels[offset + 3] = tex[pos + 3]
          pos += 4
        } else {
          const v = tex.readUInt16LE(pos)
          pos += 2
          const bits = format === 0x1441 ? 5 : 4,
            mask = (1 << bits) - 1
          for (let i = 0; i < 3; i++)
            pixels[offset + i] = Math.round((((v >> ((2 - i) * bits)) & mask) * 255) / mask)
          pixels[offset + 3] = bits === 5 ? (v >> 15) * 255 : (v >> 12) * 17
        }
      }
  }
  function chunk(type, data) {
    const b = Buffer.alloc(data.length + 12)
    b.writeUInt32BE(data.length)
    b.write(type, 4)
    data.copy(b, 8)
    b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4)
    return b
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(w)
  header.writeUInt32BE(h, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function openGame(game) {
  const pack = kind => openSqPack(path.join(game, 'sqpack', 'ffxiv', kind + '0000.win32.'))
  const ex = pack('0a'),
    ui = pack('06')
  const icons = {},
    names = {},
    actions = {},
    signs = []
  sheet(ex, 'status', (id, row, text) => {
    const key = id.toString(16).toUpperCase()
    const n = row.readUInt32BE(8)
    if (n) icons[key] = n
    names[key] = text()
  })
  sheet(ex, 'action', (id, row) => {
    const n = row.readUInt16BE(8)
    if (n) actions[id.toString(16).toUpperCase()] = n
  })
  sheet(ex, 'marker', (i, row) => {
    if (i >= 1 && i <= 17) signs[i - 1] = row.readUInt32BE(4)
  })
  signs[17] = 61832
  function icon(n, hr = true) {
    if (!Number.isInteger(n) || n <= 0 || n > 999999) return
    const stem = 'ui/icon/' + String(n - (n % 1000)).padStart(6, '0') + '/' + String(n).padStart(6, '0')
    const tex = (hr && ui(stem + '_hr1.tex')) || ui(stem + '.tex')
    return tex && png(tex)
  }
  if (!icon(62121) || !signs[0] || !icons['1'] || !actions['3']) throw Error('不支持的游戏资源版本')
  return { icons, names, actions, signs, icon }
}
