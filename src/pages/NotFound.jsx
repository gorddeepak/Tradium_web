import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";

export default function NotFound() {
  return (
    <main className="account-screen grid min-h-dvh place-content-center gap-5 p-6">
      <BrandLogo />
      <h1 className="text-3xl font-semibold">404 · Page not found</h1>
      <p className="text-muted-foreground">Check the address or return to Tradium.</p>
      <Link className="font-medium text-accent" to="/">Back to home →</Link>
    </main>
  );
}
