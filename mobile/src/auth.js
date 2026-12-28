// Logged-in user for the whole app. The token lives in memory only (prototype);
// persist it with expo-secure-store when the app is used outside demos.
import { createContext, useContext, useMemo, useState } from 'react';
import { setToken } from './api/client';

/** @typedef {{id:number, name:string, email:string, role:string, canLookup?:boolean}} User */
/** @typedef {{user: User | null, signIn: (token:string, user:User) => void, signOut: () => void}} Auth */
const AuthContext = createContext(/** @type {Auth | null} */ (null));

/** @param {{children:import("react").ReactNode}} props */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(/** @type {User | null} */ (null));
  const value = useMemo(() => ({
    user,
    /** @param {string} token @param {User} u */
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

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth requires AuthProvider');
  return auth;
}
