/** The shape of an exercise while it loads: title, task, the diagram, the button. Shared by the website and the chat panel. */
export function ExerciseSkeleton({ label = "Loading the exercise" }: { label?: string }) {
  return (
    <div className="sx sx-card sx-skeleton" role="status" aria-label={label}>
      <i style={{ width: "30%", height: 12 }} />
      <i style={{ width: "55%", height: 22 }} />
      <i style={{ width: "100%", height: 14 }} />
      <i className="sx-skeleton-stage" />
      <i style={{ width: 130, height: 40, borderRadius: 999 }} />
    </div>
  );
}
