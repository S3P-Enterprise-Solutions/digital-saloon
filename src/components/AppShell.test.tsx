import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from '@mui/material/styles'
import { describe, expect, it } from 'vitest'

import { LocaleProvider } from '../i18n'
import { theme } from '../theme'
import { AppShell } from './AppShell'

const noop = () => {}

function renderShell(pendingCount?: number): string {
  const queryClient = new QueryClient()
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <LocaleProvider>
          <AppShell
            salon={null}
            email="staff@salon.test"
            activeAdminNav="calendar"
            pendingCount={pendingCount}
            contentWidth="wide"
            onHomeClick={noop}
            onBalayageClick={noop}
            onBookClick={noop}
            onLoginClick={noop}
            onPrivacyClick={noop}
            onAdminClick={noop}
            onAdminPendingClick={noop}
            onAdminCustomersClick={noop}
            onAdminSettingsClick={noop}
            onSignOutClick={noop}
          >
            <div>content</div>
          </AppShell>
        </LocaleProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}

describe('AppShell pending requests badge', () => {
  it('omits the badge when there are no pending requests', () => {
    const html = renderShell(0)
    expect(html).toContain('Anfragen')
    expect(html).toContain('aria-label="Anfragen"')
    expect(html).not.toContain('aria-label="Anfragen (')
  })

  it('shows the pending count on Anfragen when there are pending requests', () => {
    const html = renderShell(4)
    expect(html).toContain('Anfragen')
    expect(html).toContain('>4<')
    expect(html).toContain('aria-label="Anfragen (4)"')
  })

  it('caps the displayed badge at 99+ for large pending counts', () => {
    const html = renderShell(120)
    expect(html).toContain('>99+<')
    expect(html).toContain('aria-label="Anfragen (120)"')
  })
})
