import { describe, expect, it } from 'vitest'
import { cosineSimilarity } from '../../src/search/cosine.js'

describe('cosineSimilarity', () => {
  it('computes dot products for identical, orthogonal, opposite, and hand computed vectors', () => {
    const x = new Float32Array([1, 0, 0])
    const y = new Float32Array([0, 1, 0])
    const negX = new Float32Array([-1, 0, 0])
    expect(cosineSimilarity(x, x)).toBeCloseTo(1, 6)
    expect(cosineSimilarity(x, y)).toBeCloseTo(0, 6)
    expect(cosineSimilarity(x, negX)).toBeCloseTo(-1, 6)

    // 0.6 * 0.8 + 0.8 * 0.6 = 0.96
    const a = new Float32Array([0.6, 0.8, 0])
    const b = new Float32Array([0.8, 0.6, 0])
    expect(cosineSimilarity(a, b)).toBeCloseTo(0.96, 6)
  })

  it('throws on length mismatch, empty vectors, and non vector arguments', () => {
    expect(() => cosineSimilarity(new Float32Array([1, 0]), new Float32Array([1]))).toThrow(
      RangeError
    )
    expect(() => cosineSimilarity(new Float32Array([]), new Float32Array([]))).toThrow(RangeError)
    expect(() => cosineSimilarity('bad', new Float32Array([1]))).toThrow(TypeError)
    expect(() => cosineSimilarity(new Float32Array([1]), null)).toThrow(TypeError)
  })
})
