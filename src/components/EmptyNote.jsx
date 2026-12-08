export default function EmptyNote({ emoji = '📭', title = 'No data', className = '' }) {
  return (
    <div className={`grid place-items-center px-4 py-10 text-center ${className}`}>
      <span className="text-4xl leading-none" aria-hidden="true">{emoji}</span>
      <p className="mt-2 text-sm font-semibold text-[#64748b]">{title}</p>
    </div>
  )
}
