import logo from "@/assets/revologic-spark-logo.svg.asset.json";
import { cn } from "@/lib/utils";

export function AppLogo({ className }: { className?: string }) {
  return <img src={logo.url} alt="RevoLogic" width={193} height={48} className={cn("h-9 w-auto max-w-full object-contain", className)} />;
}
