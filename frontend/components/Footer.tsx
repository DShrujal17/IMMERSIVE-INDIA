import Link from "next/link";

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-charcoal/12 bg-cream text-charcoal">
      <div className="mx-auto max-w-7xl px-6 py-16 lg:px-10 lg:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Link
              href="/#home"
              className="inline-flex items-center gap-3 text-sm font-semibold tracking-[0.18em] uppercase"
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-forest" />
              <span>Immersive India</span>
            </Link>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-stone">
              Connecting neighbourhood Indian retail stores with spatial digital
              discovery—allowing shoppers to step inside real stores before
              they buy.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <h2 className="font-mono text-xs tracking-[0.16em] text-stone uppercase">
                Navigate
              </h2>
              <ul className="mt-4 space-y-3 text-sm">
                <li>
                  <Link
                    href="/#home"
                    className="transition-colors hover:text-forest"
                  >
                    Home
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#explore-shops"
                    className="transition-colors hover:text-forest"
                  >
                    Explore Shops
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#experience"
                    className="transition-colors hover:text-forest"
                  >
                    About
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="font-mono text-xs tracking-[0.16em] text-stone uppercase">
                Platform
              </h2>
              <ul className="mt-4 space-y-3 text-sm">
                <li>
                  <Link
                    href="/#how-it-works"
                    className="transition-colors hover:text-forest"
                  >
                    How It Works
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#showcase"
                    className="transition-colors hover:text-forest"
                  >
                    Store Environments
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="font-mono text-xs tracking-[0.16em] text-stone uppercase">
                Information
              </h2>
              <ul className="mt-4 space-y-3 text-sm">
                <li>
                  <Link
                    href="/#final-cta"
                    className="transition-colors hover:text-forest"
                  >
                    Contact
                  </Link>
                </li>
                <li>
                  <Link
                    href="/#home"
                    className="transition-colors hover:text-forest"
                  >
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-16 flex flex-col items-start justify-between gap-4 border-t border-charcoal/10 pt-8 text-xs text-stone sm:flex-row sm:items-center">
          <p>&copy; {currentYear} Immersive India. All rights reserved.</p>
          <p className="font-mono tracking-wider uppercase">
            Virtual Storefront Platform
          </p>
        </div>
      </div>
    </footer>
  );
}
