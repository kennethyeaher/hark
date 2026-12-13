import { describe, it, expect } from 'vitest'
import { buildZip, computeCrc32 } from '../src/lib/zip.js'

describe('zip builder', () => {
  it('computes standard ieee 802.3 crc 32 for known ascii input', () => {
    const bytes = new TextEncoder().encode('123456789')
    expect(computeCrc32(bytes)).toBe(0xcbf43926)
  })

  it('builds a valid uncompressed zip archive with headers and central directory', () => {
    const archive = buildZip([
      { name: 'hello.txt', content: 'Hello, Hark!' },
      { name: 'nested/data.bin', content: new Uint8Array([1, 2, 3, 4]) },
    ])
    const view = new DataView(archive.buffer)
    // starts with local file header signature PK\x03\x04
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    // ends with end of central directory signature PK\x05\x06
    const eocdOffset = archive.length - 22
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50)
    // entry count matches 2
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2)
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2)
    // contains the stored text verbatim
    const text = new TextDecoder().decode(archive)
    expect(text).toContain('hello.txt')
    expect(text).toContain('Hello, Hark!')
    expect(text).toContain('nested/data.bin')
  })

  it('builds an empty zip archive with zero entries', () => {
    const archive = buildZip([])
    expect(archive.length).toBe(22)
    const view = new DataView(archive.buffer)
    expect(view.getUint32(0, true)).toBe(0x06054b50)
    expect(view.getUint16(8, true)).toBe(0)
  })

  it('rejects invalid inputs', () => {
    expect(() => buildZip(null)).toThrow(/needs an array/)
    expect(() => buildZip([{ name: '', content: 'x' }])).toThrow(/non empty name/)
    expect(() => buildZip([{ name: 'a.txt', content: 123 }])).toThrow(/string or Uint8Array/)
  })
})
