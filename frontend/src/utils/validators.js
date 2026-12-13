const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (email) => EMAIL_REGEX.test(String(email || '').trim());

export const validateLoginForm = ({ email, password }) => {
  const errors = {};
  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!password || password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }
  return errors;
};

export const validateSignupForm = ({ name, email, password }) => {
  const errors = {};
  if (!name || name.trim().length < 2) {
    errors.name = 'Name must be at least 2 characters.';
  }
  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!password || password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }
  return errors;
};

export const validateServiceForm = ({ category, price, experience, description }) => {
  const errors = {};
  if (!category) {
    errors.category = 'Please select a service category.';
  }
  if (!price || Number(price) <= 0) {
    errors.price = 'Price must be greater than ₹0.';
  }
  if (experience === '' || Number(experience) < 0) {
    errors.experience = 'Experience must be 0 or more years.';
  }
  if (!description || description.trim().length < 10) {
    errors.description = 'Please enter a service description (at least 10 characters).';
  }
  return errors;
};

export const validateReviewForm = ({ rating, comment }) => {
  const errors = {};
  if (!rating || Number(rating) < 1 || Number(rating) > 5) {
    errors.rating = 'Please select a star rating between 1 and 5.';
  }
  if (!comment || comment.trim().length < 5) {
    errors.comment = 'Please write a short comment (at least 5 characters).';
  }
  return errors;
};

export const isBackendUnavailableError = (err) => {
  return !err?.response || err.code === 'ERR_NETWORK' || err.response?.status >= 502;
};

export const calculateSurgePreview = (basePrice, timeSlot) => {
  const base = Math.max(0, Number(basePrice) || 0);
  const isSurge = String(timeSlot || '').includes('10:00 PM');
  return {
    basePrice: base,
    isSurge,
    surgeMultiplier: isSurge ? 1.2 : 1,
    finalPrice: Math.round(base * (isSurge ? 1.2 : 1)),
    surgeLabel: isSurge ? 'Late-Night Emergency Surge (+20%)' : null,
  };
};
