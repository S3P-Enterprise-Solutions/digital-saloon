import type * as React from 'react'
import { useState } from 'react'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  InputLabel,
  ListItemText,
  MenuItem,
  OutlinedInput,
  Paper,
  Radio,
  RadioGroup,
  Select,
  type SelectChangeEvent,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined'

import type {
  CreateEmployeeAccountResult,
  EmployeeAccountInput,
  EmployeeAccountMode,
  StaffAccountRole,
  StaffMember,
} from '../../data/adminAccessApi'
import { EmployeeDayExceptionForm } from '../../components/EmployeeDayExceptionForm'
import { WeeklyHoursForm, type HoursSaveState } from '../../components/WeeklyHoursForm'
import type { CreateEmployeeProfileForAdminInput } from '../../data/employeeAdminApi'
import type {
  EmployeeDayExceptionWithId,
  EmployeeWorkingHoursByWeekday,
} from '../../data/employeeSchedule'
import { weeklyDraftOf, type WeeklyDraft } from '../../data/openingHoursForm'
import type { EmployeeWithId } from '../../data/employees'
import { bilingualServiceName } from '../../data/serviceForm'
import type { ServiceWithId } from '../../data/services'
import { translateEmployeeCallableError } from '../../data/employeeCallableErrors'
import type { TimeInterval } from '../../data/schemas'
import { useLocale } from '../../i18n'

export type AdminEmployeesPageProps = {
  employees: EmployeeWithId[] | undefined
  isLoading: boolean
  isError: boolean
  staffMembers: StaffMember[]
  linkableAdmins: StaffMember[]
  services: ServiceWithId[] | undefined
  servicesLoading: boolean
  canManageAccounts: boolean
  currentUserUid: string | null
  selectedEmployeeId: string | null
  onSelectEmployee: (employeeId: string | null) => void
  onBackClick: () => void
  onCreateEmployeeAccount: (input: EmployeeAccountInput) => Promise<CreateEmployeeAccountResult>
  onLinkAdminProfile: (input: CreateEmployeeProfileForAdminInput) => Promise<void>
  onSaveProfile: (input: {
    employeeUid: string
    displayName: string
    serviceIds: string[]
  }) => Promise<void>
  onSetBookable: (employeeUid: string, active: boolean) => Promise<void>
  onSetAuthDisabled: (employeeUid: string, disabled: boolean) => Promise<void>
  onSetPassword: (employeeUid: string, password: string) => Promise<void>
  onSetRole: (employeeUid: string, role: StaffAccountRole) => Promise<void>
  onSendPasswordReset: (email: string) => Promise<void>
  onSoftRemove: (employeeUid: string) => Promise<void>
  employeeWeekly: EmployeeWorkingHoursByWeekday | undefined
  employeeWeeklyLoading: boolean
  employeeWeeklyError: boolean
  weeklyHoursSave: HoursSaveState
  onSaveWeeklyHours: (draft: WeeklyDraft) => void
  employeeDayExceptions: EmployeeDayExceptionWithId[] | undefined
  employeeDayExceptionsLoading: boolean
  employeeDayExceptionsError: boolean
  onSaveDayException: (input: {
    employeeUid: string
    exceptionId: string
    date: string
    closed: boolean
    intervals?: TimeInterval[]
  }) => Promise<void>
  onDeleteDayException: (input: { employeeUid: string; exceptionId: string }) => Promise<void>
  todayYmd: string
  bookableBusy: boolean
  authBusy: boolean
  profileBusy: boolean
  createBusy: boolean
  linkBusy: boolean
  removeBusy: boolean
  passwordBusy: boolean
  roleBusy: boolean
  passwordResetBusy: boolean
  dayExceptionBusy: boolean
}

type CreateDoneState =
  null | { kind: 'password' } | { kind: 'invited' } | { kind: 'inviteFailed'; email: string }

const CreateAccountSection: React.FunctionComponent<{
  busy: boolean
  resendBusy: boolean
  onCreate: (input: EmployeeAccountInput) => Promise<CreateEmployeeAccountResult>
  onResendInvite: (email: string) => Promise<void>
}> = ({ busy, resendBusy, onCreate, onResendInvite }) => {
  const { t } = useLocale()
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StaffAccountRole>('employee')
  const [mode, setMode] = useState<EmployeeAccountMode>('invite')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<CreateDoneState>(null)

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        setError(null)
        setDone(null)
        const payload: EmployeeAccountInput =
          mode === 'invite'
            ? { mode: 'invite', displayName, email, role }
            : { mode: 'password', displayName, email, password, role }
        void onCreate(payload)
          .then((result) => {
            setDisplayName('')
            setEmail('')
            setRole('employee')
            setPassword('')
            if (mode === 'invite') {
              setDone(
                result.inviteEmailSent
                  ? { kind: 'invited' }
                  : { kind: 'inviteFailed', email: result.member.email || email },
              )
            } else {
              setDone({ kind: 'password' })
            }
          })
          .catch((err: unknown) => {
            setError(translateEmployeeCallableError(err, t))
          })
      }}
    >
      <Typography component="h3" sx={{ fontWeight: 600, mb: 1 }}>
        {t('admin.employeesCreateAccountTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('admin.employeesCreateAccountHint')}
      </Typography>
      <Stack spacing={2}>
        <TextField
          label={t('admin.accountDisplayName')}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
          fullWidth
          size="small"
        />
        <TextField
          label={t('admin.accountEmail')}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          fullWidth
          size="small"
        />
        <TextField
          select
          label={t('admin.employeesRoleLabel')}
          value={role}
          onChange={(e) => setRole(e.target.value === 'admin' ? 'admin' : 'employee')}
          fullWidth
          size="small"
        >
          <MenuItem value="employee">{t('admin.employeesRoleEmployee')}</MenuItem>
          <MenuItem value="admin">{t('admin.employeesRoleAdmin')}</MenuItem>
        </TextField>
        <FormControl component="fieldset">
          <FormLabel component="legend" sx={{ fontSize: '0.875rem' }}>
            {t('admin.employeeCreateModeLabel')}
          </FormLabel>
          <RadioGroup
            value={mode}
            onChange={(event) => {
              const nextMode = event.target.value === 'password' ? 'password' : 'invite'
              setMode(nextMode)
              setError(null)
            }}
          >
            <FormControlLabel
              value="invite"
              control={<Radio size="small" />}
              label={t('admin.employeeCreateModeInvite')}
            />
            <FormControlLabel
              value="password"
              control={<Radio size="small" />}
              label={t('admin.employeeCreateModePassword')}
            />
          </RadioGroup>
          {mode === 'invite' ? (
            <FormHelperText sx={{ mx: 0 }}>
              {t('admin.employeeCreateModeInviteHint')}
            </FormHelperText>
          ) : null}
        </FormControl>
        {mode === 'password' ? (
          <TextField
            label={t('admin.accountPassword')}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            fullWidth
            size="small"
            slotProps={{ htmlInput: { minLength: 8 } }}
          />
        ) : null}
        {error ? <Alert severity="error">{error}</Alert> : null}
        {done?.kind === 'password' ? (
          <Typography role="status" sx={{ color: 'success.main', fontWeight: 600 }}>
            {t('admin.employeeCreated')}
          </Typography>
        ) : null}
        {done?.kind === 'invited' ? (
          <Typography role="status" sx={{ color: 'success.main', fontWeight: 600 }}>
            {t('admin.employeeCreatedInvited')}
          </Typography>
        ) : null}
        {done?.kind === 'inviteFailed' ? (
          <Alert
            severity="warning"
            action={
              <Button
                color="inherit"
                size="small"
                disabled={resendBusy}
                onClick={() => {
                  setError(null)
                  void onResendInvite(done.email)
                    .then(() => {
                      setDone({ kind: 'invited' })
                    })
                    .catch((err: unknown) => {
                      setError(translateEmployeeCallableError(err, t))
                    })
                }}
              >
                {resendBusy ? t('admin.saving') : t('admin.employeeResendInvite')}
              </Button>
            }
          >
            {t('admin.employeeCreatedInviteFailed')}
          </Alert>
        ) : null}
        <Button type="submit" variant="contained" disabled={busy}>
          {busy ? t('admin.saving') : t('admin.employeeCreateButton')}
        </Button>
      </Stack>
    </Box>
  )
}

const LinkAdminSection: React.FunctionComponent<{
  linkableAdmins: StaffMember[]
  busy: boolean
  onLink: (input: CreateEmployeeProfileForAdminInput) => Promise<void>
}> = ({ linkableAdmins, busy, onLink }) => {
  const { t } = useLocale()
  const [adminUid, setAdminUid] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  if (linkableAdmins.length === 0) {
    return (
      <Box>
        <Typography component="h3" sx={{ fontWeight: 600, mb: 1 }}>
          {t('admin.employeesLinkAdminTitle')}
        </Typography>
        <Alert severity="info">{t('admin.employeesNoLinkableAdmins')}</Alert>
      </Box>
    )
  }

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        setError(null)
        setDone(false)
        void onLink({ adminUid, displayName })
          .then(() => {
            setAdminUid('')
            setDisplayName('')
            setDone(true)
          })
          .catch((err: unknown) => {
            setError(translateEmployeeCallableError(err, t))
          })
      }}
    >
      <Typography component="h3" sx={{ fontWeight: 600, mb: 1 }}>
        {t('admin.employeesLinkAdminTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('admin.employeesLinkAdminHint')}
      </Typography>
      <Stack spacing={2}>
        <TextField
          select
          label={t('admin.employeesLinkAdminPick')}
          value={adminUid}
          onChange={(e) => {
            const nextUid = e.target.value
            setAdminUid(nextUid)
            if (!displayName.trim()) {
              const selectedAdmin = linkableAdmins.find((member) => member.uid === nextUid)
              if (selectedAdmin?.displayName) {
                setDisplayName(selectedAdmin.displayName)
              }
            }
          }}
          required
          fullWidth
          size="small"
        >
          {linkableAdmins.map((admin) => (
            <MenuItem key={admin.uid} value={admin.uid}>
              {admin.displayName} ({admin.email})
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label={t('admin.accountDisplayName')}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
          fullWidth
          size="small"
        />
        {error ? <Alert severity="error">{error}</Alert> : null}
        {done ? (
          <Typography role="status" sx={{ color: 'success.main', fontWeight: 600 }}>
            {t('admin.employeesLinkAdminDone')}
          </Typography>
        ) : null}
        <Button type="submit" variant="outlined" disabled={busy || !adminUid}>
          {busy ? t('admin.saving') : t('admin.employeesLinkAdminButton')}
        </Button>
      </Stack>
    </Box>
  )
}

type AccessDialogProps = {
  open: boolean
  canManageAccounts: boolean
  linkableAdmins: StaffMember[]
  createBusy: boolean
  passwordResetBusy: boolean
  linkBusy: boolean
  onClose: () => void
  onCreateEmployeeAccount: (input: EmployeeAccountInput) => Promise<CreateEmployeeAccountResult>
  onSendPasswordReset: (email: string) => Promise<void>
  onLinkAdminProfile: (input: CreateEmployeeProfileForAdminInput) => Promise<void>
}

const AccessDialog: React.FunctionComponent<AccessDialogProps> = ({
  open,
  canManageAccounts,
  linkableAdmins,
  createBusy,
  passwordResetBusy,
  linkBusy,
  onClose,
  onCreateEmployeeAccount,
  onSendPasswordReset,
  onLinkAdminProfile,
}) => {
  const { t } = useLocale()

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="employee-access-dialog-title"
    >
      <DialogTitle id="employee-access-dialog-title">{t('admin.employeesAccessTitle')}</DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ pt: 1 }}>
          {canManageAccounts ? (
            <CreateAccountSection
              busy={createBusy}
              resendBusy={passwordResetBusy}
              onCreate={onCreateEmployeeAccount}
              onResendInvite={onSendPasswordReset}
            />
          ) : null}
          {canManageAccounts ? <Divider /> : null}
          <LinkAdminSection
            linkableAdmins={linkableAdmins}
            busy={linkBusy}
            onLink={onLinkAdminProfile}
          />
        </Stack>
      </DialogContent>
    </Dialog>
  )
}

type EditorSectionProps = {
  title: string
  hint?: string
  children: React.ReactNode
}

const EditorSection: React.FunctionComponent<EditorSectionProps> = ({ title, hint, children }) => (
  <Box>
    <Typography component="h3" sx={{ fontWeight: 600, fontSize: '1rem', mb: hint ? 0.5 : 1.5 }}>
      {title}
    </Typography>
    {hint ? (
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {hint}
      </Typography>
    ) : null}
    {children}
  </Box>
)

type EmployeeEditorProps = {
  employee: EmployeeWithId
  employeeRole: StaffAccountRole
  isEmployeePrimaryAdmin: boolean
  isSelf: boolean
  services: ServiceWithId[] | undefined
  servicesLoading: boolean
  canManageAccounts: boolean
  profileBusy: boolean
  bookableBusy: boolean
  authBusy: boolean
  passwordBusy: boolean
  roleBusy: boolean
  passwordResetBusy: boolean
  removeBusy: boolean
  onSaveProfile: AdminEmployeesPageProps['onSaveProfile']
  onSetBookable: AdminEmployeesPageProps['onSetBookable']
  onSetAuthDisabled: AdminEmployeesPageProps['onSetAuthDisabled']
  onSetPassword: AdminEmployeesPageProps['onSetPassword']
  onSetRole: AdminEmployeesPageProps['onSetRole']
  onSendPasswordReset: AdminEmployeesPageProps['onSendPasswordReset']
  onSoftRemove: AdminEmployeesPageProps['onSoftRemove']
  employeeWeekly: EmployeeWorkingHoursByWeekday | undefined
  employeeWeeklyLoading: boolean
  employeeWeeklyError: boolean
  weeklyHoursSave: HoursSaveState
  onSaveWeeklyHours: (draft: WeeklyDraft) => void
  employeeDayExceptions: EmployeeDayExceptionWithId[] | undefined
  employeeDayExceptionsLoading: boolean
  employeeDayExceptionsError: boolean
  onSaveDayException: AdminEmployeesPageProps['onSaveDayException']
  onDeleteDayException: AdminEmployeesPageProps['onDeleteDayException']
  dayExceptionBusy: boolean
  todayYmd: string
}

const EmployeeEditor: React.FunctionComponent<EmployeeEditorProps> = ({
  employee,
  employeeRole,
  isEmployeePrimaryAdmin,
  isSelf,
  services,
  servicesLoading,
  canManageAccounts,
  profileBusy,
  bookableBusy,
  authBusy,
  passwordBusy,
  roleBusy,
  passwordResetBusy,
  removeBusy,
  onSaveProfile,
  onSetBookable,
  onSetAuthDisabled,
  onSetPassword,
  onSetRole,
  onSendPasswordReset,
  onSoftRemove,
  employeeWeekly,
  employeeWeeklyLoading,
  employeeWeeklyError,
  weeklyHoursSave,
  onSaveWeeklyHours,
  employeeDayExceptions,
  employeeDayExceptionsLoading,
  employeeDayExceptionsError,
  onSaveDayException,
  onDeleteDayException,
  dayExceptionBusy,
  todayYmd,
}) => {
  const { t } = useLocale()
  const [serviceIds, setServiceIds] = useState(employee.serviceIds)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [accountDialogKey, setAccountDialogKey] = useState<number | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const removed = Boolean(employee.removedAt)
  const weeklyFormKey = `${employee.id}-${employeeWeeklyLoading ? 'loading' : 'ready'}`
  const serviceOptions = services ?? []

  const handleServicesChange = (event: SelectChangeEvent<string[]>) => {
    const value = event.target.value
    setServiceIds(typeof value === 'string' ? value.split(',') : value)
  }

  return (
    <Stack spacing={3} divider={<Divider />} sx={{ pt: 0.5 }}>
      <EditorSection
        title={t('admin.employeesProfileTitle')}
        hint={t('admin.employeesProfileHint')}
      >
        <Box
          component="form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            setProfileError(null)
            void onSaveProfile({
              employeeUid: employee.id,
              displayName: employee.displayName,
              serviceIds,
            }).catch((err: unknown) => {
              setProfileError(translateEmployeeCallableError(err, t))
            })
          }}
        >
          <Stack spacing={2} sx={{ maxWidth: 520 }}>
            {servicesLoading ? <CircularProgress size={24} /> : null}
            {!servicesLoading && serviceOptions.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t('admin.employeesServiceAssignmentEmpty')}
              </Typography>
            ) : null}
            {serviceOptions.length > 0 ? (
              <FormControl fullWidth size="small">
                <InputLabel id={`employee-services-${employee.id}`} shrink>
                  {t('admin.employeesServicesTitle')}
                </InputLabel>
                <Select
                  labelId={`employee-services-${employee.id}`}
                  multiple
                  displayEmpty
                  value={serviceIds}
                  onChange={handleServicesChange}
                  input={<OutlinedInput notched label={t('admin.employeesServicesTitle')} />}
                  renderValue={(selected) => {
                    if (selected.length === 0) return t('admin.employeesServicesAll')
                    return selected
                      .map((id) => {
                        const service = serviceOptions.find((item) => item.id === id)
                        return service ? bilingualServiceName(service) : id
                      })
                      .join(', ')
                  }}
                  disabled={removed}
                >
                  {serviceOptions.map((service) => (
                    <MenuItem key={service.id} value={service.id}>
                      <Checkbox checked={serviceIds.includes(service.id)} size="small" />
                      <ListItemText primary={bilingualServiceName(service)} />
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>{t('admin.employeesServicesHint')}</FormHelperText>
              </FormControl>
            ) : null}
            <FormControlLabel
              control={
                <Switch
                  checked={employee.active}
                  disabled={bookableBusy || removed || employee.authDisabled}
                  onChange={(_, checked) => {
                    void onSetBookable(employee.id, checked)
                  }}
                />
              }
              label={
                employee.active ? t('admin.employeesBookableOn') : t('admin.employeesBookableOff')
              }
            />
            {employee.authDisabled ? (
              <Typography variant="body2" color="text.secondary">
                {t('admin.employeesBookableAuthBlocked')}
              </Typography>
            ) : null}
            {profileError ? <Alert severity="error">{profileError}</Alert> : null}
            <Button
              type="submit"
              variant="contained"
              disabled={profileBusy || removed}
              sx={{ alignSelf: 'flex-start' }}
            >
              {profileBusy ? t('admin.saving') : t('admin.save')}
            </Button>
          </Stack>
        </Box>
      </EditorSection>

      <EditorSection title={t('admin.employeesHoursTitle')} hint={t('admin.employeesHoursHint')}>
        {employeeWeeklyLoading ? (
          <CircularProgress aria-label={t('admin.openingHoursLoading')} size={28} />
        ) : null}
        {employeeWeeklyError ? (
          <Alert severity="error">{t('admin.openingHoursError')}</Alert>
        ) : null}
        {!employeeWeeklyLoading && !employeeWeeklyError ? (
          <WeeklyHoursForm
            key={weeklyFormKey}
            initial={weeklyDraftOf(employeeWeekly)}
            save={weeklyHoursSave}
            disabled={removed}
            onSave={onSaveWeeklyHours}
          />
        ) : null}
      </EditorSection>

      <EditorSection
        title={t('admin.employeesDayExceptionTitle')}
        hint={t('admin.employeesDayExceptionHint')}
      >
        <EmployeeDayExceptionForm
          todayYmd={todayYmd}
          weekly={employeeWeekly}
          weeklyLoading={employeeWeeklyLoading}
          exceptions={employeeDayExceptions}
          exceptionsLoading={employeeDayExceptionsLoading}
          exceptionsError={employeeDayExceptionsError}
          busy={dayExceptionBusy}
          disabled={removed}
          onSave={async (input) => {
            await onSaveDayException({ employeeUid: employee.id, ...input })
          }}
          onDelete={async (exceptionId) => {
            await onDeleteDayException({ employeeUid: employee.id, exceptionId })
          }}
        />
      </EditorSection>

      <Box>
        <Button
          size="small"
          variant="text"
          onClick={() => setAccountDialogKey(Date.now())}
          sx={{ px: 0, color: 'text.secondary' }}
        >
          {t('admin.employeesAccountManageButton')}
        </Button>
        {removeError ? (
          <Alert severity="error" sx={{ mt: 1 }}>
            {removeError}
          </Alert>
        ) : null}
        {accountDialogKey !== null ? (
          <EmployeeAccountDialog
            key={accountDialogKey}
            employee={employee}
            employeeRole={employeeRole}
            isEmployeePrimaryAdmin={isEmployeePrimaryAdmin}
            isSelf={isSelf}
            removed={removed}
            canManageAccounts={canManageAccounts}
            profileBusy={profileBusy}
            authBusy={authBusy}
            passwordBusy={passwordBusy}
            roleBusy={roleBusy}
            passwordResetBusy={passwordResetBusy}
            removeBusy={removeBusy}
            onClose={() => setAccountDialogKey(null)}
            onSaveProfile={onSaveProfile}
            onSetAuthDisabled={onSetAuthDisabled}
            onSetPassword={onSetPassword}
            onSetRole={onSetRole}
            onSendPasswordReset={onSendPasswordReset}
            onSoftRemove={async () => {
              setRemoveError(null)
              try {
                await onSoftRemove(employee.id)
                setAccountDialogKey(null)
              } catch (err: unknown) {
                setRemoveError(translateEmployeeCallableError(err, t))
              }
            }}
          />
        ) : null}
      </Box>
    </Stack>
  )
}

type EmployeeAccountDialogProps = {
  employee: EmployeeWithId
  employeeRole: StaffAccountRole
  isEmployeePrimaryAdmin: boolean
  isSelf: boolean
  removed: boolean
  canManageAccounts: boolean
  profileBusy: boolean
  authBusy: boolean
  passwordBusy: boolean
  roleBusy: boolean
  passwordResetBusy: boolean
  removeBusy: boolean
  onClose: () => void
  onSaveProfile: AdminEmployeesPageProps['onSaveProfile']
  onSetAuthDisabled: AdminEmployeesPageProps['onSetAuthDisabled']
  onSetPassword: AdminEmployeesPageProps['onSetPassword']
  onSetRole: AdminEmployeesPageProps['onSetRole']
  onSendPasswordReset: AdminEmployeesPageProps['onSendPasswordReset']
  onSoftRemove: () => Promise<void>
}

const EmployeeAccountDialog: React.FunctionComponent<EmployeeAccountDialogProps> = ({
  employee,
  employeeRole,
  isEmployeePrimaryAdmin,
  isSelf,
  removed,
  canManageAccounts,
  profileBusy,
  authBusy,
  passwordBusy,
  roleBusy,
  passwordResetBusy,
  removeBusy,
  onClose,
  onSaveProfile,
  onSetAuthDisabled,
  onSetPassword,
  onSetRole,
  onSendPasswordReset,
  onSoftRemove,
}) => {
  const { t } = useLocale()
  const [displayName, setDisplayName] = useState(employee.displayName)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [resetSent, setResetSent] = useState(false)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [roleSaved, setRoleSaved] = useState(false)
  const isProtectedAccount = isEmployeePrimaryAdmin || isSelf

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="employee-account-dialog-title"
    >
      <DialogTitle id="employee-account-dialog-title">
        {t('admin.employeesAccountTitle')} — {employee.displayName}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <Box
            component="form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              setProfileError(null)
              void onSaveProfile({
                employeeUid: employee.id,
                displayName,
                serviceIds: employee.serviceIds,
              }).catch((err: unknown) => {
                setProfileError(translateEmployeeCallableError(err, t))
              })
            }}
          >
            <Stack spacing={2}>
              <TextField
                label={t('admin.accountDisplayName')}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                fullWidth
                size="small"
                disabled={removed}
              />
              {profileError ? <Alert severity="error">{profileError}</Alert> : null}
              <Button
                type="submit"
                variant="contained"
                disabled={profileBusy || removed}
                sx={{ alignSelf: 'flex-start' }}
              >
                {profileBusy ? t('admin.saving') : t('admin.save')}
              </Button>
            </Stack>
          </Box>

          {canManageAccounts ? (
            <>
              <Divider />
              <Typography variant="body2" color="text.secondary">
                {t('admin.employeesAuthHint')}
              </Typography>
              <TextField
                select
                label={t('admin.employeesRoleLabel')}
                value={employeeRole}
                disabled={isProtectedAccount || roleBusy || removed}
                helperText={
                  isEmployeePrimaryAdmin
                    ? t('admin.employeesRolePrimaryLocked')
                    : isSelf
                      ? t('admin.employeesRoleSelfLocked')
                      : undefined
                }
                onChange={(event) => {
                  const nextRole: StaffAccountRole =
                    event.target.value === 'admin' ? 'admin' : 'employee'
                  setRoleError(null)
                  setRoleSaved(false)
                  void onSetRole(employee.id, nextRole)
                    .then(() => setRoleSaved(true))
                    .catch((err: unknown) => {
                      setRoleError(translateEmployeeCallableError(err, t))
                    })
                }}
                fullWidth
                size="small"
              >
                <MenuItem value="employee">{t('admin.employeesRoleEmployee')}</MenuItem>
                <MenuItem value="admin">{t('admin.employeesRoleAdmin')}</MenuItem>
              </TextField>
              {roleError ? <Alert severity="error">{roleError}</Alert> : null}
              {roleSaved ? (
                <Typography
                  role="status"
                  variant="body2"
                  sx={{ color: 'success.main', fontWeight: 600 }}
                >
                  {t('admin.employeesRoleUpdated')}
                </Typography>
              ) : null}
              <FormControlLabel
                control={
                  <Switch
                    checked={!employee.authDisabled}
                    disabled={isProtectedAccount || authBusy || removed}
                    onChange={(_, checked) => {
                      void onSetAuthDisabled(employee.id, !checked)
                    }}
                  />
                }
                label={
                  employee.authDisabled
                    ? t('admin.employeesAuthDisabled')
                    : t('admin.employeesAuthEnabled')
                }
              />
              {isSelf ? (
                <Typography variant="caption" color="text.secondary">
                  {t('admin.employeesSelfAccountLocked')}
                </Typography>
              ) : null}
              {employee.email && !removed ? (
                <Box>
                  <Button
                    variant="outlined"
                    size="small"
                    disabled={passwordResetBusy}
                    onClick={() => {
                      setPasswordError(null)
                      setResetSent(false)
                      void onSendPasswordReset(employee.email)
                        .then(() => setResetSent(true))
                        .catch((err: unknown) => {
                          setPasswordError(translateEmployeeCallableError(err, t))
                        })
                    }}
                  >
                    {passwordResetBusy ? t('admin.saving') : t('admin.employeesSendPasswordLink')}
                  </Button>
                  {resetSent ? (
                    <Typography
                      role="status"
                      variant="body2"
                      sx={{ color: 'success.main', fontWeight: 600, mt: 1 }}
                    >
                      {t('admin.employeesPasswordLinkSent')}
                    </Typography>
                  ) : null}
                </Box>
              ) : null}
              {!isProtectedAccount ? (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <TextField
                    label={t('admin.accountPassword')}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    size="small"
                    fullWidth
                    slotProps={{ htmlInput: { minLength: 8 } }}
                  />
                  <Button
                    variant="outlined"
                    disabled={passwordBusy || password.length < 8 || removed}
                    onClick={() => {
                      setPasswordError(null)
                      void onSetPassword(employee.id, password)
                        .then(() => setPassword(''))
                        .catch((err: unknown) => {
                          setPasswordError(translateEmployeeCallableError(err, t))
                        })
                    }}
                  >
                    {passwordBusy ? t('admin.saving') : t('admin.employeesSetPassword')}
                  </Button>
                </Stack>
              ) : null}
              {passwordError ? <Alert severity="error">{passwordError}</Alert> : null}
              {!removed && !isProtectedAccount ? (
                <Button
                  color="error"
                  variant="outlined"
                  disabled={removeBusy}
                  onClick={() => {
                    void onSoftRemove()
                  }}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  {removeBusy ? t('admin.saving') : t('admin.employeesSoftRemove')}
                </Button>
              ) : null}
            </>
          ) : null}
        </Stack>
      </DialogContent>
    </Dialog>
  )
}

export const AdminEmployeesPage: React.FunctionComponent<AdminEmployeesPageProps> = ({
  employees,
  isLoading,
  isError,
  staffMembers,
  linkableAdmins,
  services,
  servicesLoading,
  canManageAccounts,
  currentUserUid,
  selectedEmployeeId,
  onSelectEmployee,
  onBackClick,
  onCreateEmployeeAccount,
  onLinkAdminProfile,
  onSaveProfile,
  onSetBookable,
  onSetAuthDisabled,
  onSetPassword,
  onSetRole,
  onSendPasswordReset,
  onSoftRemove,
  employeeWeekly,
  employeeWeeklyLoading,
  employeeWeeklyError,
  weeklyHoursSave,
  onSaveWeeklyHours,
  employeeDayExceptions,
  employeeDayExceptionsLoading,
  employeeDayExceptionsError,
  onSaveDayException,
  onDeleteDayException,
  todayYmd,
  bookableBusy,
  authBusy,
  profileBusy,
  createBusy,
  linkBusy,
  removeBusy,
  passwordBusy,
  roleBusy,
  passwordResetBusy,
  dayExceptionBusy,
}) => {
  const { t } = useLocale()
  const [accessDialogKey, setAccessDialogKey] = useState<number | null>(null)
  const [quickLinkUid, setQuickLinkUid] = useState<string | null>(null)
  const [quickLinkError, setQuickLinkError] = useState<string | null>(null)
  const selected = employees?.find((emp) => emp.id === selectedEmployeeId) ?? null
  const staffByUid = new Map(staffMembers.map((member) => [member.uid, member]))

  return (
    <Stack spacing={3} sx={{ maxWidth: 860 }}>
      <Box>
        <Button onClick={onBackClick} sx={{ ml: -1, mb: 1 }}>
          {t('admin.backToSettings')}
        </Button>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          sx={{ alignItems: { sm: 'flex-start' }, justifyContent: 'space-between' }}
        >
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h1">{t('admin.employeesManageTitle')}</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
              {t('admin.employeesManageSubtitle')}
            </Typography>
          </Box>
          <Button
            variant="outlined"
            startIcon={<PersonAddAlt1OutlinedIcon />}
            onClick={() => setAccessDialogKey(Date.now())}
            sx={{ alignSelf: { xs: 'stretch', sm: 'flex-start' } }}
          >
            {t('admin.employeesAccessButton')}
          </Button>
        </Stack>
      </Box>

      {accessDialogKey !== null ? (
        <AccessDialog
          key={accessDialogKey}
          open
          canManageAccounts={canManageAccounts}
          linkableAdmins={linkableAdmins}
          createBusy={createBusy}
          passwordResetBusy={passwordResetBusy}
          linkBusy={linkBusy}
          onClose={() => setAccessDialogKey(null)}
          onCreateEmployeeAccount={onCreateEmployeeAccount}
          onSendPasswordReset={onSendPasswordReset}
          onLinkAdminProfile={onLinkAdminProfile}
        />
      ) : null}

      {linkableAdmins.length > 0 ? (
        <Paper
          variant="outlined"
          component="section"
          aria-labelledby="unlinked-staff-title"
          sx={{ p: { xs: 2, sm: 2.5 } }}
        >
          <Typography
            id="unlinked-staff-title"
            component="h2"
            sx={{ fontWeight: 600, fontSize: '1rem', mb: 0.5 }}
          >
            {t('admin.employeesUnlinkedTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t('admin.employeesUnlinkedHint')}
          </Typography>
          {quickLinkError ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {quickLinkError}
            </Alert>
          ) : null}
          <Stack spacing={1.5} divider={<Divider flexItem />}>
            {linkableAdmins.map((member) => {
              const fallbackName =
                member.displayName.trim() || member.email.split('@')[0]?.trim() || 'Admin'
              return (
                <Box
                  key={member.uid}
                  sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 1.5,
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
                  >
                    <Typography sx={{ fontWeight: 600 }}>{fallbackName}</Typography>
                    {member.email ? (
                      <Typography variant="body2" color="text.secondary">
                        {member.email}
                      </Typography>
                    ) : null}
                    <Chip
                      size="small"
                      variant="outlined"
                      label={
                        member.role === 'employee'
                          ? t('admin.employeesRoleEmployee')
                          : t('admin.employeesRoleAdmin')
                      }
                    />
                  </Stack>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={linkBusy || quickLinkUid !== null}
                    onClick={() => {
                      setQuickLinkError(null)
                      setQuickLinkUid(member.uid)
                      void onLinkAdminProfile({
                        adminUid: member.uid,
                        displayName: fallbackName,
                      })
                        .catch((err: unknown) => {
                          setQuickLinkError(translateEmployeeCallableError(err, t))
                        })
                        .finally(() => {
                          setQuickLinkUid(null)
                        })
                    }}
                  >
                    {quickLinkUid === member.uid
                      ? t('admin.saving')
                      : t('admin.employeesUnlinkedAddButton')}
                  </Button>
                </Box>
              )
            })}
          </Stack>
        </Paper>
      ) : null}

      <Box>
        <Typography component="h2" variant="h2" sx={{ mb: 2 }}>
          {t('admin.employeesListTitle')}
        </Typography>
        {isLoading ? <CircularProgress aria-label={t('admin.loading')} /> : null}
        {isError ? <Alert severity="error">{t('admin.employeesLoadError')}</Alert> : null}
        {!isLoading && !isError && employees && employees.length === 0 ? (
          <Alert severity="info">{t('admin.employeesListEmpty')}</Alert>
        ) : null}
        {employees && employees.length > 0 ? (
          <Stack spacing={1}>
            {employees.map((emp) => {
              const expanded = selectedEmployeeId === emp.id
              const removed = Boolean(emp.removedAt)
              return (
                <Accordion
                  key={emp.id}
                  disableGutters
                  elevation={0}
                  expanded={expanded}
                  onChange={(_, nextExpanded) => {
                    onSelectEmployee(nextExpanded ? emp.id : null)
                  }}
                  sx={{
                    border: 1,
                    borderColor: 'divider',
                    '&:before': { display: 'none' },
                  }}
                >
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, pr: 1 }}
                    >
                      <Typography sx={{ fontWeight: 600 }}>{emp.displayName}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {emp.email}
                      </Typography>
                      {staffByUid.get(emp.id)?.role === 'admin' ? (
                        <Chip
                          size="small"
                          variant="outlined"
                          label={t('admin.employeesRoleAdmin')}
                        />
                      ) : null}
                      {emp.active ? (
                        <Chip size="small" color="success" label={t('admin.employeesBookableOn')} />
                      ) : (
                        <Chip size="small" label={t('admin.employeesBookableOff')} />
                      )}
                      {emp.authDisabled ? (
                        <Chip
                          size="small"
                          color="warning"
                          label={t('admin.employeesAuthDisabled')}
                        />
                      ) : null}
                      {removed ? (
                        <Chip size="small" color="error" label={t('admin.employeesRemoved')} />
                      ) : null}
                    </Stack>
                  </AccordionSummary>
                  <AccordionDetails>
                    {expanded && selected ? (
                      <EmployeeEditor
                        key={selected.updatedAt}
                        employee={selected}
                        employeeRole={staffByUid.get(selected.id)?.role ?? 'employee'}
                        isEmployeePrimaryAdmin={
                          staffByUid.get(selected.id)?.isPrimaryAdmin === true
                        }
                        isSelf={selected.id === currentUserUid}
                        services={services}
                        servicesLoading={servicesLoading}
                        canManageAccounts={canManageAccounts}
                        profileBusy={profileBusy}
                        bookableBusy={bookableBusy}
                        authBusy={authBusy}
                        passwordBusy={passwordBusy}
                        roleBusy={roleBusy}
                        passwordResetBusy={passwordResetBusy}
                        removeBusy={removeBusy}
                        onSaveProfile={onSaveProfile}
                        onSetBookable={onSetBookable}
                        onSetAuthDisabled={onSetAuthDisabled}
                        onSetPassword={onSetPassword}
                        onSetRole={onSetRole}
                        onSendPasswordReset={onSendPasswordReset}
                        onSoftRemove={onSoftRemove}
                        employeeWeekly={employeeWeekly}
                        employeeWeeklyLoading={employeeWeeklyLoading}
                        employeeWeeklyError={employeeWeeklyError}
                        weeklyHoursSave={weeklyHoursSave}
                        onSaveWeeklyHours={onSaveWeeklyHours}
                        employeeDayExceptions={employeeDayExceptions}
                        employeeDayExceptionsLoading={employeeDayExceptionsLoading}
                        employeeDayExceptionsError={employeeDayExceptionsError}
                        onSaveDayException={onSaveDayException}
                        onDeleteDayException={onDeleteDayException}
                        dayExceptionBusy={dayExceptionBusy}
                        todayYmd={todayYmd}
                      />
                    ) : null}
                  </AccordionDetails>
                </Accordion>
              )
            })}
          </Stack>
        ) : null}
      </Box>
    </Stack>
  )
}
