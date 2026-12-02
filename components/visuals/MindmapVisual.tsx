import type { MindmapVisual as MindmapVisualData } from "../../lib/visual-schema";

export function MindmapVisual({
  visual,
}: {
  visual: MindmapVisualData;
}) {
  return (
    <section className="min-w-0">
      <h3 className="font-gg-display text-lg font-semibold tracking-[-0.02em] text-[var(--home-ink)]">
        {visual.title}
      </h3>
      <p className="mt-1 max-w-[68ch] text-sm leading-6 text-[var(--home-muted)]">
        {visual.focus}
      </p>

      <div
        className="visual-whiteboard mt-4 min-w-0 rounded-3xl p-4 sm:p-6"
        role="group"
        aria-label={`${visual.title} mindmap`}
      >
        <div className="mx-auto max-w-sm rounded-full bg-[var(--gg-night)] px-6 py-4 text-center text-white shadow-[0_18px_40px_-24px_rgba(32,23,90,0.8)]">
          <p className="font-gg-display text-base font-semibold tracking-[-0.01em]">
            {visual.data.root.label}
          </p>
          <p className="mt-1 text-xs leading-5 text-white/70">
            {visual.data.root.explanation}
          </p>
        </div>
        <div
          aria-hidden="true"
          className="mx-auto h-6 w-px bg-[var(--home-purple)]/40"
        />
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {visual.data.branches.map((branch) => (
            <article
              key={branch.id}
              className="min-w-0 rounded-2xl border border-[var(--home-border)] bg-white p-4 shadow-[0_14px_30px_-26px_rgba(58,37,154,0.5)]"
            >
              <h4 className="break-words font-gg-display text-[15px] font-semibold leading-5 tracking-[-0.01em] text-[var(--home-purple-dark)]">
                {branch.label}
              </h4>
              <p className="mt-1 break-words text-xs leading-5 text-[var(--home-muted)]">
                {branch.explanation}
              </p>
              {branch.children.length > 0 && (
                <ul className="mt-3 space-y-2.5 border-t border-[var(--home-border)] pt-3">
                  {branch.children.map((child) => (
                    <li key={child.id} className="flex min-w-0 gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--home-coral)]"
                      />
                      <span className="min-w-0">
                        <span className="block break-words text-xs font-semibold leading-5 text-[var(--home-ink)]">
                          {child.label}
                        </span>
                        <span className="block break-words text-[11px] leading-5 text-[var(--home-muted)]">
                          {child.explanation}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
