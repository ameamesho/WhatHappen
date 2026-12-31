import { crc32, inflateRawSync } from 'node:zlib'
import { createHash } from 'node:crypto'

export const maxPackage = 16 * 1024 * 1024
export const sha = data => createHash('sha256').update(data).digest('hex')
const decoder = new TextDecoder('utf-8', {fatal:true})
function check(ok) {
  if (!ok) throw Error('插件包已损坏或格式不受支持，请重新下载')
}

// Small ZIP32 subset. Never pass archive paths to a shell or an extraction utility.
export function unpack(buf, core=false) {
  check(buf.length >= 22 && buf.length <= (core?128*1024*1024:maxPackage))
  const end = buf.length - 22
  const u16 = i => buf.readUInt16LE(i), u32 = i => buf.readUInt32LE(i)
  check(u32(end) === 0x06054b50 && !u32(end+4) && !u16(end+20))
  const count = u16(end+10)
  let i = u32(end+16), total = 0
  const boundary = i
  check(count && count <= 256 && count === u16(end+8) && i+u32(end+12) === end)
  const files = new Map(), seen = new Set()
  for (let n=0;n<count;n++) {
    check(i+46 <= end && u32(i) === 0x02014b50)
    const flags=u16(i+8), method=u16(i+10), size=u32(i+24), packed=u32(i+20)
    const offset=u32(i+42), length=u16(i+28)
    const raw=buf.subarray(i+46,i+46+length)
    const name=decoder.decode(raw)
    check(!(flags & ~0x80e) && [0,8].includes(method) && !u16(i+34))
    check(length && length<=200 && !seen.has(name.toLowerCase()) &&
      name.split('/').every(part => /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(part) &&
        !part.endsWith('.') && !/^(con|prn|aux|nul|lpt\d|com\d)(\.|$)/i.test(part)))
    seen.add(name.toLowerCase())
    check(offset+30<=boundary && u32(offset)===0x04034b50 && u16(offset+8)===method &&
      u16(offset+6)===flags && u16(offset+26)===length && buf.subarray(offset+30,offset+30+length).equals(raw))
    const start=offset+30+length+u16(offset+28)
    total += size
    check(start+packed<=boundary && size<=(core?160:8)*1024*1024 && total<=(core?192:32)*1024*1024)
    const input=buf.subarray(start,start+packed)
    const data=method===0?input:inflateRawSync(input,{maxOutputLength:size+1})
    check(data.length===size && crc32(data)===u32(i+16))
    files.set(name,data)
    i+=46+length+u16(i+30)+u16(i+32)
  }
  check(i===end)
  return files
}

// Deterministic store-only ZIP. File ordering and timestamps are stable across builds.
export function pack(files) {
  const parts=[], directory=[]
  let offset=0
  for (const key of [...files.keys()].sort()) {
    const name=Buffer.from(key), data=files.get(key)
    const h=Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50)
    h.writeUInt16LE(20,4)
    h.writeUInt16LE(0x800,6)
    h.writeUInt16LE(33,12)
    h.writeUInt32LE(crc32(data),14)
    h.writeUInt32LE(data.length,18)
    h.writeUInt32LE(data.length,22)
    h.writeUInt16LE(name.length,26)
    const c=Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50)
    c.writeUInt16LE(20,4)
    h.copy(c,6,4)
    c.writeUInt32LE(offset,42)
    parts.push(h,name,data)
    directory.push(c,name)
    offset+=h.length+name.length+data.length
  }
  const end=Buffer.alloc(22), index=Buffer.concat(directory)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(index.length,12)
  end.writeUInt32LE(offset,16)
  const buf=Buffer.concat([...parts,index,end])
  unpack(buf)
  return buf
}
