// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  animateActivePill,
  rememberActivePill,
  resetSlidingPills,
} from '../src/lib/sliding-pill.js'

afterEach(() => {
  resetSlidingPills()
  document.body.replaceChildren()
})

describe('sliding pill helper', () => {
  it('handles missing containers and jsdom zero rects without throwing', () => {
    const group = document.createElement('div')
    const first = document.createElement('button')
    first.setAttribute('aria-pressed', 'true')
    const second = document.createElement('button')
    second.setAttribute('aria-pressed', 'false')
    group.append(first, second)
    document.body.append(group)

    expect(() => rememberActivePill('test-group', null)).not.toThrow()
    expect(() => rememberActivePill('test-group', group)).not.toThrow()
    first.setAttribute('aria-pressed', 'false')
    second.setAttribute('aria-pressed', 'true')
    expect(() => animateActivePill('test-group', group)).not.toThrow()
  })
})
