// Runs before the first paint, so that a dark page never starts white. React takes over with
// hooks/use-theme.ts, and stores/app-store.ts keeps the choice.
;(function () {
  var theme = null
  try {
    theme = JSON.parse(localStorage.getItem('stratifio-storage')).state.theme
  } catch {
    // Nothing was kept yet.
  }
  var isDark =
    theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  if (isDark) document.documentElement.classList.add('dark')
})()
