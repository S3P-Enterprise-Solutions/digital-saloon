import type * as React from 'react'
import { Box, LinearProgress, Paper, Skeleton, Stack } from '@mui/material'

export const PageLoadingFallback: React.FunctionComponent<{ label?: string }> = ({ label }) => (
  <Stack spacing={2.5} sx={{ width: '100%', py: 2 }} role="status" aria-label={label}>
    <LinearProgress sx={{ borderRadius: 1 }} />
    <Skeleton variant="text" width="38%" height={40} />
    <Skeleton variant="text" width="62%" height={24} />
    <Skeleton variant="rounded" height={180} />
  </Stack>
)

export const ServicesGridSkeleton: React.FunctionComponent<{
  count?: number
  label: string
}> = ({ count = 6, label }) => (
  <Box
    role="status"
    aria-label={label}
    sx={{
      display: 'grid',
      gridTemplateColumns: {
        xs: '1fr',
        sm: 'repeat(2, minmax(0, 1fr))',
        md: 'repeat(3, minmax(0, 1fr))',
      },
      gap: 1.25,
    }}
  >
    {Array.from({ length: count }, (_, index) => (
      <Paper
        key={index}
        variant="outlined"
        sx={{ p: 1.5, borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 0.75 }}
      >
        <Skeleton variant="text" width="72%" height={24} />
        <Skeleton variant="text" width="90%" height={18} />
        <Skeleton variant="text" width="45%" height={18} />
      </Paper>
    ))}
  </Box>
)

export const ServicesRowsSkeleton: React.FunctionComponent<{
  count?: number
  label: string
}> = ({ count = 6, label }) => (
  <Stack spacing={1.5} role="status" aria-label={label}>
    {Array.from({ length: count }, (_, index) => (
      <Box
        key={index}
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 2,
          py: 1,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Box sx={{ flex: 1 }}>
          <Skeleton variant="text" width="55%" height={26} />
          <Skeleton variant="text" width="35%" height={18} />
        </Box>
        <Skeleton variant="text" width={64} height={24} />
      </Box>
    ))}
  </Stack>
)

export const OpeningHoursSkeleton: React.FunctionComponent<{ label: string }> = ({ label }) => (
  <Stack spacing={1} role="status" aria-label={label}>
    {Array.from({ length: 7 }, (_, index) => (
      <Box
        key={index}
        sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}
      >
        <Skeleton variant="text" width="34%" height={24} />
        <Skeleton variant="text" width="42%" height={24} />
      </Box>
    ))}
  </Stack>
)

export const WeekPlannerSkeleton: React.FunctionComponent<{ label: string }> = ({ label }) => (
  <Paper variant="outlined" sx={{ p: 2 }} role="status" aria-label={label}>
    <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)', md: 'repeat(6, 1fr)' },
        gap: 1.5,
      }}
    >
      {Array.from({ length: 6 }, (_, index) => (
        <Stack key={index} spacing={1}>
          <Skeleton variant="text" width="70%" height={26} />
          <Skeleton variant="rounded" height={68} />
          <Skeleton variant="rounded" height={54} />
          <Skeleton variant="rounded" height={64} />
        </Stack>
      ))}
    </Box>
  </Paper>
)

export const TableRowsSkeleton: React.FunctionComponent<{
  rows?: number
  label: string
}> = ({ rows = 5, label }) => (
  <Paper variant="outlined" sx={{ p: 2 }} role="status" aria-label={label}>
    <Stack spacing={1.25}>
      {Array.from({ length: rows }, (_, index) => (
        <Box key={index} sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
          <Skeleton variant="text" width="22%" height={26} />
          <Skeleton variant="text" width="30%" height={26} />
          <Skeleton variant="text" width="24%" height={26} />
          <Skeleton variant="text" width="16%" height={26} />
        </Box>
      ))}
    </Stack>
  </Paper>
)

export const CardListSkeleton: React.FunctionComponent<{
  count?: number
  label: string
}> = ({ count = 3, label }) => (
  <Stack spacing={2} role="status" aria-label={label}>
    {Array.from({ length: count }, (_, index) => (
      <Paper key={index} variant="outlined" sx={{ p: 2.5 }}>
        <Skeleton variant="text" width="45%" height={28} />
        <Skeleton variant="text" width="68%" height={20} />
        <Skeleton variant="text" width="32%" height={20} />
      </Paper>
    ))}
  </Stack>
)
