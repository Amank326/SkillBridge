import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  en: {
    translation: {
      brandTagline: 'Admin-Verified Local Service Professionals',
      heroTitleStart: 'Find trusted local pros with',
      heroSubtitle:
        'Search verified plumbers, electricians, tutors, and home specialists near you. Compare AI smart matches, escrow-protected rates, and live distance.',
      searchPlaceholder: 'Search by provider name, category, or area...',
      goToDashboard: 'Go to Your Dashboard',
      getStarted: 'Get Started',
      loginAccount: 'Login to Account',
      exploreCategories: 'Explore Service Categories',
      verifiedProviders: 'Verified Service Providers',
      startingFrom: 'Starting from',
      bookNow: 'Book Now',
      topMatch: 'AI Top Match',
      identityVerified: 'ID Verified',
      proMember: 'PRO',
      away: 'km away',
      detectLocation: 'Detect My Location',
      nearbyMap: 'Nearby Providers Map',
      escrowHeld: 'Held in Escrow',
      escrowReleased: 'Escrow Released',
      escrowRefunded: 'Refunded',
      jobSatisfied: 'Job Satisfied',
      getDirections: 'Get Directions',
      howItWorksTitle: 'How SkillBridge Works & Why Choose Us',
      login: 'Login',
      signup: 'Signup',
      dashboard: 'Dashboard',
      profile: 'Profile',
      logout: 'Logout',
    },
  },
  hi: {
    translation: {
      brandTagline: 'एडमिन-सत्यापित स्थानीय सेवा विशेषज्ञ',
      heroTitleStart: 'अपने नज़दीकी भरोसेमंद विशेषज्ञ खोजें',
      heroSubtitle:
        'अपने आस-पास सत्यापित प्लंबर, इलेक्ट्रीशियन, ट्यूटर और होम स्पेशलिस्ट खोजें। एआई स्मार्ट मैच, एस्क्रो-सुरक्षित भुगतान और लाइव दूरी देखें।',
      searchPlaceholder: 'नाम, श्रेणी या क्षेत्र से खोजें...',
      goToDashboard: 'अपने डैशबोर्ड पर जाएं',
      getStarted: 'शुरू करें',
      loginAccount: 'लॉगिन करें',
      exploreCategories: 'सेवा श्रेणियां देखें',
      verifiedProviders: 'सत्यापित सेवा प्रदाता',
      startingFrom: 'शुरुआती कीमत',
      bookNow: 'अभी बुक करें',
      topMatch: 'एआई टॉप मैच',
      identityVerified: 'आईडी सत्यापित',
      proMember: 'प्रो',
      away: 'किमी दूर',
      detectLocation: 'मेरा स्थान पता करें',
      nearbyMap: 'नज़दीकी प्रदाताओं का मानचित्र',
      escrowHeld: 'एस्क्रो में सुरक्षित',
      escrowReleased: 'भुगतान जारी',
      escrowRefunded: 'राशि वापस',
      jobSatisfied: 'कार्य संतुष्ट (भुगतान जारी करें)',
      getDirections: 'दिशा-निर्देश देखें',
      howItWorksTitle: 'स्किलब्रिज कैसे काम करता है',
      login: 'लॉगिन',
      signup: 'साइन अप',
      dashboard: 'डैशबोर्ड',
      profile: 'प्रोफ़ाइल',
      logout: 'लॉग आउट',
    },
  },
};

i18n.use(initReactI18next).init({
  resources,
  lng: localStorage.getItem('skillbridge_lang') || 'en',
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
