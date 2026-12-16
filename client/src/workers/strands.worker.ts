/// <reference lib="webworker" />
import { generateStrands, type StrandOptions, type StrandSource } from '../render/strands'
import { serve } from './latestWins'

serve(
  ({ sources, opts }: { sources: StrandSource[]; opts: StrandOptions }) => generateStrands(sources, opts),
  (set) => [set.root, set.normal, set.comb, set.color, set.clump, set.params].map((a) => a.buffer as ArrayBuffer),
)
