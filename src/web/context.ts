import { createContext, useContext } from "react";
import type { Agent, Department } from "../server/office/agents.ts";
import type { Project } from "../server/projects/projects.ts";
import type { Session } from "./api.ts";
import type { Desk } from "./staff.tsx";

// Bütün ekranların ortak kullandığı kayıtlar. Kabuk bileşeni okur ve günceller.
export interface Office {
  session: Session;
  project: Project;
  projects: Project[];
  agents: Agent[];
  departments: Department[];
  // Arşivlenenler dışındaki ajanlar, anlık durumlarıyla
  desks: Desk[];
  selectChatAgent(id: string): void;
  agentName(id: string): string;
  openTask(agentId?: string): void;
}

export const OfficeContext = createContext<Office | null>(null);

export function useOffice(): Office {
  const office = useContext(OfficeContext);
  if (!office) throw new Error("Ofis kayıtları hazır değil.");
  return office;
}
