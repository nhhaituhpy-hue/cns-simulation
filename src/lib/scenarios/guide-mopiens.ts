import type { PracticeGuideStep } from "@/components/scenario/practice-guide";

export const solved: PracticeGuideStep = { id: "solved", solved: true, text: "Đã đạt tất cả tiêu chí của bài tập." };
export const bypass = { id: "bypass", text: "Tools → Monitor Bypass → Bypass Both (MON1 và MON2)." };

export interface Edit<C> extends PracticeGuideStep {
  write: (draft: C) => void;
}

// The authoring wizard saves criteria, not an ordered solution. Try only native
// controls, then remove changes not needed by the simulator's own evaluator.
export function nextSetupEdit<C extends object>(
  running: C, draft: C, dirty: boolean, edits: Edit<C>[], verified: (config: C) => boolean,
  reset: "Reset Draft" | "Restore Draft",
): PracticeGuideStep | null {
  const apply = { id: "apply", text: "Edit → Apply để đưa bản nháp vào Running." };
  const discard = { id: "reset-draft", text: `Bản nháp có thay đổi ngoài bước sửa. Chọn Edit → ${reset} để về Running.` };
  const changed = (config: C, edit: Edit<C>) => {
    const copy = structuredClone(config);
    edit.write(copy);
    return JSON.stringify(copy) !== JSON.stringify(config);
  };
  const project = (plan: Edit<C>[]) => {
    const copy = structuredClone(running);
    plan.forEach(edit => edit.write(copy));
    return copy;
  };
  let plan = edits.filter(edit => changed(running, edit));
  if (!plan.length) return dirty ? discard : null;
  if (!verified(project(plan))) {
    const single = plan.find(edit => verified(project([edit])));
    if (!single) return dirty ? discard : null;
    plan = [single];
  } else {
    for (const edit of [...plan].reverse()) {
      const subset = plan.filter(item => item !== edit);
      if (subset.length && verified(project(subset))) plan = subset;
    }
  }
  if (dirty) {
    // Never ask Apply to commit a different field, even if the grade would pass.
    const merged = structuredClone(draft);
    plan.forEach(edit => edit.write(merged));
    if (JSON.stringify(merged) !== JSON.stringify(project(plan))) return discard;
    if (verified(draft)) return apply;
  }
  const next = plan.find(edit => changed(draft, edit));
  return next ? { id: next.id, text: next.text } : dirty ? discard : null;
}
