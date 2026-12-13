# SkillBridge — Top 10 Viva Questions & Answers

### 1. How did you handle Role-Based Access Control (RBAC)?
RBAC is enforced at **both the backend and frontend**:
- **Backend:** JWT tokens generated on login/signup embed `{ id, role }`. `authMiddleware.js` (`protect`) verifies the token and loads `req.user`, while `roleCheck.js` (`roleCheck('admin')`, `roleCheck('provider')`, etc.) verifies `req.user.role` and returns `403 Forbidden` if unauthorized.
- **Frontend:** `AuthContext` stores the logged-in user's `token` and `role`, and `ProtectedRoute.jsx` checks `allowedRoles`—redirecting unauthenticated users to `/login` and mismatched roles to their respective dashboard (`/customer/dashboard`, `/provider/dashboard`, `/admin/dashboard`).

### 2. Why did you choose MongoDB over SQL for this project?
- **Flexible Document Structure:** User profiles (customers vs. providers with bio, verification status, ratings) and service metadata evolve quickly without rigid table migrations.
- **JSON-Native Flow:** Mongoose models map directly to Express JSON payloads and React state.
- **Aggregation Pipeline:** MongoDB's `$match` and `$group` aggregations cleanly compute dynamic `averageRating` and `totalReviews` whenever a new `Review` is saved.

### 3. How does the booking status update in real-time?
`server.js` attaches `socket.io` to the Node HTTP server. When a user connects, their JWT is verified in the Socket.io middleware and their socket joins a private room `user:<userId>`.
- When a Customer submits a booking (`POST /api/bookings/book`), the backend emits **`new_booking`** to `user:<providerId>`.
- When a Provider accepts, rejects, or completes a job (`PUT /api/bookings/update-status/:id`), the backend emits **`status_update`** to `user:<customerId>`.
- `SocketContext.jsx` receives these events, triggers a toast notification, lights up the Navbar bell's red dot, and updates dashboard state immediately without refreshing.

### 4. How do you ensure unverified providers do not appear in Customer search results?
When a provider signs up, `authController.js` forces `isVerified: false`. In `bookingController.js` (`GET /api/bookings/providers/:category`), Mongoose populates `provider` with `match: { role: 'provider', isVerified: true }` and filters out null matches. Additionally, `createBooking` verifies `isVerified: true` before creating any booking. Only after an Admin calls `PUT /api/admin/approve-provider/:id` does the provider become discoverable.

### 5. How do you prevent fake or unverified reviews?
In `reviewController.js` (`POST /api/reviews/add`):
1. Only authenticated `customer` accounts can submit reviews.
2. The booking must belong to the logged-in customer (`booking.customer === req.user._id`).
3. The booking's status must be `'Completed'`.
4. `booking` is `unique: true` on `Review.js` (and `booking.isReviewed` is tracked), preventing multiple reviews per booking.

### 6. How are passwords and sensitive credentials secured?
Passwords are never stored in plaintext—`User.js` uses a Mongoose `pre('save')` hook with `bcryptjs` (`genSalt(10)` + `hash`), and `password` has `select: false` so queries exclude it by default. Secrets like `JWT_SECRET`, `MONGO_URI`, and Cloudinary credentials are stored in `.env` via `dotenv` and excluded from source control.

### 7. How is price integrity maintained during booking?
Even though the frontend displays `Starting from ₹<price>`, `createBooking` in `bookingController.js` queries the provider's `Service` document on the server to look up the authoritative hourly rate instead of blindly trusting client-submitted totals.

### 8. How does profile image uploading work?
`POST /api/auth/upload-profile-image` checks if `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are set in `.env`. If present, it generates a SHA-1 signature and uploads directly to Cloudinary's REST API (`secure_url`). In local/offline demo environments without Cloudinary keys, it safely stores the validated base64 image string so the feature works plug-and-play.

### 9. How did you handle application errors and network failures on the frontend?
- **React Error Boundary (`ErrorBoundary.jsx`):** Catches unexpected rendering errors and displays a recovery UI instead of a blank screen.
- **404 Handling (`NotFoundPage.jsx`):** Unknown routes render a clean 404 page.
- **Backend-Down Fallback (`ServerDownFallback.jsx`):** Axios network errors (`!err.response` or `ERR_NETWORK`) trigger a retry banner rather than crashing dashboards.

### 10. How is the MERN app prepared for single-server cloud deployment (Render / Heroku)?
The root `package.json` includes `"build": "npm run install:all && npm run build:client"` and `"start": "npm start --prefix backend"`. In production (`NODE_ENV=production`), `backend/server.js` serves the compiled `frontend/dist` static assets and forwards non-`/api` routes to `index.html` for React Router, backed by `render.yaml` and `Procfile`.
