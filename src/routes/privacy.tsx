import { lazy } from 'react'
import { createRoute } from '@tanstack/react-router'

import { useSalon } from '../hooks/useSalon'
import { rootRoute } from './root'

const PrivacyPage = lazy(() =>
  import('../pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
)

export const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/datenschutz',
  component: function PrivacyRoute() {
    const salon = useSalon()

    return <PrivacyPage salon={salon.data ?? null} />
  },
})
