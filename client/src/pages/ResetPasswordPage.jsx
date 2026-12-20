import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { AuthLayout } from '../components/AuthLayout.jsx'
import { Button } from '../components/Button.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { PasswordInput } from '../components/PasswordInput.jsx'
import { authApi, getApiErrorMessage } from '../services/api.js'
import { resetPasswordSchema } from '../validation/authSchemas.js'

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { clearSession } = useAuth()
  const token = searchParams.get('token') || ''
  const [formError, setFormError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(resetPasswordSchema),
    mode: 'onTouched',
  })

  async function onSubmit({ password }) {
    setFormError('')

    try {
      await authApi.resetPassword(token, password)
      clearSession()
      navigate('/login', {
        replace: true,
        state: { message: 'Password updated. Sign in with your new password.' },
      })
    } catch (error) {
      setFormError(
        getApiErrorMessage(error, 'Unable to reset your password. Request a new link.'),
      )
    }
  }

  return (
    <AuthLayout
      eyebrow="SECURE YOUR ACCOUNT"
      title="Choose a new password"
      description="Create a strong password you haven’t used for this account before."
      footer={
        <Link
          to="/login"
          className="font-semibold text-brand-700 hover:text-brand-800"
        >
          Back to sign in
        </Link>
      }
    >
      {formError && (
        <MessageBox variant="error" className="mb-4">
          {formError}
        </MessageBox>
      )}
      {!token ? (
        <div className="space-y-4">
          <MessageBox variant="warning" title="Reset link is missing">
            Request a new password reset link to continue.
          </MessageBox>
          <Button
            as={Link}
            to="/forgot-password"
            variant="secondary"
            className="w-full"
          >
            Request a new link
          </Button>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
        >
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordInput
            label="Confirm new password"
            autoComplete="new-password"
            placeholder="Enter your new password again"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          <p className="text-xs leading-5 text-slate-500">
            Use at least 8 characters, including uppercase and lowercase
            letters, a number, and a symbol.
          </p>
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                aria-hidden="true"
              />
            )}
            {isSubmitting ? 'Updating password…' : 'Update password'}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
