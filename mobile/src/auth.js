// Logged-in user for the whole app. The token lives in memory only (prototype);
// persist it with expo-secure-store when the app is used outside demos.
import { createContext, useContext, useMemo, useState } from 'react';
import { setToken } from './api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const value = useMemo(() => ({
    user,
    signIn(token, u) {
      setToken(token);
      setUser(u);
    },
    signOut() {
      setToken(null);
      setUser(null);
    },
  }), [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
