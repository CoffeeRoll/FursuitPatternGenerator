import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setShapeChoice, setToonyBase, setToonyChoice } from './model/bases'
import { loadHeadShape, loadToonyHeadShape } from './model/baseStyle'

// The head shapes chosen in Start › Presets for the Toony mammal presets (classic by default) and the birds.
setToonyChoice(loadToonyHeadShape())
setShapeChoice('bird', loadHeadShape('bird'))
// For comparing head bases: ?toonyBase=<id> loads that kind of animal's Toony presets on that base (wins over the choice).
setToonyBase(new URLSearchParams(window.location.search).get('toonyBase'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
