export function Card({ children, className = '', ...props }) {
  return (
    <section
      className={`rounded-2xl border border-slate-200/80 bg-white shadow-card transition-shadow duration-200 hover:shadow-card-hover ${className}`}
      {...props}
    >
      {children}
    </section>
  )
}

export function CardHeader({ children, className = '', ...props }) {
  return (
    <div className={`px-5 pt-5 sm:px-6 sm:pt-6 ${className}`} {...props}>
      {children}
    </div>
  )
}

export function CardTitle({ children, className = '', ...props }) {
  return (
    <h2
      className={`text-base font-semibold tracking-tight text-slate-900 ${className}`}
      {...props}
    >
      {children}
    </h2>
  )
}

export function CardContent({ children, className = '', ...props }) {
  return (
    <div className={`px-5 pb-5 pt-4 sm:px-6 sm:pb-6 ${className}`} {...props}>
      {children}
    </div>
  )
}
