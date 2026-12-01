export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <div className="mb-6 h-9 w-40 rounded-lg bg-base-300 motion-safe:animate-pulse" />
      <div className="panel h-64 motion-safe:animate-pulse" />
    </div>
  );
}
