/** One key fact on a detail page: a muted pill with a line icon and a short text. */
export function DetailPill({ icon, text }: { icon: React.ReactNode; text: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-[20px] bg-muted px-5 py-4">
      <span className="shrink-0 text-muted-foreground" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 text-sm font-medium text-foreground">{text}</span>
    </div>
  );
}
