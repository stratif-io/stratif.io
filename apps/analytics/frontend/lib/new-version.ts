const KEY = 'stratifio_reloaded_at'
const ONE_MINUTE = 60 * 1000

/**
 * A deployment replaces the files an open tab still points to. Vite reports the
 * first missing one: load the new version, at most once a minute.
 */
export function reloadOnNewVersion(reload = () => window.location.reload()): () => void {
  const onMissingFile = (event: Event) => {
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < ONE_MINUTE) return
    event.preventDefault()
    sessionStorage.setItem(KEY, String(Date.now()))
    reload()
  }
  window.addEventListener('vite:preloadError', onMissingFile)
  return () => window.removeEventListener('vite:preloadError', onMissingFile)
}
