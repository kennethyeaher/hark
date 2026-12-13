// cosine similarity for unit normalized embedding vectors

/**
 * compute the dot product of two equal length normalized vectors.
 * @param {Float32Array | number[]} first unit normalized vector
 * @param {Float32Array | number[]} second unit normalized vector
 * @returns {number} cosine similarity from -1 to 1
 * @throws {TypeError} when either argument is not an array or Float32Array
 * @throws {RangeError} when vectors are empty or have different lengths
 */
export function cosineSimilarity(first, second) {
  if (!(first instanceof Float32Array || Array.isArray(first))) {
    throw new TypeError(`first vector must be a Float32Array or array, got ${String(first)}`)
  }
  if (!(second instanceof Float32Array || Array.isArray(second))) {
    throw new TypeError(`second vector must be a Float32Array or array, got ${String(second)}`)
  }
  if (first.length === 0 || second.length === 0) {
    throw new RangeError('vectors must not be empty')
  }
  if (first.length !== second.length) {
    throw new RangeError(`vector length mismatch: expected ${first.length}, got ${second.length}`)
  }
  let sum = 0
  for (let index = 0; index < first.length; index += 1) {
    sum += first[index] * second[index]
  }
  return sum
}
