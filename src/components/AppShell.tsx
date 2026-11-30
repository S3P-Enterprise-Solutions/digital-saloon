import type * as React from 'react'
import { useState } from 'react'
import {
  Alert,
  Badge,
  Box,
  Button,
  Container,
  IconButton,
  LinearProgress,
  Link,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from '@mui/material'
import { alpha } from '@mui/material/styles'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined'
import MarkEmailUnreadOutlinedIcon from '@mui/icons-material/MarkEmailUnreadOutlined'
import MenuIcon from '@mui/icons-material/Menu'
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined'
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'

import { getActiveBrandModule } from '../brands/active'
import type { AppMode } from '../data/appMode'
import { telHref } from '../data/phone'
import type { Salon } from '../data/schemas'
import { isPublicQueryRoot } from '../hooks/queryKeys'
import { useOnlineStatus } from '../hooks/useNetworkStatus'
import { useLocale } from '../i18n'
import { localeLabels, locales } from '../i18n'
import { brand } from '../theme'
import {
  FooterLink,
  Header,
  LanguageSwitch,
  NavIconButton,
  NavLink,
  PendingCountBadge,
} from './AppShell.styles'
import { PullToRefresh } from './PullToRefresh'
import { HeaderWordmark } from './Wordmark'

/** Staff header entry matching the current page; `null` outside the admin area. */
export type AdminNavItem = 'calendar' | 'pending' | 'customers' | 'settings'

export type AppShellProps = {
  salon: Salon | null
  email: string | null
  appMode?: AppMode
  activeAdminNav: AdminNavItem | null
  pendingCount?: number
  /** `full` lets the page own its width (home page bands); `wide` suits dashboards. */
  contentWidth: 'contained' | 'wide' | 'full'
  isNavigating?: boolean
  onBookPrefetch?: () => void
  onHomeClick: () => void
  onBalayageClick: () => void
  onBookClick: () => void
  onLoginClick: () => void
  onPrivacyClick: () => void
  onAdminClick: () => void
  onAdminPendingClick: () => void
  onAdminCustomersClick: () => void
  onAdminSettingsClick: () => void
  onSignOutClick: () => void
  children: React.ReactNode
}

export const AppShell: React.FunctionComponent<AppShellProps> = ({
  salon,
  email,
  appMode = 'all',
  activeAdminNav,
  pendingCount = 0,
  contentWidth,
  isNavigating = false,
  onBookPrefetch,
  onHomeClick,
  onBalayageClick,
  onBookClick,
  onLoginClick,
  onPrivacyClick,
  onAdminClick,
  onAdminPendingClick,
  onAdminCustomersClick,
  onAdminSettingsClick,
  onSignOutClick,
  children,
}) => {
  const { locale, setLocale, t } = useLocale()
  const queryClient = useQueryClient()
  const isFetching =
    useIsFetching({
      predicate: (query) =>
        query.state.status === 'pending' && isPublicQueryRoot(query.queryKey[0]),
    }) > 0
  const isOnline = useOnlineStatus()
  const showTopProgress = isNavigating || isFetching
  const activeBrand = getActiveBrandModule()
  const showCustomerNav = appMode !== 'admin'
  const showStaffLogin = appMode === 'all'
  const showBalayageNav = showCustomerNav && activeBrand.features.balayage === true
  const FooterBrand = activeBrand.shell?.FooterBrand
  const [mobileMenuAnchor, setMobileMenuAnchor] = useState<HTMLElement | null>(null)

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', overflowX: 'clip' }}>
      <Header sx={{ position: 'relative' }}>
        {showTopProgress ? (
          <LinearProgress
            aria-label={t('app.updating')}
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 3,
              zIndex: 20,
            }}
          />
        ) : null}
        <Container maxWidth="lg" className="header-inner">
          <HeaderWordmark label={t('nav.home')} onClick={onHomeClick} />
          <nav className="header-nav" aria-label={t('nav.main')}>
            {showBalayageNav ? (
              <NavLink
                type="button"
                onClick={onBalayageClick}
                sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
              >
                Balayage
              </NavLink>
            ) : null}
            {email ? (
              <>
                <NavLink
                  type="button"
                  aria-current={activeAdminNav === 'calendar' ? 'page' : undefined}
                  onClick={onAdminClick}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                >
                  {t('nav.staffCalendar')}
                </NavLink>
                <NavIconButton
                  aria-label={t('nav.staffCalendar')}
                  aria-current={activeAdminNav === 'calendar' ? 'page' : undefined}
                  onClick={onAdminClick}
                  sx={{ display: { xs: 'inline-flex', sm: 'none' } }}
                >
                  <CalendarMonthOutlinedIcon />
                </NavIconButton>
                <NavLink
                  type="button"
                  aria-current={activeAdminNav === 'pending' ? 'page' : undefined}
                  onClick={onAdminPendingClick}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                >
                  {t('nav.staffPending')}
                  {pendingCount > 0 ? (
                    <PendingCountBadge>
                      {pendingCount > 99 ? '99+' : pendingCount}
                    </PendingCountBadge>
                  ) : null}
                </NavLink>
                <NavIconButton
                  aria-label={
                    pendingCount > 0
                      ? `${t('nav.staffPending')} (${pendingCount})`
                      : t('nav.staffPending')
                  }
                  aria-current={activeAdminNav === 'pending' ? 'page' : undefined}
                  onClick={onAdminPendingClick}
                  sx={{ display: { xs: 'inline-flex', sm: 'none' } }}
                >
                  <Badge badgeContent={pendingCount} color="error" max={99}>
                    <MarkEmailUnreadOutlinedIcon />
                  </Badge>
                </NavIconButton>
                <NavLink
                  type="button"
                  aria-current={activeAdminNav === 'customers' ? 'page' : undefined}
                  onClick={onAdminCustomersClick}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                >
                  {t('nav.staffCustomers')}
                </NavLink>
                <NavIconButton
                  aria-label={t('nav.staffCustomers')}
                  aria-current={activeAdminNav === 'customers' ? 'page' : undefined}
                  onClick={onAdminCustomersClick}
                  sx={{ display: { xs: 'inline-flex', sm: 'none' } }}
                >
                  <GroupOutlinedIcon />
                </NavIconButton>
                <NavLink
                  type="button"
                  aria-current={activeAdminNav === 'settings' ? 'page' : undefined}
                  onClick={onAdminSettingsClick}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                >
                  {t('nav.staffSettings')}
                </NavLink>
                <NavIconButton
                  aria-label={t('nav.staffSettings')}
                  aria-current={activeAdminNav === 'settings' ? 'page' : undefined}
                  onClick={onAdminSettingsClick}
                  sx={{ display: { xs: 'inline-flex', sm: 'none' } }}
                >
                  <SettingsOutlinedIcon />
                </NavIconButton>
              </>
            ) : null}
            <LanguageSwitch role="group" aria-label={t('nav.language')}>
              {locales.map((code) => (
                <button
                  key={code}
                  type="button"
                  lang={code}
                  aria-label={localeLabels[code]}
                  aria-pressed={code === locale}
                  onClick={() => setLocale(code)}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </LanguageSwitch>
            {email ? (
              <>
                <Button
                  variant="outlined"
                  color="primary"
                  title={t('nav.signedInAs', { email })}
                  onClick={onSignOutClick}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' }, whiteSpace: 'nowrap', px: 2.5 }}
                >
                  {t('nav.signOut')}
                </Button>
                <IconButton
                  aria-label={t('nav.signOut')}
                  title={t('nav.signedInAs', { email })}
                  onClick={onSignOutClick}
                  sx={{ display: { xs: 'inline-flex', sm: 'none' }, color: 'primary.main' }}
                >
                  <LogoutOutlinedIcon />
                </IconButton>
              </>
            ) : showCustomerNav ? (
              <>
                <Button
                  variant="contained"
                  color="primary"
                  onClick={onBookClick}
                  onMouseEnter={onBookPrefetch}
                  onFocus={onBookPrefetch}
                  sx={{
                    whiteSpace: 'nowrap',
                    px: { xs: 1.25, sm: 2.5 },
                    fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                  }}
                >
                  {t('nav.book')}
                </Button>
                {showBalayageNav ? (
                  <>
                    <IconButton
                      aria-label={t('nav.main')}
                      onClick={(event) => setMobileMenuAnchor(event.currentTarget)}
                      sx={{
                        display: { xs: 'inline-flex', sm: 'none' },
                        color: 'primary.main',
                        p: 0.75,
                      }}
                    >
                      <MenuIcon />
                    </IconButton>
                    <Menu
                      anchorEl={mobileMenuAnchor}
                      open={Boolean(mobileMenuAnchor)}
                      onClose={() => setMobileMenuAnchor(null)}
                    >
                      <MenuItem
                        onClick={() => {
                          setMobileMenuAnchor(null)
                          onBalayageClick()
                        }}
                      >
                        Balayage
                      </MenuItem>
                    </Menu>
                  </>
                ) : null}
              </>
            ) : null}
          </nav>
        </Container>
        {email ? (
          <Box
            sx={{
              borderTop: 1,
              borderColor: 'divider',
              bgcolor: brand.stone,
            }}
          >
            <Container maxWidth="lg" sx={{ py: 0.5, display: 'flex', justifyContent: 'flex-end' }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {t('nav.signedInAs', { email })}
              </Typography>
            </Container>
          </Box>
        ) : null}
      </Header>

      {!isOnline ? (
        <Alert
          severity="warning"
          role="status"
          sx={{ borderRadius: 0, justifyContent: 'center', py: 0.5 }}
        >
          {t('app.offlineBanner')}
        </Alert>
      ) : null}

      <Box component="main" sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
        <PullToRefresh
          onRefresh={async () => {
            await queryClient.invalidateQueries()
          }}
        >
          {contentWidth === 'full' ? (
            children
          ) : (
            <Container
              maxWidth={contentWidth === 'wide' ? 'lg' : 'md'}
              sx={{ py: { xs: 4, sm: 6 } }}
            >
              {children}
            </Container>
          )}
        </PullToRefresh>
      </Box>

      <Box component="footer" sx={{ bgcolor: brand.espresso, color: brand.paper, py: 5 }}>
        <Container maxWidth="lg">
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={{ xs: 2, sm: 6 }}
            sx={{ alignItems: { sm: 'baseline' } }}
          >
            {FooterBrand ? <FooterBrand /> : null}
            {salon ? (
              <>
                <Typography variant="body2">{salon.address}</Typography>
                <Link href={telHref(salon.phone)} variant="body2" sx={{ color: 'inherit' }}>
                  {salon.phone}
                </Link>
                {salon.vatId ? (
                  <Typography variant="body2" sx={{ opacity: 0.7 }}>
                    {t('footer.vatId')} {salon.vatId}
                  </Typography>
                ) : null}
              </>
            ) : null}
          </Stack>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 3,
              mt: 4,
              pt: 2.5,
              borderTop: `1px solid ${alpha(brand.paper, 0.15)}`,
            }}
          >
            <FooterLink type="button" onClick={onPrivacyClick}>
              {t('footer.privacy')}
            </FooterLink>
            {email || !showStaffLogin ? null : (
              <FooterLink type="button" onClick={onLoginClick}>
                {t('nav.staffLogin')}
              </FooterLink>
            )}
          </Box>
        </Container>
      </Box>
    </Box>
  )
}
