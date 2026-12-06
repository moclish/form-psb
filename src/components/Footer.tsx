export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-5xl px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-slate-500 sm:px-6 sm:py-5 lg:px-8">
        <p className="font-display font-medium text-slate-600">
          &copy; {new Date().getFullYear()} PSB Al-Furqan
        </p>
      </div>
    </footer>
  );
}
