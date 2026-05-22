import express from "express";
import path from "path";
import { createServer as createHttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { createServer as createViteServer } from "vite";


interface Ride {
  id: string;
  pickup_lat: number;
  pickup_lon: number;
  dest_lat: number;
  dest_lon: number;
  province_pickup: string;
  province_dest: string;
  distance_km: number;
  price_rwf: number;
  status: "requested" | "assigned" | "en_route_to_pickup" | "arrived_at_pickup" | "tripping" | "completed" | "cancelled";
  passenger_phone: string;
  passenger_name: string;
  driver_id: string | null;
  tracking_token: string;
  driver_lat: number;
  driver_lon: number;
  eta_minutes: number;
  route_geometry: [number, number][]; // Array of [lat, lon] waypoints
  createdAt: string;
  booking_type?: "me" | "driver";
  pickup_eta_minutes?: number;
  is_paid?: boolean;
  payment_method?: string;
  boarding_started_at?: number;
}

interface Driver {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  lat: number;
  lon: number;
  status: "idle" | "busy";
  email: string;
}

// In-memory databases
const rides: Map<string, Ride> = new Map();
const drivers: Driver[] = [
  { id: "DRV-101", name: "Jean Bosco Uwimana", phone: "+250 788 123 456", vehicle: "White Toyota Corolla (RAE 123A)", lat: -1.9400, lon: 30.0500, status: "idle", email: "bosco.uwimana@nyarukabus.rw" },
  { id: "DRV-102", name: "Eric Mugisha", phone: "+250 788 987 654", vehicle: "Silver Hyundai Elantra (RAC 456B)", lat: -1.9600, lon: 30.0900, status: "idle", email: "eric.mugisha@nyarukabus.rw" },
  { id: "DRV-103", name: "Charlotte Uwase", phone: "+250 785 111 222", vehicle: "Grey Volkswagen Passat (RAD 789C)", lat: -1.5000, lon: 29.6400, status: "idle", email: "charlotte.uwase@nyarukabus.rw" },
  { id: "DRV-104", name: "Pierre Nkurunziza", phone: "+250 786 333 444", vehicle: "Blue Toyota RAV4 (RAF 987D)", lat: -1.9300, lon: 30.1200, status: "idle", email: "pierre.nkurunziza@nyarukabus.rw" }
];

interface Review {
  id: string;
  rideId: string;
  driverId: string;
  passengerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

const reviewsList: Review[] = [
  { id: "REV-001", rideId: "none", driverId: "DRV-101", passengerName: "Christian Uwimana", rating: 5, comment: "Bosco is extremely careful and knows Kigali roads inside out. Highly recommended!", createdAt: new Date(Date.now() - 3600000 * 24).toISOString() },
  { id: "REV-002", rideId: "none", driverId: "DRV-102", passengerName: "Innocent N.", rating: 4, comment: "Punctual driver, clean hygiene, nice hybrid car.", createdAt: new Date(Date.now() - 3600000 * 4).toISOString() }
];

// Helper: Point-to-province detection logic (Point-in-Polygon estimation for Rwanda)
function detectRwandaProvince(lat: number, lon: number): string {
  // Rough geographic partitions of Rwanda boundaries
  // Central Kigali City box roughly: -2.03 < lat < -1.88, 30.00 < lon < 30.18
  if (lat >= -2.04 && lat <= -1.86 && lon >= 29.98 && lon <= 30.22) {
    return "Kigali";
  }
  // Northern: latitudes above Kigali (-1.86), and West of Eastern Province border
  if (lat > -1.86 && lon < 30.15) {
    return "Northern Province";
  }
  // Eastern: longitudes East of Kigali border (roughly 30.18/30.22)
  if (lon > 30.15) {
    return "Eastern Province";
  }
  // Western: longitudes West of central coordinates (typically lon < 29.65)
  if (lon < 29.65) {
    return "Western Province";
  }
  // Southern: everything else (below Kigali and South-Central)
  return "Southern Province";
}

// Haversine formula to compute geodesic distance (km)
function getHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Pricing policy calculation (RWF per km)
function calculatePriceRWF(distanceKm: number, provincePickup: string, provinceDest: string): number {
  // Rule: Kigali to another province, OR another province to Kigali gets 51.8 RWF per km.
  // Else (including Kigali-to-Kigali, Eastern-to-Eastern, Northern-to-Western, etc.) gets 41.8 RWF per km.
  const isKigaliToOther = (provincePickup === "Kigali" && provinceDest !== "Kigali") || 
                          (provincePickup !== "Kigali" && provinceDest === "Kigali");
  const ratePerKm = isKigaliToOther ? 51.8 : 41.8;
  const price = distanceKm * ratePerKm;
  // Round to nearest 50 RWF for realistic currencies
  return Math.max(500, Math.round(price / 50) * 50);
}

// OSRM / Straight-Line Interpolation Routing Service
async function getRoutePolyline(
  lat1: number, lon1: number, 
  lat2: number, lon2: number
): Promise<{ distanceKm: number; etaMinutes: number; geometry: [number, number][] }> {
  const backupDistance = getHaversineDistance(lat1, lon1, lat2, lon2);
  // Default fallback: direct line split into 15 intermediate steps
  const fallbackGeometry: [number, number][] = [];
  const steps = 25;
  for (let i = 0; i <= steps; i++) {
    const fraction = i / steps;
    const stepLat = lat1 + (lat2 - lat1) * fraction;
    const stepLon = lon1 + (lon2 - lon1) * fraction;
    fallbackGeometry.push([stepLat, stepLon]);
  }
  const fallbackEta = Math.max(2, Math.round(backupDistance * 1.5)); // Approx 40 km/h baseline

  try {
    // Attempt public OSRM highway routing
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`
    );
    if (response.ok) {
      const data: any = await response.json();
      if (data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const routeDistanceKm = route.distance / 1000;
        const routeDurationMin = Math.max(2, Math.round(route.duration / 60));
        // map coordinates from [lon, lat] inside GeoJSON to [lat, lon] for Leaflet
        const rawGeometry: [number, number][] = route.geometry.coordinates.map(
          (coord: [number, number]) => [coord[1], coord[0]] as [number, number]
        );
        return {
          distanceKm: parseFloat(routeDistanceKm.toFixed(2)),
          etaMinutes: routeDurationMin,
          geometry: rawGeometry
        };
      }
    }
  } catch (err) {
    console.warn("OSRM error, reverting to Haversine fallback connection:", err);
  }

  // Fallback return
  return {
    distanceKm: parseFloat(backupDistance.toFixed(2)),
    etaMinutes: fallbackEta,
    geometry: fallbackGeometry
  };
}

async function startServer() {
  const app = express();
  const PORT = 3000;
  
  app.use(express.json());

  const httpServer = createHttpServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  // Socket Tracking Setup
  io.on("connection", (socket) => {
    console.log(`Socket client connected [ID: ${socket.id}]`);

    socket.on("join-ride", (rideId: string) => {
      socket.join(`ride_${rideId}`);
      console.log(`Client joined tracking room: ride_${rideId}`);
      // Send current state
      const ride = rides.get(rideId);
      if (ride) {
        socket.emit("ride-update", ride);
      }
    });

    socket.on("disconnect", () => {
      console.log(`Socket client disconnected [ID: ${socket.id}]`);
    });
  });

  // REST API Routes
  
  // 1. Get Live Driver Pool
  app.get("/api/drivers", (req, res) => {
    res.json({ success: true, drivers });
  });

  // 2. Clear Active Ride Simulation (admin controls)
  app.post("/api/rides/clear-all", (req, res) => {
    rides.clear();
    drivers.forEach(d => d.status = "idle");
    res.json({ success: true, message: "All passenger rides cleared." });
  });

  // 3. Estimate Price, Province, Distance and Route Points
  app.post("/api/rides/estimate", async (req, res) => {
    const { pickup_lat, pickup_lon, dest_lat, dest_lon } = req.body;
    
    if (!pickup_lat || !pickup_lon || !dest_lat || !dest_lon) {
      res.status(400).json({ success: false, error: "Deficient coordinates. Please specify both pickup and destination locations." });
      return;
    }

    const province_pickup = detectRwandaProvince(pickup_lat, pickup_lon);
    const province_dest = detectRwandaProvince(dest_lat, dest_lon);

    // Call routing engine
    const routingInfo = await getRoutePolyline(pickup_lat, pickup_lon, dest_lat, dest_lon);
    const price_rwf = calculatePriceRWF(routingInfo.distanceKm, province_pickup, province_dest);

    res.json({
      success: true,
      pickup_coords: [pickup_lat, pickup_lon],
      dest_coords: [dest_lat, dest_lon],
      province_pickup,
      province_dest,
      distance_km: routingInfo.distanceKm,
      price_rwf,
      eta_minutes: routingInfo.etaMinutes,
      geometry: routingInfo.geometry
    });
  });

  // 4. Create reservation
  app.post("/api/rides/create", async (req, res) => {
    const { 
      pickup_lat, pickup_lon, 
      dest_lat, dest_lon,
      passenger_name, passenger_phone,
      province_pickup, province_dest,
      distance_km, price_rwf,
      eta_minutes, route_geometry,
      booking_type,
      requested_driver_id,
      is_paid,
      payment_method
    } = req.body;

    if (!pickup_lat || !pickup_lon || !dest_lat || !dest_lon || !passenger_name || !passenger_phone) {
      res.status(400).json({ success: false, error: "Deficient information. Enter passenger credentials and routing bounds." });
      return;
    }

    // Assure unique tracking token
    const rideId = `RIDE-${Math.floor(100000 + Math.random() * 900000)}`;
    const trackingToken = `TRK-${Math.random().toString(36).substring(2, 12).toUpperCase()}`;

    // Select closest idle driver or requested driver
    let assignedDriver: Driver | null = null;
    if (requested_driver_id) {
      const match = drivers.find(d => d.id === requested_driver_id);
      if (match) {
        assignedDriver = match;
      }
    }

    if (!assignedDriver) {
      let minDistance = Infinity;
      drivers.forEach(d => {
        if (d.status === "idle") {
          const dist = getHaversineDistance(pickup_lat, pickup_lon, d.lat, d.lon);
          if (dist < minDistance) {
            minDistance = dist;
            assignedDriver = d;
          }
        }
      });
    }

    // If all drivers are busy or matching driver is busy, assign the first one anyway and restart its idle state
    if (!assignedDriver && drivers.length > 0) {
      assignedDriver = drivers[Math.floor(Math.random() * drivers.length)];
    }

    if (assignedDriver) {
      (assignedDriver as Driver).status = "busy";
    }

    const initialDriverLat = assignedDriver ? (assignedDriver as Driver).lat : (pickup_lat + 0.015);
    const initialDriverLon = assignedDriver ? (assignedDriver as Driver).lon : (pickup_lon + 0.015);
    
    // Calculate initial pickup ETA
    const distToPickup = getHaversineDistance(initialDriverLat, initialDriverLon, pickup_lat, pickup_lon);
    const initialPickupEta = Math.max(1, Math.round(distToPickup * 1.8));

    const newRide: Ride = {
      id: rideId,
      pickup_lat,
      pickup_lon,
      dest_lat,
      dest_lon,
      province_pickup: province_pickup || detectRwandaProvince(pickup_lat, pickup_lon),
      province_dest: province_dest || detectRwandaProvince(dest_lat, dest_lon),
      distance_km: typeof distance_km === "number" ? distance_km : parseFloat(distance_km) || getHaversineDistance(pickup_lat, pickup_lon, dest_lat, dest_lon),
      price_rwf: price_rwf || 1200,
      status: "assigned",
      passenger_name,
      passenger_phone,
      driver_id: assignedDriver ? (assignedDriver as Driver).id : null,
      tracking_token: trackingToken,
      driver_lat: initialDriverLat,
      driver_lon: initialDriverLon,
      eta_minutes: eta_minutes || 10,
      route_geometry: route_geometry && route_geometry.length > 0 ? route_geometry : [[pickup_lat, pickup_lon], [dest_lat, dest_lon]],
      createdAt: new Date().toISOString(),
      booking_type: booking_type || "me",
      pickup_eta_minutes: initialPickupEta,
      is_paid: !!is_paid,
      payment_method: payment_method || "momo"
    };

    rides.set(rideId, newRide);
    console.log(`Created Ride reservation: ${rideId}. Assigned driver ${newRide.driver_id}.`);

    // Notify immediately
    io.emit("ride-created", newRide);

    res.json({
      success: true,
      ride: newRide,
      driver: assignedDriver
    });
  });

  // 5. Fetch details of a single ride by token or ID (for public track page)
  app.get("/api/rides/track/:token", (req, res) => {
    const { token } = req.params;
    let foundRide: Ride | null = null;
    for (const [_, ride] of rides.entries()) {
      if (ride.tracking_token === token || ride.id === token) {
        foundRide = ride;
        break;
      }
    }

    if (!foundRide) {
      res.status(404).json({ success: false, error: "Tracking link expired, invalid, or completed." });
      return;
    }

    res.json({ success: true, ride: foundRide });
  });

  // 6. Operator Action REST Triggers: manually change simulation status
  app.post("/api/rides/update-status", (req, res) => {
    const { rideId, status } = req.body;
    const ride = rides.get(rideId);
    if (!ride) {
      res.status(404).json({ success: false, error: "Ride session not found." });
      return;
    }

    ride.status = status;
    
    // Broadcast status change
    io.to(`ride_${ride.id}`).emit("ride-update", ride);
    io.emit("global-ride-update", ride);

    // Emit specialized browser-notification triggers if certain states reached
    if (status === "arrived_at_pickup") {
      io.to(`ride_${ride.id}`).emit("notification-alert", {
        title: "Your Driver has Arrived!",
        message: `${drivers.find(d => d.id === ride.driver_id)?.name || "The driver"} has reached your pickup point.`
      });
    } else if (status === "tripping") {
      io.to(`ride_${ride.id}`).emit("notification-alert", {
        title: "Ride is underway",
        message: `Heading to ${ride.province_dest}. Enjoy your journey across Rwanda!`
      });
    } else if (status === "completed") {
      io.to(`ride_${ride.id}`).emit("notification-alert", {
        title: "Ride Completed",
        message: "You have arrived successfully at your destination!"
      });
      // Free driver
      if (ride.driver_id) {
        const d = drivers.find(dr => dr.id === ride.driver_id);
        if (d) d.status = "idle";
      }
    }

    res.json({ success: true, ride });
  });

  // 7. GET reviews list
  app.get("/api/reviews", (req, res) => {
    res.json({ success: true, reviews: reviewsList });
  });

  // 8. POST submit new review
  app.post("/api/reviews", (req, res) => {
    const { rideId, driverId, passengerName, rating, comment } = req.body;
    
    if (!driverId || !rating) {
      res.status(400).json({ success: false, error: "Missing required fields: driverId, rating" });
      return;
    }

    const newReview: Review = {
      id: `REV-${Math.floor(100 + Math.random() * 900)}`,
      rideId: rideId || "none",
      driverId,
      passengerName: passengerName || "Anonymous Rider",
      rating: Number(rating) || 5,
      comment: comment || "",
      createdAt: new Date().toISOString()
    };

    reviewsList.unshift(newReview);
    console.log(`New review submitted for driver ${driverId} by ${passengerName}: Rating ${rating}*`);

    // Broadcast new review update so others can see it in real-time
    io.emit("new-review", newReview);

    res.json({ success: true, review: newReview });
  });

  // Simulation Update Loop: drives drivers physically in real-time
  setInterval(() => {
    for (const [rideId, ride] of rides.entries()) {
      if (ride.status === "completed" || ride.status === "cancelled") {
        continue;
      }

      // 1. If assigned, update driver location to approach the pickup coordinate
      if (ride.status === "assigned" || ride.status === "en_route_to_pickup") {
        if (ride.status === "assigned") {
          ride.status = "en_route_to_pickup";
        }
        
        const distToPickup = getHaversineDistance(ride.driver_lat, ride.driver_lon, ride.pickup_lat, ride.pickup_lon);
        
        // Speed simulation: driver covers ~0.15 km every update interval
        if (distToPickup > 0.08) {
          const ratio = 0.1 / distToPickup; // move 100m towards pickup
          ride.driver_lat = ride.driver_lat + (ride.pickup_lat - ride.driver_lat) * Math.min(1, ratio);
          ride.driver_lon = ride.driver_lon + (ride.pickup_lon - ride.driver_lon) * Math.min(1, ratio);
          // Recalculate ETA (approx 35km/h)
          ride.eta_minutes = Math.max(1, Math.round(distToPickup * 1.8));
          ride.pickup_eta_minutes = ride.eta_minutes;
        } else {
          // Geofence auto-trigger arrival alert
          ride.status = "arrived_at_pickup";
          ride.driver_lat = ride.pickup_lat;
          ride.driver_lon = ride.pickup_lon;
          ride.eta_minutes = 0;
          ride.pickup_eta_minutes = 0;
          
          console.log(`Driver arrived at pickup for ride ${ride.id}. Emitting notifications.`);
          io.to(`ride_${ride.id}`).emit("ride-update", ride);
          io.to(`ride_${ride.id}`).emit("notification-alert", {
            title: "Your Driver has Arrived",
            message: `${drivers.find(d => d.id === ride.driver_id)?.name || 'Driver'} is waiting at the pickup location.`
          });
          io.emit("global-ride-update", ride);
        }
        io.to(`ride_${ride.id}`).emit("ride-update", ride);
      }

      // 2. If 'arrived_at_pickup', wait for user payment and start trip action
      else if (ride.status === "arrived_at_pickup") {
        if (ride.is_paid) {
          if (!ride.boarding_started_at) {
            ride.boarding_started_at = Date.now();
            console.log(`Pre-paid ride ${ride.id} arrived at pickup. Simulating automatic boarding...`);
          } else if (Date.now() - (ride.boarding_started_at || 0) > 4000) {
            ride.status = "tripping";
            console.log(`Auto starting ride trip for pre-paid ride ${ride.id}`);
            io.to(`ride_${ride.id}`).emit("ride-update", ride);
            io.to(`ride_${ride.id}`).emit("notification-alert", {
              title: "Pre-Paid Boarding Authorized!",
              message: "Since your fare was pre-paid, boarding has been authenticated and transit has commenced."
            });
            io.emit("global-ride-update", ride);
          }
        }
      }

      // 3. If tripping, progress driver along route geometry
      else if (ride.status === "tripping") {
        const geom = ride.route_geometry;
        if (geom && geom.length > 0) {
          // Find closest node inside route_geometry, move to next node in array
          let closestIdx = 0;
          let minD = Infinity;
          for (let idx = 0; idx < geom.length; idx++) {
            const d = getHaversineDistance(ride.driver_lat, ride.driver_lon, geom[idx][0], geom[idx][1]);
            if (d < minD) {
              minD = d;
              closestIdx = idx;
            }
          }

          // Advance along coordinates list
          const nextIdx = Math.min(geom.length - 1, closestIdx + 1);
          if (nextIdx < geom.length - 1) {
            ride.driver_lat = geom[nextIdx][0];
            ride.driver_lon = geom[nextIdx][1];
            
            // Recompute remaining cumulative distance along the geometry curve
            let remainingKm = 0;
            for (let i = nextIdx; i < geom.length - 1; i++) {
              remainingKm += getHaversineDistance(geom[i][0], geom[i][1], geom[i+1][0], geom[i+1][1]);
            }
            ride.eta_minutes = Math.max(1, Math.round(remainingKm * 1.5));
          } else {
            // Reached destination, auto complete
            ride.status = "completed";
            ride.driver_lat = ride.dest_lat;
            ride.driver_lon = ride.dest_lon;
            ride.eta_minutes = 0;
            
            if (ride.driver_id) {
              const d = drivers.find(dr => dr.id === ride.driver_id);
              if (d) d.status = "idle";
            }
            
            console.log(`Ride ${ride.id} completed. Emitting done status.`);
            io.to(`ride_${ride.id}`).emit("ride-update", ride);
            io.to(`ride_${ride.id}`).emit("notification-alert", {
              title: "Arrived at Destination",
              message: "Thank you for riding with Nyaruka Transit! Safe travels."
            });
            io.emit("global-ride-update", ride);
          }
        } else {
          // If no geometry, step-wise traverse directly towards destination
          const distToDest = getHaversineDistance(ride.driver_lat, ride.driver_lon, ride.dest_lat, ride.dest_lon);
          if (distToDest > 0.08) {
            const ratio = 0.15 / distToDest;
            ride.driver_lat = ride.driver_lat + (ride.dest_lat - ride.driver_lat) * Math.min(1, ratio);
            ride.driver_lon = ride.driver_lon + (ride.dest_lon - ride.driver_lon) * Math.min(1, ratio);
            ride.eta_minutes = Math.max(1, Math.round(distToDest * 1.8));
          } else {
            ride.status = "completed";
            ride.driver_lat = ride.dest_lat;
            ride.driver_lon = ride.dest_lon;
            ride.eta_minutes = 0;
            if (ride.driver_id) {
              const d = drivers.find(dr => dr.id === ride.driver_id);
              if (d) d.status = "idle";
            }
            io.to(`ride_${ride.id}`).emit("ride-update", ride);
            io.to(`ride_${ride.id}`).emit("notification-alert", {
              title: "Arrived at Destination",
              message: "Thank you for riding with Nyaruka! Safe travels."
            });
          }
        }
        io.to(`ride_${ride.id}`).emit("ride-update", ride);
      }
    }
  }, 4000); // 4 seconds tick intervals represent smooth continuous progression

  // Vite middleware for rendering react page
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Set the HTTP Server to listen on port 3000
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`[PASSENGER PORT: ${PORT}] Server running with websocket telemetry support.`);
  });
}

startServer().catch(err => {
  console.error("Express boot failure:", err);
});
