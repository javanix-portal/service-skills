/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BranchDot } from './BranchDot'
import { BRANCH_VAR } from './palette'
import { StatusIcon, type NodeStatus } from './StatusIcon'

// vitest runs from frontend/
const css = readFileSync('src/index.css', 'utf8')
const darkAt = css.indexOf('prefers-color-scheme: dark')
const themeAt = css.indexOf('@theme')
const light = css.slice(0, darkAt)
const dark = css.slice(darkAt, themeAt)

const token = (block: string, name: string) => {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(block)
  if (!match) throw new Error(`token ${name} missing`)
  return match[1]!
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const colors = Object.keys(BRANCH_VAR)

describe('branch palette', () => {
  it('defines exactly the eight API colours for light and dark', () => {
    expect(colors).toEqual(['red', 'orange', 'amber', 'green', 'teal', 'blue', 'purple', 'pink'])
    for (const id of colors) {
      expect(() => token(light, `branch-${id}`)).not.toThrow()
      expect(() => token(dark, `branch-${id}`)).not.toThrow()
      expect(css).toContain(`--color-branch-${id}: var(--branch-${id});`)
    }
  })

  it.each(colors)('%s: 4.5:1 on surface and 3:1 on bg in light', (id) => {
    const value = token(light, `branch-${id}`)
    expect(contrast(value, token(light, 'surface'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(value, token(light, 'bg'))).toBeGreaterThanOrEqual(3)
  })

  it.each(colors)('%s: 4.5:1 on surface and 3:1 on bg in dark', (id) => {
    const value = token(dark, `branch-${id}`)
    expect(contrast(value, token(dark, 'surface'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(value, token(dark, 'bg'))).toBeGreaterThanOrEqual(3)
  })

  it('keeps text on a 14% tint readable: fg on the tint is above 4.5:1', () => {
    for (const mode of [light, dark]) {
      const tint = (hex: string) => {
        const mix = (i: number) =>
          Math.round(
            parseInt(hex.slice(i, i + 2), 16) * 0.14 + parseInt(token(mode, 'surface').slice(i, i + 2), 16) * 0.86,
          )
        return `#${[1, 3, 5].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`
      }
      for (const id of colors)
        expect(contrast(token(mode, 'fg'), tint(token(mode, `branch-${id}`)))).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('visuals', () => {
  it('draws four different status shapes, hidden from assistive tech', () => {
    const statuses: NodeStatus[] = ['not_started', 'active', 'done', 'archived']
    const markup = statuses.map((s) => {
      const { container, unmount } = render(<StatusIcon status={s} />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      const html = svg.innerHTML
      unmount()
      return html
    })
    expect(new Set(markup).size).toBe(4)
  })

  it('renders a branch dot with the variable of its colour, hidden from assistive tech', () => {
    const { container } = render(<BranchDot color="teal" />)
    const dot = container.querySelector('span')!
    expect(dot.getAttribute('aria-hidden')).toBe('true')
    expect(dot.style.background).toContain('--branch-teal')
  })
})

const names = (block: string) => [...block.matchAll(/--([a-z-]+):\s*#[0-9a-f]{6};/gi)].map((m) => m[1]!).sort()

describe('dark appearance and motion', () => {
  it('redefines every colour token for dark', () => {
    expect(names(dark)).toEqual(names(light))
    expect(names(light)).toContain('branch-pink')
  })
})
