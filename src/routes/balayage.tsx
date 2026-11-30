import { lazy } from 'react'
import { createRoute, redirect, useNavigate, type AnyRoute } from '@tanstack/react-router'

import { getAppMode } from './appMode'
import type { BalayageContent } from '../features/balayage/content'
import { customerOnly } from './customerOnly'

const BalayagePage = lazy(() =>
  import('../features/balayage/BalayagePage').then((m) => ({ default: m.BalayagePage })),
)

export function createBalayageRoute(parent: AnyRoute, content: BalayageContent): AnyRoute {
  return createRoute({
    getParentRoute: () => parent,
    path: '/balayage',
    beforeLoad: () => {
      if (getAppMode() === 'admin') {
        throw redirect({ to: '/admin' })
      }
    },
    component: customerOnly(function BalayageRoute() {
      const navigate = useNavigate()

      return (
        <BalayagePage
          content={content}
          onSelectPackage={(serviceId) => {
            void navigate({ to: '/book', search: { serviceId } })
          }}
          onBookClick={() => {
            void navigate({ to: '/book' })
          }}
        />
      )
    }),
  })
}
