import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setToonyBase } from './model/bases'

// For comparing head bases: ?toonyBase=<id> loads the mammals' Toony presets on that base.
setToonyBase(new URLSearchParams(window.location.search).get('toonyBase'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
