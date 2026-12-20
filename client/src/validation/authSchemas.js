import * as yup from 'yup'

const passwordSchema = yup
  .string()
  .required('Enter a password.')
  .min(8, 'Use at least 8 characters.')
  .matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/,
    'Include uppercase and lowercase letters, a number, and a symbol.',
  )

export const loginSchema = yup.object({
  username: yup.string().trim().required('Enter your email or roll number.'),
  password: yup.string().required('Enter your password.'),
})

export const registerSchema = yup.object({
  name: yup.string().trim().required('Enter your full name.').max(100),
  rollNumber: yup.string().trim().required('Enter your roll number.').max(50),
  email: yup
    .string()
    .trim()
    .email('Enter a valid email address.')
    .required('Enter your email address.'),
  year: yup.string().required('Select your year.'),
  semester: yup.string().required('Select your semester.'),
  department: yup.string().required('Select your department.'),
  section: yup
    .string()
    .trim()
    .max(30, 'Section must be 30 characters or fewer.')
    .required('Select an active section.'),
  password: passwordSchema,
  confirmPassword: yup
    .string()
    .oneOf([yup.ref('password')], 'Passwords do not match.')
    .required('Confirm your password.'),
})

export const forgotPasswordSchema = yup.object({
  email: yup
    .string()
    .trim()
    .email('Enter a valid email address.')
    .required('Enter your email address.'),
})

export const resetPasswordSchema = yup.object({
  password: passwordSchema,
  confirmPassword: yup
    .string()
    .oneOf([yup.ref('password')], 'Passwords do not match.')
    .required('Confirm your new password.'),
})
