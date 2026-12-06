interface NavbarProps {
  onNavigateHome: () => void;
}

export function Navbar({ onNavigateHome }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:h-16 sm:px-6 lg:px-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigateHome();
          }}
          className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-[#166db3] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#166db3] sm:text-lg"
        >
          <img
            src="/assets/logo-pondok_3e4bd954.png"
            alt="Logo Pondok Pesantren Al-Furqan Paser"
            className="h-9 w-9 object-contain shrink-0 sm:h-10 sm:w-10"
          />
          <span>PSB Al-Furqan</span>
        </a>
      </div>
    </header>
  );
}
