import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { AuthLayout } from '../components/AuthLayout.jsx'
import { Button } from '../components/Button.jsx'
import { Input } from '../components/Input.jsx'
import { MessageBox } from '../components/MessageBox.jsx'
import { authApi, getApiErrorMessage } from '../services/api.js'
import { forgotPasswordSchema } from '../validation/authSchemas.js'

export function ForgotPasswordPage() {
  const [formError, setFormError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: yupResolver(forgotPasswordSchema),
    mode: 'onTouched',
  })

  async function onSubmit({ email }) {
    setFormError('')

    try {
      await authApi.requestPasswordReset(email)
      setSubmitted(true)
    } catch (error) {
      setFormError(
        getApiErrorMessage(error, 'Unable to request a reset link. Please try again.'),
      )
    }
  }

  return (
    <AuthLayout
      eyebrow="ACCOUNT RECOVERY"
      title="Reset your password"
      description="Enter the email address linked to your account. If it exists, we’ll send a secure reset link."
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
      {submitted ? (
        <div className="space-y-4">
          <MessageBox variant="success">
            If an account with that email exists, password reset instructions
            will be sent.
          </MessageBox>
          <p className="text-sm leading-6 text-slate-600">
            Check your inbox and spam folder. The reset link will expire after
            one hour.
          </p>
          <Button
            as={Link}
            to="/login"
            variant="secondary"
            className="w-full"
          >
            Return to sign in
          </Button>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-5"
        >
          <Input
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@college.edu"
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                aria-hidden="true"
              />
            )}
            {isSubmitting ? 'Sending request…' : 'Send reset link'}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
