import { useEffect, useRef, useState } from 'react'

// Fetch again whenever `deps` change. `loading` is derived: it is true until the response
// for the current deps arrives (the previous data stays visible meanwhile), and responses
// to outdated requests are ignored.
export function useApi(load, deps = []) {
  const key = JSON.stringify(deps)
  const [state, setState] = useState({ key: null, data: null, error: null })
  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let current = true
    loadRef.current()
      .then((data) => current && setState({ key, data, error: null }))
      .catch((error) => current && setState({ key, data: null, error }))
    return () => {
      current = false
    }
  }, [key])

  return { data: state.data, error: state.error, loading: state.key !== key }
}
