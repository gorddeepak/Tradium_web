export function DataError() {
  return (
    <div role="alert" className="p-8 text-sm">
      Could not refresh account or market data.{" "}
      <button className="underline" onClick={() => window.location.reload()}>Reload</button>
    </div>
  );
}
