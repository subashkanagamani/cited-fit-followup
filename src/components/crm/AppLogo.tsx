import logo from "@/assets/revologic-logo.svg.asset.json";
import { cn } from "@/lib/utils";

export function AppLogo({ className }: { className?: string }) {
  return <img src={logo.url} alt="RevoLogic" width={207} height={58} className={cn("h-12 w-auto max-w-full rounded-md bg-card object-contain", className)} />;
}