import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from './Card.jsx'

function BrandMark() {
  return (
    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-[#F5F0E6] shadow-sm">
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
  )
}

export function AuthLayout({ eyebrow, title, description, children, footer }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="mx-auto flex max-w-7xl items-center px-4 py-5 sm:px-6 lg:px-8">
        <Link
          to="/login"
          className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <BrandMark />
          <span>
            <span className="block text-sm font-bold tracking-tight text-slate-900">
              ClassPulse
            </span>
            <span className="block text-xs text-slate-500">
              Your campus, in sync
            </span>
          </span>
        </Link>
      </header>

      <main className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-10 pt-5 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:pb-16 lg:pt-8">
        <aside className="hidden lg:block">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-white px-3 py-1 text-xs font-semibold tracking-wide text-brand-700 shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            MADE FOR THE RHYTHM OF CAMPUS
          </span>
          <h1 className="mt-6 max-w-lg text-5xl font-semibold leading-tight tracking-tight text-slate-950">
            Your class day,
            <span className="block text-brand-600">all in sync.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-600">
            Keep your schedule close and make every transition between classes
            feel a little easier.
          </p>
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900">
                A clearer view of your week
              </p>
              <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700">
                ClassPulse
              </span>
            </div>
            <div className="mt-5 flex items-center gap-3 rounded-xl bg-slate-50 p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-sm font-bold text-brand-700">
                09
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-800">
                  Your next class, at a glance
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  Timetable and reminders in one place
                </span>
              </span>
            </div>
          </div>
        </aside>

        <section className="mx-auto w-full max-w-md" aria-labelledby="auth-title">
          <Card className="overflow-hidden">
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
                {eyebrow}
              </p>
              <CardTitle
                id="auth-title"
                className="mt-2 text-2xl sm:text-3xl"
              >
                {title}
              </CardTitle>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {description}
              </p>
            </CardHeader>
            <CardContent className="pt-5 sm:pt-6">{children}</CardContent>
            {footer && (
              <div className="border-t border-slate-100 px-5 py-4 text-center text-sm text-slate-600 sm:px-6">
                {footer}
              </div>
            )}
          </Card>
          <p className="mt-5 text-center text-xs text-slate-500">
            A thoughtful, responsive foundation for your class day.
          </p>
        </section>
      </main>
    </div>
  )
}
