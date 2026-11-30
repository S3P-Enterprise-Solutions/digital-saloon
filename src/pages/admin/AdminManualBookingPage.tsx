import type * as React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'

import { BookingMonthCalendar } from '../../components/BookingMonthCalendar'
import { CustomerHistoryCard } from '../../components/CustomerHistoryCard'
import type { AvailableSlotDto } from '../../data/bookingApi'
import { addMonths, slotsByDate, viennaTodayYmd } from '../../data/bookingCalendar'
import type { CustomerContextResponse, CustomerHistoryItem } from '../../data/customersApi'
import { formatViennaTime } from '../../data/dateFormat'
import type { EmployeeWithId } from '../../data/employees'
import {
  clampDurationMinutes,
  MAX_MANUAL_DURATION_MINUTES,
  MIN_MANUAL_DURATION_MINUTES,
  parseDurationMinutes,
} from '../../data/manualBookingDuration'
import { arePricesVisible } from '../../data/salonConfig'
import type { Customer } from '../../data/schemas'
import { formatServicePriceRange, localizedServiceName } from '../../data/serviceForm'
import type { ServiceWithId } from '../../data/services'
import { matchServicesForHistoryItem } from '../../data/serviceSimilarity'
import { formatBookedTime } from '../../data/weekPlanner'
import { useLocale } from '../../i18n'
import { brand } from '../../theme'

export type AdminManualBookingInitialCustomer = {
  customerId?: string | null
  firstName: string
  lastName: string
  phone: string
  email: string
  internalNote: string
}

export type AdminManualBookingPageProps = {
  mode: 'create' | 'edit'
  /** Two-step flow in create mode: step 1 picks services, step 2 picks date/time and customer. */
  step?: 1 | 2
  /** True when assigning date, time, and final duration to an unscheduled customer request. */
  isSchedulingRequest?: boolean
  /** Wishes and notes submitted by the customer (shown as reference while scheduling). */
  customerNotes?: string | null
  services: ServiceWithId[] | undefined
  customers?: Customer[]
  customerContext?: CustomerContextResponse
  customerContextLoading?: boolean
  durationMinutesOverride?: number | null
  onDurationOverrideChange?: (minutes: number | null) => void
  onCustomerLookupChange?: (lookup: {
    customerId?: string | null
    firstName: string
    lastName: string
    email: string | null
  }) => void
  onOpenCustomer?: (customerId: string) => void
  employees?: EmployeeWithId[]
  selectedEmployeeId?: string | null
  onEmployeeChange?: (employeeId: string | null) => void
  monthAnchorYmd: string
  monthSlots: AvailableSlotDto[] | undefined
  monthSlotsLoading: boolean
  monthSlotsError: boolean
  selectedServiceIds: string[]
  selectedDate: string | null
  /** `HH:MM` picked in the week planner; preselects that slot when it is free. */
  preferredTime: string | null
  /** Exact ISO start when editing; used if the preferred time chip is not in the free list yet. */
  preferredStartAt: string | null
  initialCustomer: AdminManualBookingInitialCustomer | null
  slots: AvailableSlotDto[] | undefined
  slotsLoading: boolean
  isSubmitting: boolean
  submitError: string | null
  onBackClick: () => void
  onContinueToDate?: () => void
  onBackToServices?: () => void
  onToggleService: (serviceId: string) => void
  onSetServices?: (serviceIds: string[]) => void
  onMonthAnchorChange: (anchorYmd: string) => void
  onDateChange: (dateYmd: string) => void
  onSubmit: (input: {
    serviceIds: string[]
    employeeId?: string | null
    startAt: string
    durationMinutesOverride?: number | null
    firstName: string
    lastName: string
    phone: string
    email: string | null
    internalNote: string | null
  }) => void
}

export const AdminManualBookingPage: React.FunctionComponent<AdminManualBookingPageProps> = ({
  mode,
  step = mode === 'edit' ? 2 : 1,
  isSchedulingRequest = false,
  customerNotes = null,
  services,
  customers,
  customerContext,
  customerContextLoading = false,
  durationMinutesOverride = null,
  onDurationOverrideChange,
  onCustomerLookupChange,
  onOpenCustomer,
  employees,
  selectedEmployeeId,
  onEmployeeChange,
  monthAnchorYmd,
  monthSlots,
  monthSlotsLoading,
  monthSlotsError,
  selectedServiceIds,
  selectedDate,
  preferredTime,
  preferredStartAt,
  initialCustomer,
  slots,
  slotsLoading,
  isSubmitting,
  submitError,
  onBackClick,
  onContinueToDate,
  onBackToServices,
  onToggleService,
  onSetServices,
  onMonthAnchorChange,
  onDateChange,
  onSubmit,
}) => {
  const { t, locale, intlLocale } = useLocale()
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    initialCustomer?.customerId ?? null,
  )
  const [firstName, setFirstName] = useState(initialCustomer?.firstName ?? '')
  const [lastName, setLastName] = useState(initialCustomer?.lastName ?? '')
  const [phone, setPhone] = useState(initialCustomer?.phone ?? '')
  const [email, setEmail] = useState(initialCustomer?.email ?? '')
  const [internalNote, setInternalNote] = useState(initialCustomer?.internalNote ?? '')
  const [pickedStartAt, setStartAt] = useState<string | null>(null)
  const [durationDraft, setDurationDraft] = useState<string | null>(null)
  const [selectedHistoryItemId, setSelectedHistoryItemId] = useState<string | null>(null)
  const [unmatchedServiceNotice, setUnmatchedServiceNotice] = useState(false)
  const preferredMatchStartAt =
    slots?.find((slot) => formatViennaTime(slot.startAt, 'de-AT') === preferredTime)?.startAt ??
    null
  const nextFreeStartAt = slots?.[0]?.startAt ?? null
  // Edit: keep the booking's own start even if it is missing from the free-slot list
  // (e.g. after a duration change) so saving customer fields cannot silently move time.
  const startAt =
    pickedStartAt ??
    preferredMatchStartAt ??
    (mode === 'edit' ? preferredStartAt : null) ??
    (mode === 'create' || isSchedulingRequest ? nextFreeStartAt : null)
  const showsNextFreeSuggestion =
    (mode === 'create' || isSchedulingRequest) &&
    startAt !== null &&
    nextFreeStartAt !== null &&
    startAt === nextFreeStartAt &&
    pickedStartAt === null &&
    preferredMatchStartAt === null

  const selectedServices = useMemo(
    () => (services ?? []).filter((service) => selectedServiceIds.includes(service.id)),
    [services, selectedServiceIds],
  )
  const totalDurationMinutes = selectedServices.reduce(
    (sum, service) => sum + Math.max(service.durationMinutes, service.durationMaxMinutes ?? 0),
    0,
  )
  const effectiveDurationMinutes = durationMinutesOverride ?? totalDurationMinutes
  const durationInputValue = durationDraft ?? String(effectiveDurationMinutes)
  const durationDraftOutOfRange =
    durationDraft !== null &&
    durationDraft.trim() !== '' &&
    parseDurationMinutes(durationDraft) === null
  const selectedServiceNames = useMemo(
    () => selectedServices.map((service) => localizedServiceName(service, locale)),
    [selectedServices, locale],
  )
  const notifyCustomerLookup = (next: {
    customerId?: string | null
    firstName: string
    lastName: string
    email: string
  }) => {
    onCustomerLookupChange?.({
      customerId: next.customerId ?? null,
      firstName: next.firstName,
      lastName: next.lastName,
      email: next.email.trim() || null,
    })
  }
  const pricesVisible = arePricesVisible()
  const todayYmd = viennaTodayYmd()
  const monthSlotsByDate = useMemo(() => slotsByDate(monthSlots ?? []), [monthSlots])
  const availableDates = useMemo(
    () => (selectedServiceIds.length > 0 ? new Set(monthSlotsByDate.keys()) : null),
    [selectedServiceIds, monthSlotsByDate],
  )

  const isTwoStepCreate = mode === 'create'
  const showServicesStep = !isTwoStepCreate || step === 1
  const showBookingStep = !isTwoStepCreate || step === 2

  const autoSelectContextKey = `${step}|${selectedServiceIds.join(',')}|${selectedEmployeeId ?? ''}|${durationMinutesOverride ?? ''}`
  const lastAutoSelectKeyRef = useRef(autoSelectContextKey)
  const manualMonthNavRef = useRef(false)
  const autoAdvanceRemainingRef = useRef(2)

  useEffect(() => {
    if (lastAutoSelectKeyRef.current !== autoSelectContextKey) {
      lastAutoSelectKeyRef.current = autoSelectContextKey
      manualMonthNavRef.current = false
      autoAdvanceRemainingRef.current = 2
    }

    if (
      !isTwoStepCreate ||
      step !== 2 ||
      selectedServiceIds.length === 0 ||
      selectedDate !== null ||
      monthSlotsLoading ||
      monthSlotsError ||
      monthSlots === undefined
    ) {
      return
    }

    const earliestDate =
      Array.from(monthSlotsByDate.keys())
        .sort()
        .find((ymd) => ymd >= todayYmd && (monthSlotsByDate.get(ymd)?.length ?? 0) > 0) ?? null

    if (earliestDate) {
      onDateChange(earliestDate)
      return
    }

    if (!manualMonthNavRef.current && autoAdvanceRemainingRef.current > 0) {
      autoAdvanceRemainingRef.current -= 1
      onMonthAnchorChange(addMonths(monthAnchorYmd, 1))
    }
  }, [
    autoSelectContextKey,
    isTwoStepCreate,
    step,
    selectedServiceIds.length,
    selectedDate,
    monthSlotsLoading,
    monthSlotsError,
    monthSlots,
    monthSlotsByDate,
    todayYmd,
    monthAnchorYmd,
    onDateChange,
    onMonthAnchorChange,
  ])

  const handleSelectHistoryItem = (item: CustomerHistoryItem) => {
    setSelectedHistoryItemId(item.id)
    setStartAt(null)

    const matchedServiceIds = matchServicesForHistoryItem(item, services ?? [])
    if (matchedServiceIds.length > 0 && onSetServices) {
      onSetServices(matchedServiceIds)
      setUnmatchedServiceNotice(false)
    } else {
      setUnmatchedServiceNotice(true)
    }

    if (item.durationMinutes > 0 && onDurationOverrideChange) {
      setDurationDraft(null)
      onDurationOverrideChange(item.durationMinutes)
    }

    const itemNote =
      item.kind === 'reservation' ? item.internalNote || item.notes || '' : item.description || ''
    if (itemNote.trim()) {
      setInternalNote(itemNote.trim())
    }

    // Explicit precedence: existing form value -> reservation snapshot -> customer profile.
    let nextPhone = phone.trim()
    let nextEmail = email.trim()
    if (!nextPhone && item.kind === 'reservation' && item.phone) {
      nextPhone = item.phone
    }
    if (!nextPhone && customerContext?.customer?.phone) {
      nextPhone = customerContext.customer.phone
    }
    if (!nextEmail && item.kind === 'reservation' && item.email) {
      nextEmail = item.email
    }
    if (!nextEmail && customerContext?.customer?.email) {
      nextEmail = customerContext.customer.email
    }
    if (nextPhone !== phone.trim()) setPhone(nextPhone)
    if (nextEmail !== email.trim()) setEmail(nextEmail)
  }

  return (
    <Stack spacing={3} sx={{ pb: isTwoStepCreate && step === 1 ? 10 : 0 }}>
      <Paper sx={{ p: 3 }}>
        <Typography variant="h1" gutterBottom>
          {isSchedulingRequest
            ? t('admin.scheduleRequestTitle')
            : mode === 'edit'
              ? t('admin.editReservationTitle')
              : t('admin.manualTitle')}
        </Typography>
        <Typography color="text.secondary">
          {isSchedulingRequest
            ? t('admin.scheduleRequestSubtitle')
            : mode === 'edit'
              ? t('admin.editReservationSubtitle')
              : t('admin.manualSubtitle')}
        </Typography>
        {isTwoStepCreate ? (
          <Typography variant="body2" color="primary.main" sx={{ fontWeight: 600, mt: 1 }}>
            {step === 1 ? t('book.step1Title') : t('book.step2Title')}
          </Typography>
        ) : null}
        <Button onClick={onBackClick} sx={{ mt: 2 }}>
          {t('admin.back')}
        </Button>
      </Paper>

      {customerNotes ? (
        <Alert severity="info">
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            {t('admin.customerRequestNotes')}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
            {customerNotes}
          </Typography>
        </Alert>
      ) : null}

      {isTwoStepCreate && step === 2 ? (
        <Paper sx={{ p: 2 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Box>
              <Typography sx={{ fontWeight: 600 }}>{selectedServiceNames.join(' + ')}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t('admin.totalDurationFormatted', {
                  duration: formatBookedTime(effectiveDurationMinutes),
                })}
              </Typography>
            </Box>
            {onBackToServices ? (
              <Button
                variant="outlined"
                size="small"
                onClick={() => {
                  setStartAt(null)
                  onBackToServices()
                }}
              >
                {t('book.backToServices')}
              </Button>
            ) : null}
          </Stack>
        </Paper>
      ) : null}

      <Paper sx={{ p: 3 }}>
        <Stack spacing={2}>
          {showBookingStep && customers && customers.length > 0 ? (
            <Autocomplete
              options={customers}
              value={customers.find((c) => c.id === selectedCustomerId) ?? null}
              getOptionLabel={(option) => {
                const name = `${option.firstName} ${option.lastName}`.trim()
                const meta = [option.email, option.phone].filter(Boolean).join(' · ')
                return meta ? `${name} (${meta})` : name
              }}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              onChange={(_, selected) => {
                setSelectedHistoryItemId(null)
                setUnmatchedServiceNotice(false)
                if (!selected) {
                  setSelectedCustomerId(null)
                  return
                }
                setSelectedCustomerId(selected.id)
                setFirstName(selected.firstName)
                setLastName(selected.lastName)
                setPhone(selected.phone ?? '')
                setEmail(selected.email ?? '')
                notifyCustomerLookup({
                  customerId: selected.id,
                  firstName: selected.firstName,
                  lastName: selected.lastName,
                  email: selected.email ?? '',
                })
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('admin.customerAutocompleteLabel')}
                  placeholder={t('admin.customerAutocompletePlaceholder')}
                  size="small"
                />
              )}
            />
          ) : null}

          {showBookingStep || customerContext || customerContextLoading ? (
            <CustomerHistoryCard
              context={customerContext}
              loading={customerContextLoading}
              selectedServiceNames={selectedServiceNames}
              currentDurationMinutes={effectiveDurationMinutes}
              selectedHistoryItemId={selectedHistoryItemId}
              onApplyDuration={
                onDurationOverrideChange
                  ? (minutes) => {
                      setStartAt(null)
                      setDurationDraft(null)
                      onDurationOverrideChange(minutes)
                    }
                  : undefined
              }
              onSelectHistoryItem={handleSelectHistoryItem}
              onOpenCustomer={onOpenCustomer}
            />
          ) : null}

          {unmatchedServiceNotice ? (
            <Alert severity="info" sx={{ py: 0.5 }}>
              {t('admin.customerContextNoServiceMatch')}
            </Alert>
          ) : null}

          {showServicesStep ? (
            <>
              <Typography variant="subtitle2">{t('admin.services')}</Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                  gap: 1,
                }}
              >
                {(services ?? []).map((service) => {
                  const selected = selectedServiceIds.includes(service.id)
                  return (
                    <Box
                      key={service.id}
                      component="button"
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setStartAt(null)
                        setDurationDraft(null)
                        setUnmatchedServiceNotice(false)
                        onToggleService(service.id)
                      }}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderRadius: 1.5,
                        border: '1.5px solid',
                        borderColor: selected ? 'primary.main' : 'divider',
                        bgcolor: selected ? brand.stone : 'background.paper',
                        px: 1.25,
                        py: 1,
                        font: 'inherit',
                        color: 'inherit',
                        width: '100%',
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', lineHeight: 1.3 }}>
                          {localizedServiceName(service, locale)}
                        </Typography>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums' }}
                        >
                          {t('book.durationMinutes', { minutes: service.durationMinutes })}
                          {pricesVisible
                            ? ` · ${formatServicePriceRange(service.priceCents, service.priceMaxCents)}`
                            : ''}
                        </Typography>
                      </Box>
                      <Checkbox
                        checked={selected}
                        tabIndex={-1}
                        readOnly
                        aria-hidden
                        size="small"
                        sx={{ p: 0.25 }}
                      />
                    </Box>
                  )
                })}
              </Box>

              {selectedServiceIds.length > 0 ? (
                <Stack spacing={1.5}>
                  <Typography variant="body2" color="text.secondary">
                    {t('book.selectedServicesCount', { count: selectedServiceIds.length })} ·{' '}
                    {t('admin.totalDurationFormatted', {
                      duration: formatBookedTime(effectiveDurationMinutes),
                    })}
                  </Typography>
                  {onDurationOverrideChange ? (
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
                    >
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={effectiveDurationMinutes <= MIN_MANUAL_DURATION_MINUTES}
                        onClick={() => {
                          setStartAt(null)
                          setDurationDraft(null)
                          onDurationOverrideChange(
                            Math.max(MIN_MANUAL_DURATION_MINUTES, effectiveDurationMinutes - 15),
                          )
                        }}
                      >
                        -15 min
                      </Button>
                      <TextField
                        label={t('admin.durationOverrideLabel')}
                        type="text"
                        size="small"
                        value={durationInputValue}
                        error={durationDraftOutOfRange}
                        onChange={(event) => {
                          const raw = event.target.value
                          if (!/^\d*$/.test(raw)) return
                          setDurationDraft(raw)
                          const parsed = parseDurationMinutes(raw)
                          if (parsed !== null) {
                            setStartAt(null)
                            onDurationOverrideChange(
                              parsed === totalDurationMinutes ? null : parsed,
                            )
                          }
                        }}
                        onBlur={() => {
                          if (durationDraft === null) return
                          const clamped = clampDurationMinutes(durationDraft)
                          if (clamped !== null) {
                            if (clamped !== effectiveDurationMinutes) {
                              setStartAt(null)
                            }
                            onDurationOverrideChange(
                              clamped === totalDurationMinutes ? null : clamped,
                            )
                          }
                          setDurationDraft(null)
                        }}
                        slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]*' } }}
                        sx={{ width: 170 }}
                      />
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={effectiveDurationMinutes >= MAX_MANUAL_DURATION_MINUTES}
                        onClick={() => {
                          setStartAt(null)
                          setDurationDraft(null)
                          onDurationOverrideChange(
                            Math.min(MAX_MANUAL_DURATION_MINUTES, effectiveDurationMinutes + 15),
                          )
                        }}
                      >
                        +15 min
                      </Button>
                      {durationMinutesOverride !== null &&
                      durationMinutesOverride !== totalDurationMinutes ? (
                        <Button
                          size="small"
                          onClick={() => {
                            setStartAt(null)
                            setDurationDraft(null)
                            onDurationOverrideChange(null)
                          }}
                        >
                          {t('admin.durationOverrideReset', {
                            duration: formatBookedTime(totalDurationMinutes),
                          })}
                        </Button>
                      ) : null}
                    </Stack>
                  ) : null}
                </Stack>
              ) : null}
            </>
          ) : null}

          {showBookingStep ? (
            <>
              {employees && employees.length > 0 && onEmployeeChange ? (
                <TextField
                  select
                  label={t('book.employeeTitle')}
                  value={selectedEmployeeId ?? ''}
                  onChange={(event) => {
                    setStartAt(null)
                    onEmployeeChange(event.target.value || null)
                  }}
                  fullWidth
                >
                  <MenuItem value="">{t('book.employeeAny')}</MenuItem>
                  {employees.map((emp) => (
                    <MenuItem key={emp.id} value={emp.id}>
                      {emp.displayName}
                    </MenuItem>
                  ))}
                </TextField>
              ) : null}

              <Paper
                variant="outlined"
                component="section"
                aria-labelledby="admin-manual-date"
                sx={{ p: { xs: 2, sm: 3 }, maxWidth: 640 }}
              >
                <Typography
                  id="admin-manual-date"
                  variant="h2"
                  sx={{ fontSize: '1.15rem', mb: 1.5 }}
                >
                  {t('book.step.date')}
                </Typography>
                <BookingMonthCalendar
                  monthAnchorYmd={monthAnchorYmd}
                  selectedDate={selectedDate}
                  todayYmd={todayYmd}
                  availableDates={availableDates}
                  loading={monthSlotsLoading}
                  error={monthSlotsError}
                  onMonthAnchorChange={(anchorYmd) => {
                    manualMonthNavRef.current = true
                    setStartAt(null)
                    onMonthAnchorChange(anchorYmd)
                  }}
                  onSelectDate={(dateYmd) => {
                    setStartAt(null)
                    onDateChange(dateYmd)
                  }}
                />
              </Paper>

              {selectedDate && selectedServiceIds.length > 0 ? (
                <>
                  <Typography variant="subtitle2">{t('admin.timeFreeLabel')}</Typography>
                  {slotsLoading ? <CircularProgress size={24} /> : null}
                  {showsNextFreeSuggestion ? (
                    <Alert severity="info" sx={{ py: 0.5 }}>
                      {t('admin.nextFreeSlotHint')}
                    </Alert>
                  ) : null}
                  {mode === 'edit' &&
                  startAt &&
                  slots &&
                  !slots.some((slot) => slot.startAt === startAt) ? (
                    <Alert severity="info" sx={{ py: 0.5 }}>
                      {t('admin.currentSlotKept', {
                        time: formatViennaTime(startAt, intlLocale),
                      })}
                    </Alert>
                  ) : null}
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {slots?.map((slot, index) => (
                      <Button
                        key={slot.startAt}
                        size="small"
                        variant={startAt === slot.startAt ? 'contained' : 'outlined'}
                        onClick={() => setStartAt(slot.startAt)}
                        sx={{ gap: 0.75 }}
                      >
                        {formatViennaTime(slot.startAt, intlLocale)}
                        {index === 0 ? (
                          <Chip
                            size="small"
                            label={t('admin.nextFreeSlotTag')}
                            color={startAt === slot.startAt ? 'default' : 'primary'}
                            variant={startAt === slot.startAt ? 'filled' : 'outlined'}
                            sx={{
                              height: 20,
                              fontSize: '0.7rem',
                              bgcolor:
                                startAt === slot.startAt ? 'rgba(255,255,255,0.22)' : undefined,
                              color: startAt === slot.startAt ? 'inherit' : undefined,
                              '& .MuiChip-label': { px: 0.75 },
                            }}
                          />
                        ) : null}
                      </Button>
                    ))}
                  </Box>
                  {slots && slots.length === 0 ? (
                    <Alert severity="info">{t('admin.noSlots')}</Alert>
                  ) : null}
                </>
              ) : null}

              <TextField
                label={t('book.firstName')}
                value={firstName}
                onChange={(event) => {
                  const next = event.target.value
                  setFirstName(next)
                  setSelectedCustomerId(null)
                  setSelectedHistoryItemId(null)
                  setUnmatchedServiceNotice(false)
                  notifyCustomerLookup({ firstName: next, lastName, email })
                }}
                required
                fullWidth
              />
              <TextField
                label={t('book.lastName')}
                value={lastName}
                onChange={(event) => {
                  const next = event.target.value
                  setLastName(next)
                  setSelectedCustomerId(null)
                  setSelectedHistoryItemId(null)
                  setUnmatchedServiceNotice(false)
                  notifyCustomerLookup({ firstName, lastName: next, email })
                }}
                required
                fullWidth
              />
              <TextField
                label={t('admin.phoneOptional')}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                fullWidth
              />
              <TextField
                label={t('admin.emailOptional')}
                value={email}
                onChange={(event) => {
                  const next = event.target.value
                  setEmail(next)
                  notifyCustomerLookup({
                    customerId: selectedCustomerId,
                    firstName,
                    lastName,
                    email: next,
                  })
                }}
                fullWidth
              />
              <TextField
                label={t('admin.noteOptional')}
                value={internalNote}
                onChange={(event) => setInternalNote(event.target.value)}
                fullWidth
                multiline
                minRows={2}
              />

              {submitError ? <Alert severity="error">{submitError}</Alert> : null}

              <Button
                variant="contained"
                disabled={
                  isSubmitting ||
                  selectedServiceIds.length === 0 ||
                  !startAt ||
                  firstName.trim().length === 0 ||
                  lastName.trim().length === 0
                }
                onClick={() => {
                  if (selectedServiceIds.length === 0 || !startAt) return
                  onSubmit({
                    serviceIds: selectedServiceIds,
                    ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
                    startAt,
                    ...(durationMinutesOverride !== null ? { durationMinutesOverride } : {}),
                    firstName: firstName.trim(),
                    lastName: lastName.trim(),
                    phone: phone.trim(),
                    email: email.trim().length > 0 ? email.trim() : null,
                    internalNote: internalNote.trim().length > 0 ? internalNote.trim() : null,
                  })
                }}
              >
                {isSubmitting
                  ? t('admin.saving')
                  : isSchedulingRequest
                    ? t('admin.scheduleAndConfirm')
                    : mode === 'edit'
                      ? t('admin.saveReservation')
                      : t('admin.createReservation')}
              </Button>
            </>
          ) : null}
        </Stack>
      </Paper>

      {isTwoStepCreate && step === 1 && selectedServiceIds.length > 0 && onContinueToDate ? (
        <Paper
          elevation={4}
          sx={{
            position: 'sticky',
            bottom: 12,
            zIndex: 10,
            p: 2,
            borderRadius: 2,
            border: '1px solid',
            borderColor: 'divider',
          }}
          aria-live="polite"
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Box>
              <Typography sx={{ fontWeight: 600 }}>
                {t('book.selectedServicesCount', { count: selectedServiceIds.length })} ·{' '}
                {t('admin.totalDurationFormatted', {
                  duration: formatBookedTime(effectiveDurationMinutes),
                })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {selectedServiceNames.join(' + ')}
              </Typography>
            </Box>
            <Button
              variant="contained"
              onClick={() => {
                setStartAt(null)
                onContinueToDate()
              }}
            >
              {t('book.continueToDate')}
            </Button>
          </Stack>
        </Paper>
      ) : null}
    </Stack>
  )
}
