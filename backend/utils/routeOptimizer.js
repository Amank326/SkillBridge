const Booking = require('../models/Booking');
const User = require('../models/User');
const { calculateDistanceKm } = require('./pricing');
const { sendNotification } = require('./notify');

/**
 * Computes road distance & traffic-aware travel time between two [lng, lat] points.
 * Applies urban winding multiplier (1.18x) + rush-hour speed adjustment.
 */
function estimateRoadLeg(coordsA, coordsB, departureDate = new Date()) {
  const straightKm = calculateDistanceKm(coordsA, coordsB);
  const roadKm = straightKm === null ? 1.5 : Math.max(0.4, Math.round(straightKm * 1.18 * 10) / 10);

  const hour = departureDate.getHours();
  const isRushHour = (hour >= 8 && hour <= 11) || (hour >= 17 && hour <= 20);
  const avgSpeedKmh = isRushHour ? 18 : 26;
  const trafficLevel = isRushHour ? 'Heavy Rush' : roadKm > 6 ? 'Moderate' : 'Clear';

  const durationMinutes = Math.max(4, Math.round((roadKm / avgSpeedKmh) * 60));
  return {
    distanceKm: roadKm,
    durationMinutes,
    trafficLevel,
  };
}

/**
 * Optional Google Maps Distance Matrix API integration when GOOGLE_MAPS_API_KEY is configured.
 * Returns { matrix, engine } or null so caller seamlessly falls back to Nearest Neighbor + Haversine.
 */
async function tryGoogleDistanceMatrix(allPoints) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || allPoints.length < 2 || allPoints.length > 10) {
    return null;
  }

  try {
    const coordStr = allPoints.map(([lng, lat]) => `${lat},${lng}`).join('|');
    const url =
      `https://maps.googleapis.com/maps/api/distancematrix/json` +
      `?origins=${encodeURIComponent(coordStr)}` +
      `&destinations=${encodeURIComponent(coordStr)}` +
      `&departure_time=now&traffic_model=best_guess` +
      `&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 'OK' || !Array.isArray(data.rows)) return null;

    const matrix = data.rows.map((row) =>
      row.elements.map((el) => {
        if (el.status !== 'OK') return null;
        const distKm = Math.round((el.distance.value / 1000) * 10) / 10;
        const sec = el.duration_in_traffic?.value || el.duration?.value || 600;
        return {
          distanceKm: Math.max(0.3, distKm),
          durationMinutes: Math.max(3, Math.round(sec / 60)),
          trafficLevel: el.duration_in_traffic ? 'Live Traffic' : 'Google Maps',
        };
      })
    );

    return { matrix, engine: 'google-maps-distance-matrix' };
  } catch {
    return null;
  }
}

/**
 * Nearest Neighbor (+ Emergency Priority) Route Optimization Algorithm.
 * Calculates optimal visit order starting from provider's coordinates, cumulative ETAs,
 * and total distance & fuel saved vs FIFO unoptimized visiting order.
 */
async function optimizeStopsSequence({
  originCoords,
  bookings,
  jobDurationMinutes = 45,
  startTime = new Date(),
}) {
  if (!bookings || bookings.length === 0) {
    return {
      stops: [],
      polyline: [[originCoords[1], originCoords[0]]],
      routingEngine: 'nearest-neighbor-heuristic',
      analytics: {
        totalStops: 0,
        totalDistanceKm: 0,
        baselineDistanceKm: 0,
        distanceSavedKm: 0,
        fuelSavedInr: 0,
        co2SavedKg: 0,
        totalTravelMinutes: 0,
        summaryHeadline: 'No active Accepted physical visits to route right now.',
      },
    };
  }

  const getStopCoords = (b) =>
    Array.isArray(b.customerCoordinates) && b.customerCoordinates.length >= 2
      ? b.customerCoordinates.map(Number)
      : Array.isArray(b.customer?.location?.coordinates) && b.customer.location.coordinates.length >= 2
      ? b.customer.location.coordinates.map(Number)
      : [originCoords[0] + 0.01, originCoords[1] + 0.01];

  const allPoints = [originCoords, ...bookings.map(getStopCoords)];
  const googleResult = await tryGoogleDistanceMatrix(allPoints);
  const routingEngine = googleResult?.engine || 'nearest-neighbor-heuristic';

  const getLeg = (idxA, idxB, depDate) => {
    if (googleResult?.matrix?.[idxA]?.[idxB]) {
      return googleResult.matrix[idxA][idxB];
    }
    return estimateRoadLeg(allPoints[idxA], allPoints[idxB], depDate);
  };

  // Baseline unoptimized distance (visiting stops in raw input / FIFO order: 0 -> 1 -> 2 -> ... -> n)
  let baselineDistanceKm = 0;
  for (let i = 0; i < bookings.length; i += 1) {
    const leg = getLeg(i, i + 1, startTime);
    baselineDistanceKm += leg.distanceKm;
  }
  baselineDistanceKm = Math.round(baselineDistanceKm * 10) / 10;

  // Nearest Neighbor with Emergency Stop Priority
  const unvisitedIndices = bookings.map((_, idx) => idx);
  const orderedIndices = [];
  let currentPointIdx = 0; // 0 = provider origin
  let currentCursorTime = new Date(startTime);

  while (unvisitedIndices.length > 0) {
    // Prefer any unvisited Emergency stop first, picking closest among them
    const emergencyPool = unvisitedIndices.filter((i) => Boolean(bookings[i].isEmergency));
    const candidatePool = emergencyPool.length > 0 ? emergencyPool : unvisitedIndices;

    let bestCandidate = candidatePool[0];
    let bestLeg = getLeg(currentPointIdx, candidatePool[0] + 1, currentCursorTime);

    for (let k = 1; k < candidatePool.length; k += 1) {
      const candIdx = candidatePool[k];
      const leg = getLeg(currentPointIdx, candIdx + 1, currentCursorTime);
      if (leg.distanceKm < bestLeg.distanceKm) {
        bestLeg = leg;
        bestCandidate = candIdx;
      }
    }

    orderedIndices.push({ idx: bestCandidate, leg: bestLeg });
    currentPointIdx = bestCandidate + 1;
    currentCursorTime = new Date(
      currentCursorTime.getTime() + (bestLeg.durationMinutes + jobDurationMinutes) * 60000
    );
    const removePos = unvisitedIndices.indexOf(bestCandidate);
    unvisitedIndices.splice(removePos, 1);
  }

  let optimizedDistanceKm = 0;
  let totalTravelMinutes = 0;
  let runningTime = new Date(startTime);
  const polyline = [[originCoords[1], originCoords[0]]];

  const stops = orderedIndices.map(({ idx, leg }, orderIdx) => {
    const booking = bookings[idx];
    const stopCoords = getStopCoords(booking);
    optimizedDistanceKm += leg.distanceKm;
    totalTravelMinutes += leg.durationMinutes;

    const etaDate = new Date(runningTime.getTime() + leg.durationMinutes * 60000);
    const etaMinutesFromNow = Math.max(
      1,
      Math.round((etaDate.getTime() - startTime.getTime()) / 60000)
    );
    // Advance clock by travel + estimated on-site job time for next stop
    runningTime = new Date(etaDate.getTime() + jobDurationMinutes * 60000);
    polyline.push([stopCoords[1], stopCoords[0]]);

    return {
      stopOrder: orderIdx + 1,
      bookingId: booking._id.toString(),
      customerId: (booking.customer?._id || booking.customer || '').toString(),
      customerName: booking.customer?.name || 'Customer',
      customerPhone: booking.customer?.phone || '',
      serviceCategory: booking.serviceCategory,
      bookingDateKey: booking.bookingDateKey,
      timeSlot: booking.timeSlot,
      address: booking.address,
      status: booking.status,
      isEmergency: Boolean(booking.isEmergency),
      coordinates: { lat: stopCoords[1], lng: stopCoords[0] },
      legDistanceKm: leg.distanceKm,
      legTravelMinutes: leg.durationMinutes,
      trafficLevel: leg.trafficLevel,
      etaIso: etaDate.toISOString(),
      etaFormatted: etaDate.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }),
      etaMinutesFromNow,
    };
  });

  optimizedDistanceKm = Math.round(optimizedDistanceKm * 10) / 10;
  const distanceSavedKm = Math.max(
    0,
    Math.round((baselineDistanceKm - optimizedDistanceKm) * 10) / 10
  );
  const fuelSavedInr = Math.round(distanceSavedKm * 30); // ₹30/km combined fuel + vehicle wear savings
  const co2SavedKg = Math.round(distanceSavedKm * 0.21 * 10) / 10;

  return {
    stops,
    polyline,
    routingEngine,
    analytics: {
      totalStops: stops.length,
      totalDistanceKm: optimizedDistanceKm,
      baselineDistanceKm,
      distanceSavedKm,
      fuelSavedInr,
      co2SavedKg,
      totalTravelMinutes,
      summaryHeadline:
        distanceSavedKm > 0
          ? `Today you saved ${distanceSavedKm}km of travel and ₹${fuelSavedInr} in fuel using Smart Routing!`
          : `Optimal ${optimizedDistanceKm}km route active across ${stops.length} stop(s) (minimal travel distance).`,
    },
  };
}

/**
 * Loads provider's active Accepted/In-Progress physical bookings and builds optimized route.
 */
async function optimizeProviderRouteForUser({
  providerId,
  dateKey = null,
  originOverride = null,
  includeAllAccepted = true,
  persistEtas = true,
}) {
  const provider = await User.findById(providerId).select('name location addressText');
  if (!provider) {
    throw new Error('Provider not found');
  }

  const originCoords =
    Array.isArray(originOverride) &&
    originOverride.length >= 2 &&
    Number.isFinite(Number(originOverride[0])) &&
    Number.isFinite(Number(originOverride[1]))
      ? [Number(originOverride[0]), Number(originOverride[1])]
      : Array.isArray(provider.location?.coordinates) && provider.location.coordinates.length >= 2
      ? provider.location.coordinates.map(Number)
      : [81.3414, 21.22636];

  const filter = {
    provider: providerId,
    status: { $in: ['Accepted', 'In Progress'] },
    serviceType: { $ne: 'Remote Support' },
  };
  if (dateKey && !includeAllAccepted) {
    filter.bookingDateKey = dateKey;
  }

  const activeBookings = await Booking.find(filter)
    .populate('customer', 'name phone location addressText')
    .sort({ createdAt: 1 });

  // Order for date if dateKey was requested first, or all active accepted bookings
  const scopedBookings =
    dateKey && activeBookings.some((b) => b.bookingDateKey === dateKey)
      ? activeBookings.filter((b) => b.bookingDateKey === dateKey)
      : activeBookings;

  const optimization = await optimizeStopsSequence({
    originCoords,
    bookings: scopedBookings,
  });

  if (persistEtas && optimization.stops.length > 0) {
    await Promise.all(
      optimization.stops.map((stop) =>
        Booking.findByIdAndUpdate(stop.bookingId, {
          estimatedArrivalAt: new Date(stop.etaIso),
          routeStopOrder: stop.stopOrder,
        })
      )
    );
  }

  return {
    provider: {
      id: provider._id,
      name: provider.name,
      addressText: provider.addressText,
    },
    origin: { lat: originCoords[1], lng: originCoords[0] },
    dateKey: dateKey || new Date().toISOString().slice(0, 10),
    ...optimization,
  };
}

/**
 * Automatically reroutes remaining Accepted bookings when an Emergency booking is accepted
 * and alerts displaced customers with updated ETA & delay notice.
 */
async function handleEmergencyReroute({ providerId, acceptedBooking, io = null }) {
  const previousAccepted = await Booking.find({
    provider: providerId,
    _id: { $ne: acceptedBooking._id },
    status: 'Accepted',
    serviceType: { $ne: 'Remote Support' },
  }).select('_id estimatedArrivalAt routeStopOrder');

  const routeResult = await optimizeProviderRouteForUser({
    providerId,
    dateKey: acceptedBooking.bookingDateKey,
    includeAllAccepted: true,
    persistEtas: true,
  });

  if (previousAccepted.length === 0 || !acceptedBooking.isEmergency) {
    return { rerouted: false, notifiedCount: 0, routeResult };
  }

  let notifiedCount = 0;
  for (const prev of previousAccepted) {
    const newStop = routeResult.stops.find((s) => s.bookingId === prev._id.toString());
    if (!newStop) continue;

    const oldEta = prev.estimatedArrivalAt ? new Date(prev.estimatedArrivalAt).getTime() : null;
    const newEta = new Date(newStop.etaIso).getTime();
    const delayMins = oldEta ? Math.max(10, Math.round((newEta - oldEta) / 60000)) : 25;

    await sendNotification({
      io,
      userId: newStop.customerId,
      title: 'Provider Route Re-Optimized (Slight Delay)',
      message: `${routeResult.provider.name} accepted an urgent emergency request. Your updated ETA is ${newStop.etaFormatted} (~${delayMins} min adjustment).`,
      type: 'status_update',
      bookingId: prev._id,
      eventName: 'route_rerouted',
      bookingPayload: {
        bookingId: prev._id,
        estimatedArrivalAt: newStop.etaIso,
        etaFormatted: newStop.etaFormatted,
        routeStopOrder: newStop.stopOrder,
        delayMinutes: delayMins,
      },
      pushUrl: '/customer/dashboard',
    });
    notifiedCount += 1;
  }

  return { rerouted: true, notifiedCount, routeResult };
}

module.exports = {
  estimateRoadLeg,
  tryGoogleDistanceMatrix,
  optimizeStopsSequence,
  optimizeProviderRouteForUser,
  handleEmergencyReroute,
};
