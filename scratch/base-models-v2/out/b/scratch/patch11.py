import sys
root = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/'
def sub(path, old, new, count=1):
    s = open(path).read()
    if s.count(old) != count:
        print('MISMATCH', path, repr(old[:70]), s.count(old)); sys.exit(1)
    s = s.replace(old, new)
    open(path, 'w').write(s)
hm = root + 'headModel.ts'
sub(hm, """const LIP_ROLL = 7
""", """const LIP_ROLL = 7
/** Height of the upper lip pads at lip puff 1 (mm). About 3 mm at the default 0.5: fur lies over that without darts. */
const LIP_PUFF_MM = 6.4
""")
sub(hm, """      const amp = p.lipPuff * 10
      const reach = Math.max(12, 1.3 * (p.philtrumLength + p.lipCurve) + 4, Math.sqrt(54 * amp))""", """      const amp = p.lipPuff * LIP_PUFF_MM
      const reach = Math.max(12, Math.sqrt(54 * amp))""")
sub(hm, """    // Pads and tuck.
    // 5 mm at the default 0.5: fur lies over that without darts; puffier pads need stretchy fur.
    // Narrow lips (short curves on a slim snout) get lower pads, which would otherwise be too
    // curved across for the fur.
    const amp = p.lipPuff * 10 * Math.min(1, xEnd / 25)""", """    // Pads and tuck.
    // Puffier pads than the default need stretchy fur. Narrow lips (short curves on a slim
    // snout) get lower pads, which would otherwise be too curved across for the fur.
    const amp = p.lipPuff * LIP_PUFF_MM * Math.min(1, xEnd / 25)""")
print('ok')
