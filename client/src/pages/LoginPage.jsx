import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { AuthLayout } from '../components/AuthLayout.jsx'
import { Button } from '../components/Button.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { PasswordInput } from '../components/PasswordInput.jsx'
import { getApiErrorMessage } from '../services/api.js'
import { loginSchema } from '../validation/authSchemas.js'

export function LoginPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [formError, setFormError] = useState('')
  const notice = location.state?.message
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(loginSchema),
    mode: 'onTouched',
  })

  async function onSubmit(credentials) {
    setFormError('')

    try {
      await signIn(credentials)
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
    } catch (error) {
      setFormError(getApiErrorMessage(error, 'Unable to sign in. Please try again.'))
    }
  }

  return (
    <AuthLayout
      eyebrow="WELCOME BACK"
      title="Sign in to classPulse"
      description="Use your email or roll number to access your class schedule."
      footer={
        <>
          New to classPulse?{' '}
          <Link
            to="/register"
            className="font-semibold text-brand-700 hover:text-brand-800"
          >
            Create an account
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {notice && <MessageBox variant="success">{notice}</MessageBox>}
        {formError && <MessageBox variant="error">{formError}</MessageBox>}

        <form
          noValidate
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
        >
          <Input
            label="Email or roll number"
            autoComplete="username"
            placeholder="you@college.edu or CS2024001"
            error={errors.username?.message}
            {...register('username')}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={errors.password?.message}
            {...register('password')}
          />
          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              className="text-sm font-semibold text-brand-700 hover:text-brand-800"
            >
              Forgot password?
            </Link>
          </div>
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                aria-hidden="true"
              />
            )}
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </AuthLayout>
  )
}
