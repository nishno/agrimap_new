import { useState, useEffect } from 'react';
import { auth, db, doc, getDocFromServer, setDoc, collection, query, where, getDocsFromServer, deleteDoc, getDoc, getDocs, updateDoc } from '../firebase';
import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, signOut, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, User as FirebaseUser } from 'firebase/auth';
import { onSnapshot } from '../firebase';
import { User } from '../types';
import { handleFirestoreError, sanitizeObject } from '../lib/firebaseUtils';
import { safeStorage } from '../services/storageService';
import { toast } from 'sonner';
import { USE_FIREBASE } from '../config';

const hydrateUserFromAuth = (raw: Partial<User> | null | undefined, fbUser: FirebaseUser): { user: User; needsRepair: boolean } => {
    const data = raw || {};
    const authEmail = (fbUser.email || '').trim().toLowerCase();
    const email = (data.email || authEmail || '').trim();
    const combinedFirstLast = [data.firstName, data.lastName].filter(Boolean).join(' ').trim();
    const fallbackName = fbUser.displayName?.trim() || (email ? email.split('@')[0] : 'User');
    const resolvedName = (data.name && data.name.trim()) || combinedFirstLast || fallbackName;
    const nameParts = resolvedName.split(/\s+/).filter(Boolean);
    const resolvedFirstName = data.firstName?.trim() || nameParts[0] || resolvedName;
    const resolvedLastName = data.lastName?.trim() || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');
    const digits = Math.floor(1000 + Math.random() * 9000).toString();
    const resolvedGlobalId = data.globalUniqueId || `G-${digits}`;
    const resolvedIndividualId = data.individualUniqueId || `I-${digits}`;

    const needsRepair =
        !data.id ||
        data.id !== fbUser.uid ||
        !data.name?.trim() ||
        !data.email?.trim() ||
        !data.globalUniqueId ||
        data.isGuest === true;

    const hydrated: User = {
        ...data,
        id: fbUser.uid,
        globalUniqueId: resolvedGlobalId,
        individualUniqueId: resolvedIndividualId,
        activeRole: data.activeRole && data.activeRole !== 'guest' ? data.activeRole : 'individual',
        firstName: resolvedFirstName,
        lastName: resolvedLastName,
        name: resolvedName,
        email,
        verificationStatus: data.verificationStatus || 'unverified',
        isVerified: Boolean(data.isVerified),
        kycStatus: data.kycStatus || 'none',
        isProfileDiscoverable: data.isProfileDiscoverable !== undefined ? data.isProfileDiscoverable : true,
        isPubliclyVisible: data.isPubliclyVisible !== undefined ? data.isPubliclyVisible : true,
        status: data.status || 'active',
        isGuest: false,
        roles: Array.isArray(data.roles) && data.roles.length > 0 ? data.roles : ['Guest'],
        createdAt: data.createdAt || fbUser.metadata.creationTime || new Date().toISOString(),
        aiQueryCount: typeof data.aiQueryCount === 'number' ? data.aiQueryCount : 0,
    };

    return { user: hydrated, needsRepair };
};

export const useAuth = () => {
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [isAuthReady, setIsAuthReady] = useState(false);
    const [isGooglePending, setIsGooglePending] = useState(false);
    const [isEmailVerified, setIsEmailVerified] = useState<boolean>(true);
    const [authProviders, setAuthProviders] = useState<string[]>([]);

    useEffect(() => {
        if (currentUser && currentUser.id !== 'guest') {
            try {
                const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                cache[currentUser.id] = currentUser;
                localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
            } catch (e) {
                console.warn("Failed to cache user profile:", e);
            }
        }
    }, [currentUser]);

    useEffect(() => {
        let unsubDoc: (() => void) | null = null;
        let authResolved = false;
        let guestFallbackTimer: ReturnType<typeof setTimeout> | null = null;

        const markAuthReady = () => {
            authResolved = true;
            clearTimeout(authTimeout);
            if (guestFallbackTimer) {
                clearTimeout(guestFallbackTimer);
                guestFallbackTimer = null;
            }
            setIsAuthReady(true);
        };
        
        // Rapid safety timeout for fast startup: only fires if Firebase Auth truly stalls > 2.5s
        const authTimeout = setTimeout(() => {
            if (!authResolved) {
                console.warn("[Auth] Rapid initialization timeout (2.5s), activating fallback/cached user state...");
                
                // Optimistic check: if we have a valid cached profile, use it first before reverting to guest
                try {
                    const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                    const lastLoginEmail = localStorage.getItem('agrimap-last-login-email');
                    const cachedUser = Object.values(cache).find((u: any) => u?.email?.trim().toLowerCase() === lastLoginEmail?.trim().toLowerCase()) as User;
                    
                    if (cachedUser) {
                        console.log("[Auth] Found cached user during timeout, using as optimistic state");
                        setCurrentUser(cachedUser);
                        markAuthReady();
                        return;
                    }
                } catch (e) {}

                setCurrentUser(prev => prev || { 
                    id: 'guest', 
                    globalUniqueId: 'G-GUEST',
                    activeRole: 'guest',
                    name: 'Guest Explorer', 
                    email: 'guest@agrimap.io',
                    verificationStatus: 'unverified',
                    kycStatus: 'none',
                    isProfileDiscoverable: false,
                    isPubliclyVisible: false,
                    status: 'active',
                    isGuest: true, 
                    roles: ['Guest'], 
                    aiQueryCount: 0, 
                    createdAt: new Date().toISOString() 
                });
                markAuthReady();
            }
        }, 2500); 

        if (!USE_FIREBASE) {
            // ... (Mock logic)
            const savedUser = localStorage.getItem('agri-planter-mock-user');
            if (savedUser) {
                setCurrentUser(JSON.parse(savedUser));
            } else {
                setCurrentUser({ 
                    id: 'guest', 
                    globalUniqueId: 'G-GUEST',
                    activeRole: 'guest',
                    name: 'Guest Explorer', 
                    email: 'guest@agrimap.io',
                    verificationStatus: 'unverified',
                    kycStatus: 'none',
                    isProfileDiscoverable: false,
                    isPubliclyVisible: false,
                    status: 'active',
                    isGuest: true, 
                    roles: ['Guest'], 
                    aiQueryCount: 0, 
                    createdAt: new Date().toISOString() 
                });
            }
            markAuthReady();
            return;
        }

        let isFirstAuthCheck = true;

        const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
            if (guestFallbackTimer) {
                clearTimeout(guestFallbackTimer);
                guestFallbackTimer = null;
            }
            if (unsubDoc) {
                unsubDoc();
                unsubDoc = null;
            }

            if (user) {
                isFirstAuthCheck = false;
                clearTimeout(authTimeout);
                // Track reactive Firebase Auth email verification & providers
                const providerIds = (user.providerData || []).map(p => p.providerId).filter(Boolean);
                setAuthProviders(providerIds);
                setIsEmailVerified(Boolean(user.emailVerified || providerIds.includes('google.com')));

                // Save last login email for optimistic recovery
                if (user.email) localStorage.setItem('agrimap-last-login-email', user.email);

                const userDocRef = doc(db, 'users', user.uid);

                // Fast path: if we already have this user's cached profile locally, hydrate immediately (0ms)
                // and attach ONE live onSnapshot listener (avoiding back-to-back getDoc + onSnapshot Target ID collisions).
                let cachedProfile: any = null;
                try {
                    const manualCache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                    cachedProfile = manualCache[user.uid] || null;
                } catch {}

                const attachUserDocSnapshot = () => {
                    if (unsubDoc) {
                        unsubDoc();
                        unsubDoc = null;
                    }
                    unsubDoc = onSnapshot(userDocRef, (docSnap) => {
                        if (docSnap.exists()) {
                            const rawSnap = docSnap.data() as Partial<User>;
                            const { user: newData, needsRepair } = hydrateUserFromAuth(rawSnap, user);

                            // Keep manual profile cache fresh for instant next boot
                            try {
                                const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                                cache[user.uid] = newData;
                                localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
                            } catch {}

                            // Sync verification status from Firebase Auth to Firestore if needed
                            if (user.emailVerified && newData.verificationStatus === 'unverified' && newData.personalNumber) {
                                updateDoc(userDocRef, { verificationStatus: 'verified', isVerified: true }).catch(console.error);
                            } else if (needsRepair && navigator.onLine) {
                                setDoc(userDocRef, sanitizeObject(newData), { merge: true }).catch((repairErr) => {
                                    console.warn("[Auth] Background profile hydration repair skipped:", repairErr);
                                });
                            }

                            setCurrentUser(prev => {
                                if (!prev) return newData;
                                // Stabilize to prevent unnecessary App re-renders while never dropping profile/verification updates
                                const prevHash = `${prev.id}_${prev.name}_${prev.firstName || ''}_${prev.lastName || ''}_${prev.email}_${prev.verificationStatus}_${prev.isVerified ? 1 : 0}_${prev.isGuest ? 1 : 0}_${prev.personalNumber || ''}_${prev.activeRole}_${prev.currentOrgId || ''}_${prev.subscriptionType || ''}_${prev.primaryGoal || ''}`;
                                const nextHash = `${newData.id}_${newData.name}_${newData.firstName || ''}_${newData.lastName || ''}_${newData.email}_${newData.verificationStatus}_${newData.isVerified ? 1 : 0}_${newData.isGuest ? 1 : 0}_${newData.personalNumber || ''}_${newData.activeRole}_${newData.currentOrgId || ''}_${newData.subscriptionType || ''}_${newData.primaryGoal || ''}`;
                                if (prevHash === nextHash) return prev;
                                return newData;
                            });
                        }
                    }, (error: any) => {
                        if (error && typeof error.message === 'string' && error.message.includes('Target ID already exists')) {
                            console.warn("User doc snapshot internal warning:", error.message);
                        } else {
                            console.error("User doc snapshot error:", error);
                        }
                    });
                };

                if (cachedProfile && cachedProfile.id === user.uid) {
                    const { user: hydratedCached } = hydrateUserFromAuth(cachedProfile, user);
                    setCurrentUser(hydratedCached);
                    markAuthReady();
                    attachUserDocSnapshot();
                    return;
                }

                // Cold start (no local profile cache yet): fetch user document first
                try {
                    let userDoc: any;
                    try {
                        userDoc = await getDoc(userDocRef);
                    } catch (e: any) {
                        console.warn("Firestore fetch failed, using Auth fallback profile...", e?.message);
                        userDoc = { exists: () => false, data: () => null, __fetchFailed: true };
                    }

                    if (userDoc && userDoc.__fetchFailed) {
                        // Do NOT treat a transient/IndexedDB fetch error as a missing account!
                        const { user: fallbackUser } = hydrateUserFromAuth(cachedProfile || {}, user);
                        setCurrentUser(fallbackUser);
                        markAuthReady();
                        attachUserDocSnapshot();
                        return;
                    }

                    if (userDoc && userDoc.exists()) {
                        const rawData = userDoc.data() as Partial<User>;
                        const { user: hydratedUser, needsRepair } = hydrateUserFromAuth(rawData, user);
                        try {
                            const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                            cache[user.uid] = hydratedUser;
                            localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
                        } catch {}
                        setCurrentUser(hydratedUser);
                        markAuthReady(); // Ready once we have real data

                        if (needsRepair && navigator.onLine) {
                            setDoc(userDocRef, sanitizeObject(hydratedUser), { merge: true }).catch((repairErr) => {
                                console.warn("[Auth] Background profile hydration repair skipped:", repairErr);
                            });
                        }

                        // Now set up real-time listener for future updates
                        attachUserDocSnapshot();
                    } else if (user.email && navigator.onLine) {
                        // Check if a user with this email was pre-created (onboarded)
                        const q = query(collection(db, 'users'), where('email', '==', user.email));
                        let querySnapshot = await getDocs(q);
                        
                        if (!querySnapshot.empty) {
                            const existingDoc = querySnapshot.docs[0];
                            const existingData = existingDoc.data() as User;
                            
                            // Migrate to the new UID
                            const { user: migratedUser } = hydrateUserFromAuth(existingData, user);
                            
                            await setDoc(userDocRef, sanitizeObject(migratedUser));
                            if (existingDoc.id !== user.uid) {
                                try { await deleteDoc(doc(db, 'users', existingDoc.id)); } catch (e) {}
                            }
                            setCurrentUser(migratedUser);
                            markAuthReady();
                        } else {
                            // Non-registered email or fresh registration still writing to Firestore
                            const isNewRegistration = user.metadata.creationTime === user.metadata.lastSignInTime;
                            
                            if (isNewRegistration) {
                                // Wait a bit for App.tsx registration logic to finish writing if applicable
                                let retries = 3;
                                while (retries > 0) {
                                    await new Promise(resolve => setTimeout(resolve, 900));
                                    const finalDoc = await getDocFromServer(userDocRef);
                                    if (finalDoc.exists()) {
                                        const { user: hydratedFinal } = hydrateUserFromAuth(finalDoc.data() as Partial<User>, user);
                                        setCurrentUser(hydratedFinal);
                                        markAuthReady();
                                        return;
                                    }
                                    retries--;
                                }

                                const { user: newUser } = hydrateUserFromAuth({
                                    roles: ['Guest'],
                                    status: 'active',
                                    isGuest: false,
                                    verificationStatus: 'unverified',
                                    kycStatus: 'none',
                                    isProfileDiscoverable: true,
                                    isPubliclyVisible: true
                                }, user);
                                await setDoc(userDocRef, sanitizeObject(newUser));
                                setCurrentUser(newUser);
                                markAuthReady();
                            } else {
                                // Existing Firebase Auth user but NO Firestore record — auto-provision real profile
                                const { user: recoveredUser } = hydrateUserFromAuth({
                                    roles: ['Guest'],
                                    status: 'active',
                                    isGuest: false,
                                    verificationStatus: 'unverified',
                                    kycStatus: 'none',
                                    isProfileDiscoverable: true,
                                    isPubliclyVisible: true
                                }, user);
                                setDoc(userDocRef, sanitizeObject(recoveredUser), { merge: true }).catch((err) => {
                                    console.warn("[Auth] Failed to auto-create missing Firestore profile:", err);
                                });
                                setCurrentUser(recoveredUser);
                                markAuthReady();
                            }
                        }
                    } else {
                        // Offline recovery or no email
                        const manualCache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                        const cached = manualCache[user.uid];
                        if (cached) {
                            const { user: hydratedCached } = hydrateUserFromAuth(cached, user);
                            setCurrentUser(hydratedCached);
                        } else {
                            const { user: offlineUser } = hydrateUserFromAuth({}, user);
                            setCurrentUser(offlineUser);
                        }
                        markAuthReady();
                    }
                } catch (error: any) {
                    console.error("Auth initialization fetch error:", error);
                    // Final emergency fallback
                    try {
                        const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                        const cached = cache[user.uid];
                        const { user: fallbackUser } = hydrateUserFromAuth(cached, user);
                        setCurrentUser(fallbackUser);
                    } catch (e) {}
                    markAuthReady();
                }
            } else {
                setAuthProviders([]);
                setIsEmailVerified(true);
                if (!isFirstAuthCheck) {
                    // Explicit logout, downgrade IMMEDIATELY to prevent active Firestore listeners from erroring
                    setCurrentUser({ 
                        id: 'guest', 
                        globalUniqueId: 'G-GUEST',
                        activeRole: 'guest',
                        name: 'Guest Explorer', 
                        email: 'guest@agrimap.io',
                        verificationStatus: 'unverified',
                        kycStatus: 'none',
                        isProfileDiscoverable: false,
                        isPubliclyVisible: false,
                        status: 'active',
                        isGuest: true, 
                        roles: ['Guest'], 
                        aiQueryCount: 0, 
                        createdAt: new Date().toISOString() 
                    });
                    markAuthReady();
                } else {
                    isFirstAuthCheck = false;
                    // Brief delay (400ms) for guest fallback on refresh so Firebase finishes restoring session
                    // without waiting 2.5s for the safety timeout; cancelled immediately if user signs in.
                    guestFallbackTimer = setTimeout(() => {
                        guestFallbackTimer = null;
                        if (auth.currentUser) {
                            markAuthReady();
                            return;
                        }
                        const savedSession = localStorage.getItem('agri-planter-session');
                        if (savedSession) {
                            try {
                                const parsed = JSON.parse(savedSession);
                                if (parsed.id === 'root-system') {
                                    setCurrentUser(parsed);
                                    markAuthReady();
                                    return;
                                }
                            } catch (e) {}
                        }

                        setCurrentUser(prev => {
                            if (prev && !prev.isGuest && navigator.onLine) {
                                return { 
                                    id: 'guest', 
                                    globalUniqueId: 'G-GUEST',
                                    activeRole: 'guest',
                                    name: 'Guest Explorer', 
                                    email: 'guest@agrimap.io',
                                    verificationStatus: 'unverified',
                                    kycStatus: 'none',
                                    isProfileDiscoverable: false,
                                    isPubliclyVisible: false,
                                    status: 'active',
                                    isGuest: true, 
                                    roles: ['Guest'], 
                                    aiQueryCount: 0, 
                                    createdAt: new Date().toISOString() 
                                };
                            }
                            return prev || { 
                                id: 'guest', 
                                globalUniqueId: 'G-GUEST',
                                activeRole: 'guest',
                                name: 'Guest Explorer', 
                                email: 'guest@agrimap.io',
                                verificationStatus: 'unverified',
                                kycStatus: 'none',
                                isProfileDiscoverable: false,
                                isPubliclyVisible: false,
                                status: 'active',
                                isGuest: true, 
                                roles: ['Guest'], 
                                aiQueryCount: 0, 
                                createdAt: new Date().toISOString() 
                            };
                        });
                        markAuthReady();
                    }, 400);
                }
            }
        });
        return () => {
            clearTimeout(authTimeout);
            if (guestFallbackTimer) clearTimeout(guestFallbackTimer);
            unsubscribeAuth();
            if (unsubDoc) unsubDoc();
        };
    }, []);

    const handleUpdateUser = async (updatedUser: User) => {
        setCurrentUser(updatedUser);
        try {
            const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
            if (updatedUser.id) {
                cache[updatedUser.id] = updatedUser;
                localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
            }
        } catch (e) {}

        if (!USE_FIREBASE || updatedUser.id === 'root-system' || updatedUser.id === 'guest' || updatedUser.isGuest || !auth.currentUser) {
            localStorage.setItem('agri-planter-mock-user', JSON.stringify(updatedUser));
            if (updatedUser.id === 'root-system') {
                localStorage.setItem('agri-planter-session', JSON.stringify(updatedUser));
            }
            // Only toast if not a background/silent update for guest
            if (!updatedUser.isGuest) {
                toast.success("Profile updated locally");
            }
            return;
        }
        if (updatedUser.id) {
            try {
                await setDoc(doc(db, 'users', updatedUser.id), sanitizeObject(updatedUser));
                toast.success("Profile updated successfully");
            } catch (error) {
                handleFirestoreError(error, 'write', `users/${updatedUser.id}`);
                toast.error("Failed to sync profile to cloud");
            }
        }
    };

    const handleLogout = async () => {
        // Clear all session and registration related data
        localStorage.removeItem('agri-planter-session');
        localStorage.removeItem('agri-planter-active-org');
        localStorage.removeItem('agri-planter-mode');
        localStorage.removeItem('agri-planter-pending-org');
        localStorage.removeItem('agri-planter-temp-boundary');
        localStorage.removeItem('agri-planter-is-registering');
        sessionStorage.removeItem('agri-planter-welcome-seen');

        if (!USE_FIREBASE) {
            localStorage.removeItem('agri-planter-mock-user');
            window.location.reload();
            return;
        }
        try {
            await signOut(auth);
            window.location.reload();
        } catch (error) {
            console.error("Logout Error:", error);
            window.location.reload();
        }
    };

    const handleEmailLogin = async (email: string, pass: string) => {
        const formattedEmail = email.trim().toLowerCase();
        
        // 1. Check for Offline Fallback (even before Firebase if Navigator is offline, or as a catch-all)
        const isOffline = !navigator.onLine;
        
        try {
            if (!USE_FIREBASE) {
                // Mock login logic remains similar but uses formattedEmail
                const savedUsersStr = localStorage.getItem('agri-planter-mock-all-users') || '[]';
                const allUsers: User[] = JSON.parse(savedUsersStr);
                const existingUser = allUsers.find(u => u.email === formattedEmail);

                if (existingUser) {
                    setCurrentUser(existingUser);
                    localStorage.setItem('agri-planter-mock-user', JSON.stringify(existingUser));
                    toast.success(`Logged in as ${existingUser.name} (Mock)`);
                    return;
                }

                const digits = Math.floor(1000 + Math.random() * 9000).toString();
                const mockUser: User = {
                    id: `mock-${formattedEmail}-${Date.now()}`,
                    globalUniqueId: `G-${digits}`,
                    individualUniqueId: `I-${digits}`,
                    activeRole: 'individual',
                    name: formattedEmail.split('@')[0],
                    email: formattedEmail,
                    roles: ['Admin'],
                    status: 'active',
                    isGuest: false,
                    createdAt: new Date().toISOString(),
                    aiQueryCount: 0,
                    verificationStatus: 'verified',
                    kycStatus: 'none',
                    isProfileDiscoverable: true,
                    isPubliclyVisible: true
                };
                
                allUsers.push(mockUser);
                localStorage.setItem('agri-planter-mock-all-users', JSON.stringify(allUsers));
                localStorage.setItem('agri-planter-mock-user', JSON.stringify(mockUser));
                setCurrentUser(mockUser);
                toast.success("Logged in (Mock Mode)");
                return;
            }

            // ATTEMPT FIREBASE LOGIN
            let isLocalNode = false;
            try {
                console.log("[Auth] Attempting login for:", formattedEmail);
                if (!formattedEmail.includes('@')) {
                    throw new Error("Please enter a valid email address.");
                }

                // Check for Local Server config to decide on emulator usage if not already connected
                const savedLocalConfig = localStorage.getItem('agrimap-local-config');
                if (savedLocalConfig) {
                    try {
                        const lConfig = JSON.parse(savedLocalConfig);
                        isLocalNode = lConfig.isLocalMode && lConfig.serverIp;
                    } catch (e) {}
                }

                if (isLocalNode && isOffline) {
                    // Force skip Firebase if definitely offline and in local mode
                    throw { code: 'auth/network-request-failed', message: 'Offline local node requested' };
                }
                
                const userCredential = await signInWithEmailAndPassword(auth, formattedEmail, pass);
                console.log("[Auth] Login successful:", userCredential.user.uid);
                const providerIds = (userCredential.user.providerData || []).map(p => p.providerId).filter(Boolean);
                setAuthProviders(providerIds);
                setIsEmailVerified(Boolean(userCredential.user.emailVerified || providerIds.includes('google.com')));
                
                // On success, try to fetch the profile immediately to update state faster than onAuthStateChanged
                const userDocRef = doc(db, 'users', userCredential.user.uid);
                let profileDoc = await getDoc(userDocRef);
                if (!profileDoc.exists()) {
                    profileDoc = await getDocFromServer(userDocRef);
                }
                
                const { user: hydratedUser, needsRepair } = hydrateUserFromAuth(
                    profileDoc.exists() ? (profileDoc.data() as Partial<User>) : {},
                    userCredential.user
                );
                setCurrentUser(hydratedUser);
                if (!profileDoc.exists() || needsRepair) {
                    setDoc(userDocRef, sanitizeObject(hydratedUser), { merge: true }).catch(() => {});
                }
                // Update manual cache
                const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                cache[hydratedUser.id] = hydratedUser;
                localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));

                // Mark as authorized for offline recovery
                const successfulLogins = JSON.parse(localStorage.getItem('agrimap-authorized-emails') || '{}');
                successfulLogins[formattedEmail] = {
                    lastLogin: new Date().toISOString(),
                    uid: userCredential.user.uid
                };
                localStorage.setItem('agrimap-authorized-emails', JSON.stringify(successfulLogins));
                
                toast.success(`Welcome back, ${hydratedUser.name || hydratedUser.email}`);
            } catch (firebaseError: any) {
                console.error("Firebase Auth Attempt Failed:", firebaseError.code);
                
                // OFFLINE / QUOTA FALLBACK
                const isNetworkError = firebaseError.code === 'auth/network-request-failed' || firebaseError.code === 'unknown';
                const isQuotaError = firebaseError.message?.includes('Quota exceeded');
                
                if (isLocalNode && (isNetworkError || isOffline)) {
                    const confirmSwitch = window.confirm("Connection to Local Server Node failed. Would you like to switch to Cloud Mode for this session?");
                    if (confirmSwitch) {
                        localStorage.setItem('agrimap-local-config', JSON.stringify({ isLocalMode: false, serverIp: '127.0.0.1', autoDiscovery: true }));
                        window.location.reload();
                        return;
                    }
                }

                if (isOffline || isNetworkError || isQuotaError) {
                    console.warn("[Auth] Using Offline Fallback for:", formattedEmail);
                    
                    // Check if they have ever logged in on this device successfully before
                    const authDirectoryByEmail = JSON.parse(localStorage.getItem('agrimap-authorized-emails') || '{}');
                    const authRecord = authDirectoryByEmail[formattedEmail];
                    
                    // Also check for the actual profile data in the "all users" cache
                    const localProfiles = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                    const cachedProfile = localProfiles[authRecord?.uid] || Object.values(localProfiles).find((u: any) => u?.email?.trim().toLowerCase() === formattedEmail?.trim().toLowerCase());

                    if (cachedProfile) {
                        toast.info("Offline/Local Access Granted. Syncing will resume when online.");
                        setCurrentUser(cachedProfile as User);
                        localStorage.setItem('agri-planter-session', JSON.stringify(cachedProfile));
                        localStorage.setItem('agrimap-last-login-email', formattedEmail);
                        setIsAuthReady(true);
                        return;
                    }
                    
                    if (isQuotaError) {
                        throw new Error("Firestore Quota Exceeded. You can only login with accounts that have been used on this device before while in offline mode.");
                    }
                    
                    if (isOffline || isNetworkError) {
                        throw new Error("No Internet. You can only login offline if you have logged in on this device before while online.");
                    }
                }
                
                // If it's a real Auth error (bad password, etc.), rethrow it to the standard handler
                throw firebaseError;
            }
        } catch (error: any) {
            console.error("Email Login Error Details:", error);
            const errorCode = error.code || "";
            const errorMessage = error.message || "";

            if (errorCode === 'auth/invalid-credential' || errorMessage.includes('auth/invalid-credential')) {
                const err: any = new Error("Login failed: The email or password may be incorrect. If you use Gmail or signed up with Google, please click 'Continue with Google' below or use 'Forgot Password?'.");
                err.code = 'auth/invalid-credential';
                throw err;
            }
            if (errorCode === 'auth/operation-not-allowed' || errorMessage.includes('auth/operation-not-allowed')) {
                const err: any = new Error("Email/Password login is currently disabled. Please contact support or use Google Login.");
                err.code = 'auth/operation-not-allowed';
                throw err;
            }
            if (errorCode === 'auth/user-disabled' || errorMessage.includes('auth/user-disabled')) {
                const err: any = new Error("This account has been disabled. Please contact support.");
                err.code = 'auth/user-disabled';
                throw err;
            }
            if (errorCode === 'auth/too-many-requests' || errorMessage.includes('auth/too-many-requests')) {
                const err: any = new Error("Too many failed login attempts. Please try again later or reset your password.");
                err.code = 'auth/too-many-requests';
                throw err;
            }
            if (errorCode === 'auth/user-not-found') {
                const err: any = new Error("No account found with this email. Please check the spelling or register first.");
                err.code = 'auth/user-not-found';
                throw err;
            }
            if (errorCode === 'auth/wrong-password') {
                const err: any = new Error("Incorrect password. If you forgot your password, please use the 'Forgot Password?' link.");
                err.code = 'auth/wrong-password';
                throw err;
            }
            throw new Error(errorMessage || "Login failed. Please try again.");
        }
    };

    useEffect(() => {
        if (USE_FIREBASE) {
            getRedirectResult(auth).then(async (result) => {
                if (result && result.user) {
                    console.log("[Auth] Redirect sign-in successful:", result.user.uid);
                    const userDocRef = doc(db, 'users', result.user.uid);
                    const profileDoc = await getDoc(userDocRef);
                    const { user: hydratedUser, needsRepair } = hydrateUserFromAuth(
                        profileDoc.exists() ? (profileDoc.data() as Partial<User>) : {},
                        result.user
                    );
                    setCurrentUser(hydratedUser);
                    if (!profileDoc.exists() || needsRepair) {
                        setDoc(userDocRef, sanitizeObject(hydratedUser), { merge: true }).catch(() => {});
                    }
                    const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
                    cache[hydratedUser.id] = hydratedUser;
                    localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
                    toast.success(`Welcome back, ${hydratedUser.name || hydratedUser.email}`);
                }
            }).catch((err) => {
                console.warn("[Auth] Redirect sign-in result check:", err);
            });
        }
    }, []);

    const handleGoogleLogin = async () => {
        if (!USE_FIREBASE) {
            handleEmailLogin('google-user@example.com', '');
            return;
        }
        if (isGooglePending) {
            console.warn("[Auth] A Google Login request is already pending.");
            return;
        }
        setIsGooglePending(true);
        const provider = new GoogleAuthProvider();
        try {
            const result = await signInWithPopup(auth, provider);
            console.log("[Auth] Google Login successful:", result.user.uid);
            const providerIds = (result.user.providerData || []).map(p => p.providerId).filter(Boolean);
            setAuthProviders(providerIds);
            setIsEmailVerified(true);
            
            // Fast profile fetch & hydration
            const userDocRef = doc(db, 'users', result.user.uid);
            const profileDoc = await getDoc(userDocRef);
            const { user: hydratedUser, needsRepair } = hydrateUserFromAuth(
                profileDoc.exists() ? (profileDoc.data() as Partial<User>) : {},
                result.user
            );
            setCurrentUser(hydratedUser);
            if (!profileDoc.exists() || needsRepair) {
                setDoc(userDocRef, sanitizeObject(hydratedUser), { merge: true }).catch(() => {});
            }
            // Update manual cache
            const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
            cache[hydratedUser.id] = hydratedUser;
            localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
            toast.success(`Welcome back, ${hydratedUser.name || hydratedUser.email}`);
        } catch (error: any) {
            console.error("Login Error:", error);
            const errCode = error?.code || '';
            const errMsg = error?.message || '';
            
            if (errCode === 'auth/popup-blocked' || errMsg.includes('popup-blocked') || errMsg.includes('popup blocked')) {
                console.warn("[Auth] Google Sign-In popup was blocked by browser iframe policies. Trying redirect auth fallback...");
                try {
                    await signInWithRedirect(auth, provider);
                    return;
                } catch (redirectErr) {
                    console.error("[Auth] Redirect sign-in failed:", redirectErr);
                }
                toast.error("Google Sign-In popup was blocked by browser frame restrictions.", {
                    duration: 10000,
                    action: {
                        label: "Open in New Tab",
                        onClick: () => window.open(window.location.href, '_blank')
                    }
                });
            } else if (errCode === 'auth/cancelled-popup-request' || errMsg.includes('cancelled-popup-request') || errMsg.includes('popup closed')) {
                toast.info("Google Sign-In popup was closed. Please try again.");
            } else {
                toast.error("Google Login failed: " + (error?.message || "Please check browser permissions or try in a new tab."));
            }
        } finally {
            setIsGooglePending(false);
        }
    };

    const handleResetPassword = async (email: string) => {
        const cleanEmail = (email || '').trim().toLowerCase();
        if (!cleanEmail || !cleanEmail.includes('@')) {
            const msg = "Please enter a valid email address for password reset.";
            toast.error(msg);
            throw new Error(msg);
        }
        if (!USE_FIREBASE) {
            toast.success(`Password reset link sent to ${cleanEmail} (Mock Mode)`);
            return;
        }
        try {
            await sendPasswordResetEmail(auth, cleanEmail);
            toast.success(`Password reset link sent to ${cleanEmail}. Please check your inbox and Spam folder.`);
        } catch (error: any) {
            console.error("Reset Password Error:", error);
            let message = error.message || "Failed to send reset link";
            if (error.code === 'auth/operation-not-allowed') {
                message = "Password reset is currently disabled in Firebase Console.";
            } else if (error.code === 'auth/user-not-found') {
                message = "No account found with this email address.";
            } else if (error.code === 'auth/invalid-email') {
                message = "The email address format is invalid.";
            } else if (error.code === 'auth/too-many-requests') {
                message = "Too many requests. Please wait a few minutes before trying again.";
            }
            toast.error(message);
            throw new Error(message);
        }
    };

    const handleSwitchOrg = async (orgId: string | null) => {
        if (!currentUser || currentUser.isGuest) return;
        const updatedUser = { ...currentUser, currentOrgId: orgId };
        setCurrentUser(updatedUser);
        localStorage.setItem('agri-planter-active-org', orgId || '');
        try {
            const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
            cache[currentUser.id] = updatedUser;
            localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
        } catch (e) {}
        
        if (USE_FIREBASE && auth.currentUser && currentUser.id !== 'root-system') {
            try {
                await setDoc(doc(db, 'users', currentUser.id), { currentOrgId: orgId }, { merge: true });
            } catch (error) {
                handleFirestoreError(error, 'write', `users/${currentUser.id}`);
            }
        } else {
            localStorage.setItem('agri-planter-mock-user', JSON.stringify(updatedUser));
            if (currentUser.id === 'root-system') {
                localStorage.setItem('agri-planter-session', JSON.stringify(updatedUser));
            }
        }
    };

    const handleSwitchRole = async (role: 'individual' | 'company' | 'worker') => {
        if (!currentUser || currentUser.isGuest) return;
        
        let targetId = '';
        if (role === 'individual') targetId = currentUser.individualUniqueId || '';
        if (role === 'company') targetId = currentUser.companyUniqueId || '';
        if (role === 'worker') targetId = currentUser.workerUniqueId || '';

        // Generate missing sub-IDs on the fly if needed
        if (!targetId) {
            const { generateUniqueId } = await import('../lib/firebaseUtils');
            const digits = currentUser.globalUniqueId.split('-')[1];
            targetId = generateUniqueId(role, digits);
        }

        const roleUpdate: any = {
            activeRole: role,
        };
        
        if (role === 'individual') roleUpdate.individualUniqueId = targetId;
        if (role === 'company') roleUpdate.companyUniqueId = targetId;
        if (role === 'worker') roleUpdate.workerUniqueId = targetId;

        const updatedUser = { ...currentUser, ...roleUpdate };
        setCurrentUser(updatedUser);
        try {
            const cache = JSON.parse(localStorage.getItem('agrimap-user-profiles-cache') || '{}');
            cache[currentUser.id] = updatedUser;
            localStorage.setItem('agrimap-user-profiles-cache', JSON.stringify(cache));
        } catch (e) {}
        
        if (USE_FIREBASE && auth.currentUser && currentUser.id !== 'root-system') {
            try {
                await setDoc(doc(db, 'users', currentUser.id), roleUpdate, { merge: true });
                toast.success(`Switched to ${role.toUpperCase()} workspace`);
            } catch (error) {
                handleFirestoreError(error, 'write', `users/${currentUser.id}`);
            }
        } else {
            localStorage.setItem('agri-planter-mock-user', JSON.stringify(updatedUser));
            toast.success(`Switched to ${role.toUpperCase()} (Mock)`);
        }
    };

    const handleDeleteAccount = async () => {
        if (!currentUser) return;
        
        const confirmDelete = window.confirm("Are you SURE you want to delete your profile? This will permanently remove your global identity and all associated private data. This action CANNOT be undone.");
        if (!confirmDelete) return;

        try {
            if (USE_FIREBASE && auth.currentUser) {
                // 1. Delete Firestore record
                try {
                    await deleteDoc(doc(db, 'users', currentUser.id));
                } catch (e) {
                    console.warn("Could not delete user firestore doc:", e);
                }
                
                // 2. Delete Auth record (requires recent login)
                try {
                    await auth.currentUser.delete();
                } catch (error: any) {
                    console.error("Auth delete error:", error);
                    if (error.code === 'auth/requires-recent-login') {
                        toast.error("Security alert: Deletion requires a fresh login. Please logout and login again before deleting your account.");
                        return;
                    }
                }
            }

            // Also clear from mock_users and local storage
            const savedUsers = safeStorage.safeParse(localStorage.getItem('mock_users'), []);
            if (Array.isArray(savedUsers)) {
                localStorage.setItem('mock_users', JSON.stringify(savedUsers.filter((u: any) => u.id !== currentUser.id)));
            }
            localStorage.removeItem('agrimap-current-user');
            
            toast.success("Profile deleted successfully.");
            handleLogout();
        } catch (error: any) {
            console.error("Delete Account Error:", error);
            toast.error(`Deletion failed: ${error.message || 'Unknown error'}`);
        }
    };

    const handleSendVerification = async (): Promise<boolean> => {
        if (!auth.currentUser) {
            toast.error("No active session found. Please log in again.");
            return false;
        }
        try {
            await auth.currentUser.reload();
            const providerIds = (auth.currentUser.providerData || []).map(p => p.providerId);
            if (auth.currentUser.emailVerified || providerIds.includes('google.com')) {
                setIsEmailVerified(true);
                toast.success("Your email is already verified!");
                return true;
            }
            await sendEmailVerification(auth.currentUser);
            toast.success(`Verification email sent to ${auth.currentUser.email}. Please check your Inbox and Spam folder.`);
            return true;
        } catch (error: any) {
            console.error("Verification error:", error);
            if (error.code === 'auth/too-many-requests') {
                toast.error("Too many verification requests. Please wait 1-2 minutes and check your Inbox/Spam folder.");
            } else {
                toast.error(error.message || "Failed to send verification link.");
            }
            return false;
        }
    };

    const handleRefreshUser = async (): Promise<boolean> => {
        if (!auth.currentUser) return false;
        try {
            await auth.currentUser.reload();
            const user = auth.currentUser;
            const providerIds = (user.providerData || []).map(p => p.providerId);
            setAuthProviders(providerIds);
            const verifiedNow = Boolean(user.emailVerified || providerIds.includes('google.com'));
            setIsEmailVerified(verifiedNow);

            if (verifiedNow) {
                toast.success("Email verified successfully!");
                // Trigger an update to the user doc too if they have a personalNumber
                const userDocRef = doc(db, 'users', user.uid);
                const userSnap = await getDoc(userDocRef);
                const userPNum = userSnap.exists() ? (userSnap.data() as User).personalNumber : '';
                if (userPNum) {
                    await updateDoc(userDocRef, { verificationStatus: 'verified', isVerified: true });
                } else {
                    toast.info("Email verified! Complete your Personal ID in Profile to unlock full KYC verification.");
                }
                return true;
            } else {
                toast.info("Email verification still pending. Please click the link sent to your inbox (check Spam/Junk too).");
                return false;
            }
        } catch (error) {
            console.error("User reload failed:", error);
            return false;
        }
    };

    return {
        currentUser,
        setCurrentUser,
        isAuthReady,
        isEmailVerified,
        authProviders,
        handleUpdateUser,
        handleLogout,
        handleEmailLogin,
        handleGoogleLogin,
        handleResetPassword,
        handleSwitchOrg,
        handleSwitchRole,
        handleDeleteAccount,
        handleSendVerification,
        handleRefreshUser
    };
};
