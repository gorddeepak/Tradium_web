export function DataError() {
  return (
    <section role="alert" className="mx-auto my-14 max-w-md rounded-xl border border-border bg-surface p-6 text-center">
      <h2 className="text-lg font-semibold">Unable to refresh data</h2>
      <p className="mt-2 text-sm text-muted-foreground">Check your connection and reload to get the latest prices and balances.</p>
      <button className="mt-5 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground" onClick={() => window.location.reload()}>Reload page</button>
    </section>
  );
}
