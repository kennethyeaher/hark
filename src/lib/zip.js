// minimal uncompressed zip builder (method 0, store) with utf 8 filenames and crc 32

const encoder = new TextEncoder()

// precomputed ieee 802.3 crc 32 table
const crcTable = new Uint32Array(256)
for (let index = 0; index < 256; index += 1) {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  }
  crcTable[index] = value >>> 0
}

/**
 * compute the unsigned 32 bit crc 32 checksum of a byte array.
 * @param {Uint8Array} bytes input bytes
 * @returns {number} unsigned 32 bit checksum
 */
export function computeCrc32(bytes) {
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * build an uncompressed zip archive from named utf 8 text or byte entries.
 * @param {Array<{ name: string, content: string | Uint8Array }>} entries files to include
 * @returns {Uint8Array} valid zip archive bytes
 * @throws {TypeError} when entries is not an array or an entry is missing name or content
 */
export function buildZip(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError(`buildZip needs an array of entries, and got ${String(entries)}`)
  }

  const prepared = entries.map((entry, index) => {
    if (!entry || typeof entry.name !== 'string' || entry.name.trim() === '') {
      throw new TypeError(`zip entry ${index} needs a non empty name`)
    }
    const nameBytes = encoder.encode(entry.name)
    let dataBytes
    if (typeof entry.content === 'string') {
      dataBytes = encoder.encode(entry.content)
    } else if (entry.content instanceof Uint8Array) {
      dataBytes = entry.content
    } else {
      throw new TypeError(`zip entry ${entry.name} content must be a string or Uint8Array`)
    }
    return {
      nameBytes,
      dataBytes,
      crc: computeCrc32(dataBytes),
      offset: 0,
    }
  })

  // compute exact output byte length: local headers + payloads + central directory + eocd
  let localSectionSize = 0
  let centralDirectorySize = 0
  for (const item of prepared) {
    item.offset = localSectionSize
    localSectionSize += 30 + item.nameBytes.length + item.dataBytes.length
    centralDirectorySize += 46 + item.nameBytes.length
  }
  const totalSize = localSectionSize + centralDirectorySize + 22
  const output = new Uint8Array(totalSize)
  const view = new DataView(output.buffer)

  // write local file headers and file data
  let cursor = 0
  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true) // local file header signature
    view.setUint16(cursor + 4, 20, true) // version needed to extract (2.0)
    view.setUint16(cursor + 6, 0x0800, true) // utf 8 filename flag
    view.setUint16(cursor + 8, 0, true) // compression method 0 (store)
    view.setUint16(cursor + 10, 0, true) // mod time
    view.setUint16(cursor + 12, 0, true) // mod date
    view.setUint32(cursor + 14, item.crc, true)
    view.setUint32(cursor + 18, item.dataBytes.length, true)
    view.setUint32(cursor + 22, item.dataBytes.length, true)
    view.setUint16(cursor + 26, item.nameBytes.length, true)
    view.setUint16(cursor + 28, 0, true) // extra field length
    output.set(item.nameBytes, cursor + 30)
    cursor += 30 + item.nameBytes.length
    output.set(item.dataBytes, cursor)
    cursor += item.dataBytes.length
  }

  // write central directory records
  const centralOffset = cursor
  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true) // central directory header signature
    view.setUint16(cursor + 4, 20, true) // version made by
    view.setUint16(cursor + 6, 20, true) // version needed
    view.setUint16(cursor + 8, 0x0800, true) // utf 8 filename flag
    view.setUint16(cursor + 10, 0, true) // method 0 (store)
    view.setUint16(cursor + 12, 0, true) // mod time
    view.setUint16(cursor + 14, 0, true) // mod date
    view.setUint32(cursor + 16, item.crc, true)
    view.setUint32(cursor + 20, item.dataBytes.length, true)
    view.setUint32(cursor + 24, item.dataBytes.length, true)
    view.setUint16(cursor + 28, item.nameBytes.length, true)
    view.setUint16(cursor + 30, 0, true) // extra length
    view.setUint16(cursor + 32, 0, true) // comment length
    view.setUint16(cursor + 34, 0, true) // disk number
    view.setUint16(cursor + 36, 0, true) // internal attrs
    view.setUint32(cursor + 38, 0, true) // external attrs
    view.setUint32(cursor + 42, item.offset, true)
    output.set(item.nameBytes, cursor + 46)
    cursor += 46 + item.nameBytes.length
  }

  // write end of central directory record
  view.setUint32(cursor, 0x06054b50, true)
  view.setUint16(cursor + 4, 0, true) // disk number
  view.setUint16(cursor + 6, 0, true) // start disk
  view.setUint16(cursor + 8, prepared.length, true)
  view.setUint16(cursor + 10, prepared.length, true)
  view.setUint32(cursor + 12, centralDirectorySize, true)
  view.setUint32(cursor + 16, centralOffset, true)
  view.setUint16(cursor + 20, 0, true) // comment length

  return output
}
