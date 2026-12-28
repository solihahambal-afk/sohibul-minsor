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
      const {data:loadedProfile,error}=await apiClient.from('users').select('*').eq('id',firebaseUser.uid).single();
      let profile = loadedProfile;
      // A pending invitation is activated only after the invitee signs in with the
      // password they set through the private Firebase password-setup link.
      if (!error && profile?.invitationStatus === 'pending') {
        const token = await firebaseUser.getIdToken();
        const response = await fetch('/api/admin/invitations/activate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          if (payload?.error) sessionStorage.setItem('adminAuthError', payload.error);
          await signOut(auth);
          setUser(null);
          return;
        }
        profile = { ...profile, status: 'active', invitationStatus: 'accepted' };
      }
      // Establish the server-verified administrator session. This also provisions
      // the UID-keyed admin_access record used by Firestore Security Rules.
      if (!error && profile && ['Admin', 'Super Admin'].includes(profile.role) && profile.status !== 'suspended' && profile.invitationStatus !== 'pending') {
        const token = await firebaseUser.getIdToken();
        const sessionResponse = await fetch('/api/admin/session', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!sessionResponse.ok) {
          const payload = await sessionResponse.json().catch(() => ({}));
          sessionStorage.setItem(
            'adminAuthError',
            payload?.error ||
              (sessionResponse.status >= 500
                ? 'The admin server is temporarily unavailable. Please try again shortly.'
                : 'Your account is not authorised to access the admin portal.')
          );
          await signOut(auth);
          setUser(null);
          return;
        }
      }
      // A Firebase account alone must never grant admin access. The owner provisions profiles.
      const role = profile?.role; // Missing roles are denied; never infer administrator access.
      if(error||!profile||profile.status==='suspended'||profile.invitationStatus==='pending'||!['Admin','Super Admin'].includes(role)){
        sessionStorage.setItem('adminAuthError', 'Your account is not authorised to access the admin portal.');
        await signOut(auth); setUser(null); return;
      }
      sessionStorage.removeItem('adminAuthError');
      setUser({
        id:firebaseUser.uid,email:firebaseUser.email||profile.email||'',
        name:profile.name||profile.full_name||firebaseUser.email?.split('@')[0]||'Admin User',
        role,lastLogin:firebaseUser.metadata.lastSignInTime||new Date().toISOString(),
        avatarUrl:profile.avatarUrl||profile.avatar_url||'',phone:profile.phone||'',
      });
    } catch(error) {
      console.error('Could not verify administrator profile:',error);
      sessionStorage.setItem('adminAuthError', 'Unable to verify your session right now. Please try again.');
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
