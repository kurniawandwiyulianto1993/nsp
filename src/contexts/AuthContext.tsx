import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { api, rpc } from '../services/api'
import { hasPermission as verifyPermission, type Permission } from '@shared/permissions'
import { AuthContext, type AuthContextType } from './AuthContextDef'
import { getAdminToken, setAdminToken, clearAdminToken } from '../lib/tokenStore'
import { apiUrl } from '../config'

export type { AuthContextType }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isChecking, setIsChecking] = useState(true)
  const [role, setRole] = useState('viewer')

  useEffect(() => {
    const existingToken = getAdminToken()
    if (existingToken) {
      api.get('/api/auth/verify')
        .then(() => {
          setIsAuthenticated(true)
          setRole((typeof localStorage !== 'undefined' && localStorage.getItem('role')) || 'viewer')
        })
        .catch(() => {
          clearAdminToken()
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('role')
          }
        })
        .finally(() => setIsChecking(false))
      return
    }

    // Hydrate in-memory access token from HttpOnly refreshToken cookie on page reload
    fetch(apiUrl('/api/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) return
        const json = await res.json()
        const newToken = json?.data?.token || json?.token
        if (json?.success && typeof newToken === 'string' && newToken) {
          setAdminToken(newToken)
          let hydratedRole = (typeof localStorage !== 'undefined' && localStorage.getItem('role')) || 'viewer'
          try {
            const payloadPart = newToken.split('.')[1]
            if (payloadPart) {
              const decoded = JSON.parse(atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/')))
              if (typeof decoded?.role === 'string' && decoded.role) {
                hydratedRole = decoded.role
              }
            }
          } catch {
            // fallback to stored role
          }
          setRole(hydratedRole)
          setIsAuthenticated(true)
        }
      })
      .catch(() => {
        clearAdminToken()
      })
      .finally(() => setIsChecking(false))
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await rpc.auth.login.$post({ json: { email, password } })
    const json = (await res.json()) as any
    if (!json.success || !json.data) {
      throw new Error(json.message || 'Login gagal')
    }
    const data = json.data
    setAdminToken(data.token)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('role', data.role)
    }
    setRole(data.role)
  }, [])

  const loginWithGoogle = useCallback(async (credential: string) => {
    const res = await rpc.auth.google.$post({ json: { credential } })
    const json = (await res.json()) as any
    if (!json.success || !json.data) {
      throw new Error(json.message || 'Login Google gagal')
    }
    const data = json.data
    setAdminToken(data.token)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('role', data.role)
    }
    setRole(data.role)
  }, [])

  const confirmLogin = useCallback(() => {
    setIsAuthenticated(true)
  }, [])

  const logout = useCallback(async () => {
    try {
      await rpc.auth.logout.$post()
    } catch {
      // ignore
    }
    clearAdminToken()
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('role')
    }
    setIsAuthenticated(false)
    setRole('viewer')
    // Always land on admin login after logout (not member portal)
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login'
    }
  }, [])

  const isAdmin = role === 'admin' || role === 'superadmin'
  const isSuperAdmin = role === 'superadmin'

  const hasPermission = useCallback((permission: Permission) => {
    return verifyPermission(role, permission);
  }, [role]);

  return (
    <AuthContext.Provider value={{ isAuthenticated, isChecking, role, isAdmin, isSuperAdmin, hasPermission, login, loginWithGoogle, confirmLogin, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
