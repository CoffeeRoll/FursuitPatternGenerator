import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MeasureGuide } from '../src/components/MeasureGuide'
import { measureFor, type MeasureId } from '../src/components/measures'
import { Slider } from '../src/components/Controls'
import { PARAM_DEFS } from '../src/model/params'

const IDS: MeasureId[] = ['headCircumference', 'eyeSpacing', 'handLength', 'handWidth']

describe('how to measure', () => {
  it('has a drawing, steps and the usual range for every body measurement', () => {
    for (const id of IDS) {
      const html = renderToStaticMarkup(<MeasureGuide id={id} />)
      expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="[^"]{20,}"/)
      expect((html.match(/<li>/g) ?? []).length).toBeGreaterThanOrEqual(2)
      expect(html).toMatch(/Most adults/)
      expect(html).toMatch(/\d+–\d+ mm/)
    }
  })

  it('explains where the head circumference and eye spacing are measured', () => {
    const head = renderToStaticMarkup(<MeasureGuide id="headCircumference" />)
    expect(head).toMatch(/above your eyebrows/)
    expect(head).toMatch(/tops of your ears/)
    const eyes = renderToStaticMarkup(<MeasureGuide id="eyeSpacing" />)
    expect(eyes).toMatch(/pupil/)
  })

  it('gives each drawing its own arrow marker', () => {
    const a = renderToStaticMarkup(
      <>
        <MeasureGuide id="eyeSpacing" />
        <MeasureGuide id="handLength" />
      </>,
    )
    const ids = [...a.matchAll(/<marker id="([^"]+)"/g)].map((m) => m[1])
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    for (const id of ids) expect(a).toContain(`url(#${id})`)
  })

  it('puts the i on the head’s body measurements only', () => {
    const measured = PARAM_DEFS.filter((d) => measureFor(d.key)).map((d) => d.key)
    expect(measured.sort()).toEqual(['wearerCircumference', 'wearerEyeSpacing'])
  })

  it('shows the i next to the label, with the card closed to begin with', () => {
    const html = renderToStaticMarkup(
      <Slider label="Eye spacing" value={63} min={50} max={80} step={1} display="63 mm" howTo={<MeasureGuide id="eyeSpacing" />} onChange={() => {}} />,
    )
    expect(html).toContain('aria-label="How to measure your eye spacing"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('howto-card')
    const plain = renderToStaticMarkup(<Slider label="Height" value={0} min={-1} max={1} step={1} display="0" onChange={() => {}} />)
    expect(plain).not.toContain('howto-toggle')
  })
})
