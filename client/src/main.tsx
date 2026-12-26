import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setToonyBase, setToonyChoice } from './model/bases'
import { loadToonyHeadShape } from './model/baseStyle'

// The head shape chosen in Start › Presets for the Toony presets (classic by default).
setToonyChoice(loadToonyHeadShape())
// For comparing head bases: ?toonyBase=<id> loads the mammals' Toony presets on that base (wins over the choice).
setToonyBase(new URLSearchParams(window.location.search).get('toonyBase'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
