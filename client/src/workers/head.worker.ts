/// <reference lib="webworker" />
import { HeadModel } from '../model/headModel'
import type { HeadParams } from '../model/params'
import { buildHeadMesh } from '../render/headGeometry'
import { serve } from './latestWins'
import type { HeadBuild } from '../render/runHead'

serve(
  (params: HeadParams): HeadBuild => {
    const model = new HeadModel(params)
    return { tables: model.tables, head: buildHeadMesh(model) }
  },
  ({ tables: t, head: h }) => [t.rT, t.cyT, t.gwT, t.ghT, h.positions, h.normals, h.uvs, h.indices].map((a) => a.buffer as ArrayBuffer),
)
