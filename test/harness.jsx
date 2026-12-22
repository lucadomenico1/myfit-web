// Solo per i test in locale: mostra la parte allenamento senza accesso
import { render } from 'preact'
import { useState } from 'preact/hooks'
import '../src/styles.css'
import { WorkoutTab, ActiveWorkout } from '../src/workout.jsx'
import { ToastHost } from '../src/ui.jsx'
import { useAppState } from '../src/store.js'
function H() {
  const s = useAppState(); const [open, setOpen] = useState(true)
  return <div class="app"><WorkoutTab me="test" /><div style={open ? '' : 'display:none'}><ActiveWorkout me="test" onMinimize={() => setOpen(false)} /></div><ToastHost /></div>
}
render(<H />, document.getElementById('app'))
