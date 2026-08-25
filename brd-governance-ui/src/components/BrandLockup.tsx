export function BrandLockup({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="brand-lockup compact">
        <img src="/de-mark.svg" alt="Data Economy" className="brand-mark" />
      </div>
    )
  }

  return (
    <div className="brand-lockup">
      <img src="/de-logo.svg" alt="Data Economy" className="brand-logo" />
      <span>GOVERNANCE CLOUD</span>
    </div>
  )
}
