import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { AuthLayout } from '../components/AuthLayout.jsx'
import { Button } from '../components/Button.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { PasswordInput } from '../components/PasswordInput.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { authApi, catalogApi, getApiErrorMessage } from '../services/api.js'
import { registerSchema } from '../validation/authSchemas.js'

export function RegisterPage() {
  const navigate = useNavigate()
  const [formError, setFormError] = useState('')
  const [departments, setDepartments] = useState([])
  const [departmentCatalogLoading, setDepartmentCatalogLoading] = useState(true)
  const [departmentCatalogError, setDepartmentCatalogError] = useState('')
  const [sectionCatalogError, setSectionCatalogError] = useState('')
  const [sectionCatalogLoading, setSectionCatalogLoading] = useState(false)
  const [sectionOptions, setSectionOptions] = useState({ key: '', sections: [] })
  const [cohort, setCohort] = useState({ department: '', year: '', semester: '' })
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: { section: '' },
  })
  const department = cohort.department
  const year = cohort.year
  const semester = cohort.semester
  const departmentField = register('department')
  const yearField = register('year')
  const semesterField = register('semester')
  const sectionField = register('section')
  const sectionKey = `${department || ''}|${year || ''}|${semester || ''}`
  const availableSections = sectionOptions.key === sectionKey ? sectionOptions.sections : []
  const registrationReady = !departmentCatalogLoading &&
    !sectionCatalogLoading &&
    departments.length > 0 &&
    availableSections.length > 0 &&
    Boolean(department && year && semester && sectionOptions.key === sectionKey)

  function updateCohort(field, value, registration) {
    registration.onChange({ target: { name: field, value } })
    setValue('section', '')
    setSectionCatalogError('')
    setCohort((current) => ({ ...current, [field]: value }))
  }

  useEffect(() => {
    let active = true
    catalogApi.departments()
      .then(({ data }) => { if (active) setDepartments(data) })
      .catch((error) => {
        if (active) setDepartmentCatalogError(getApiErrorMessage(error, 'Active departments are unavailable. Registration is temporarily disabled.'))
      })
      .finally(() => { if (active) setDepartmentCatalogLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!department || !year || !semester) {
      setSectionCatalogLoading(false)
      setSectionOptions({ key: '', sections: [] })
      return undefined
    }
    let active = true
    setSectionCatalogLoading(true)
    catalogApi.sections({ department, year, semester })
      .then(({ data }) => {
        if (active) {
          setSectionCatalogError('')
          setSectionOptions({ key: sectionKey, sections: data })
        }
      })
      .catch((error) => {
        if (active) {
          setSectionCatalogError(getApiErrorMessage(error, 'Sections are unavailable right now.'))
          setSectionOptions({ key: sectionKey, sections: [] })
        }
      })
      .finally(() => {
        if (active) setSectionCatalogLoading(false)
      })
    return () => { active = false }
  }, [department, year, semester, sectionKey])

  async function onSubmit(registration) {
    setFormError('')

    try {
      const account = { ...registration }
      delete account.confirmPassword
      const response = await authApi.register(account)
      navigate('/login', {
        replace: true,
        state: { message: response.data.message || 'Registration successful. Sign in to continue.' },
      })
    } catch (error) {
      setFormError(
        getApiErrorMessage(error, 'Unable to create your account. Please try again.'),
      )
    }
  }

  return (
    <AuthLayout
      eyebrow="GET STARTED"
      title="Create your account"
      description="A few details are all you need to bring your timetable together."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-brand-700 hover:text-brand-800"
          >
            Sign in
          </Link>
        </>
      }
    >
      {formError && (
        <MessageBox variant="error" className="mb-4">
          {formError}
        </MessageBox>
      )}

      <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input
          label="Full name"
          autoComplete="name"
          placeholder="Your name"
          error={errors.name?.message}
          {...register('name')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Roll number"
            autoComplete="username"
            placeholder="CS2024001"
            error={errors.rollNumber?.message}
            {...register('rollNumber')}
          />
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@college.edu"
            error={errors.email?.message}
            {...register('email')}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="year"
            label="Year"
            defaultValue=""
            error={errors.year?.message}
            {...yearField}
            onChange={(event) => updateCohort('year', event.target.value, yearField)}
          >
            <option value="" disabled>
              Select year
            </option>
            {[1, 2, 3, 4].map((year) => (
              <option key={year} value={String(year)}>
                {year}
                {year === 1 ? 'st' : year === 2 ? 'nd' : year === 3 ? 'rd' : 'th'} year
              </option>
            ))}
          </SelectField>
          <SelectField
            id="semester"
            label="Semester"
            defaultValue=""
            error={errors.semester?.message}
            {...semesterField}
            onChange={(event) => updateCohort('semester', event.target.value, semesterField)}
          >
            <option value="" disabled>
              Select semester
            </option>
            {Array.from({ length: 8 }, (_, index) => String(index + 1)).map(
              (semester) => (
                <option key={semester} value={semester}>
                  Semester {semester}
                </option>
              ),
            )}
          </SelectField>
        </div>
        {departmentCatalogLoading ? (
          <p className="text-sm text-slate-500" role="status">Loading active departments…</p>
        ) : departments.length ? (
          <SelectField
            id="department"
            label="Department"
            defaultValue=""
            error={errors.department?.message}
            {...departmentField}
            onChange={(event) => updateCohort('department', event.target.value, departmentField)}
          >
            <option value="" disabled>Select department</option>
            {departments.map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}
          </SelectField>
        ) : (
          <p className="text-sm text-rose-700">
            No active departments are configured. Ask an administrator to complete the academic setup before registering.
          </p>
        )}
        {departmentCatalogError && (
          <p className="text-xs text-amber-700">{departmentCatalogError}</p>
        )}
        {sectionCatalogError && (
          <p className="text-xs text-amber-700">{sectionCatalogError}</p>
        )}
        {department && year && semester && (
          <SelectField
            id="section"
            label="Section"
            defaultValue=""
            error={errors.section?.message}
            {...sectionField}
            onChange={(event) => {
              sectionField.onChange(event)
              setSectionCatalogError('')
            }}
          >
            <option value="" disabled>
              {sectionCatalogLoading ? 'Loading sections…' : 'Select an active section'}
            </option>
            {availableSections.map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}
          </SelectField>
        )}
        {department && year && semester && !sectionCatalogLoading &&
          !sectionCatalogError && availableSections.length === 0 && (
            <p className="text-xs text-amber-700">
              No active sections match this department and cohort. Ask an administrator to configure one.
            </p>
          )}
        <PasswordInput
          label="Password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          error={errors.password?.message}
          {...register('password')}
        />
        <PasswordInput
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Enter your password again"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <p className="text-xs leading-5 text-slate-500">
          Use at least 8 characters, including uppercase and lowercase letters,
          a number, and a symbol.
        </p>
        <Button type="submit" className="w-full" disabled={isSubmitting || !registrationReady}>
          {isSubmitting && (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
          )}
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  )
}
