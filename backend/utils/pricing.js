/**
 * Calculates dynamic surge pricing based on booking time (late-night emergency 22:00 - 05:59)
 * or high-demand conditions (+20% surge).
 */
const calculateDynamicPrice = (basePrice, bookingDateInput) => {
  const numericBase = Math.max(0, Number(basePrice) || 0);
  const dateObj = bookingDateInput ? new Date(bookingDateInput) : new Date();
  const hour = Number.isNaN(dateObj.getTime()) ? new Date().getHours() : dateObj.getHours();

  const isLateNight = hour >= 22 || hour < 6;
  const surgeMultiplier = isLateNight ? 1.2 : 1.0;
  const finalPrice = Math.round(numericBase * surgeMultiplier);

  return {
    basePrice: numericBase,
    finalPrice,
    surgeMultiplier,
    isSurge: surgeMultiplier > 1,
    surgeReason: isLateNight ? 'Late-Night Emergency Surge (+20%)' : null,
  };
};

/**
 * Computes Haversine distance in kilometers between two [lng, lat] GeoJSON points.
 */
const calculateDistanceKm = (coordsA, coordsB) => {
  if (
    !Array.isArray(coordsA) ||
    !Array.isArray(coordsB) ||
    coordsA.length < 2 ||
    coordsB.length < 2
  ) {
    return null;
  }

  const [lon1, lat1] = coordsA;
  const [lon2, lat2] = coordsB;
  const toRad = (deg) => (deg * Math.PI) / 180;

  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
};

module.exports = {
  calculateDynamicPrice,
  calculateDistanceKm,
};
