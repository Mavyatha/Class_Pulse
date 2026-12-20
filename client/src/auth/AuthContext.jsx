import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { authApi, getApiErrorMessage } from '../services/api.js'
import { AuthContext } from './context.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [loadError, setLoadError] = useState('')

  const refreshUser = useCallback(async () => {
    setStatus('loading')
    setLoadError('')

    try {
      const { data } = await authApi.profile()
      setUser(data)
      setStatus('authenticated')
      return data
    } catch (error) {
      if (error.response?.status === 401) {
        setUser(null)
        setStatus('anonymous')
        return null
      }

      setUser(null)
      setStatus('error')
      setLoadError(getApiErrorMessage(error, 'Unable to verify your session.'))
      return null
    }
  }, [])

  useEffect(() => {
    let active = true
    authApi.profile()
      .then(({ data }) => {
        if (!active) return
        setUser(data)
        setStatus('authenticated')
      })
      .catch((error) => {
        if (!active) return
        if (error.response?.status === 401) {
          setUser(null)
          setStatus('anonymous')
          return
        }
        setLoadError(getApiErrorMessage(error, 'Unable to verify your session.'))
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    function handleUnauthorized() {
      setUser(null)
      setStatus('anonymous')
      setLoadError('')
    }

    window.addEventListener('classpulse:unauthorized', handleUnauthorized)
    return () => {
      window.removeEventListener('classpulse:unauthorized', handleUnauthorized)
    }
  }, [])

  const signIn = useCallback(async (credentials) => {
    await authApi.login(credentials)
    const { data } = await authApi.profile()
    setUser(data)
    setStatus('authenticated')
    setLoadError('')
    return data
  }, [])

  const signOut = useCallback(async () => {
    await authApi.logout()
    setUser(null)
    setStatus('anonymous')
    setLoadError('')
  }, [])

  const clearSession = useCallback(() => {
    setUser(null)
    setStatus('anonymous')
    setLoadError('')
  }, [])

  const value = useMemo(
    () => ({
      user,
      status,
      loadError,
      refreshUser,
      signIn,
      signOut,
      updateUser: setUser,
      clearSession,
    }),
    [user, status, loadError, refreshUser, signIn, signOut, clearSession],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
