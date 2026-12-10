'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { RepMap } from '@/components/ui/RepMap'
import { FacilitiesTable } from '@/components/ui/FacilitiesTable'
import { VideoEmbed } from '@/components/ui/VideoEmbed'

interface Physician {
  name: string
  npi: string
  specialty: string
  billsCatheterProcedures?: boolean
}

interface Facility {
  id: string
  name: string
  address: string
  city: string
  state: string
  zipCode: string
  phone: string
  hospitalType: string
  ownership: string
  gpo: string
  catheterDays: number
  observedCAUTI: number
  predictedCAUTI: number
  sir: number | null
  cautiStatus: string
  priority: 'HIGH_CAUTI' | 'HIGH_VOLUME' | 'VA' | 'STANDARD'
  hacStatus: 'HAC_PENALIZED' | 'HAC_AT_RISK' | null
  physicians: Physician[]
  physicianCount: number
  hacTierLabel?: string | null
  hacTotalScore?: number | null
  cautiSirHac?: number | null
  cautiWzScore?: number | null
  cautiVbpScore?: number | null
  cautiVbpPerformanceRate?: number | null
  starRating?: number | null
}

interface RepInfo {
  name: string
  email: string
  territory: string[]
}

interface RepData {
  meta: {
    slug: string
    company: string
    name: string
    email: string
    territory: string[]
    reps?: RepInfo[]
    generated: string
    dataVersion: string
  }
  stats: {
    facilityCount: number
    totalCatheterDays: number
    highCautiCount: number
    highVolumeCount: number
    hacPenalizedCount: number
    hacAtRiskCount: number
    physicianCount: number
  }
  facilities: Facility[]
  mapConfig?: {
    priorityColors: Record<string, string>
    facilityTypes: string[]
  }
}

// Comedical reps receive their own pricing sheets (V2); all others use standard sheets
const COMEDICAL_SLUGS = new Set(['dowdy', 'dennehy', 'murray', 'hagarty', 'collins'])

const standardPricingSheets = [
  { name: 'Premier Facility Pricing Sheet', path: '/pdfs/pricing/premier-pricing.pdf' },
  { name: 'Vizient Facility Pricing Sheet', path: '/pdfs/pricing/vizient-pricing.pdf' },
  { name: 'VA Facility Pricing Sheet', path: '/pdfs/pricing/va-pricing.pdf' },
]

const comedicalPricingSheets = [
  { name: 'Premier Facility Pricing Sheet', path: '/pdfs/comedicalpricing/premier-pricing.pdf' },
  { name: 'Vizient Facility Pricing Sheet', path: '/pdfs/comedicalpricing/vizient-pricing.pdf' },
  { name: 'VA Facility Pricing Sheet (2026)', path: '/pdfs/comedicalpricing/va-pricing.pdf' },
]

const infoMaterialsLeft = [
  { name: 'ClearTract SPT IFU', path: '/pdfs/cleartract-ifu.pdf' },
  { name: 'ClearTract SPT Bi-Fold PDF', path: '/pdfs/cleartract-bifold.pdf' },
  { name: 'Sales & Marketing Slides', path: '/pdfs/sales-marketing-slides.pdf' },
]

const comedicalInfoMaterialsLeft = [
  { name: 'ClearTract SPT IFU', path: '/pdfs/cleartract-ifu.pdf' },
  { name: 'ClearTract SPT Bi-Fold PDF', path: '/pdfs/cleartract-bifold-comedical.pdf' },
  { name: 'Sales & Marketing Slides', path: '/pdfs/sales-marketing-slides.pdf' },
]

const infoMaterialsRight = [
  { name: 'Technology Overview', path: '/pdfs/technology-overview.pdf' },
  { name: 'Full Physician and Patient Testimonials', path: '/pdfs/testimonials.pdf' },
  { name: 'ClearTract Testimonial Handout', path: '/pdfs/cleartract-testimonial-handout.pdf' },
]

const defaultPriorityColors = {
  HIGH_CAUTI: '#e41a1c',
  HIGH_VOLUME: '#377eb8',
  VA: '#ff7f00',
  STANDARD: '#4daf4a',
}

export default function RepPage({ params }: { params: { slug: string } }) {
  const [repData, setRepData] = useState<RepData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const isComedical = COMEDICAL_SLUGS.has(params.slug)
  const pricingSheets = isComedical ? comedicalPricingSheets : standardPricingSheets
  const currentInfoMaterialsLeft = isComedical ? comedicalInfoMaterialsLeft : infoMaterialsLeft

  // Load rep data from JSON
  useEffect(() => {
    async function loadRepData() {
      try {
        const response = await fetch(`/data/reps/${params.slug}.json`)
        if (!response.ok) {
          throw new Error('Rep data not found')
        }
        const data = await response.json()
        setRepData(data)
      } catch (err) {
        setError('Unable to load territory data. Please check the URL or contact support.')
        console.error('Error loading rep data:', err)
      } finally {
        setLoading(false)
      }
    }

    loadRepData()
  }, [params.slug])

  // Top Target List download handler — accepts optional territory filter and rep name
  const handleDownloadTopTargets = useCallback((repTerritory?: string[], repName?: string) => {
    if (!repData) return

    const { meta, facilities: allFacilities } = repData

    // If a specific rep territory is provided, filter to those states only
    const facilities = repTerritory?.length
      ? allFacilities.filter(f => repTerritory.includes(f.state))
      : allFacilities

    const vbpLabel = (score: number): string => {
      if (score <= 2) return 'Underperforming'
      if (score <= 4) return 'Below Average'
      if (score <= 6) return 'Average'
      if (score <= 8) return 'Above Average'
      return 'Top Performer'
    }

    // 90th-percentile catheter-days threshold within this rep's territory
    const validDays = facilities.map(f => f.catheterDays).filter(d => d > 0).sort((a, b) => a - b)
    const p90Index = Math.floor(validDays.length * 0.9)
    const highVolumeThreshold = validDays[p90Index] ?? 0
    const isHighVolume = (f: Facility) => highVolumeThreshold > 0 && f.catheterDays >= highVolumeThreshold

    // v2 priority sort — 7 levels
    const sortKey = (f: Facility): [number, number] => {
      const vol = isHighVolume(f) ? 0 : 1
      const worseCAUTI = f.cautiStatus?.includes('Worse') ?? false
      const penalized = f.hacStatus === 'HAC_PENALIZED'
      const atRisk = f.hacStatus === 'HAC_AT_RISK'

      if (penalized && worseCAUTI) return [1, vol]
      if (penalized) return [2, vol]
      if (worseCAUTI) return [3, vol]
      if (atRisk && isHighVolume(f)) return [4, 0]
      if (isHighVolume(f)) return [5, 0]
      if (atRisk) return [6, vol]
      const medianDays = validDays[Math.floor(validDays.length * 0.5)] ?? 0
      if ((f.cautiVbpScore ?? 10) <= 3 && f.catheterDays > medianDays) return [7, vol]
      return [8, vol]
    }

    const targets = facilities
      .filter(f =>
        f.hacStatus === 'HAC_PENALIZED' ||
        f.hacStatus === 'HAC_AT_RISK' ||
        f.cautiStatus?.includes('Worse') ||
        isHighVolume(f)
      )
      .sort((a, b) => {
        const [ap, as_] = sortKey(a)
        const [bp, bs] = sortKey(b)
        return ap !== bp ? ap - bp : as_ - bs
      })

    const headers = [
      'Facility Name',
      'Address',
      'City',
      'State',
      'ZIP Code',
      'Phone',
      'Catheter Days',
      'Catheter Volume Band',
      'HAC Status',
      'HAC Tier',
      'CAUTI Status',
      'CAUTI Quality Score',
      'Star Rating (CMS)',
      'Urologists',
      'Infectious Disease Physicians',
    ]

    const rows = targets.map(f => {
      const urologists = f.physicians
        .filter(p => p.specialty === 'Urology')
        .map(p => p.name)
        .join('; ')
      const idPhysicians = f.physicians
        .filter(p => p.specialty === 'Infectious Disease')
        .map(p => p.name)
        .join('; ')
      const volBand = isHighVolume(f) ? 'High Volume' : 'Standard'
      const tierShort = f.hacTierLabel
        ? `Tier ${f.hacTierLabel.match(/\d+/)?.[0] ?? ''}`.trim()
        : ''
      return [
        `"${f.name.replace(/"/g, '""')}"`,
        `"${f.address.replace(/"/g, '""')}"`,
        `"${f.city}"`,
        f.state,
        f.zipCode,
        f.phone,
        f.catheterDays,
        volBand,
        f.hacStatus || '',
        tierShort,
        `"${f.cautiStatus}"`,
        f.cautiVbpScore != null ? `"${f.cautiVbpScore} pts \u2014 ${vbpLabel(f.cautiVbpScore)}"` : '',
        f.starRating != null ? String(f.starRating) : '',
        `"${urologists}"`,
        `"${idPhysicians}"`,
      ]
    })

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.setAttribute('href', URL.createObjectURL(blob))
    link.setAttribute('download', `${(repName || meta.company).replace(/\s+/g, '_')}_top_targets_${new Date().toISOString().split('T')[0]}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }, [repData])

  // CSV Export Handler
  const handleExportFacilities = useCallback(() => {
    if (!repData) return
    
    const { meta, facilities } = repData
    
    // Define CSV columns
    const headers = [
      'Facility Name',
      'Address',
      'City',
      'State',
      'ZIP Code',
      'Phone',
      'Priority',
      'HAC Status',
      'Catheter Days',
      'SIR Score',
      'CAUTI Status',
      'GPO',
      'Physician Count'
    ]
    
    // Build CSV rows
    const rows = facilities.map(f => [
      `"${f.name.replace(/"/g, '""')}"`,
      `"${f.address.replace(/"/g, '""')}"`,
      `"${f.city}"`,
      f.state,
      f.zipCode,
      f.phone,
      f.priority,
      f.hacStatus || '',
      f.catheterDays,
      f.sir || 'N/A',
      `"${f.cautiStatus}"`,
      `"${(f.gpo || '').replace(/"/g, '""')}"`,
      f.physicianCount
    ])
    
    // Create CSV content
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n')
    
    // Create and trigger download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `${meta.company.replace(/\s+/g, '_')}_facilities_${new Date().toISOString().split('T')[0]}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }, [repData])

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-silq-cream flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full border-4 border-silq-blue/20 border-t-silq-blue animate-spin" />
          <p className="text-silq-dark/60 font-medium">Loading territory data...</p>
        </div>
      </div>
    )
  }

  // Error state
  if (error || !repData) {
    return (
      <div className="min-h-screen bg-silq-cream flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 flex items-center justify-center">
            <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-silq-dark mb-2">Territory Not Found</h1>
          <p className="text-silq-dark/60 mb-6">{error}</p>
          <a 
            href="/contact"
            className="inline-flex px-6 py-3 bg-silq-blue text-white rounded-xl font-medium hover:bg-silq-blue-700 transition-colors"
          >
            Contact Support
          </a>
        </div>
      </div>
    )
  }

  const { meta, stats, facilities } = repData
  const priorityColors = repData.mapConfig?.priorityColors || defaultPriorityColors

  return (
    <div className="min-h-screen bg-silq-cream">
      {/* Hero Section - Two Column: Rep Info (Left) + Downloads (Right) */}
      <section className="pt-32 pb-12 md:pt-40 md:pb-16 bg-gradient-to-br from-silq-blue-900 via-silq-dark to-silq-blue-800 text-white">
        <div className="container-silq">
          <div className="grid lg:grid-cols-2 gap-12 items-start">
            {/* Left Column: Rep Info */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <span className="inline-block px-4 py-1.5 mb-4 text-sm font-semibold text-silq-teal bg-silq-teal/20 rounded-full">
                Sales Representative Portal
              </span>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold mb-4">
                {meta.company}
              </h1>

              {/* Multi-rep: show each rep with their own territory + download button */}
              {meta.reps ? (
                <div className="space-y-4 mb-4">
                  {meta.reps.map((rep) => (
                    <div key={rep.name} className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1">
                        <p className="text-xl text-white/90 font-medium">{rep.name}</p>
                        <p className="text-sm text-white/50">Territory: {rep.territory.join(', ')}</p>
                      </div>
                      <button
                        onClick={() => handleDownloadTopTargets(rep.territory, rep.name)}
                        className="sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm bg-silq-teal text-white shadow-lg shadow-silq-teal/30 hover:bg-silq-teal/90 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 group"
                      >
                        <svg className="w-4 h-4 group-hover:translate-y-0.5 transition-transform duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                        {rep.name.split(' ')[0]}&apos;s Top Targets
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <p className="text-xl text-white/70 mb-2">
                    {meta.name}
                  </p>
                  <p className="text-lg text-white/50 mb-4">
                    Territory: {meta.territory.join(', ')}
                  </p>
                  <button
                    onClick={() => handleDownloadTopTargets()}
                    className="mt-5 w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl font-bold text-base bg-silq-teal text-white shadow-lg shadow-silq-teal/30 hover:bg-silq-teal/90 hover:shadow-silq-teal/50 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 group"
                  >
                    <svg className="w-5 h-5 group-hover:translate-y-0.5 transition-transform duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Download Top Target List
                  </button>
                </>
              )}

              {meta.reps && (
                <p className="text-lg text-white/50 mb-4">
                  Combined Territory: {meta.territory.join(', ')}
                </p>
              )}

              <p className="text-silq-teal mt-2">
                Please email <a href="mailto:chuckg@silq.tech" className="hover:underline font-medium">chuckg@silq.tech</a> for any sample requests
              </p>
            </motion.div>

            {/* Right Column: PDF Downloads */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
            >
              <h3 className="text-xl font-semibold text-white mb-6">
                Sales Resources & Downloads
              </h3>
              
              {/* Three-column grid for download categories */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Pricing Sheets Column */}
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4">
                  <h4 className="text-sm font-semibold text-silq-teal mb-3">Pricing Sheets</h4>
                  <div className="space-y-2">
                    {pricingSheets.map(pdf => (
                      <a 
                        key={pdf.name}
                        href={pdf.path}
                        download={`${pdf.name}.pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-silq-blue/20 flex items-center justify-center text-silq-blue group-hover:bg-silq-blue group-hover:text-white transition-colors flex-shrink-0">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M14,2H6A2,2,0,0,0,4,4V20a2,2,0,0,0,2,2H18a2,2,0,0,0,2-2V8ZM13,9V3.5L18.5,9Z"/>
                          </svg>
                        </div>
                        <span className="text-white/90 text-xs font-medium group-hover:text-white">
                          {pdf.name}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
                
                {/* Informational Materials - Left Column */}
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4">
                  <h4 className="text-sm font-semibold text-silq-teal mb-3">Product Materials</h4>
                  <div className="space-y-2">
                    {currentInfoMaterialsLeft.map(pdf => (
                      <a 
                        key={pdf.name}
                        href={pdf.path}
                        download={`${pdf.name}.pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-silq-teal/20 flex items-center justify-center text-silq-teal group-hover:bg-silq-teal group-hover:text-white transition-colors flex-shrink-0">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M14,2H6A2,2,0,0,0,4,4V20a2,2,0,0,0,2,2H18a2,2,0,0,0,2-2V8ZM13,9V3.5L18.5,9Z"/>
                          </svg>
                        </div>
                        <span className="text-white/90 text-xs font-medium group-hover:text-white">
                          {pdf.name}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
                {/* Informational Materials - Right Column */}
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4">
                  <h4 className="text-sm font-semibold text-silq-teal mb-3">Testimonials & Overview</h4>
                  <div className="space-y-2">
                    {infoMaterialsRight.map(pdf => (
                      <a 
                        key={pdf.name}
                        href={pdf.path}
                        download={`${pdf.name}.pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-silq-teal/20 flex items-center justify-center text-silq-teal group-hover:bg-silq-teal group-hover:text-white transition-colors flex-shrink-0">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M14,2H6A2,2,0,0,0,4,4V20a2,2,0,0,0,2,2H18a2,2,0,0,0,2-2V8ZM13,9V3.5L18.5,9Z"/>
                          </svg>
                        </div>
                        <span className="text-white/90 text-xs font-medium group-hover:text-white">
                          {pdf.name}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Facilities & Interactive Map Section */}
      <section className="section-padding bg-silq-cream">
        <div className="container-silq">
          <div className="text-center mb-8">
            <p className="text-sm font-semibold uppercase tracking-wider text-silq-blue mb-2">
              Territory Coverage
            </p>
            <h2 className="text-display-sm md:text-display font-bold text-silq-dark">
              Facilities & Interactive Map
            </h2>
            <p className="mt-4 text-silq-dark/70 max-w-2xl mx-auto">
              Click any facility row to expand and view full details, stats, and physicians.
            </p>
          </div>

          {/* Compact Stats Bar */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mb-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2"
          >
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="font-bold text-silq-dark">{stats.facilityCount}</span>
              <span className="text-silq-dark/50">Facilities</span>
            </span>
            <span className="hidden sm:inline text-silq-dark/20">|</span>
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span className="font-bold text-amber-600">{stats.hacPenalizedCount}</span>
              <span className="text-silq-dark/50">HAC Penalized</span>
            </span>
            <span className="hidden sm:inline text-silq-dark/20">|</span>
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="w-2 h-2 rounded-full bg-yellow-400" />
              <span className="font-bold text-yellow-600">{stats.hacAtRiskCount}</span>
              <span className="text-silq-dark/50">HAC At Risk</span>
            </span>
            <span className="hidden sm:inline text-silq-dark/20">|</span>
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              <span className="font-bold text-red-600">{stats.highCautiCount}</span>
              <span className="text-silq-dark/50">High CAUTI</span>
            </span>
            <span className="hidden sm:inline text-silq-dark/20">|</span>
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              <span className="font-bold text-blue-600">{stats.highVolumeCount}</span>
              <span className="text-silq-dark/50">High Volume</span>
            </span>
            <span className="hidden sm:inline text-silq-dark/20">|</span>
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="font-bold text-silq-dark">{(stats.totalCatheterDays / 1000000).toFixed(1)}M</span>
              <span className="text-silq-dark/50">Cath Days</span>
            </span>
            <span className="hidden sm:inline text-silq-dark/20">|</span>
            <span className="inline-flex items-center gap-1.5 text-sm">
              <span className="font-bold text-silq-dark">{stats.physicianCount.toLocaleString()}</span>
              <span className="text-silq-dark/50">Physicians</span>
            </span>
          </motion.div>

          {/* Facilities Table - Primary content, full width */}
          <div className="bg-white rounded-2xl shadow-lg p-4 lg:p-6 max-h-[800px] overflow-hidden flex flex-col mb-8">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-silq-dark">Facilities List</h3>
              <button
                onClick={handleExportFacilities}
                className="flex items-center gap-2 px-4 py-2 bg-silq-blue text-white rounded-xl text-sm font-medium hover:bg-silq-blue-700 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Export CSV
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <FacilitiesTable 
                facilities={facilities}
              />
            </div>
          </div>

          {/* Interactive Map - Below the table */}
          <div className="bg-white rounded-2xl shadow-lg p-4 lg:p-6">
            <h3 className="text-lg font-bold text-silq-dark mb-4">Interactive Map</h3>
            <RepMap 
              facilities={facilities}
              territory={meta.territory}
              priorityColors={priorityColors}
              showLegend={true}
            />
          </div>
        </div>
      </section>

      {/* Videos Section - Larger with Thumbnails */}
      <section className="section-padding bg-white">
        <div className="container-silq">
          <div className="text-center mb-12">
            <p className="text-sm font-semibold uppercase tracking-wider text-silq-blue mb-2">
              Product Demonstrations
            </p>
            <h2 className="text-display-sm md:text-display font-bold text-silq-dark">
              Video Resources
            </h2>
            <p className="mt-4 text-silq-dark/70 max-w-2xl mx-auto">
              Watch demonstrations of ClearTract SPT® technology and hear from physicians and patients.
            </p>
          </div>
          
          <div className="grid md:grid-cols-2 gap-8 max-w-6xl mx-auto">
            {/* Overview Video */}
            <div className="bg-silq-cream rounded-2xl overflow-hidden shadow-xl">
              <VideoEmbed 
                vimeoId="869354523"
                title="Silq Technologies Overview"
              />
              <div className="p-6">
                <h3 className="text-xl font-bold text-silq-dark">Silq Technologies Overview</h3>
                <p className="text-silq-dark/60 mt-2">See how our zwitterionic coating transforms medical device surfaces.</p>
              </div>
            </div>
            
            {/* Treatment Effect Demonstration */}
            <div className="rounded-2xl overflow-hidden shadow-xl">
              <video 
                src="/videos/silq-technology-demo.mp4" 
                poster="/images/textures/tech-overview.gif"
                autoPlay 
                loop
                muted 
                playsInline
                className="w-full aspect-video object-cover"
              />
              <div className="p-3 bg-gradient-to-r from-silq-blue to-silq-teal text-white text-center">
                <p className="text-sm font-medium">Treatment Effect Demonstration</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer Note */}
      <section className="py-8 bg-silq-dark text-white/60 text-center text-sm">
        <div className="container-silq">
          <p>
            This page is for authorized Silq Technologies sales representatives only.
            <br />
            Data version: {meta.dataVersion} | Generated: {new Date(meta.generated).toLocaleDateString()}
            <br />
            For questions, contact <a href="mailto:support@silq.tech" className="text-silq-teal hover:underline">support@silq.tech</a>
          </p>
        </div>
      </section>
    </div>
  )
}
