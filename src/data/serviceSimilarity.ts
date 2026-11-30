import type { CustomerHistoryItem } from './customersApi'

export type ServiceMatchQuality = 'exact' | 'similar' | 'other'

export type RankedCustomerHistoryItem = {
  item: CustomerHistoryItem
  matchQuality: ServiceMatchQuality
}

export type RankedCustomerHistoryResult = {
  items: RankedCustomerHistoryItem[]
  /** Most recent exact or similar past appointment with a positive duration, if any. */
  recommendedMatch: RankedCustomerHistoryItem | null
}

type ServiceCategory =
  'balayage' | 'highlights' | 'coloring' | 'haircut' | 'styling' | 'perm' | 'beard' | 'treatment'

const CATEGORY_KEYWORDS: ReadonlyArray<{ category: ServiceCategory; keywords: readonly string[] }> =
  [
    {
      category: 'balayage',
      keywords: ['balayage', 'airtouch', 'babylights', 'ombré', 'ombre'],
    },
    {
      category: 'highlights',
      keywords: [
        'strähnen',
        'straehnen',
        'colpi di sole',
        'schiaritura',
        'schiariture',
        'highlights',
        'foliensträhnen',
      ],
    },
    {
      category: 'coloring',
      keywords: [
        'färben',
        'faerben',
        'farbe',
        'ansatz',
        'tönung',
        'toenung',
        'glossing',
        'blondierung',
        'blondieren',
        'colore',
        'colorazione',
        'ricrescita',
        'tonalizzante',
        'decolorazione',
        'color',
        'colour',
      ],
    },
    {
      category: 'haircut',
      keywords: [
        'schneiden',
        'schnitt',
        'haarschnitt',
        'damenschnitt',
        'herrenschnitt',
        'kinderschnitt',
        'taglio',
        'haircut',
        'cut',
        'trim',
      ],
    },
    {
      category: 'styling',
      keywords: [
        'föhnen',
        'foehnen',
        'styling',
        'hochsteck',
        'piega',
        'messa in piega',
        'acconciatura',
        'blowout',
        'blowdry',
      ],
    },
    {
      category: 'perm',
      keywords: ['dauerwelle', 'permanente', 'perm'],
    },
    {
      category: 'beard',
      keywords: ['bart', 'barba', 'beard'],
    },
    {
      category: 'treatment',
      keywords: ['pflege', 'kur', 'keratin', 'trattamento', 'treatment'],
    },
  ]

function normalize(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase()
}

function detectCategories(text: string): Set<ServiceCategory> {
  const norm = normalize(text)
  const found = new Set<ServiceCategory>()
  for (const group of CATEGORY_KEYWORDS) {
    if (group.keywords.some((kw) => norm.includes(kw))) {
      found.add(group.category)
    }
  }
  return found
}

function historyItemText(item: CustomerHistoryItem): string {
  if (item.kind === 'reservation') {
    return item.serviceName
  }
  return `${item.title} ${item.description ?? ''}`
}

function scoreMatch(
  item: CustomerHistoryItem,
  selectedServiceNames: readonly string[],
  selectedCategories: ReadonlySet<ServiceCategory>,
): ServiceMatchQuality {
  if (selectedServiceNames.length === 0) return 'other'

  const itemNorm = normalize(historyItemText(item))
  for (const name of selectedServiceNames) {
    const target = normalize(name)
    if (target.length >= 3 && itemNorm.includes(target)) {
      return 'exact'
    }
  }

  if (selectedCategories.size > 0) {
    const itemCategories = detectCategories(itemNorm)
    for (const cat of selectedCategories) {
      if (itemCategories.has(cat)) {
        return 'similar'
      }
    }
  }

  return 'other'
}

const QUALITY_WEIGHT: Record<ServiceMatchQuality, number> = {
  exact: 0,
  similar: 1,
  other: 2,
}

function timestampOrZero(iso: string | null | undefined): number {
  if (!iso) return 0
  const time = new Date(iso).getTime()
  return Number.isNaN(time) ? 0 : time
}

/**
 * Ranks a customer's past SalonFlow + Google Calendar appointments against the currently
 * selected service name(s) so similar past appointments (e.g. previous Balayage / Colouring)
 * float to the top and provide a one-click duration recommendation.
 */
export function rankCustomerHistoryByService(
  history: readonly CustomerHistoryItem[],
  selectedServiceNames: readonly string[],
): RankedCustomerHistoryResult {
  const cleanedNames = selectedServiceNames.map((n) => n.trim()).filter(Boolean)
  const selectedCategories = new Set<ServiceCategory>()
  for (const name of cleanedNames) {
    for (const cat of detectCategories(name)) {
      selectedCategories.add(cat)
    }
  }

  const ranked: RankedCustomerHistoryItem[] = history
    .filter((item) => {
      if (item.kind === 'reservation') {
        return (
          item.status !== 'CANCELLED' && item.status !== 'DECLINED' && item.status !== 'EXPIRED'
        )
      }
      return true
    })
    .map((item) => ({
      item,
      matchQuality: scoreMatch(item, cleanedNames, selectedCategories),
    }))
    .sort((a, b) => {
      const qualityDiff = QUALITY_WEIGHT[a.matchQuality] - QUALITY_WEIGHT[b.matchQuality]
      if (qualityDiff !== 0) return qualityDiff
      return timestampOrZero(b.item.startAt) - timestampOrZero(a.item.startAt)
    })

  const recommendedMatch =
    ranked.find(
      (entry) =>
        (entry.matchQuality === 'exact' || entry.matchQuality === 'similar') &&
        entry.item.durationMinutes > 0,
    ) ?? null

  return { items: ranked, recommendedMatch }
}

export type ServiceCatalogEntry = {
  id: string
  nameDe: string
  nameIt: string
}

/**
 * Resolves which active catalog service IDs best match a past SalonFlow or Google Calendar
 * appointment so clicking a history entry can prefill the booking form's service checkboxes.
 */
export function matchServicesForHistoryItem(
  item: CustomerHistoryItem,
  availableServices: readonly ServiceCatalogEntry[],
): string[] {
  if (availableServices.length === 0) return []
  const activeIds = new Set(availableServices.map((s) => s.id))

  const matchedIds: string[] = []
  const usedIds = new Set<string>()
  const coveredCategories = new Set<ServiceCategory>()

  if (item.kind === 'reservation' && item.serviceIds && item.serviceIds.length > 0) {
    const exactIds = item.serviceIds.filter((id) => activeIds.has(id))
    if (exactIds.length === item.serviceIds.length) {
      return exactIds
    }
    for (const id of exactIds) {
      usedIds.add(id)
      matchedIds.push(id)
      const svc = availableServices.find((s) => s.id === id)
      if (svc) {
        for (const cat of detectCategories(`${svc.nameDe} ${svc.nameIt}`)) {
          coveredCategories.add(cat)
        }
      }
    }
  }

  const rawText = item.kind === 'reservation' ? item.serviceName : item.title
  const normText = normalize(rawText)
  if (!normText) return matchedIds

  // 1. Direct substring match against localized service names (DE or IT).
  for (const service of availableServices) {
    if (usedIds.has(service.id)) continue
    const de = normalize(service.nameDe)
    const it = normalize(service.nameIt)
    if ((de.length >= 3 && normText.includes(de)) || (it.length >= 3 && normText.includes(it))) {
      usedIds.add(service.id)
      matchedIds.push(service.id)
      for (const cat of detectCategories(`${service.nameDe} ${service.nameIt}`)) {
        coveredCategories.add(cat)
      }
    }
  }

  // 2. Category match for any remaining detected categories (e.g. "Colpi di sole + Taglio"
  // where "Colpi di sole" matched directly and "Taglio" matches via the haircut category).
  const itemCategories = detectCategories(normText)
  for (const category of itemCategories) {
    if (coveredCategories.has(category)) continue
    const match = availableServices.find((service) => {
      if (usedIds.has(service.id)) return false
      const serviceCats = detectCategories(`${service.nameDe} ${service.nameIt}`)
      return serviceCats.has(category)
    })
    if (match) {
      usedIds.add(match.id)
      matchedIds.push(match.id)
    }
  }
  return matchedIds
}
