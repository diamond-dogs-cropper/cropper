import { createContext } from 'react'
import type { AuthState, Credentials } from './auth.types'

interface AuthContextValue {
  login: (credentials: Credentials) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  register: (credentials: Credentials) => Promise<void>
  resetPassword: (token: string, password: string) => Promise<void>
  state: AuthState
}

export const AuthContext = createContext<AuthContextValue | null>(null)
