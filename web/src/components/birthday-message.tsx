/**
 * "Happy birthday" on someone's birthday (profiles.birthday), at the top of their home page's
 * countdown box: it flashes a few times as the page opens, then stays (still for reduced motion;
 * the .birthday-flash rules are in globals.css). `boxed`: on its own, in the countdown box's dark
 * style, where there's no countdown box (no session coming, or the thank-you card in its place).
 */
export function BirthdayMessage({ name, boxed = false }: { name: string; boxed?: boolean }) {
  const first = name.trim().split(/\s+/)[0];
  const message = (
    <div role="status" className={boxed ? "" : "mb-5"}>
      <p className="birthday-flash font-display text-2xl font-semibold leading-tight sm:text-3xl">
        <span aria-hidden>🎂 </span>Happy birthday{first ? `, ${first}` : ""}!<span aria-hidden> 🎉</span>
      </p>
      <p className="mt-1 text-sm opacity-80">Hope it&apos;s a really good one. Thank you for serving with us.</p>
    </div>
  );
  return boxed ? (
    <section aria-label="Birthday" className="rounded-xl bg-ink p-6 text-ink-foreground">
      {message}
    </section>
  ) : (
    message
  );
}
