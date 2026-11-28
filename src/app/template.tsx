// Remounts on every navigation, so each page eases in. Skipped for people who ask for less motion.
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300">
      {children}
    </div>
  );
}
