import { renderToStaticMarkup } from 'react-dom/server'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { describe, expect, it } from 'vitest'

import { LocaleProvider } from '../i18n'
import { theme } from '../theme'
import { CalendarEventDialog } from './CalendarEventDialog'

const testTheme = createTheme(theme, {
  components: {
    MuiDialog: {
      defaultProps: {
        disablePortal: true,
      },
    },
  },
})

const baseSlot = {
  id: 'gcal_1',
  startAt: '2026-12-02T09:00:00.000Z',
  endAt: '2026-12-02T10:00:00.000Z',
  createdAt: '2026-12-01T08:00:00.000Z',
  source: 'GOOGLE_CALENDAR' as const,
  googleEventId: 'evt-1',
  title: 'Externe Buchung',
  reason: 'Externe Buchung',
  description: 'Notiz',
  isPrivate: false,
  redacted: false,
  canTogglePrivacy: true,
}

describe('CalendarEventDialog', () => {
  it('shows the delete button when slot.canDelete is true and onDelete is provided', () => {
    const html = renderToStaticMarkup(
      <ThemeProvider theme={testTheme}>
        <LocaleProvider>
          <CalendarEventDialog
            slot={{ ...baseSlot, canDelete: true }}
            busy={false}
            error={null}
            onClose={() => {}}
            onDelete={async () => {}}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(html).toContain('Externe Buchung')
    expect(html).toContain('Termin löschen')
  })

  it('hides the delete button when slot.canDelete is false', () => {
    const html = renderToStaticMarkup(
      <ThemeProvider theme={testTheme}>
        <LocaleProvider>
          <CalendarEventDialog
            slot={{ ...baseSlot, canDelete: false }}
            busy={false}
            error={null}
            onClose={() => {}}
            onDelete={async () => {}}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(html).not.toContain('Termin löschen')
  })
})
