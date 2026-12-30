import React, { useState, useMemo } from 'react';
import type { User, UserRole, Organization, ForumPost, Membership, Employee } from '../types';
import { XIcon, CheckIcon, ChevronRightIcon, ChevronLeftIcon, SearchIcon, BuildingStorefrontIcon, AlertTriangleIcon, ShieldCheckIcon, KeyIcon } from './Icons';
import { toast } from 'sonner';

import { auth, db } from '../firebase';
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile, sendPasswordResetEmail } from 'firebase/auth';
import { doc, setDoc } from '../firebase';
import { USE_FIREBASE } from '../config';
import { useLanguage } from '../contexts/LanguageContext';
import { safeStorage } from '../services/storageService';
import { DEFAULT_COMPANIES } from '../hooks/useFirebaseData';
import { LanguageSwitch } from '../local/EntryControls';
import CreateOrganizationModal from './CreateOrganizationModal';
import { AgriMapLogo } from './common/SacredGeometryVisuals';

const isGmailAddress = (email: string): boolean => {
  const clean = (email || '').trim().toLowerCase();
  return clean.endsWith('@gmail.com') || clean.endsWith('@googlemail.com');
};

const transliterateGeoToEng = (str: string): string => {
  const geoToEngMap: { [key: string]: string } = {
    'ა': 'a', 'ბ': 'b', 'გ': 'g', 'დ': 'd', 'ე': 'e', 'ვ': 'v', 'ზ': 'z', 'თ': 't',
    'ი': 'i', 'კ': 'k', 'ლ': 'l', 'მ': 'm', 'ნ': 'n', 'ო': 'o', 'პ': 'p', 'ჟ': 'zh',
    'რ': 'r', 'ს': 's', 'ტ': 't', 'უ': 'u', 'ფ': 'p', 'ქ': 'k', 'ღ': 'gh', 'ყ': 'q',
    'შ': 'sh', 'ჩ': 'ch', 'ც': 'ts', 'ძ': 'dz', 'წ': 'ts', 'ჭ': 'ch', 'ხ': 'kh', 'ჯ': 'j', 'ჰ': 'h'
  };
  return str.split('').map(char => geoToEngMap[char] || char).join('');
};

const transliterateEngToGeo = (str: string): string => {
  const engToGeoMap: { [key: string]: string } = {
    'a': 'ა', 'b': 'ბ', 'g': 'გ', 'd': 'დ', 'e': 'ე', 'v': 'ვ', 'z': 'ზ', 't': 'თ',
    'i': 'ი', 'k': 'კ', 'l': 'ლ', 'm': 'მ', 'n': 'ნ', 'o': 'ო', 'p': 'პ', 'r': 'რ',
    's': 'ს', 'u': 'უ', 'q': 'ყ', 'j': 'ჯ', 'h': 'ჰ'
  };
  return str.split('').map(char => engToGeoMap[char.toLowerCase()] || char).join('');
};

interface RegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRegister: (user: User, orgToJoin?: Organization | null) => void;
  onGoogleLogin: () => Promise<void> | void;
  onResetPassword?: (email: string) => Promise<void>;
  onAddPost?: (post: Partial<ForumPost>) => void;
  organizations: Organization[];
  currentUser?: User | null;
  onAddOrg?: (org: Organization, mem: Membership, selectedCrops?: any[]) => void;
}

const RegistrationModal: React.FC<RegistrationModalProps> = ({ 
  isOpen, 
  onClose, 
  onRegister, 
  onGoogleLogin,
  onResetPassword,
  onAddPost, 
  organizations,
  currentUser,
  onAddOrg
}) => {
  const { t, language } = useLanguage();
  const isKa = language === 'ka';
  const orgList = organizations && organizations.length > 0 ? organizations : DEFAULT_COMPANIES;
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loggedInTab, setLoggedInTab] = useState<'handshake' | 'register'>('handshake');
  
  const [orgSearchQuery, setOrgSearchQuery] = useState('');
  const [selectedOrgToJoin, setSelectedOrgToJoin] = useState<Organization | null>(null);

  // New Company Fields for logged in users
  const [newCompanyData, setNewCompanyData] = useState({
      name: '',
      taxNumber: '',
      registrationNumber: '',
      phoneNumber: '',
      agricultureType: 'Blueberries' as any,
      type: 'LLC' as any,
      region: '',
      country: 'Georgia'
  });

  const [formData, setFormData] = useState({ 
    email: '', 
    password: '', 
    firstName: '', 
    lastName: '', 
  });

  // Instant letter-by-letter organization search: ONLY returns matches when user has typed at least 1 character
  const filteredOrgs = useMemo(() => {
    const queryClean = orgSearchQuery.trim().toLowerCase();
    if (!queryClean) return [];
    const queryTranslit = transliterateGeoToEng(queryClean);
    const queryReverse = transliterateEngToGeo(queryClean);

    const matches = orgList.filter(o => {
      const nameLower = (o.name || '').toLowerCase();
      const idLower = (o.id || '').toLowerCase();
      const legalLower = (o.legalName || '').toLowerCase();
      const agTypeLower = (o.agricultureType || '').toLowerCase();

      return (
        nameLower.includes(queryClean) ||
        legalLower.includes(queryClean) ||
        idLower.includes(queryClean) ||
        agTypeLower.includes(queryClean) ||
        nameLower.includes(queryTranslit) ||
        legalLower.includes(queryTranslit) ||
        idLower.includes(queryTranslit) ||
        nameLower.includes(queryReverse) ||
        legalLower.includes(queryReverse) ||
        idLower.includes(queryReverse)
      );
    });

    // Prioritize companies whose name starts with the typed letters
    matches.sort((a, b) => {
      const aName = (a.name || '').toLowerCase();
      const bName = (b.name || '').toLowerCase();
      const aStarts = aName.startsWith(queryClean) || aName.startsWith(queryTranslit) || aName.startsWith(queryReverse) ? 0 : 1;
      const bStarts = bName.startsWith(queryClean) || bName.startsWith(queryTranslit) || bName.startsWith(queryReverse) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return aName.localeCompare(bName);
    });

    return matches.slice(0, 15);
  }, [orgList, orgSearchQuery]);

  const isGmailInput = isGmailAddress(formData.email);

  if (!isOpen) return null;

  const handleSendHandshake = async () => {
      if (!selectedOrgToJoin || !currentUser) {
          toast.error("Please search and select an organization first.");
          return;
      }
      setIsLoading(true);
      setError(null);
      try {
          const membershipId = `${currentUser.id}_${selectedOrgToJoin.id}`;
          const newMembership: Membership = {
              id: membershipId,
              userId: currentUser.id,
              organizationId: selectedOrgToJoin.id,
              role: 'Employee',
              permissionLevel: 'write',
              status: 'pending',
              joinedAt: new Date().toISOString()
          };

          if (USE_FIREBASE) {
              await setDoc(doc(db, 'memberships', membershipId), newMembership);
              
              const newEmployee: Employee = {
                  id: `emp-${currentUser.id}-${selectedOrgToJoin.id}`,
                  name: currentUser.name || "Unknown",
                  email: currentUser.email || "",
                  phone: currentUser.phone || '',
                  idNumber: currentUser.personalNumber || '',
                  roleId: 'Employee',
                  paymentType: 'hourly',
                  paymentRate: 0,
                  barcode: `BC-${Date.now()}`,
                  employeeType: 'Temporary',
                  accountType: 'Bank Account',
                  status: 'active',
                  joinedAt: new Date().toISOString(),
                  organizationId: selectedOrgToJoin.id
              };
              await setDoc(doc(db, 'employees', newEmployee.id), newEmployee);

              const alertId = `alert-join-${Date.now()}`;
              await setDoc(doc(db, 'alerts', alertId), {
                  id: alertId,
                  organizationId: selectedOrgToJoin.id,
                  title: 'New Join Request',
                  content: `${currentUser.name} has requested to join ${selectedOrgToJoin.name}.`,
                  type: 'info',
                  timestamp: new Date().toISOString(),
                  isRead: false,
                  createdBy: currentUser.id,
                  metadata: { membershipId, userId: currentUser.id, orgId: selectedOrgToJoin.id },
                  actions: [
                      { label: 'Approve', actionType: 'approve_join', actionData: { membershipId, userId: currentUser.id, orgId: selectedOrgToJoin.id } },
                      { label: 'Decline', actionType: 'decline_join', actionData: { membershipId, userId: currentUser.id, orgId: selectedOrgToJoin.id } }
                  ]
              });
          } else {
              const savedMemberships = safeStorage.safeParse(localStorage.getItem('mock_memberships'), []);
              const filteredMems = savedMemberships.filter((m: any) => m.id !== membershipId);
              localStorage.setItem('mock_memberships', JSON.stringify([...filteredMems, newMembership]));

              const newEmployee: Employee = {
                  id: `emp-${currentUser.id}-${selectedOrgToJoin.id}`,
                  name: currentUser.name || "Unknown",
                  email: currentUser.email || "",
                  phone: currentUser.phone || '',
                  idNumber: currentUser.personalNumber || '',
                  roleId: 'Employee',
                  paymentType: 'hourly',
                  paymentRate: 0,
                  barcode: `BC-${Date.now()}`,
                  employeeType: 'Temporary',
                  accountType: 'Bank Account',
                  status: 'active',
                  joinedAt: new Date().toISOString(),
                  organizationId: selectedOrgToJoin.id
              };
              const savedEmployees = safeStorage.safeParse(localStorage.getItem('mock_employees'), []);
              localStorage.setItem('mock_employees', JSON.stringify([...savedEmployees, newEmployee]));

              const alertId = `alert-join-${Date.now()}`;
              const newAlert = {
                  id: alertId,
                  organizationId: selectedOrgToJoin.id,
                  title: 'New Join Request',
                  content: `${currentUser.name} has requested to join ${selectedOrgToJoin.name}.`,
                  type: 'info',
                  timestamp: new Date().toISOString(),
                  isRead: false,
                  createdBy: currentUser.id,
                  metadata: { membershipId, userId: currentUser.id, orgId: selectedOrgToJoin.id },
                  actions: [
                      { label: 'Approve', actionType: 'approve_join', actionData: { membershipId, userId: currentUser.id, orgId: selectedOrgToJoin.id } },
                      { label: 'Decline', actionType: 'decline_join', actionData: { membershipId, userId: currentUser.id, orgId: selectedOrgToJoin.id } }
                  ]
              };
              const savedAlerts = safeStorage.safeParse(localStorage.getItem('mock_alerts'), []);
              localStorage.setItem('mock_alerts', JSON.stringify([...savedAlerts.filter((a: any) => a.id !== alertId), newAlert]));
          }

          if (onAddPost) {
              onAddPost({
                  title: "Join Request",
                  content: `Hello, I'm ${currentUser.name}. I've sent a handshake request to join ${selectedOrgToJoin.name} as a professional partner.`,
                  authorId: currentUser.id,
                  authorName: currentUser.name,
                  timestamp: new Date().toISOString(),
                  hubType: 'internal',
                  channelId: 'general',
                  isDirectMessage: false,
                  organizationId: selectedOrgToJoin.id,
                  ticketType: 'company_join',
                  ticketStatus: 'pending',
                  ticketOrgId: selectedOrgToJoin.id,
                  ticketOrgName: selectedOrgToJoin.name,
                  ticketMembershipId: membershipId,
                  replies: []
              });
          }

          toast.success((t('reg.handshake_success') || "Handshake initiated with {orgName}.").replace('{orgName}', selectedOrgToJoin.name));
          onClose();
          setTimeout(() => {
              window.location.reload();
          }, 1000);
      } catch (err: any) {
          console.error("Handshake request failed:", err);
          setError(err.message || "Failed to send handshake request.");
      } finally {
          setIsLoading(false);
      }
  };

  const handleRegisterCompanyLoggedIn = async () => {
      if (!newCompanyData.name) {
          toast.error("Please provide a Company Name");
          return;
      }
      if (!currentUser) return;

      setIsLoading(true);
      setError(null);
      try {
          const orgId = `org-${Date.now()}`;
          const uId = `COMP-${Math.floor(10000 + Math.random() * 90000)}`;
          
          const newOrg: Organization = {
              id: orgId,
              uniqueId: uId,
              name: newCompanyData.name,
              legalName: newCompanyData.name,
              registrationNumber: newCompanyData.registrationNumber || `REG-${Date.now()}`,
              taxNumber: newCompanyData.taxNumber || `TAX-${Date.now()}`,
              agricultureType: newCompanyData.agricultureType,
              type: newCompanyData.type as any,
              country: newCompanyData.country,
              region: newCompanyData.region || 'Guria',
              isDiscoverable: true,
              createdBy: currentUser.id,
              createdAt: new Date().toISOString(),
              status: 'active',
              trial_start_date: new Date().toISOString(),
              trialExpiry: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(), // 14 days
              isPaid: false,
              tier: 'Free',
              subscriptionStatus: 'Trial',
              phoneNumber: newCompanyData.phoneNumber || ''
          };

          const memId = `${currentUser.id}_${orgId}`;
          const newMem: Membership = {
              id: memId,
              userId: currentUser.id,
              organizationId: orgId,
              role: 'Founder',
              permissionLevel: 'admin',
              status: 'active',
              joinedAt: new Date().toISOString()
          };

          if (onAddOrg) {
              await onAddOrg(newOrg, newMem, ['Blueberries', 'Citrus']);
              toast.success(`Company ${newOrg.name} has been successfully registered!`);
              onClose();
              setTimeout(() => {
                  window.location.reload();
              }, 1000);
          } else {
              toast.error("Add organization callback of system is missing.");
          }
      } catch (error: any) {
          console.error("Failed to register company:", error);
          setError(error.message || "Failed to register company.");
      } finally {
          setIsLoading(false);
      }
  };

  const handleGoogleSignUpClick = async () => {
      setError(null);
      try {
          await onGoogleLogin();
          if (auth.currentUser) {
              onClose();
          }
      } catch (err: any) {
          setError(err?.message || (isKa ? 'Google-ით რეგისტრაცია ვერ მოხერხდა.' : 'Google sign-up failed.'));
      }
  };

  const handleResetPasswordClick = async () => {
      const cleanEmail = formData.email.trim().toLowerCase();
      setResetSent(false);
      if (!cleanEmail || !cleanEmail.includes('@')) {
          setError(isKa
              ? 'პაროლის აღსადგენად ჯერ შეიყვანეთ თქვენი ელ. ფოსტის მისამართი ზემოთ.'
              : 'Please enter your email address above first to receive a password reset link.');
          return;
      }
      setError(null);
      setIsResettingPassword(true);
      try {
          if (onResetPassword) {
              await onResetPassword(cleanEmail);
          } else if (USE_FIREBASE) {
              await sendPasswordResetEmail(auth, cleanEmail);
              toast.success(isKa
                  ? `პაროლის აღდგენის ბმული გაიგზავნა მისამართზე ${cleanEmail}`
                  : `Password reset link sent to ${cleanEmail}`);
          }
          setResetSent(true);
      } catch (err: any) {
          setError(err?.message || (isKa ? 'პაროლის აღდგენის მეილის გაგზავნა ვერ მოხერხდა.' : 'Failed to send password reset email.'));
      } finally {
          setIsResettingPassword(false);
      }
  };

  const handleFinish = async () => {
      setError(null);
      setResetSent(false);

      const cleanEmail = formData.email.trim().toLowerCase();
      const firstName = formData.firstName.trim();
      const lastName = formData.lastName.trim();

      if (isGmailAddress(cleanEmail)) {
          setError(isKa
              ? 'Gmail მისამართით (@gmail.com) რეგისტრაციისთვის აუცილებლად გამოიყენეთ ღილაკი «რეგისტრაცია GOOGLE-ით» — ეს თავიდან აგარიდებთ Firebase-ში პაროლების კონფლიქტს და თქვენი ანგარიში ავტომატურად დადასტურდება.'
              : 'For Gmail addresses (@gmail.com), please use the "Sign Up with Google" button below. This prevents Firebase password conflicts and verifies your account automatically.');
          return;
      }

      if (!cleanEmail || !formData.password || !firstName || !lastName) {
          return setError(t('reg.fill_fields') || (isKa ? "გთხოვთ შეავსოთ ყველა სავალდებულო ველი (სახელი, გვარი, ელ. ფოსტა, პაროლი)." : "Please fill in all required fields (Name, Email, Password)."));
      }
      if (formData.password.length < 6) {
          return setError(t('reg.weak_password') || (isKa ? "პაროლი უნდა შედგებოდეს მინიმუმ 6 სიმბოლოსგან." : "The password must be at least 6 characters."));
      }
      
      setIsLoading(true);
      try {
          // Generate Master Unique ID (G-ID)
          const { generateUniqueId } = await import('../lib/firebaseUtils');
          const digits = Math.floor(1000 + Math.random() * 9000).toString();
          const globalId = generateUniqueId('global', digits);
          const individualId = generateUniqueId('individual', digits);
          const fullName = `${firstName} ${lastName}`.trim();

          let firebaseUser: any = null;
          
          if (USE_FIREBASE) {
              // 1. Create auth user
              const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, formData.password);
              firebaseUser = userCredential.user;

              // 2. Immediately set displayName on Firebase Auth profile
              try {
                  await updateProfile(firebaseUser, { displayName: fullName });
              } catch (profileErr) {
                  console.warn("[Registration] Could not update Firebase Auth displayName:", profileErr);
              }

              // 3. Immediately send Firebase email verification link
              try {
                  await sendEmailVerification(firebaseUser);
                  toast.success(
                      isKa
                          ? `ვერიფიკაციის მეილი გაგზავნილია მისამართზე ${cleanEmail}. გთხოვთ შეამოწმოთ Inbox და Spam საქაღალდე.`
                          : `Verification email sent to ${cleanEmail}. Please check your Inbox and Spam folder.`,
                      { duration: 8000 }
                  );
              } catch (verifyErr: any) {
                  console.warn("[Registration] Auto sendEmailVerification failed:", verifyErr);
                  toast.warning(
                      isKa
                          ? 'ანგარიში შეიქმნა, მაგრამ ვერიფიკაციის მეილის ავტომატური გაგზავნა შეფერხდა. შეგიძლიათ ხელახლა გაგზავნოთ «ჩემი პროფილი»-დან ან ზედა პანელიდან.'
                          : 'Account created, but automatic verification email failed. You can resend it from My Profile or the top banner.',
                      { duration: 8000 }
                  );
              }
          } else {
              // Mock registration
              const existingUsersStr = localStorage.getItem('agri-planter-mock-all-users') || '[]';
              const existingUsers: User[] = JSON.parse(existingUsersStr);
              
              firebaseUser = {
                  uid: `mock-user-${Date.now()}`,
                  email: cleanEmail
              };

              const newUser: User = {
                id: firebaseUser.uid,
                globalUniqueId: globalId,
                individualUniqueId: individualId,
                activeRole: 'individual',
                firstName,
                lastName,
                name: fullName,
                email: cleanEmail,
                verificationStatus: 'unverified',
                isVerified: false,
                kycStatus: 'none',
                isProfileDiscoverable: true,
                isPubliclyVisible: true,
                status: 'active',
                roles: ['Guest'],
                role: 'Independent',
                subscriptionType: 'Individual Subscription',
                createdAt: new Date().toISOString(),
                aiQueryCount: 0,
                isGuest: false 
              };

              existingUsers.push(newUser);
              localStorage.setItem('agri-planter-mock-all-users', JSON.stringify(existingUsers));
              localStorage.setItem('agri-planter-mock-user', JSON.stringify(newUser));
          }

          const user: User = {
              id: firebaseUser.uid,
              globalUniqueId: globalId,
              individualUniqueId: individualId,
              activeRole: 'individual',
              firstName,
              lastName,
              name: fullName,
              email: cleanEmail,
              verificationStatus: 'unverified' as const,
              isVerified: false,
              kycStatus: 'none' as const,
              isProfileDiscoverable: true,
              isPubliclyVisible: true,
              status: 'active' as const,
              roles: ['Guest'],
              role: 'Independent',
              subscriptionType: 'Individual Subscription',
              createdAt: new Date().toISOString(),
              aiQueryCount: 0,
              isGuest: false
          };

          await onRegister(user, selectedOrgToJoin);

          if (selectedOrgToJoin && onAddPost) {
            onAddPost({
              title: "Join Request",
              content: `Hello, I'm ${user.name}. I've just registered and would like to join ${selectedOrgToJoin.name} as a professional partner.`,
              authorId: user.id,
              authorName: user.name,
              timestamp: new Date().toISOString(),
              hubType: 'internal',
              channelId: 'general',
              isDirectMessage: false,
              organizationId: selectedOrgToJoin.id,
              ticketType: 'company_join',
              ticketStatus: 'pending',
              ticketOrgId: selectedOrgToJoin.id,
              ticketOrgName: selectedOrgToJoin.name,
              ticketMembershipId: `${user.id}_${selectedOrgToJoin.id}`,
              replies: []
            });
            toast.success((t('reg.handshake_success') || "Handshake initiated with {orgName}.").replace('{orgName}', selectedOrgToJoin.name));
          }

          onClose();
      } catch (err: any) {
          const errorCode = err?.code || "";
          const errorMessage = err?.message || "";
          const errorStr = (errorCode + " " + errorMessage).toLowerCase();
          
          let userMessage = isKa ? "რეგისტრაცია ვერ მოხერხდა. გთხოვთ სცადოთ ხელახლა." : "Registration failed. Please try again.";
          const isEmailInUse = errorStr.includes('email-already-in-use');
          const isWeakPassword = errorStr.includes('weak-password');
          const isNotAllowed = errorStr.includes('operation-not-allowed') || errorStr.includes('invalid-credential');

          if (isEmailInUse) {
              userMessage = t('reg.email_in_use') || (isKa
                  ? "ეს ელ. ფოსტა უკვე დარეგისტრირებულია. გთხოვთ შეხვიდეთ ანგარიშში ან გამოიყენოთ «პაროლის აღდგენა»."
                  : "This email is already registered. Please log in or use 'Reset Password' below.");
              console.warn("Registration notification: Email already in use", err);
          } else if (isWeakPassword) {
              userMessage = t('reg.weak_password') || (isKa ? "პაროლი ძალიან სუსტია. გამოიყენეთ მინიმუმ 6 სიმბოლო." : "The password is too weak. Please use at least 6 characters.");
              console.warn("Registration notification: Weak password", err);
          } else if (isNotAllowed) {
              userMessage = isKa
                  ? "ელ. ფოსტით რეგისტრაცია გამორთულია Firebase-ში. გთხოვთ გამოიყენოთ Google-ით რეგისტრაცია."
                  : "Registration failed. This often happens if 'Email/Password' authentication is not enabled in the Firebase Console.";
              console.error("Registration hard failure (configuration issue):", err);
          } else {
              if (errorMessage) {
                  userMessage = errorMessage;
              }
              console.error("Registration unexpected failure:", err);
          }
          
          setError(userMessage);
      } finally {
          setIsLoading(false);
      }
  };

  const handleSwitchToCloudManual = () => {
      localStorage.setItem('agrimap-local-config', JSON.stringify({ isLocalMode: false, serverIp: '127.0.0.1', autoDiscovery: true }));
      window.location.reload();
  };

  const savedConfig = localStorage.getItem('agrimap-local-config');
  let isLocalModeActive = false;
  try {
      if (savedConfig) isLocalModeActive = JSON.parse(savedConfig).isLocalMode;
  } catch (e) {}

  if (currentUser && !currentUser.isGuest && loggedInTab === 'register') {
    return (
      <CreateOrganizationModal
        isOpen={isOpen}
        onClose={() => {
          setLoggedInTab('handshake');
          onClose();
        }}
        user={currentUser}
        organizations={organizations}
        onAddOrg={onAddOrg}
        onStartMapRegistration={(regData) => {
          setLoggedInTab('handshake');
          onClose();
          window.dispatchEvent(new CustomEvent('agrimap_start_map_registration', { detail: regData }));
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-[5000] flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white rounded-3xl sm:rounded-[2.5rem] shadow-2xl w-full max-w-md flex flex-col max-h-[94dvh] sm:max-h-[92vh] overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        
        {currentUser && !currentUser.isGuest ? (
          // LOGGED IN USER VIEW - Handshake / Company Registration
          <>
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-b bg-indigo-50/45 flex justify-between items-center gap-2 shrink-0">
                <div className="min-w-0">
                    <h2 className="text-base sm:text-xl font-black text-slate-800 uppercase tracking-tight truncate">
                        Workspace Linker
                    </h2>
                    <p className="text-[10px] font-black text-indigo-600 uppercase mt-0.5 truncate">
                        Active Profile: <span className="text-slate-700">{currentUser.name}</span>
                    </p>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <LanguageSwitch className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-xl bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-xs font-semibold shadow-xs" />
                  <button type="button" onClick={onClose} className="p-1.5 sm:p-2 hover:bg-gray-200 rounded-full transition-colors cursor-pointer" aria-label="Close">
                    <XIcon className="h-5 w-5 text-slate-400" />
                  </button>
                </div>
            </div>

            {/* TAB SELECTOR FOR LOGGED IN USERS */}
            <div className="flex border-b border-slate-100 shrink-0">
                <button 
                    type="button"
                    onClick={() => setLoggedInTab('handshake')}
                    className={`flex-1 py-3 sm:py-4 px-2 text-[10px] font-black uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer ${loggedInTab === 'handshake' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                >
                    Link (Handshake Request)
                </button>
                <button 
                    type="button"
                    onClick={() => setLoggedInTab('register')}
                    className={`flex-1 py-3 sm:py-4 px-2 text-[10px] font-black uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer ${loggedInTab === 'register' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                >
                    Register New Company
                </button>
            </div>

            <div className="p-4 sm:p-7 flex-1 min-h-0 overflow-y-auto">
                {error && (
                    <div className="mb-4 p-3.5 bg-red-50 text-red-600 rounded-2xl text-xs font-bold">
                        {error}
                    </div>
                )}

                {loggedInTab === 'handshake' ? (
                    // HANDSHAKE REQUEST TAB
                    <div className="space-y-4 sm:space-y-5">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                                {isKa ? 'კომპანიის ძებნა' : 'SEARCH EXISTING REGISTRY'}
                            </label>
                            <p className="text-[10px] text-slate-400">
                              {isKa ? 'ჩაწერეთ კომპანიის დასახელება — შესაბამისი კომპანიები გამოჩნდება ძებნის დაწყებისთანავე.' : 'Start typing a company name to see matching organizations.'}
                            </p>
                            <div className="relative">
                                <input 
                                    placeholder={t('reg.search_company') || "Search by company name..."} 
                                    className="reg-input pl-11" 
                                    value={orgSearchQuery}
                                    onChange={(e) => {
                                        setOrgSearchQuery(e.target.value);
                                        if (selectedOrgToJoin) {
                                            setSelectedOrgToJoin(null);
                                        }
                                    }}
                                />
                                <SearchIcon size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />

                                {orgSearchQuery.trim().length > 0 && !selectedOrgToJoin && (
                                    <div className="mt-1.5 max-h-52 overflow-y-auto bg-white border border-indigo-100 rounded-2xl shadow-lg p-1">
                                        {filteredOrgs.map(o => (
                                            <button 
                                                key={o.id} 
                                                type="button"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    setSelectedOrgToJoin(o);
                                                    setOrgSearchQuery(o.name);
                                                }}
                                                className="w-full p-3 hover:bg-indigo-50 rounded-xl text-left flex justify-between items-center group transition-colors cursor-pointer"
                                            >
                                                <div className="min-w-0 pr-2">
                                                    <div className="text-xs font-black text-slate-800 uppercase tracking-tight group-hover:text-indigo-600 truncate">{o.name}</div>
                                                    <div className="text-[9px] font-bold text-slate-400 uppercase mt-0.5 truncate">{o.agricultureType || 'Mixed Agriculture'} • {o.type}</div>
                                                </div>
                                                <ChevronRightIcon size={14} className="text-indigo-600 shrink-0" />
                                            </button>
                                        ))}
                                        {filteredOrgs.length === 0 && (
                                            <div className="p-4 text-center text-[11px] font-semibold text-slate-400">
                                                {isKa ? 'შესაბამისი კომპანია ვერ მოიძებნა' : 'No matching companies found'}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {selectedOrgToJoin && (
                            <div className="p-4 bg-indigo-50 rounded-2xl border-2 border-indigo-200 shadow-sm space-y-3">
                                <div className="flex items-start gap-3">
                                    <BuildingStorefrontIcon size={20} className="text-indigo-600 mt-0.5 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="text-xs font-black text-indigo-900 uppercase tracking-wider truncate">{selectedOrgToJoin.name}</div>
                                        <p className="text-[9px] font-bold text-slate-500 uppercase">Registered corporate workspace</p>
                                    </div>
                                </div>
                                <div className="border-t border-indigo-100 pt-2.5 flex justify-between items-center gap-2">
                                    <span className="text-[9px] font-black text-slate-400 uppercase truncate">Handshake ID: {currentUser.id.substring(0,6)}_{selectedOrgToJoin.id.substring(4,10)}</span>
                                    <button 
                                        type="button"
                                        onClick={() => { setSelectedOrgToJoin(null); setOrgSearchQuery(''); }} 
                                        className="text-[10px] font-black text-red-500 uppercase hover:underline shrink-0 cursor-pointer"
                                    >
                                        {isKa ? 'შეცვლა' : 'Change'}
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                            <p className="text-[10px] text-slate-500 font-semibold leading-relaxed text-center">
                                {isKa
                                  ? 'მოთხოვნის გაგზავნის შემდეგ კომპანიის ადმინისტრატორი დაადასტურებს თქვენს გაწევრიანებას.'
                                  : 'Sending this request notifies the company administrator. Once confirmed, you will receive full workspace access.'}
                            </p>
                        </div>
                    </div>
                ) : (
                    // REGISTER NEW COMPANY WORKSPACE
                    <div className="space-y-3.5">
                        <div className="space-y-1">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Company Name *</label>
                            <input 
                                placeholder="e.g. Guria blueberries" 
                                className="reg-input" 
                                value={newCompanyData.name} 
                                onChange={e => setNewCompanyData({...newCompanyData, name: e.target.value})} 
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Tax / VAT ID</label>
                                <input 
                                    placeholder="TAX-XXXXXX" 
                                    className="reg-input" 
                                    value={newCompanyData.taxNumber} 
                                    onChange={e => setNewCompanyData({...newCompanyData, taxNumber: e.target.value})} 
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Reg Code</label>
                                <input 
                                    placeholder="REG-XXXX" 
                                    className="reg-input" 
                                    value={newCompanyData.registrationNumber} 
                                    onChange={e => setNewCompanyData({...newCompanyData, registrationNumber: e.target.value})} 
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Agriculture Theme</label>
                                <select 
                                    className="reg-input py-3"
                                    value={newCompanyData.agricultureType}
                                    onChange={e => setNewCompanyData({...newCompanyData, agricultureType: e.target.value as any})}
                                >
                                    <option value="Blueberries">Blueberries</option>
                                    <option value="Citrus Planting">Citrus Planting</option>
                                    <option value="Vineyards">Vineyards</option>
                                    <option value="Greenhouse">Greenhouse</option>
                                    <option value="Mixed Farming">Mixed Farming</option>
                                </select>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Legal Corp Type</label>
                                <select 
                                    className="reg-input py-3"
                                    value={newCompanyData.type}
                                    onChange={e => setNewCompanyData({...newCompanyData, type: e.target.value as any})}
                                >
                                    <option value="LLC">LLC</option>
                                    <option value="Cooperative">Cooperative</option>
                                    <option value="Corporation">Corporation</option>
                                    <option value="Family Office">Family Office</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Region</label>
                                <input 
                                    placeholder="e.g. Guria" 
                                    className="reg-input" 
                                    value={newCompanyData.region} 
                                    onChange={e => setNewCompanyData({...newCompanyData, region: e.target.value})} 
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block font-medium">Phone</label>
                                <input 
                                    placeholder="+995 XXX XXX" 
                                    className="reg-input" 
                                    value={newCompanyData.phoneNumber} 
                                    onChange={e => setNewCompanyData({...newCompanyData, phoneNumber: e.target.value})} 
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <div className="px-4 py-3.5 sm:px-6 sm:py-5 bg-gray-50 border-t flex flex-wrap justify-end gap-2.5 shrink-0">
                <button 
                    onClick={onClose} 
                    type="button"
                    className="px-4 sm:px-5 py-3 border border-slate-200 rounded-xl sm:rounded-2xl font-black text-[10px] uppercase tracking-wider bg-white text-slate-600 hover:bg-slate-50 transition-all active:scale-95 cursor-pointer"
                >
                    Cancel
                </button>
                {loggedInTab === 'handshake' ? (
                    <button 
                        type="button"
                        onClick={handleSendHandshake}
                        disabled={isLoading || !selectedOrgToJoin}
                        className={`px-5 sm:px-6 py-3 bg-indigo-600 text-white rounded-xl sm:rounded-2xl font-black text-[10px] uppercase tracking-wider shadow-lg shadow-indigo-100 flex items-center gap-2 active:scale-95 transition-all cursor-pointer ${(!selectedOrgToJoin || isLoading) ? 'opacity-50 cursor-not-allowed' : 'hover:bg-indigo-700'}`}
                    >
                        {isLoading ? 'Sending...' : 'Send Handshake Request'} <CheckIcon size={15} />
                    </button>
                ) : (
                    <button 
                        type="button"
                        onClick={handleRegisterCompanyLoggedIn}
                        disabled={isLoading || !newCompanyData.name}
                        className={`px-5 sm:px-6 py-3 bg-indigo-600 text-white rounded-xl sm:rounded-2xl font-black text-[10px] uppercase tracking-wider shadow-lg shadow-indigo-100 flex items-center gap-2 active:scale-95 transition-all cursor-pointer ${(!newCompanyData.name || isLoading) ? 'opacity-50 cursor-not-allowed' : 'hover:bg-indigo-700'}`}
                    >
                        {isLoading ? 'Creating...' : 'Register Company Workspace'} <CheckIcon size={15} />
                    </button>
                )}
            </div>
          </>
        ) : (
          // PUBLIC VISITOR VIEW - Registration & Email Signup
          <>
            <div className="px-4 py-3.5 sm:px-6 sm:py-5 border-b bg-gray-50/60 flex items-start sm:items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-white border border-[#d4a03a]/40 shadow-xs p-1 flex items-center justify-center shrink-0 overflow-hidden">
                      <AgriMapLogo className="w-full h-full object-contain" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-lg sm:text-2xl font-black text-[#113b22] uppercase tracking-tight leading-tight">
                          {t('reg.create_account')}
                        </h2>
                        <p className="text-[10px] sm:text-[11px] font-bold text-slate-400 mt-0.5 leading-snug">
                          {t('reg.start_journey')}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <LanguageSwitch className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-xl bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-[11px] sm:text-xs font-semibold shadow-xs" />
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 sm:p-2 hover:bg-gray-200 rounded-full transition-colors cursor-pointer"
                    aria-label="Close"
                  >
                    <XIcon className="h-5 w-5 text-slate-400" />
                  </button>
                </div>
            </div>

            <div className="px-4 py-4 sm:px-7 sm:py-6 flex-1 min-h-0 overflow-y-auto w-full space-y-3.5 sm:space-y-4">
                {isLocalModeActive && (
                    <div className="p-2.5 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-pulse shrink-0" />
                            <span className="text-[9px] font-black uppercase tracking-widest text-indigo-600">Local Node Active</span>
                        </div>
                        <button 
                            type="button"
                            onClick={handleSwitchToCloudManual}
                            className="text-[9px] font-black text-slate-400 hover:text-red-500 uppercase tracking-wider cursor-pointer"
                        >
                            Switch to Cloud
                        </button>
                    </div>
                )}

                {error && (
                    <div className="p-3.5 bg-red-50 border border-red-100 text-red-700 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
                        <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                        <div className="space-y-1.5 min-w-0">
                            <p className="leading-snug">{error}</p>
                            {isLocalModeActive && (error.toLowerCase().includes('network') || error.toLowerCase().includes('failed')) && (
                                <button 
                                  type="button"
                                  onClick={handleSwitchToCloudManual}
                                  className="text-[10px] font-black text-red-600 uppercase hover:underline cursor-pointer"
                                >
                                    Emergency: Revert to Cloud Mode
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {resetSent && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
                        <ShieldCheckIcon className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                        <span className="leading-snug">
                            {isKa
                                ? `პაროლის აღდგენის ბმული გაგზავნილია მისამართზე ${formData.email.trim()}. შეამოწმეთ Inbox და Spam საქაღალდე.`
                                : `Password reset link sent to ${formData.email.trim()}. Please check your Inbox and Spam folder.`}
                        </span>
                    </div>
                )}

                <div className="space-y-3 sm:space-y-3.5">
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                        <input
                            placeholder={t('reg.first_name') || "First Name"}
                            className="reg-input"
                            value={formData.firstName}
                            onChange={e => setFormData({...formData, firstName: e.target.value})}
                        />
                        <input
                            placeholder={t('reg.last_name') || "Last Name"}
                            className="reg-input"
                            value={formData.lastName}
                            onChange={e => setFormData({...formData, lastName: e.target.value})}
                        />
                    </div>
                    
                    <div className="space-y-2">
                        <input
                            type="email"
                            placeholder={t('reg.email_address') || "Email Address"}
                            className={`reg-input ${isGmailInput ? 'border-amber-400 bg-amber-50/40' : ''}`}
                            value={formData.email}
                            onChange={e => {
                                setFormData({...formData, email: e.target.value});
                                if (resetSent) setResetSent(false);
                            }}
                        />

                        {isGmailInput && (
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl space-y-2.5">
                                <div className="flex items-start gap-2">
                                    <AlertTriangleIcon className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                    <p className="text-[11px] font-semibold text-amber-900 leading-snug">
                                        {isKa
                                            ? 'Gmail მისამართით (@gmail.com) რეგისტრაციისთვის აუცილებლად გამოიყენეთ «რეგისტრაცია GOOGLE-ით» — ასე არ მოხდება პაროლების კონფლიქტი და ანგარიში ავტომატურად დადასტურდება.'
                                            : 'For Gmail addresses (@gmail.com), please use "Sign Up with Google" — this prevents Firebase password conflicts and verifies your email automatically.'}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleGoogleSignUpClick}
                                    className="w-full py-2.5 px-3 bg-white border border-amber-300 hover:bg-amber-100/50 rounded-xl text-slate-800 font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer shadow-xs"
                                >
                                    <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-4 h-4 shrink-0" />
                                    <span>{t('reg.signup_google')}</span>
                                </button>
                            </div>
                        )}
                    </div>

                    <input
                        type="password"
                        placeholder={t('reg.password') || "Password"}
                        className="reg-input"
                        value={formData.password}
                        onChange={e => setFormData({...formData, password: e.target.value})}
                    />

                    {/* Organization Search — Hidden list by default; shows matching companies only once user starts typing */}
                    <div className="pt-3 border-t border-slate-100">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-2 block">
                          {t('reg.join_existing')}
                        </label>
                        <div className="relative">
                            <input 
                                placeholder={t('reg.search_company') || "Search by company name..."} 
                                className="reg-input pl-10" 
                                value={orgSearchQuery}
                                onChange={(e) => {
                                    setOrgSearchQuery(e.target.value);
                                    if (selectedOrgToJoin) {
                                        setSelectedOrgToJoin(null);
                                    }
                                }}
                            />
                            <SearchIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />

                            {orgSearchQuery.trim().length > 0 && !selectedOrgToJoin && (
                                <div className="mt-1.5 max-h-44 overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-lg p-1">
                                    {filteredOrgs.map(o => (
                                        <button 
                                            key={o.id} 
                                            type="button"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setSelectedOrgToJoin(o);
                                                setOrgSearchQuery(o.name);
                                                toast.info((t('reg.select_org_notice') || "{orgName} selected. Connection will be established after registration.").replace('{orgName}', o.name));
                                            }}
                                            className="w-full px-3 py-2.5 hover:bg-indigo-50 border-b border-slate-50 last:border-0 rounded-xl flex justify-between items-center group transition-colors text-left cursor-pointer"
                                        >
                                            <div className="min-w-0 pr-2">
                                                <div className="text-xs font-black text-slate-800 uppercase tracking-tight group-hover:text-indigo-600 truncate">{o.name}</div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase mt-0.5 truncate">{o.agricultureType || 'Mixed Agriculture'} • {o.type}</div>
                                            </div>
                                            <ChevronRightIcon size={14} className="text-slate-300 group-hover:text-indigo-500 transition-all shrink-0" />
                                        </button>
                                    ))}
                                    {filteredOrgs.length === 0 && (
                                        <div className="p-4 text-center text-[11px] font-semibold text-slate-400">
                                          {isKa ? 'შესაბამისი კომპანია ვერ მოიძებნა' : 'No matching companies found'}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {selectedOrgToJoin && (
                            <div className="mt-2.5 p-3 bg-indigo-50 rounded-2xl border border-indigo-100 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <BuildingStorefrontIcon size={15} className="text-indigo-600 shrink-0" />
                                    <div className="text-[11px] font-black text-indigo-700 uppercase tracking-tight truncate">
                                      {(t('reg.joining_org') || 'Joining: {orgName}').replace('{orgName}', selectedOrgToJoin.name)}
                                    </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => { setSelectedOrgToJoin(null); setOrgSearchQuery(''); }}
                                  className="text-[10px] font-black text-red-500 uppercase hover:underline shrink-0 cursor-pointer"
                                >
                                  {t('reg.cancel_btn')}
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                <p className="text-[10px] text-slate-400 font-semibold text-center leading-relaxed pt-1">
                  {t('reg.terms_agreement')}
                </p>
            </div>

            <div className="px-4 py-3.5 sm:px-7 sm:py-5 bg-gray-50 border-t flex flex-col gap-2.5 sm:gap-3 shrink-0 w-full">
                <button
                    type="button"
                    onClick={handleGoogleSignUpClick}
                    className="w-full py-3 sm:py-3.5 px-4 bg-white border border-gray-200 rounded-xl sm:rounded-2xl text-gray-800 font-extrabold text-xs uppercase tracking-wider shadow-xs hover:bg-gray-50 transition-all active:scale-[0.99] flex items-center justify-center gap-2.5 cursor-pointer"
                >
                    <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    <span className="truncate">{t('reg.signup_google')}</span>
                </button>
                
                <div className="flex items-center gap-3">
                    <div className="flex-1 h-px bg-gray-200"></div>
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                      {t('reg.or_divider')}
                    </span>
                    <div className="flex-1 h-px bg-gray-200"></div>
                </div>

                <button
                    type="button"
                    onClick={handleFinish}
                    disabled={isLoading || isGmailInput}
                    className={`w-full py-3 sm:py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl sm:rounded-2xl font-extrabold text-xs uppercase tracking-wider shadow-md shadow-emerald-100 flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer ${(isLoading || isGmailInput) ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                    <span className="truncate">
                        {isLoading
                            ? (isKa ? 'მუშავდება...' : 'Processing...')
                            : t('reg.register_email')}
                    </span>
                    <ChevronRightIcon size={16} className="shrink-0" />
                </button>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-1">
                    <button 
                      type="button"
                      onClick={() => {
                        onClose();
                        window.dispatchEvent(new CustomEvent('open-login-modal'));
                      }} 
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline text-left cursor-pointer"
                    >
                      {t('reg.already_have_account')}
                    </button>

                    <button
                      type="button"
                      onClick={handleResetPasswordClick}
                      disabled={isResettingPassword}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-indigo-700 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      <KeyIcon className="w-3 h-3 shrink-0" />
                      <span>
                        {isResettingPassword
                            ? (isKa ? 'იგზავნება...' : 'Sending...')
                            : (isKa ? 'პაროლის აღდგენა' : 'Reset Password')}
                      </span>
                    </button>
                </div>
            </div>
          </>
        )}
      </div>
      <style>{`
        .reg-input { width: 100%; padding: 0.72rem 0.95rem; border: 1.5px solid #e2e8f0; border-radius: 1rem; font-weight: 600; font-size: 0.875rem; outline: none; transition: all 0.2s; background: #f8fafc; color: #0f172a; }
        .reg-input.pl-10 { padding-left: 2.5rem; }
        .reg-input.pl-11 { padding-left: 2.75rem; }
        @media (min-width: 640px) {
          .reg-input { padding: 0.88rem 1.15rem; border-radius: 1.15rem; }
          .reg-input.pl-10 { padding-left: 2.6rem; }
          .reg-input.pl-11 { padding-left: 2.85rem; }
        }
        .reg-input:focus { border-color: #10b981; background: white; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.12); }
        .animate-slide-up { animation: slide-up 0.25s ease-out; }
        @keyframes slide-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>
    </div>
  );
};

export default RegistrationModal;
