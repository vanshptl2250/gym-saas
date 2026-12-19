interface PageLoaderProps {
  label?: string;
  fullScreen?: boolean;
  subtitle?: string;
}

export function PageLoader({
  label = 'Loading…',
  fullScreen = false,
  subtitle,
}: PageLoaderProps) {
  if (fullScreen) {
    return (
      <div className="boot-loader-screen" role="status" aria-live="polite">
        <div className="boot-loader-inner">
          <div className="boot-loader-mark" aria-hidden="true">
            <img src="/images/fitsync-logo.png" alt="" className="boot-loader-logo" />
          </div>
          <progress aria-label={label} className="loading-spinner" />
          <div className="boot-loader-copy">
            <strong>{label}</strong>
            {subtitle ? <span>{subtitle}</span> : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="loading-state" role="status" aria-live="polite">
      <progress aria-label={label} className="loading-spinner loading-spinner-sm" />
      <p>{label}</p>
    </div>
  );
}
