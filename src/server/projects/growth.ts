import type { DatabaseSync } from "node:sqlite";
import { OfficeError, type Office } from "../office/agents.ts";

export const styles = [
  "Dengeli",
  "Kısa ve doğrudan",
  "Öğretici ve örnekli",
  "Analitik ve eleştirel",
  "Yaratıcı ve samimi",
];
export interface Profile {
  mentor: string;
  style: string;
  version: number;
}
export interface Growth extends Profile {
  styles: string[];
  passed: number;
  failed: number;
  checked: number;
  firstPass: number;
  revisions: number;
  notes: { task: string; text: string }[];
}

export function growth(db: DatabaseSync, office: Office, project: string, id: string): Growth {
  office.getAgent(id);
  const profile = db
    .prepare("SELECT coalesce(mentor,'') mentor,style,version FROM coaching WHERE project_id=? AND agent_id=?")
    .get(project, id);
  const from = " FROM steps s JOIN tasks t ON t.id=s.task_id WHERE t.project_id=? AND s.agent_id=?";
  const counts = db
    .prepare(
      `SELECT count(*) FILTER(WHERE s.status='completed') passed,
    count(*) FILTER(WHERE s.status='failed') failed,
    count(*) FILTER(WHERE s.reviewer_id IS NOT NULL AND s.status IN ('completed','failed')) checked,
    count(*) FILTER(WHERE s.reviewer_id IS NOT NULL AND s.status='completed' AND NOT EXISTS
      (SELECT 1 FROM task_events e WHERE e.task_id=t.id AND e.step_id=s.id AND e.text LIKE 'Düzeltme istendi:%')) firstPass` +
        from,
    )
    .get(project, id);
  const notes = db
    .prepare(
      `SELECT t.id task,e.text,count(*) OVER() total FROM task_events e
    JOIN steps s ON s.id=e.step_id JOIN tasks t ON t.id=e.task_id
    WHERE t.project_id=? AND s.agent_id=? AND e.type='revision' ORDER BY e.sequence DESC LIMIT 6`,
    )
    .all(project, id);
  return {
    ...(profile ?? { mentor: "", style: styles[0], version: 0 }),
    ...counts,
    styles,
    revisions: notes[0]?.total ?? 0,
    notes,
  } as unknown as Growth;
}

export function saveProfile(db: DatabaseSync, office: Office, project: string, id: string, input: Profile) {
  office.getAgent(id);
  if (
    input.mentor &&
    (id === input.mentor || input.mentor === "genel-mudur" || office.getAgent(input.mentor).status !== "active")
  )
    throw new OfficeError(400, "Etkin bir başka uzmanı seçin.");
  const saved =
    input.version === 0
      ? db
          .prepare("INSERT OR IGNORE INTO coaching VALUES(?,?,?,?,1)")
          .run(project, id, input.mentor || null, input.style)
      : db
          .prepare(
            "UPDATE coaching SET mentor=?,style=?,version=version+1 WHERE project_id=? AND agent_id=? AND version=?",
          )
          .run(input.mentor || null, input.style, project, id, input.version);
  if (!saved.changes) throw new OfficeError(409, "Profil değişti. Sayfayı yenileyin.");
  return growth(db, office, project, id);
}
