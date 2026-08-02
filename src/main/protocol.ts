import { pathToFileURL } from 'node:url'
import { net, protocol } from 'electron'
import { CULL_SCHEME } from '@shared/protocol'
import { CullUrlError, resolveCullUrl } from './protocol-url'

/** Must run before `app.whenReady`. */
export function registerCullScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: CULL_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
    }
  ])
}

export function registerCullProtocol(getLibraryRoot: () => string | null): void {
  protocol.handle(CULL_SCHEME, async (request) => {
    let absolute: string
    try {
      absolute = resolveCullUrl(getLibraryRoot(), request.url)
    } catch (cause) {
      const status = cause instanceof CullUrlError ? cause.status : 500
      return new Response(cause instanceof Error ? cause.message : 'Error', { status })
    }

    return net.fetch(pathToFileURL(absolute).toString())
  })
}
