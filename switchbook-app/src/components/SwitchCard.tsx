'use client'

import { useState, memo } from 'react'
import { Switch, ClickType } from '@prisma/client'
import Image from 'next/image'
import { SWITCH_TYPE_COLORS, SWITCH_TECHNOLOGY_COLORS } from '@/constants/switchTypes'
import { deleteSwitch } from '@/utils/switchActions'
import ForceCurvesButton from './ForceCurvesButton'
import SwitchScoresButton from './SwitchScoresButton'
import { formatWithUnit } from '@/utils/formatters'
import { linkify } from '@/utils/linkify'
import ImageCarousel from './ImageCarousel'
import FrankenIndicator from './FrankenIndicator'
import SwitchShareButton from './SwitchShareButton'
import PrintLabelButton from './PrintLabelButton'
import type { CanonicalCurveInput } from './ForceCurvesButton'

interface SwitchImage {
  id: string
  url: string
  type: 'UPLOADED' | 'LINKED'
  order: number
  caption?: string | null
  thumbnailUrl?: string
  mediumUrl?: string
}

interface ExtendedSwitch extends Switch {
  images?: SwitchImage[]
}

interface SwitchCardProps {
  switch: ExtendedSwitch
  onDelete: (switchId: string) => void
  onEdit: (switchData: ExtendedSwitch) => void
  showForceCurves: boolean
  forceCurvesCached?: boolean
  savedPreference?: { folder: string; url: string }
  isSelected?: boolean
  onSelectionChange?: () => void
  initialForceCurves?: CanonicalCurveInput[]
}

function SwitchCard({ switch: switchItem, onDelete, onEdit, showForceCurves, forceCurvesCached, savedPreference, isSelected, onSelectionChange, initialForceCurves }: SwitchCardProps) {
  const [isDeleting, setIsDeleting] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

  const handleDelete = async () => {
    if (!confirm('Are you sure you want to delete this switch?')) return

    setIsDeleting(true)
    const success = await deleteSwitch(switchItem.id)
    if (success) {
      onDelete(switchItem.id)
    }
    setIsDeleting(false)
  }


  return (
    <>
      <div
        className="bg-white dark:bg-gray-800 rounded-lg shadow-md overflow-hidden relative"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div className="relative h-48 bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
          {onSelectionChange && (isHovered || isSelected) && (
            <div className="absolute top-2 left-2 z-10">
              <input
                type="checkbox"
                checked={isSelected || false}
                onChange={onSelectionChange}
                onClick={(e) => e.stopPropagation()}
                className="w-5 h-5 text-blue-600 bg-white border-gray-300 rounded focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600 cursor-pointer"
              />
            </div>
          )}
          <ImageCarousel
            images={switchItem.images || []}
            alt={switchItem.name}
            isHovered={isHovered}
            className="w-full h-full"
          />
        </div>
      
      <div className="p-4">
        <div className="flex justify-between items-start mb-2">
          {/* min-w-0 lets long unbroken names (e.g. a pasted URL) wrap instead of pushing the edit buttons out of the card. */}
          <div className="min-w-0 flex-1 pr-2 [overflow-wrap:anywhere]">
            {!switchItem.name && switchItem.chineseName ? (
              <>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  <span>{switchItem.chineseName}</span>
                  {switchItem.masterSwitchId && (
                    <span 
                      className="inline-flex items-center justify-center w-6 h-6 bg-purple-600 text-white text-xs font-bold rounded-full ml-2 align-middle"
                      title="Linked to Master Database"
                    >
                      M
                    </span>
                  )}
                  {(switchItem.frankenTop || switchItem.frankenBottom || switchItem.frankenStem) && (
                    <FrankenIndicator className="inline-flex items-center justify-center w-6 h-6 bg-gray-500 text-white text-xs font-bold rounded-full ml-1 align-middle" />
                  )}
                </h3>
              </>
            ) : (
              <>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  <span>{switchItem.name}</span>
                  {switchItem.masterSwitchId && (
                    <span 
                      className="inline-flex items-center justify-center w-6 h-6 bg-purple-600 text-white text-xs font-bold rounded-full ml-2 align-middle"
                      title="Linked to Master Database"
                    >
                      M
                    </span>
                  )}
                  {(switchItem.frankenTop || switchItem.frankenBottom || switchItem.frankenStem) && (
                    <FrankenIndicator className="inline-flex items-center justify-center w-6 h-6 bg-gray-500 text-white text-xs font-bold rounded-full ml-1 align-middle" />
                  )}
                </h3>
                {switchItem.chineseName && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{switchItem.chineseName}</p>
                )}
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center space-x-2">
            <SwitchShareButton 
              switchId={switchItem.id}
              shareableId={switchItem.shareableId}
              iconOnly={true}
              className="text-indigo-600 hover:text-indigo-800"
            />
            <button
              onClick={() => onEdit(switchItem)}
              className="text-blue-600 hover:text-blue-800"
              title="Edit switch"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
            <button
              onClick={handleDelete}
              disabled={isDeleting}
              className="text-red-600 hover:text-red-800 disabled:opacity-50"
              title="Delete switch"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              {switchItem.type ? (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${SWITCH_TYPE_COLORS[switchItem.type as keyof typeof SWITCH_TYPE_COLORS]}`}>
                  {switchItem.type.replace('_', ' ')}
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300">
                  No Type
                </span>
              )}
              {switchItem.technology && (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  switchItem.technology === 'MECHANICAL' ? 'bg-green-100 text-green-900 dark:bg-green-800 dark:text-green-200' :
                  switchItem.technology === 'OPTICAL' ? 'bg-yellow-100 text-yellow-900 dark:bg-yellow-800 dark:text-yellow-200' :
                  switchItem.technology === 'MAGNETIC' ? 'bg-pink-100 text-pink-900 dark:bg-pink-800 dark:text-pink-200' :
                  switchItem.technology === 'INDUCTIVE' ? 'bg-cyan-100 text-cyan-900 dark:bg-cyan-800 dark:text-cyan-200' :
                  switchItem.technology === 'ELECTRO_CAPACITIVE' ? 'bg-indigo-100 text-indigo-900 dark:bg-indigo-800 dark:text-indigo-200' :
                  'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                }`}>
                  {switchItem.technology.replace('_', ' ').toLowerCase().replace(/\b\w/g, l => l.toUpperCase())}
                </span>
              )}
            </div>
            {switchItem.dateObtained && (
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {(() => {
                  const date = new Date(switchItem.dateObtained)
                  // Add timezone offset to get the correct local date
                  const utcDate = new Date(date.getTime() + date.getTimezoneOffset() * 60000)
                  return utcDate.toLocaleDateString()
                })()}
              </span>
            )}
          </div>

          {switchItem.personalTags && switchItem.personalTags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {switchItem.personalTags.map((tag, index) => (
                <span
                  key={index}
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-300"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <p className="text-sm text-gray-600 dark:text-gray-300">
            <span className="font-medium">Manufacturer:</span> {switchItem.manufacturer || 'Unknown'}
          </p>

          {switchItem.quantity !== null && switchItem.quantity !== undefined && (
            <p className="text-sm text-gray-600 dark:text-gray-300" data-testid="switch-quantity">
              <span className="font-medium">Quantity:</span> {switchItem.quantity}
            </p>
          )}


          {switchItem.compatibility && (
            <p className="text-sm text-gray-600 dark:text-gray-300">
              <span className="font-medium">Compatibility:</span> {switchItem.compatibility}
            </p>
          )}

          {(switchItem.initialForce != null || switchItem.actuationForce != null || switchItem.tactileForce != null || switchItem.tactilePosition != null || switchItem.bottomOutForce != null || switchItem.preTravel != null || switchItem.bottomOut != null || switchItem.springWeight || switchItem.springLength || switchItem.progressiveSpring || switchItem.doubleStage || switchItem.clickType) && (
            <div className="border-t border-gray-200 dark:border-gray-600 pt-2 mt-2">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Specs</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                {switchItem.initialForce != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Initial Force:</span> {switchItem.initialForce}g
                  </p>
                )}
                {switchItem.actuationForce != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Actuation:</span> {switchItem.actuationForce}g
                  </p>
                )}
                {switchItem.tactileForce != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Tactile Force:</span> {switchItem.tactileForce}g
                  </p>
                )}
                {switchItem.tactilePosition != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Tactile Position:</span> {switchItem.tactilePosition}mm
                  </p>
                )}
                {switchItem.bottomOutForce != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Bottom Out:</span> {switchItem.bottomOutForce}g
                  </p>
                )}
                {switchItem.preTravel != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Pre Travel:</span> {switchItem.preTravel}mm
                  </p>
                )}
                {switchItem.bottomOut != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Bottom Out/Total Travel:</span> {switchItem.bottomOut}mm
                  </p>
                )}
                {switchItem.springWeight && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Spring Weight:</span> {formatWithUnit(switchItem.springWeight, 'g')}
                  </p>
                )}
                {switchItem.springLength && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Spring Length:</span> {formatWithUnit(switchItem.springLength, 'mm')}
                  </p>
                )}
                {switchItem.progressiveSpring && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 col-span-2">
                    <span className="font-medium">✓ Progressive Spring</span>
                  </p>
                )}
                {switchItem.doubleStage && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 col-span-2">
                    <span className="font-medium">✓ Double Stage</span>
                  </p>
                )}
                {switchItem.clickType && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Click Type:</span> {switchItem.clickType.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, l => l.toUpperCase())}
                  </p>
                )}
              </div>
            </div>
          )}

          {switchItem.technology === 'MAGNETIC' && (switchItem.initialMagneticFlux != null || switchItem.bottomOutMagneticFlux != null || switchItem.magnetOrientation || switchItem.magnetPosition || switchItem.pcbThickness || switchItem.magnetPolarity) && (
            <div className="border-t border-gray-200 dark:border-gray-600 pt-2 mt-2">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Magnet Details</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                {switchItem.initialMagneticFlux != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Initial Flux:</span> {switchItem.initialMagneticFlux}Gs
                  </p>
                )}
                {switchItem.bottomOutMagneticFlux != null && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Bottom Out Flux:</span> {switchItem.bottomOutMagneticFlux}Gs
                  </p>
                )}
                {switchItem.magnetOrientation && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Pole Orientation:</span> {switchItem.magnetOrientation}
                  </p>
                )}
                {switchItem.magnetPosition && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Magnet Position:</span> {switchItem.magnetPosition}
                  </p>
                )}
                {switchItem.pcbThickness && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">PCB Thickness:</span> {switchItem.pcbThickness}
                  </p>
                )}
                {switchItem.magnetPolarity && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Magnet Polarity:</span> {switchItem.magnetPolarity}
                  </p>
                )}
              </div>
            </div>
          )}



          {((switchItem.topHousing || switchItem.bottomHousing || switchItem.stem) || 
            (switchItem.frankenTop || switchItem.frankenBottom || switchItem.frankenStem)) && (
            <div className="border-t border-gray-200 dark:border-gray-600 pt-2 mt-2">
              <div className={`grid ${(switchItem.frankenTop || switchItem.frankenBottom || switchItem.frankenStem) ? 'grid-cols-2 gap-4' : 'grid-cols-1'}`}>
                {(switchItem.topHousing || switchItem.bottomHousing || switchItem.stem) && (
                  <div>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Materials</p>
                    {switchItem.topHousing && (
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">Top:</span> {switchItem.topHousing}
                      </p>
                    )}
                    {switchItem.bottomHousing && (
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">Bottom:</span> {switchItem.bottomHousing}
                      </p>
                    )}
                    {switchItem.stem && (
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">Stem:</span> {switchItem.stem}
                      </p>
                    )}
                  </div>
                )}
                {(switchItem.frankenTop || switchItem.frankenBottom || switchItem.frankenStem) && (
                  <div>
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Franken Parts</p>
                    {switchItem.frankenTop && (
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">Top:</span> {switchItem.frankenTop}
                      </p>
                    )}
                    {switchItem.frankenBottom && (
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">Bottom:</span> {switchItem.frankenBottom}
                      </p>
                    )}
                    {switchItem.frankenStem && (
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">Stem:</span> {switchItem.frankenStem}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {(switchItem.topHousingColor || switchItem.bottomHousingColor || switchItem.stemColor || switchItem.stemShape || switchItem.markings) && (
            <div className="border-t border-gray-200 dark:border-gray-600 pt-2 mt-2">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Colors & Appearance</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                {switchItem.topHousingColor && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Top Color:</span> {switchItem.topHousingColor}
                  </p>
                )}
                {switchItem.bottomHousingColor && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Bottom Color:</span> {switchItem.bottomHousingColor}
                  </p>
                )}
                {switchItem.stemColor && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Stem Color:</span> {switchItem.stemColor}
                  </p>
                )}
                {switchItem.stemShape && (
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium">Stem Shape:</span> {switchItem.stemShape}
                  </p>
                )}
                {switchItem.markings && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 col-span-2">
                    <span className="font-medium">Markings:</span> {switchItem.markings}
                  </p>
                )}
              </div>
            </div>
          )}

          {switchItem.notes && (
            <div className={`mt-2 ${switchItem.masterSwitchId ? 'p-2 bg-gray-100 dark:bg-gray-700 rounded-md' : ''}`}>
              {switchItem.masterSwitchId && (
                <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Master Database Notes</p>
              )}
              <p className="text-sm text-gray-500 dark:text-gray-400">{linkify(switchItem.notes)}</p>
            </div>
          )}

          {switchItem.personalNotes && (
            <div className="mt-2 p-2 bg-blue-50 dark:bg-blue-900/20 rounded-md border border-blue-200 dark:border-blue-800">
              <p className="text-xs font-medium text-blue-800 dark:text-blue-200 mb-1">Personal Notes</p>
              <p className="text-sm text-blue-700 dark:text-blue-300">{linkify(switchItem.personalNotes)}</p>
            </div>
          )}

          {/* Force Curves Button */}
          {showForceCurves && (
            <div className="mt-3 pt-2 border-t border-gray-200 dark:border-gray-600">
              <ForceCurvesButton 
                masterSwitchId={switchItem.masterSwitchId}
                switchName={switchItem.name}
                manufacturer={switchItem.manufacturer}
                variant="button"
                className="w-full justify-center"
                isAuthenticated={true}
                forceCurvesCached={forceCurvesCached}
                savedPreference={savedPreference}
                initialCurves={initialForceCurves}
              />
            </div>
          )}

          {/* Switch Scorecard Button */}
          {showForceCurves && (
            <div className="mt-2">
              <SwitchScoresButton
                switchName={switchItem.name}
                manufacturer={switchItem.manufacturer}
                variant="button"
                className="w-full justify-center"
              />
            </div>
          )}

          {/* Print Label Button */}
          <div className="mt-2">
            <PrintLabelButton
              switchId={switchItem.id}
              variant="button"
              className="w-full justify-center"
            />
          </div>
        </div>
      </div>
    </div>
    </>
  )
}

export default memo(SwitchCard)
