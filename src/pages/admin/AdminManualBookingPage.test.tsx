import { renderToStaticMarkup } from 'react-dom/server'
import { ThemeProvider } from '@mui/material/styles'
import { describe, expect, it } from 'vitest'

import { LocaleProvider } from '../../i18n'
import { de } from '../../i18n/messages'
import { theme } from '../../theme'
import { AdminManualBookingPage } from './AdminManualBookingPage'

const sampleServices = [
  {
    id: 'svc-cut',
    nameDe: 'Herrenhaarschnitt',
    nameIt: 'Taglio uomo',
    descriptionDe: null,
    descriptionIt: null,
    durationMinutes: 30,
    durationMaxMinutes: null,
    priceCents: 3500,
    priceMaxCents: null,
    bookingMode: 'INSTANT' as const,
    active: true,
    sortOrder: 1,
    allowedEmployeeIds: null,
  },
]

const baseProps = {
  services: sampleServices,
  monthAnchorYmd: '2026-12-01',
  monthSlots: [
    { startAt: '2026-12-02T08:00:00.000Z', endAt: '2026-12-02T08:30:00.000Z' },
    { startAt: '2026-12-02T08:30:00.000Z', endAt: '2026-12-02T09:00:00.000Z' },
  ],
  monthSlotsLoading: false,
  monthSlotsError: false,
  preferredTime: null,
  preferredStartAt: null,
  initialCustomer: null,
  slotsLoading: false,
  isSubmitting: false,
  submitError: null,
  onBackClick: () => {},
  onContinueToDate: () => {},
  onBackToServices: () => {},
  onToggleService: () => {},
  onMonthAnchorChange: () => {},
  onDateChange: () => {},
  onSubmit: () => {},
}

describe('AdminManualBookingPage', () => {
  it('shows only service selection on step 1 and reveals Weiter zur Terminauswahl after picking a service', () => {
    const emptyHtml = renderToStaticMarkup(
      <ThemeProvider theme={theme}>
        <LocaleProvider>
          <AdminManualBookingPage
            {...baseProps}
            mode="create"
            step={1}
            selectedServiceIds={[]}
            selectedDate={null}
            slots={undefined}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(emptyHtml).toContain('Herrenhaarschnitt')
    expect(emptyHtml).toContain('Schritt 1 von 2: Leistungen wählen')
    expect(emptyHtml).not.toContain('Weiter zur Terminauswahl')
    expect(emptyHtml).not.toContain('admin-manual-date')

    const selectedHtml = renderToStaticMarkup(
      <ThemeProvider theme={theme}>
        <LocaleProvider>
          <AdminManualBookingPage
            {...baseProps}
            mode="create"
            step={1}
            selectedServiceIds={['svc-cut']}
            selectedDate={null}
            slots={undefined}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(selectedHtml).toContain('Weiter zur Terminauswahl')
    expect(selectedHtml).not.toContain('admin-manual-date')
  })

  it('renders step 2 with selected service summary, calendar, and auto-selected first free slot', () => {
    const step2Html = renderToStaticMarkup(
      <ThemeProvider theme={theme}>
        <LocaleProvider>
          <AdminManualBookingPage
            {...baseProps}
            mode="create"
            step={2}
            selectedServiceIds={['svc-cut']}
            selectedDate="2026-12-02"
            slots={baseProps.monthSlots}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(step2Html).toContain('Schritt 2 von 2: Termin &amp; Kontaktdaten')
    expect(step2Html).toContain(de['book.backToServices'])
    expect(step2Html).toContain('admin-manual-date')
    expect(step2Html).toContain('Nächster freier Termin')
    expect(step2Html).toContain('Termin anlegen')
  })

  it('shows an explicit empty-availability alert on step 2 when no slots exist and keeps duration controls accessible', () => {
    const emptyStep2Html = renderToStaticMarkup(
      <ThemeProvider theme={theme}>
        <LocaleProvider>
          <AdminManualBookingPage
            {...baseProps}
            mode="create"
            step={2}
            selectedServiceIds={['svc-cut']}
            selectedDate={null}
            monthSlots={[]}
            slots={undefined}
            onDurationOverrideChange={() => {}}
          />
        </LocaleProvider>
      </ThemeProvider>,
    )

    expect(emptyStep2Html).toContain(de['admin.noSlots'])
    expect(emptyStep2Html).toContain('-15 min')
    expect(emptyStep2Html).toContain('+15 min')
  })
})
