export default function DashboardLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 px-4">
      <div role="status" aria-live="polite" className="flex items-center gap-3 text-gray-700 dark:text-gray-200">
        <span aria-hidden="true" className="h-6 w-6 animate-spin motion-reduce:animate-none rounded-full border-2 border-gray-300 border-t-blue-600" />
        <span>Loading your collection…</span>
      </div>
    </div>
  )
}
