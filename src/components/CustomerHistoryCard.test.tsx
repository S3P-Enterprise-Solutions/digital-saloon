import { renderToStaticMarkup } from 'react-dom/server'
import { ThemeProvider } from '@mui/material/styles'
import { describe, expect, it } from 'vitest'

import { LocaleProvider } from '../i18n'
import { theme } from '../theme'
import { CustomerHistoryCard } from './CustomerHistoryCard'

describe('CustomerHistoryCard', () => {
  it('renders unscheduled reservations with null or empty startAt without throwing Invalid time value', () => {
    const html = renderToStaticMarkup(
      <ThemeProvider theme={theme}>
        <LocaleProvider>
          <CustomerHistoryCard
            loading={false}
            selectedServiceNames={['Damenschnitt']}
            context={{
              customer: {
                id: 'cust-1',
                firstName: 'Anna',
                lastName: 'Muster',
                normalizedFullName: 'anna muster',
                nameKey: 'anna muster',
                email: 'anna@example.com',
                phone: null,
                stylistNotes: null,
                source: 'ONLINE',
                visitCount: 1,
                lastVisitMonth: null,
                archived: false,
              },
              history: [
                {
                  kind: 'reservation',
                  id: 'res:unscheduled-null',
                  reservationId: 'unscheduled-null',
                  startAt: null,
                  endAt: null,
                  durationMinutes: 60,
                  serviceName: 'Damenschnitt',
                  status: 'PENDING',
                  employeeName: null,
                  notes: null,
                  internalNote: null,
                },
                {
                  kind: 'reservation',
                  id: 'res:unscheduled-empty',
                  reservationId: 'unscheduled-empty',
                  startAt: '',
                  endAt: '',
                  durationMinutes: 45,
                  serviceName: 'Föhnen',
                  status: 'PENDING',
                  employeeName: null,
                  notes: null,
                  internalNote: null,
                },
              ],
            }}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(html).toContain('Damenschnitt')
    expect(html).toContain('Datum noch offen (auf Anfrage)')
  })
})
