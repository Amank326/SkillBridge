import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import api from '../api/axios';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [role, setRole] = useState(() => localStorage.getItem('role'));
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('token')));

  useEffect(() => {
    const loadUser = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { data } = await api.get('/auth/me');
        setUser(data.user);
        setRole(data.user.role);
        localStorage.setItem('user', JSON.stringify(data.user));
        localStorage.setItem('role', data.user.role);
      } catch {
        logout();
      } finally {
        setLoading(false);
      }
    };

    loadUser();
  }, [token]);

  const saveSession = (authToken, userData) => {
    setToken(authToken);
    setUser(userData);
    setRole(userData.role);
    localStorage.setItem('token', authToken);
    localStorage.setItem('role', userData.role);
    localStorage.setItem('user', JSON.stringify(userData));
  };

  const updateUser = useCallback((updatedUser) => {
    setUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
  }, []);

  const login = async (email, password, totpCode) => {
    const { data } = await api.post('/auth/login', { email, password, totpCode });
    if (data.requiresTwoFactor) {
      return {
        requiresTwoFactor: true,
        tempToken: data.tempToken,
        message: data.message,
      };
    }
    saveSession(data.token, data.user);
    return data.user;
  };

  const completeTwoFactorLogin = async (tempToken, code) => {
    const { data } = await api.post('/auth/login/2fa', { tempToken, code });
    saveSession(data.token, data.user);
    return data.user;
  };

  const registerPasskey = async (deviceName) => {
    const { data: challengeData } = await api.post('/auth/register-challenge', {
      deviceName,
    });
    const attestationResponse = await startRegistration({
      optionsJSON: challengeData.options,
    });
    const { data: verifyData } = await api.post('/auth/register-verify', {
      response: attestationResponse,
      deviceName,
    });
    if (verifyData.user) {
      updateUser(verifyData.user);
    }
    return verifyData;
  };

  const loginWithPasskey = async (email = '') => {
    const { data: challengeData } = await api.post('/auth/login-challenge', {
      email: email.trim() || undefined,
    });
    const assertionResponse = await startAuthentication({
      optionsJSON: challengeData.options,
    });
    const { data: verifyData } = await api.post('/auth/login-verify', {
      response: assertionResponse,
      challengeToken: challengeData.challengeToken,
    });
    saveSession(verifyData.token, verifyData.user);
    return verifyData.user;
  };

  const signup = async (payload) => {
    const { data } = await api.post('/auth/signup', payload);
    saveSession(data.token, data.user);
    return data.user;
  };

  const logout = () => {
    setToken(null);
    setRole(null);
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('user');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        role,
        loading,
        isAuthenticated: Boolean(token && role),
        login,
        completeTwoFactorLogin,
        registerPasskey,
        loginWithPasskey,
        signup,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
