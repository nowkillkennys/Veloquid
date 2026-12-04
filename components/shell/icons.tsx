import { Home, Wallet, PieChart, CalendarClock, Sparkles, Menu, Search, Link2, FileText, Tags, Store, Lightbulb, Settings, LifeBuoy, LogOut, type LucideIcon } from "lucide-react";
import type { IconKey } from "@/lib/ui/nav-model";
export const ICONS: Record<IconKey, LucideIcon> = {
  home: Home, accounts: Wallet, spending: PieChart, bills: CalendarClock, ask: Sparkles, menu: Menu,
  search: Search, connections: Link2, statements: FileText, tags: Tags, merchants: Store,
  insights: Lightbulb, settings: Settings, help: LifeBuoy, signout: LogOut,
};
