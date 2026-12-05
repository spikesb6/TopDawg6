export function Pager({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  return (
    <div className="actions" style={{ marginTop: 14, justifyContent: 'space-between' }}>
      <span style={{ color: 'var(--sage)', fontSize: '0.85rem', fontWeight: 600 }}>
        Showing {Math.min(total, page * pageSize + 1)}–
        {Math.min(total, (page + 1) * pageSize)} of {total}
      </span>
      <div className="actions">
        <button
          type="button"
          className="btn small secondary"
          disabled={page <= 0}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn small secondary"
          disabled={page >= pages - 1}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}
