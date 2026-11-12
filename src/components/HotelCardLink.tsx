/** Full-card navigation, without nesting the independent action links. */
export function HotelCardLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      aria-label={label}
      className="absolute inset-0 z-10 rounded-3xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-teal"
    >
      <span className="sr-only">{label}</span>
    </a>
  );
}
