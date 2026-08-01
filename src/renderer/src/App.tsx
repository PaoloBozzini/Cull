import { useEffect, useState } from 'react'
import type { AppInfo } from '@shared/ipc'

export function App(): React.JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void window.cull.getAppInfo().then(setInfo)
  }, [])

  return (
    <main className="shell">
      <h1>Cull</h1>
      <p className="tagline">Import, cull, export. Nothing else yet.</p>
      {info ? (
        <dl className="versions">
          <dt>app</dt>
          <dd>{info.app}</dd>
          <dt>electron</dt>
          <dd>{info.electron}</dd>
          <dt>node</dt>
          <dd>{info.node}</dd>
          <dt>sqlite</dt>
          <dd>{info.sqlite}</dd>
          <dt>libvips</dt>
          <dd>{info.vips}</dd>
        </dl>
      ) : (
        <p className="versions">loading…</p>
      )}
    </main>
  )
}
