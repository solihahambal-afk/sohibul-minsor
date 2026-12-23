import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { auth } from '../lib/firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { apiClient } from '../lib/apiClient';

type Role = 'Super Admin' | 'Admin';
export interface AdminUser { id:string; email:string; name:string; role:Role; lastLogin:string; avatarUrl?:string; phone?:string; }
interface AdminAuthContextType { user:AdminUser|null; isLoading:boolean; logout:()=>Promise<void>; checkAuth:()=>Promise<void>; }
const AdminAuthContext = createContext<AdminAuthContextType|undefined>(undefined);

export function AdminAuthProvider({children}:{children:React.ReactNode}) {
  const [user,setUser]=useState<AdminUser|null>(null);
  const [isLoading,setIsLoading]=useState(true);

  const fetchProfile=useCallback(async(firebaseUser:User)=>{
    try {
      const {data:profile,error}=await apiClient.from('users').select('*').eq('id',firebaseUser.uid).single();
      // A Firebase account alone must never grant admin access. The owner provisions profiles.
      const role = profile?.role; // Missing roles are denied; never infer administrator access.
      if(error||!profile||profile.status==='suspended'||!['Admin','Super Admin'].includes(role)){
        await signOut(auth); setUser(null); return;
      }
      setUser({
        id:firebaseUser.uid,email:firebaseUser.email||profile.email||'',
        name:profile.name||profile.full_name||firebaseUser.email?.split('@')[0]||'Admin User',
        role,lastLogin:firebaseUser.metadata.lastSignInTime||new Date().toISOString(),
        avatarUrl:profile.avatarUrl||profile.avatar_url||'',phone:profile.phone||'',
      });
    } catch(error) {
      console.error('Could not verify administrator profile:',error);
      await signOut(auth); setUser(null);
    }
  },[]);

  const checkAuth=useCallback(async()=>{
    if(auth.currentUser) await fetchProfile(auth.currentUser); else setUser(null);
  },[fetchProfile]);

  useEffect(()=>{
    const unsubscribe=onAuthStateChanged(auth,async(firebaseUser)=>{
      setIsLoading(true);
      if(firebaseUser) await fetchProfile(firebaseUser); else setUser(null);
      setIsLoading(false);
    });
    return unsubscribe;
  },[fetchProfile]);

  const logout=async()=>{
    await signOut(auth); setUser(null);
    localStorage.removeItem('adminTheme'); sessionStorage.clear(); window.location.href='/';
  };

  return <AdminAuthContext.Provider value={{user,isLoading,logout,checkAuth}}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(){
  const context=useContext(AdminAuthContext);
  if(context===undefined) throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  return context;
}
