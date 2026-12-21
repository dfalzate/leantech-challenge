import type { Router } from 'express'

/** The parts of an Express 5 route these tests read; @types/express doesn't declare `methods`. */
interface RouteLayer {
  path: string
  methods: Record<string, boolean>
  stack: { handle: unknown }[]
}

/** Each route of a router as [method, path, handler], in registration order. */
export function routesOf(router: Router): [string, string, unknown][] {
  return router.stack.flatMap((layer) => {
    const route = layer.route as RouteLayer | undefined
    if (!route) return []
    return Object.keys(route.methods).map(
      (method): [string, string, unknown] => [
        method.toUpperCase(),
        route.path,
        route.stack.at(-1)?.handle,
      ],
    )
  })
}
