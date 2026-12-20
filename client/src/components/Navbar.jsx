import { useState } from 'react'
import { Button } from './Button.jsx'

export function Navbar({ links = [], activeLink }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#171717]/95 text-[#F5F0E6] backdrop-blur">
      <div className="relative mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a
          href="#overview"
          className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          aria-label="classPulse home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5F0E6] text-[#171717] shadow-sm">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path
                d="M4.5 18.5V5.75c0-.69.56-1.25 1.25-1.25h12.5c.69 0 1.25.56 1.25 1.25V18.5l-3.5-2-3.5 2-3.5-2-4.5 2Z"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path
                d="M8 8h8M8 11.5h5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span>
            <span className="block text-sm font-bold tracking-tight text-[#F5F0E6]">
              ClassPulse
            </span>
            <span className="hidden text-xs text-[#D8CBB5] sm:block">
              Your campus, in sync
            </span>
          </span>
        </a>

        <Button
          variant="secondary"
          size="sm"
          className="!border-white/20 !bg-white/5 !text-[#F5F0E6] hover:!bg-white/10 !p-2 lg:hidden"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="h-5 w-5"
            aria-hidden="true"
          >
            {menuOpen ? (
              <path
                d="m6 6 12 12M18 6 6 18"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            )}
          </svg>
        </Button>

        <nav
          id="primary-navigation"
          aria-label="Primary navigation"
          className={`${
            menuOpen ? 'flex' : 'hidden'
          } absolute inset-x-0 top-full flex-col gap-1 border-b border-white/10 bg-[#171717] p-3 shadow-lg lg:static lg:flex lg:flex-row lg:items-center lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none`}
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              aria-current={activeLink === link.href ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                activeLink === link.href
                  ? 'bg-white/10 text-[#F5F0E6]'
                  : 'text-[#D8CBB5] hover:bg-white/10 hover:text-[#F5F0E6]'
              }`}
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  )
}
