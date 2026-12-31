import { Link } from "react-router-dom";

export function BrandLogo({ to = "/", onClick }) {
  return (
    <Link to={to} onClick={onClick} className="font-display text-xl font-extrabold tracking-tighter">
      Tradium<span className="text-accent">.</span>
    </Link>
  );
}
