import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './shadcn.css'
import './index.css'
import './app.css'
import App from './App'
import { AppGuard } from './components/ErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <AppGuard>
        <App />
      </AppGuard>
    </MotionConfig>
  </StrictMode>,
)
