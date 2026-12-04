import type { WorkspaceData } from "@/components/shell/use-workspace-data";
export interface SettingsProps { userId: string; data?: WorkspaceData; state: "loading" | "ready" | "error"; error?: string; stale?: boolean; reload: () => void; onNavigate: (hash: string) => void }
