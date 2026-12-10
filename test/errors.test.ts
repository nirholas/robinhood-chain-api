import { describe, it, expect } from 'vitest'
import { ApiError } from '../src/lib/errors.js'
import { createApp } from '../src/app.js'

/**
 * Every error body carries a `docs` link. The docs site is served by GitHub Pages
 * at the repository name, so the link must point there or it 404s for the caller.
 */
const DOCS_SITE = 'https://nirholas.github.io/robinhood-chain-api/'

describe('error docs links', () => {
  it('ApiError bodies link into the live docs site', () => {
    for (const err of [
      ApiError.badRequest('x'),
      ApiError.notFound('x'),
      ApiError.unknownSymbol('NOPE'),
      ApiError.upstream('x'),
      ApiError.paymentsDisabled(),
    ]) {
      expect(err.toBody().docs.startsWith(DOCS_SITE)).toBe(true)
    }
  })

  it('the 404 handler links into the live docs site', async () => {
    const res = await createApp().request('/v1/no-such-route')
    expect(res.status).toBe(404)
    const body = (await res.json()) as { docs: string }
    expect(body.docs.startsWith(DOCS_SITE)).toBe(true)
  })
})
