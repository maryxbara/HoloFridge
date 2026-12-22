/**
 * Level exams and certificates (Academy v2, handoff decisions 4–6): a unit
 * test with an exam config becomes its level exam while academy_v2 is on.
 * 10 questions, 8 to pass, one try a day; the first pass issues the
 * certificate. The wall has 5 subjects × 4 levels (V3 adds Pro), then the
 * Holo Chef diploma.
 */

import content from './content/taskQuestions.json';
import type { AcademyCertificate, AcademyState } from './lesson';

export interface ExamConfig {
  node: string;
  questions: number;
  pass: number;
  templates: string[];
  subject: string;
  level: string;
}

export const EXAMS: readonly ExamConfig[] = (content as { exams: ExamConfig[] }).exams;

export const CERT_SUBJECTS = ['fridge', 'cooking', 'shopping', 'nutrition', 'movement'] as const;
export const CERT_LEVELS = ['foundations', 'applied', 'mastery', 'pro'] as const;
export const WALL_SIZE = CERT_SUBJECTS.length * CERT_LEVELS.length;

/** V3 names the stored levels Easy, Middle, Hard and Pro (Mariia, 13 Nov). */
const V3_NAME: Readonly<Record<string, string>> = { foundations: 'easy', applied: 'middle', mastery: 'hard', pro: 'pro' };
export const certLevelKey = (level: string) => (V3_NAME[level] ? `academy.v3.level.${V3_NAME[level]}` : `academy.cert.level.${level}`);

export const examFor = (nodeId: string): ExamConfig | null => EXAMS.find((e) => e.node === nodeId) ?? null;

const unitOf = (nodeId: string) => nodeId.split('.')[0];

/** The exam of the unit this node belongs to, unless the node is that exam. */
export const unitExamOf = (nodeId: string): ExamConfig | null => EXAMS.find((e) => unitOf(e.node) === unitOf(nodeId) && e.node !== nodeId) ?? null;

export const certificatesOf = (state: AcademyState | null | undefined): AcademyCertificate[] => state?.v2?.certificates ?? [];

export const hasCertificate = (certs: readonly AcademyCertificate[], subject: string, level: string) => certs.some((c) => c.subject === subject && c.level === level);
