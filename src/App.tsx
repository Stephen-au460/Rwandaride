import React, { useState, useEffect, useRef } from "react";
import { 
  Navigation, 
  MapPin, 
  DollarSign, 
  Clock, 
  Phone, 
  User, 
  Share2, 
  Copy, 
  Check, 
  Bell, 
  Sparkles, 
  Activity, 
  HelpCircle,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Car,
  TrendingUp,
  Sliders,
  LogOut,
  Map as MapIcon,
  MapPinOff,
  Crosshair,
  ChevronRight,
  Star,
  ThumbsUp,
  MessageSquare,
  CreditCard
} from "lucide-react";
import L from "leaflet";
import { io, Socket } from "socket.io-client";

// Define TypeScript interfaces for Ride and Driver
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
  route_geometry: [number, number][];
  createdAt: string;
  booking_type?: "me" | "driver";
  pickup_eta_minutes?: number;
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

interface EstimateData {
  pickup_coords: [number, number];
  dest_coords: [number, number];
  province_pickup: string;
  province_dest: string;
  distance_km: number;
  price_rwf: number;
  eta_minutes: number;
  geometry: [number, number][];
}

// Quick travel landmarks for easy shortcut presets
const PRESET_LANDMARKS = [
  { name: "Nyabugogo Bus Park (Kigali)", lat: -1.9367, lon: 30.0441, province: "Kigali" },
  { name: "Kigali Town Centre (CBD)", lat: -1.9441, lon: 30.0619, province: "Kigali" },
  { name: "Kigali International Airport", lat: -1.9620, lon: 30.1332, province: "Kigali" },
  { name: "Musanze Town (North)", lat: -1.5000, lon: 29.6300, province: "Northern Province" },
  { name: "Rubavu Beach (West)", lat: -1.7001, lon: 29.2564, province: "Western Province" },
  { name: "Rwamagana Hub (East)", lat: -1.9489, lon: 30.4347, province: "Eastern Province" },
  { name: "Huye University (South)", lat: -2.5967, lon: 29.7397, province: "Southern Province" }
];

export default function App() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [activeTab, setActiveTab] = useState<"book" | "track" | "operator">("book");
  
  // Passenger Booking state
  const [pickup, setPickup] = useState<[number, number] | null>(null);
  const [destination, setDestination] = useState<[number, number] | null>(null);
  const [pickupAddress, setPickupAddress] = useState<string>("Click on map to drop pickup marker");
  const [destAddress, setDestAddress] = useState<string>("Click on map to drop destination");
  const [estimate, setEstimate] = useState<EstimateData | null>(null);
  const [loadingEstimate, setLoadingEstimate] = useState<boolean>(false);
  const [bookingName, setBookingName] = useState<string>("");
  const [bookingPhone, setBookingPhone] = useState<string>("");
  const [submittingBooking, setSubmittingBooking] = useState<boolean>(false);
  const [selectionMode, setSelectionMode] = useState<"pickup" | "dest">("pickup");

  // Custom multi-booking modes
  const [bookingType, setBookingType] = useState<"me" | "driver">("driver"); // Prefer "driver" so they can choose the registered driver details!
  const [requestedDriverId, setRequestedDriverId] = useState<string>("");
  const [preBookingStep, setPreBookingStep] = useState<"initial" | "notifying" | "accepted" | "paying">("initial");

  // Active tracking state
  const [trackingToken, setTrackingToken] = useState<string>("");
  const [trackedRide, setTrackedRide] = useState<Ride | null>(null);
  const [loadingTracking, setLoadingTracking] = useState<boolean>(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [driversList, setDriversList] = useState<Driver[]>([]);
  const [copied, setCopied] = useState<boolean>(false);

  // In-app Notification lists
  const [toasts, setToasts] = useState<{ id: string; title: string; desc: string; type: "success" | "warn" | "info" }[]>([]);

  // Leaflet Map Refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);

  // Browser Notification capability
  const [notificationsAllowed, setNotificationsAllowed] = useState<boolean>(false);

  // In-app checkout payment selection and booking review fields
  const [paymentMethod, setPaymentMethod] = useState<"momo" | "airtel" | "cash">("momo");
  const [paymentPhone, setPaymentPhone] = useState<string>("");
  const [paymentProcessing, setPaymentProcessing] = useState<boolean>(false);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>("");
  const [reviewTags, setReviewTags] = useState<string[]>([]);
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [allReviews, setAllReviews] = useState<any[]>([]);

  // Synthesize Text to Speech for urgent notifications
  const speakAnnouncement = (text: string) => {
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel(); // cancel any ongoing speech queue
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn("Speech synthesis error:", err);
      }
    }
  };

  // Trigger custom toast popups
  const showToast = (title: string, desc: string, type: "success" | "warn" | "info" = "info") => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    setToasts(prev => [...prev, { id, title, desc, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 6000);

    // Browser Notification API
    if (Notification.permission === "granted") {
      try {
        new Notification(title, { body: desc, icon: "/favicon.ico" });
      } catch (err) {
        console.warn("Unable to send browser notification:", err);
      }
    }
  };

  // Request browser Notification permissions
  const requestNotificationPermission = async () => {
    if ("Notification" in window) {
      const permission = await Notification.requestPermission();
      setNotificationsAllowed(permission === "granted");
      showToast("Notifications Enabled", "You will now receive arrival alerts in real-time.", "success");
    }
  };

  // Hook up Socket client connection
  useEffect(() => {
    const wsUrl = window.location.origin;
    const s = io(wsUrl);

    s.on("connect", () => {
      console.log("WebSocket client connected successfully.");
      setSocket(s);
    });

    s.on("ride-created", (ride: Ride) => {
      // If we are currently waiting for driver, let's track it
      showToast("Ride Reservation Registered", `Nearby driver has been dispatched. Track unit code: ${ride.id}`, "success");
    });

    s.on("global-ride-update", (ride: Ride) => {
      // Keep general drivers list updated
      fetchDrivers();
    });

    s.on("new-review", (newReview: any) => {
      setAllReviews(prev => {
        // Prevent duplicate loads
        if (prev.some(r => r.id === newReview.id)) return prev;
        return [newReview, ...prev];
      });
    });

    s.on("notification-alert", (data: { title: string; message: string }) => {
      showToast(data.title, data.message, "success");
    });

    s.on("disconnect", () => {
      console.log("WebSocket disconnected.");
    });

    return () => {
      s.disconnect();
    };
  }, []);

  // Sync specific tracked ride in real-time over the socket
  useEffect(() => {
    if (!socket || !trackedRide) return;

    // Join room for this ride
    socket.emit("join-ride", trackedRide.id);

    // Handle incoming telemetry updates for this ride
    const handleRideUpdate = (updatedRide: Ride) => {
      if (updatedRide.id === trackedRide.id) {
        setTrackedRide(updatedRide);
        
        // Notify if driver has arrived and we are viewing it
        if (updatedRide.status === "arrived_at_pickup" && trackedRide.status === "en_route_to_pickup") {
          const driverName = driversList.find(d => d.id === updatedRide.driver_id)?.name || "Your Nyaruka Transit partner";
          
          showToast(
            "Driver Arrived!", 
            `Your driver ${driverName} has reached the pickup location to collect you.`, 
            "success"
          );
          
          speakAnnouncement(`Attention! Your driver, ${driverName}, has arrived at the pickup location to collect you.`);
        }
      }
    };

    socket.on("ride-update", handleRideUpdate);

    return () => {
      socket.off("ride-update", handleRideUpdate);
    };
  }, [socket, trackedRide?.id, trackedRide?.status, driversList]);

  // Read URL params: Support public tracking links automatically!
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("track") || params.get("ride") || "";
    if (token) {
      setTrackingToken(token);
      setActiveTab("track");
      handleExecuteTracking(token);
    }
    fetchDrivers();
    fetchReviews();
  }, []);

  // Fetch Drivers pool stats
  const fetchDrivers = async () => {
    try {
      const r = await fetch("/api/drivers");
      const d = await r.json();
      if (d.success) {
        setDriversList(d.drivers);
      }
    } catch (err) {
      console.error("Drivers query error:", err);
    }
  };

  // Fetch Drivers feedback reviews
  const fetchReviews = async () => {
    try {
      const r = await fetch("/api/reviews");
      const d = await r.json();
      if (d.success) {
        setAllReviews(d.reviews);
      }
    } catch (err) {
      console.error("Reviews query error:", err);
    }
  };

  // Check and update permission state on load
  useEffect(() => {
    if ("Notification" in window) {
      setNotificationsAllowed(Notification.permission === "granted");
    }
  }, []);

  // Instantiate Leaflet Map exactly once on load
  useEffect(() => {
    if (!mapContainerRef.current || leafletMapRef.current) return;

    // Center of Rwanda (approx)
    const initialCenter: [number, number] = [-1.9441, 30.0619];
    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: 11,
      zoomControl: false,
      layers: [
        L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
          attribution: '&copy; OpenStreetMap contributors, Tiles style BY Humanitarian OpenStreetMap'
        })
      ]
    });

    L.control.zoom({ position: "topright" }).addTo(map);
    leafletMapRef.current = map;

    // Handle map click
    map.on("click", (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      setCoordsFromMapClick(lat, lng);
    });

    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

  // Update map layer markings upon changes of state
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;

    // Ensure pickup marker is set
    if (pickup) {
      const pickupHtml = `
        <div class="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-500 text-white shadow-lg border-2 border-white transform transition-transform animate-bounce">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-map-pin"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>`;
      const pickupIcon = L.divIcon({
        html: pickupHtml,
        className: "custom-div-icon",
        iconSize: [32, 32],
        iconAnchor: [16, 32]
      });

      if (pickupMarkerRef.current) {
        pickupMarkerRef.current.setLatLng(pickup);
      } else {
        pickupMarkerRef.current = L.marker(pickup, { icon: pickupIcon }).addTo(map);
      }
    } else {
      if (pickupMarkerRef.current) {
        pickupMarkerRef.current.remove();
        pickupMarkerRef.current = null;
      }
    }

    // Ensure destination marker is set
    if (destination) {
      const destHtml = `
        <div class="flex items-center justify-center h-8 w-8 rounded-full bg-rose-500 text-white shadow-lg border-2 border-white transform transition-transform animate-pulse">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-navigation"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
        </div>`;
      const destIcon = L.divIcon({
        html: destHtml,
        className: "custom-div-icon",
        iconSize: [32, 32],
        iconAnchor: [16, 32]
      });

      if (destMarkerRef.current) {
        destMarkerRef.current.setLatLng(destination);
      } else {
        destMarkerRef.current = L.marker(destination, { icon: destIcon }).addTo(map);
      }
    } else {
      if (destMarkerRef.current) {
        destMarkerRef.current.remove();
        destMarkerRef.current = null;
      }
    }

    // Draw routing geometry Polyline
    if (estimate && estimate.geometry && estimate.geometry.length > 0) {
      if (routePolylineRef.current) {
        routePolylineRef.current.setLatLngs(estimate.geometry);
      } else {
        routePolylineRef.current = L.polyline(estimate.geometry, {
          color: "#10b981", // elegant emerald-500
          weight: 5,
          opacity: 0.8,
          lineJoin: "round"
        }).addTo(map);
      }
      // Fit bounds to display both markers cleanly
      const bounds = L.latLngBounds(estimate.geometry);
      map.fitBounds(bounds, { padding: [50, 50] });
    } else {
      if (routePolylineRef.current) {
        routePolylineRef.current.remove();
        routePolylineRef.current = null;
      }
    }
  }, [pickup, destination, estimate]);

  // Handle active tracked ride telemetry updates to map markup
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map || !trackedRide) return;

    // Telemetry updates layout bounds
    const pCoords: [number, number] = [trackedRide.pickup_lat, trackedRide.pickup_lon];
    const dCoords: [number, number] = [trackedRide.dest_lat, trackedRide.dest_lon];
    const drCoords: [number, number] = [trackedRide.driver_lat, trackedRide.driver_lon];

    // Set pickup marker on tracking
    const pickupHtml = `
      <div class="flex items-center justify-center h-7 w-7 rounded-full bg-emerald-600 text-white shadow shadow-white border border-white">
        <span class="text-[10px] font-extrabold uppercase font-mono">P</span>
      </div>`;
    const pIcon = L.divIcon({ html: pickupHtml, className: "", iconSize: [28, 28], iconAnchor: [14, 28] });
    
    if (pickupMarkerRef.current) {
      pickupMarkerRef.current.setLatLng(pCoords);
    } else {
      pickupMarkerRef.current = L.marker(pCoords, { icon: pIcon }).addTo(map);
    }

    // Set destination marker on tracking
    const destHtml = `
      <div class="flex items-center justify-center h-7 w-7 rounded-full bg-rose-600 text-white shadow shadow-white border border-white">
        <span class="text-[10px] font-extrabold uppercase font-mono">D</span>
      </div>`;
    const dIcon = L.divIcon({ html: destHtml, className: "", iconSize: [28, 28], iconAnchor: [14, 28] });
    
    if (destMarkerRef.current) {
      destMarkerRef.current.setLatLng(dCoords);
    } else {
      destMarkerRef.current = L.marker(dCoords, { icon: dIcon }).addTo(map);
    }

    // Draw active driver location marker
    const driverHtml = `
      <div class="relative flex items-center justify-center h-10 w-10">
        <span class="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping"></span>
        <div class="relative h-7 w-7 rounded-full bg-slate-900 border-2 border-emerald-400 text-white flex items-center justify-center shadow-md">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="animate-pulse"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
      </div>`;
    const drIcon = L.divIcon({ html: driverHtml, className: "", iconSize: [40, 40], iconAnchor: [20, 20] });

    if (driverMarkerRef.current) {
      driverMarkerRef.current.setLatLng(drCoords);
    } else {
      driverMarkerRef.current = L.marker(drCoords, { icon: drIcon }).addTo(map);
    }

    // Draw live tracking path
    if (trackedRide.route_geometry && trackedRide.route_geometry.length > 0) {
      if (routePolylineRef.current) {
        routePolylineRef.current.setLatLngs(trackedRide.route_geometry);
      } else {
        routePolylineRef.current = L.polyline(trackedRide.route_geometry, {
          color: "#3b82f6", // Vibrant blue representation
          weight: 4,
          opacity: 0.7
        }).addTo(map);
      }
    }

    // Dynamically adjust view bounds to wrap the driver & active waypoint target
    const currentLocs = [pCoords, dCoords, drCoords];
    const bounds = L.latLngBounds(currentLocs);
    map.fitBounds(bounds, { padding: [60, 60], maxZoom: 14 });

  }, [trackedRide]);

  // Set coordinates based on selection mode
  const setCoordsFromMapClick = async (lat: number, lon: number) => {
    // Round for clean coordinate UI presentation (6 decimals is ~11cm resolution)
    const roundedLat = parseFloat(lat.toFixed(6));
    const roundedLon = parseFloat(lon.toFixed(6));

    if (activeTab === "book") {
      if (selectionMode === "pickup") {
        setPickup([roundedLat, roundedLon]);
        setPickupAddress(`Map Location Code: (${roundedLat}, ${roundedLon})`);
        
        // Let's fire estimate calculation if destination was also set
        if (destination) {
          triggerEstimate([roundedLat, roundedLon], destination);
        } else {
          // Auto switch selection modes to destination to stream line UX!
          setSelectionMode("dest");
        }
      } else {
        setDestination([roundedLat, roundedLon]);
        setDestAddress(`Map Location Code: (${roundedLat}, ${roundedLon})`);
        
        if (pickup) {
          triggerEstimate(pickup, [roundedLat, roundedLon]);
        }
      }
    } else {
      showToast("Operation Blocked", "Please switch back to the 'Book a Ride' portal tab to set custom pickup coordinates.", "warn");
    }
  };

  // Preset location triggers
  const choosePresetLandmark = (landmark: typeof PRESET_LANDMARKS[0], type: "pickup" | "dest") => {
    const coords: [number, number] = [landmark.lat, landmark.lon];
    if (type === "pickup") {
      setPickup(coords);
      setPickupAddress(landmark.name);
      if (destination) {
        triggerEstimate(coords, destination);
      } else {
        setSelectionMode("dest");
      }
    } else {
      setDestination(coords);
      setDestAddress(landmark.name);
      if (pickup) {
        triggerEstimate(pickup, coords);
      }
    }

    // Center map around choice
    leafletMapRef.current?.setView(coords, 12);
    showToast("Selected Landmark", `Dropped ${type} pin on ${landmark.name}`, "info");
  };

  // Uses browser geolocation or central mock coordinates
  const handleUseMyLocation = () => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
          setPickup(coords);
          setPickupAddress("My Current Geolocation (Browser)");
          if (destination) {
            triggerEstimate(coords, destination);
          } else {
            setSelectionMode("dest");
          }
          leafletMapRef.current?.setView(coords, 13);
          showToast("Location Secured", "Auto set pickup point to your device's GPS signal.", "success");
        },
        (err) => {
          // Standard backup center
          const kigaliCenter: [number, number] = [-1.9441, 30.0619];
          setPickup(kigaliCenter);
          setPickupAddress("Kigali City Center (Mock GPS signal)");
          if (destination) {
            triggerEstimate(kigaliCenter, destination);
          } else {
            setSelectionMode("dest");
          }
          leafletMapRef.current?.setView(kigaliCenter, 13);
          showToast("Location Warning", "GPS signal blocked, default set to Kigali Town CBD center.", "warn");
        }
      );
    } else {
      showToast("Access Error", "Browser geolocation capability unavailable.", "warn");
    }
  };

  // Call Server-side API to calculate route estimation
  const triggerEstimate = async (pCoords: [number, number], dCoords: [number, number]) => {
    setLoadingEstimate(true);
    setPreBookingStep("initial"); // Reset to stage 1
    try {
      const response = await fetch("/api/rides/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pickup_lat: pCoords[0],
          pickup_lon: pCoords[1],
          dest_lat: dCoords[0],
          dest_lon: dCoords[1]
        })
      });

      const resData = await response.json();
      if (resData.success) {
        setEstimate(resData);
      } else {
        showToast("Routing Error", resData.error || "Failed to calculate route price.", "warn");
      }
    } catch (err) {
      showToast("Server Timeout", "Could not reach routing pricing handler.", "warn");
    } finally {
      setLoadingEstimate(false);
    }
  };

  // Move to Step 3: Paying
  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingName.trim() || !bookingPhone.trim()) {
      showToast("Credentials Missing", "Please input passenger name and contact phone number.", "warn");
      return;
    }
    // Populate payment phone if empty
    if (!paymentPhone.trim()) {
      setPaymentPhone(bookingPhone);
    }
    setPreBookingStep("paying");
    speakAnnouncement(`Details saved. Please choose your payment method to complete the journey prepayment of ${estimate?.price_rwf || 1200} Rwandan francs.`);
  };

  // Confirm reservation submit flow with integrated Pre-payment
  const handleConfirmReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickup || !destination || !estimate) {
      showToast("Booking Blocked", "Please verify pickup and destination inputs first.", "warn");
      return;
    }
    if (!bookingName.trim() || !bookingPhone.trim()) {
      showToast("Credentials Missing", "Please input passenger name and contact phone number.", "warn");
      return;
    }

    setSubmittingBooking(true);
    setPaymentProcessing(true);
    showToast("Processing Prepayment", `Requesting ${estimate.price_rwf.toLocaleString()} RWF payment via ${paymentMethod === "momo" ? "MTN MoMo" : paymentMethod === "airtel" ? "Airtel Money" : "Cash handhold"}...`, "info");
    speakAnnouncement(`Initiating secure payment authorization of ${estimate.price_rwf} Rwandan francs before driver dispatch.`);

    // Simulate 2 seconds Telco network prompt authorization delay
    setTimeout(async () => {
      try {
        const response = await fetch("/api/rides/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pickup_lat: pickup[0],
            pickup_lon: pickup[1],
            dest_lat: destination[0],
            dest_lon: destination[1],
            passenger_name: bookingName,
            passenger_phone: bookingPhone,
            province_pickup: estimate.province_pickup,
            province_dest: estimate.province_dest,
            distance_km: estimate.distance_km,
            price_rwf: estimate.price_rwf,
            eta_minutes: estimate.eta_minutes,
            route_geometry: estimate.geometry,
            booking_type: bookingType,
            requested_driver_id: bookingType === "driver" ? requestedDriverId : "",
            is_paid: true,
            payment_method: paymentMethod
          })
        });

        const data = await response.json();
        setPaymentProcessing(false);
        setSubmittingBooking(false);

        if (data.success) {
          showToast("Payment & Booking Confirmed!", `Successfully paid RWF ${estimate.price_rwf.toLocaleString()}. Assigned motor partner: ${data.driver?.name || "Kigali Cab"}`, "success");
          speakAnnouncement("Payment accepted and transaction verified. Dispatching transport partner immediately. Track your driver in real-time.");
          setTrackedRide(data.ride);
          setTrackingToken(data.ride.tracking_token);
          
          // Redirect tabs and initiate active stream
          setActiveTab("track");
          
          // Reset booking form bounds
          setPickup(null);
          setDestination(null);
          setEstimate(null);
          setBookingName("");
          setBookingPhone("");
          setRequestedDriverId("");
          setPreBookingStep("initial");
        } else {
          showToast("Booking Failure", data.error || "Server rejected transaction.", "warn");
        }
      } catch (err: any) {
        setPaymentProcessing(false);
        setSubmittingBooking(false);
        console.error("Booking failed:", err);
        showToast("Network Failure", `Cannot broadcast passenger dispatch parameters: ${err?.message || err}`, "warn");
      }
    }, 2000);
  };

  const handleTellDriverPickup = () => {
    if (!pickup || !destination || !estimate) {
      showToast("Booking Blocked", "Please verify pickup and destination inputs first.", "warn");
      return;
    }

    // Identify registered driver details
    const assignedDriver = requestedDriverId 
      ? driversList.find(d => d.id === requestedDriverId) 
      : driversList.find(d => d.status === "idle") || driversList[0];

    const driverName = assignedDriver ? assignedDriver.name : "Nyaruka Transit Partner";
    const driverEmail = assignedDriver ? assignedDriver.email : "dispatch@nyarukabus.rw";

    setPreBookingStep("notifying");
    showToast("Notifying Driver", `Sharing coordinates with ${driverName} (${driverEmail})...`, "info");
    speakAnnouncement(`Sharing coordinates with registered partner ${driverName}. Please await customer pickup confirmation.`);

    setTimeout(() => {
      setPreBookingStep("accepted");
      showToast("Pickup Accepted!", `Driver ${driverName} accepts your pickup coordinate!`, "success");
      speakAnnouncement(`Pickup accepted by ${driverName}! Please input your registration name and phone number to complete reservation.`);
    }, 3000);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackedRide) return;

    setPaymentProcessing(true);
    showToast("Processing Payment", `Requesting ${trackedRide.price_rwf.toLocaleString()} RWF payment via ${paymentMethod === "momo" ? "MTN MoMo" : paymentMethod === "airtel" ? "Airtel Money" : "Cash"}...`, "info");
    speakAnnouncement(`Initiating ${paymentMethod === "momo" ? "MTN Mobile Money" : paymentMethod === "airtel" ? "Airtel Money" : "Cash"} transaction for ${trackedRide.price_rwf} Rwandan francs.`);

    setTimeout(async () => {
      try {
        const response = await fetch("/api/rides/update-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rideId: trackedRide.id, status: "tripping" })
        });
        const data = await response.json();
        setPaymentProcessing(false);
        if (data.success) {
          setTrackedRide(data.ride);
          showToast("Payment Successful!", "Transit initiated safely.", "success");
          speakAnnouncement("Payment accepted. Boarding complete. Commencing trip transit now!");
        } else {
          showToast("Payment Failed", data.error || "Telco network timed out.", "warn");
        }
      } catch (err) {
        setPaymentProcessing(false);
        showToast("Payment Error", "Network error completing invoice.", "warn");
      }
    }, 2000);
  };

  const handleFastForwardDestination = async () => {
    if (!trackedRide) return;
    try {
      const response = await fetch("/api/rides/update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rideId: trackedRide.id, status: "completed" })
      });
      const data = await response.json();
      if (data.success) {
        setTrackedRide(data.ride);
        showToast("Destination Reached", "You have arrived successfully at your destination!", "success");
        speakAnnouncement("Welcome to your destination. Thank you for riding with Nyaruka! Please leave us a review!");
      }
    } catch (err) {
      showToast("Warp Error", "Failed to update trip status.", "warn");
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackedRide) return;

    setSubmittingReview(true);
    const driverId = trackedRide.driver_id || "DRV-101";
    const commentFull = reviewTags.length > 0 
      ? `[${reviewTags.join(", ")}] ${reviewComment}`.trim()
      : reviewComment.trim();

    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId: trackedRide.id,
          driverId,
          passengerName: trackedRide.passenger_name || "Stephen Jada",
          rating: reviewRating,
          comment: commentFull || "Excellent and professional travel partner."
        })
      });

      const data = await response.json();
      setSubmittingReview(false);
      if (data.success) {
        showToast("Review Submitted", "Thank you for sharing your ride review with Rwanda Transit!", "success");
        speakAnnouncement("Thank you for your review. Safe travels across Kigali!");
        setReviewComment("");
        setReviewRating(5);
        setReviewTags([]);
        fetchReviews();
      } else {
        showToast("Review Failed", data.error || "Failed to submit feedback.", "warn");
      }
    } catch (err) {
      setSubmittingReview(false);
      showToast("Review Error", "Unable to establish network connection.", "warn");
    }
  };

  // Run lookup for tracking token
  const handleExecuteTracking = async (tokenInput: string) => {
    if (!tokenInput.trim()) return;
    setLoadingTracking(true);
    setTrackingError(null);
    try {
      const resp = await fetch(`/api/rides/track/${tokenInput}`);
      const d = await resp.json();
      if (d.success) {
        setTrackedRide(d.ride);
        showToast("Active Stream Sync", `Tracking telemetry for ${d.ride.id} loaded.`, "success");
      } else {
        setTrackingError(d.error || "Ride tracking details not active or completed.");
      }
    } catch (err) {
      setTrackingError("Unable to dial database connection.");
    } finally {
      setLoadingTracking(false);
    }
  };

  // Copy tracking URL to easily simulate multiple browser views
  const handleShareTrackingLink = () => {
    if (!trackedRide) return;
    const path = `${window.location.origin}${window.location.pathname}?track=${trackedRide.tracking_token}`;
    navigator.clipboard.writeText(path).then(() => {
      setCopied(true);
      showToast("Copied Link!", "Shareable track link copied. Anyone can open with zero log-in.", "success");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Call operator backend to manually force ride state simulation progress
  const triggerOperatorOverride = async (targetId: string, customStatus: string) => {
    try {
      const r = await fetch("/api/rides/update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rideId: targetId, status: customStatus })
      });
      const d = await r.json();
      if (d.success) {
        // Feed updated states back into tracking panel if tracked
        if (trackedRide && trackedRide.id === targetId) {
          setTrackedRide(d.ride);
        }
        showToast("Status Override", `Warped status state safely to: ${customStatus}`, "success");
        fetchDrivers();
      }
    } catch (err) {
      showToast("Override Error", "Unable to transmit operator commands.", "warn");
    }
  };

  // Clear overall in-memory variables to reset database state
  const resetEntireDb = async () => {
    try {
      const r = await fetch("/api/rides/clear-all", { method: "POST" });
      const d = await r.json();
      if (d.success) {
        setTrackedRide(null);
        setEstimate(null);
        setPickup(null);
        setDestination(null);
        showToast("System Reset Completed", "Cleared reservation logs and freed active fleet telemetry.", "warn");
        fetchDrivers();
      }
    } catch (err) {
      showToast("Action Failure", "System clear timeout.", "warn");
    }
  };

  // Visual status label builder
  const getStatusBadge = (status: string) => {
    switch (status) {
      case "requested": return "bg-orange-100 text-orange-900 border-orange-200 border";
      case "assigned": return "bg-amber-100 text-amber-950 border-amber-200 border";
      case "en_route_to_pickup": return "bg-blue-100 text-blue-900 border-blue-200 border";
      case "arrived_at_pickup": return "bg-emerald-100 text-emerald-950 border-emerald-200 border animate-pulse";
      case "tripping": return "bg-teal-100 text-teal-950 border-teal-200 border";
      case "completed": return "bg-slate-100 text-slate-800 border-slate-200 border";
      default: return "bg-slate-100 text-slate-900 border border-slate-200";
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row h-screen overflow-hidden">
      
      {/* Dynamic Toast Center floating containers */}
      <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className="pointer-events-auto bg-white border border-slate-100 p-4 rounded-xl shadow-xl flex gap-3 transition-transform duration-300 drop-shadow-md">
            <div>
              {t.type === "success" && <div className="h-5 w-5 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center p-1"><Check className="h-4.5 w-4.5 font-bold" /></div>}
              {t.type === "warn" && <div className="h-5 w-5 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center p-1"><AlertCircle className="h-4.5 w-4.5" /></div>}
              {t.type === "info" && <div className="h-5 w-5 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center p-1"><Sparkles className="h-4.5 w-4.5" /></div>}
            </div>
            <div className="flex-1">
              <h4 className="text-xs font-bold text-slate-900 leading-tight">{t.title}</h4>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5 leading-normal">{t.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {/* LEFT SIDE PANEL: Functional Operations card board panel */}
      <div className="w-full md:w-[460px] bg-white border-r border-slate-200 flex flex-col h-1/2 md:h-full shrink-0 z-40 relative shadow-lg">
        
        {/* Hub Header Block */}
        <div className="bg-slate-900 text-white p-4 shrink-0 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500 text-slate-950 font-bold flex items-center justify-center">
              <Navigation className="h-5 w-5 animate-spin-slow" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight">NYARUKA</h1>
              <p className="text-[10px] uppercase font-bold tracking-wider text-emerald-400">Transit & Dispatch Hub</p>
            </div>
          </div>

          <button 
            type="button"
            onClick={requestNotificationPermission}
            className={`cursor-pointer group relative p-1.5 rounded-lg border flex items-center justify-center transition-colors ${notificationsAllowed ? 'border-emerald-500/30 bg-emerald-950 text-emerald-400' : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white'}`}
            title="Enable push alert notifications"
          >
            <Bell className="h-4 w-4" />
            {!notificationsAllowed && (
              <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-rose-500"></span>
            )}
          </button>
        </div>

        {/* Tab Selection Row */}
        <div className="bg-slate-100 p-1 border-b border-slate-200 shrink-0 grid grid-cols-3 gap-1">
          <button
            onClick={() => setActiveTab("book")}
            className={`py-2 text-[11px] font-bold rounded-lg cursor-pointer transition-all flex flex-col items-center gap-1 ${activeTab === "book" ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:bg-slate-200'}`}
          >
            <MapIcon className="h-4 w-4" />
            <span>Book Ride</span>
          </button>
          
          <button
            onClick={() => setActiveTab("track")}
            className={`py-2 text-[11px] font-bold rounded-lg cursor-pointer transition-all flex flex-col items-center gap-1 ${activeTab === "track" ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:bg-slate-200'}`}
          >
            <Activity className="h-4 w-4" />
            <span>Live Track</span>
          </button>
          
          <button
            onClick={() => setActiveTab("operator")}
            className={`py-2 text-[11px] font-bold rounded-lg cursor-pointer transition-all flex flex-col items-center gap-1 ${activeTab === "operator" ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:bg-slate-200'}`}
          >
            <Sliders className="h-4 w-4" />
            <span>Sim Console</span>
          </button>
        </div>

        {/* Dynamic Tab Body Container */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col">
          
          {/* TAB 1: PASSENGER BOOKING WORKFLOW */}
          {activeTab === "book" && (
            <div className="flex flex-col flex-1">
              <div className="mb-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Step 1</span>
                <h2 className="text-sm font-extrabold text-slate-900">Coordinate Pick Up & Destination</h2>
                <p className="text-[11px] text-slate-500 leading-normal mt-1">
                  Click directly on the map coordinates to drop pickup or destination marks, or tap quick preset cities below.
                </p>
              </div>

              {/* Selection Coords Controller */}
              <div className="grid grid-cols-2 gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setSelectionMode("pickup")}
                  className={`p-2.5 rounded-xl border-2 text-left cursor-pointer transition-all ${selectionMode === "pickup" ? 'border-emerald-500 bg-emerald-50/20' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                    <span className="text-[10px] font-extrabold uppercase text-emerald-800">Set Pickup</span>
                  </div>
                  <p className="text-[11px] text-slate-600 font-semibold truncate leading-normal">
                    {pickup ? `${pickup[0]}, ${pickup[1]}` : "Awaiting selection"}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectionMode("dest")}
                  className={`p-2.5 rounded-xl border-2 text-left cursor-pointer transition-all ${selectionMode === "dest" ? 'border-rose-500 bg-rose-50/20' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse"></span>
                    <span className="text-[10px] font-extrabold uppercase text-rose-800">Set Destination</span>
                  </div>
                  <p className="text-[11px] text-slate-600 font-semibold truncate leading-normal">
                    {destination ? `${destination[0]}, ${destination[1]}` : "Awaiting selection"}
                  </p>
                </button>
              </div>

              {/* Geolocation Button */}
              <button
                type="button"
                onClick={handleUseMyLocation}
                className="w-full mb-4 bg-emerald-600 hover:bg-emerald-700 text-white py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-600/10 transition-colors"
              >
                <Crosshair className="h-4 w-4" />
                <span>Use My Location (Automatic GPS)</span>
              </button>

              {/* Preset location list panel */}
              <div className="mb-4">
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 block uppercase mb-2">Rwanda Quick Selection Shortcuts</span>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_LANDMARKS.map(land => (
                    <div key={land.name} className="flex border border-slate-200 rounded-lg overflow-hidden bg-white text-[10px] font-bold text-slate-700 shadow-sm">
                      <button
                        type="button"
                        onClick={() => choosePresetLandmark(land, "pickup")}
                        className="px-2 py-1 pr-1 bg-emerald-50 text-emerald-900 border-r border-slate-200 hover:bg-emerald-100 cursor-pointer transition-colors"
                        title="Set as pickup point"
                      >
                        P
                      </button>
                      <span className="px-2 py-1 bg-slate-50 border-r border-slate-200 select-none text-[9px]">
                        {land.name.split(" ")[0]}
                      </span>
                      <button
                        type="button"
                        onClick={() => choosePresetLandmark(land, "dest")}
                        className="px-2 py-1 pl-1 bg-rose-50 text-rose-900 hover:bg-rose-100 cursor-pointer transition-colors"
                        title="Set as destination point"
                      >
                        D
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Estimation Route Pricing Details */}
              {estimate && (
                <div className="bg-slate-900 text-slate-100 rounded-xl p-4 mb-4 border border-slate-800 relative shadow-inner overflow-hidden">
                  <div className="absolute right-3 top-3 opacity-15">
                    <TrendingUp className="h-[70px] w-[70px]" />
                  </div>
                  
                  <div className="border-b border-slate-800 pb-2 mb-3 flex items-center justify-between">
                    <span className="text-[9px] font-extrabold text-emerald-400 uppercase tracking-widest leading-none">Price Routing Estimate</span>
                    <div className="bg-emerald-950 text-emerald-400 font-semibold px-2 py-0.5 rounded text-[9px] uppercase tracking-wider leading-none">
                      {estimate.province_pickup === "Kigali" && estimate.province_dest !== "Kigali" ? 'Kigali ⇄ Province (Premium)' : 'Standard Intra-Province'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase block">Distance Route</span>
                      <span className="text-sm font-sans font-extrabold font-mono text-white">{estimate.distance_km} KM</span>
                    </div>
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase block">Routing ETA</span>
                      <span className="text-sm font-sans font-extrabold font-mono text-white">{estimate.eta_minutes} Min</span>
                    </div>
                  </div>

                  <div className="border-t border-slate-800 pt-3 flex justify-between items-center">
                    <div>
                      <span className="text-[9px] text-slate-400 uppercase block">Detected Province Crossings</span>
                      <span className="text-[10px] text-emerald-300 font-bold leading-none">{estimate.province_pickup} ⇄ {estimate.province_dest}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] text-slate-400 uppercase block">Total Price</span>
                      <span className="text-sm font-mono font-extrabold text-white text-emerald-400 p-1.5 rounded-lg bg-emerald-950/40 border border-emerald-900/40">{estimate.price_rwf.toLocaleString()} RWF</span>
                    </div>
                  </div>

                  <p className="text-[9px] text-slate-500 italic mt-3 bg-slate-950/40 p-2 rounded border border-slate-800/40 leading-normal">
                    * {estimate.province_pickup === "Kigali" && estimate.province_dest !== "Kigali" 
                      ? "Rate policy: 51.8 RWF/km due to crossing between Kigali and another province." 
                      : "Rate policy: 41.8 RWF/km (all pickup and destination bounds inside same province / intra-provinces without Kigali)."}
                  </p>
                </div>
              )}

              {/* Confirm Registration submit Form */}
              {pickup && destination && estimate ? (
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 flex flex-col gap-3 mt-auto shadow-inner">
                  
                  {preBookingStep === "initial" && (
                    <div className="flex flex-col gap-3">
                      <div className="border bg-white rounded-xl p-2.5 border-slate-200">
                        <span className="text-[10px] font-extrabold text-slate-400 block uppercase tracking-wider mb-2 px-0.5">Step 1: Choose Registered Driver to Ping</span>
                        
                        <div className="flex flex-col gap-2 max-h-[170px] overflow-y-auto pr-1">
                          {driversList.map(drv => {
                            const isSelected = requestedDriverId === drv.id || (!requestedDriverId && drv.id === driversList[0]?.id);
                            const drvReviews = allReviews.filter(r => r.driverId === drv.id);
                            const avgRating = drvReviews.length > 0 
                              ? (drvReviews.reduce((sum, r) => sum + r.rating, 0) / drvReviews.length).toFixed(1)
                              : null;

                            return (
                              <button
                                type="button"
                                key={drv.id}
                                disabled={drv.status === "busy"}
                                onClick={() => setRequestedDriverId(drv.id)}
                                className={`w-full rounded-lg p-2.5 text-left transition-all border outline-none cursor-pointer ${
                                  drv.status === "busy"
                                    ? "opacity-40 bg-slate-100 border-slate-200 cursor-not-allowed"
                                    : isSelected
                                      ? "bg-slate-900 border-amber-600 text-white shadow-sm ring-1 ring-amber-500/30"
                                      : "bg-white border-slate-200 text-slate-800 hover:border-slate-300"
                                }`}
                              >
                                <div className="flex items-center justify-between text-[11px] font-extrabold mb-1">
                                  <span className={isSelected ? "text-amber-400 font-extrabold" : "text-slate-800"}>
                                    {drv.name} {isSelected && "🎯"}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {avgRating && (
                                      <span className="text-[8px] font-black text-amber-500 bg-amber-500/15 py-0.5 px-1.5 rounded flex items-center gap-0.5">
                                        ★ {avgRating} ({drvReviews.length})
                                      </span>
                                    )}
                                    <span className={`text-[8px] font-mono uppercase px-1.5 py-0.5 rounded ${drv.status === "busy" ? "bg-red-100 text-red-700" : isSelected ? "bg-emerald-950 text-emerald-300" : "bg-emerald-50 text-emerald-700"}`}>
                                      {drv.status === "busy" ? "Busy" : "Online"}
                                    </span>
                                  </div>
                                </div>
                                
                                <span className={`text-[10px] block font-mono ${isSelected ? "text-slate-300 font-medium" : "text-slate-500 font-medium"}`}>
                                  📧 {drv.email}
                                </span>
                                <span className={`text-[9px] block mt-0.5 ${isSelected ? "text-slate-400 font-medium" : "text-slate-400 font-medium"}`}>
                                  🚙 {drv.vehicle} • {drv.phone}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleTellDriverPickup}
                        className="w-full cursor-pointer bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs py-2.5 rounded-lg shadow-md transition-colors uppercase tracking-wider flex items-center justify-center gap-2 mt-1"
                      >
                        <span>Tell him my pickup 🚀</span>
                      </button>
                    </div>
                  )}

                  {preBookingStep === "notifying" && (
                    <div className="bg-white border border-rose-100 rounded-xl p-5 text-center flex flex-col items-center gap-3">
                      <div className="relative flex items-center justify-center">
                        <div className="absolute animate-ping h-8 w-8 rounded-full bg-amber-500 opacity-20" />
                        <div className="h-10 w-10 rounded-full bg-amber-50 border border-amber-500 flex items-center justify-center">
                          <span className="animate-spin h-5 w-5 border-2 border-amber-600 border-t-transparent rounded-full" />
                        </div>
                      </div>
                      
                      <div>
                        <h4 className="text-xs font-extrabold text-amber-700 uppercase tracking-wider">Sending Coordinates</h4>
                        <p className="text-[11px] text-slate-600 mt-1">
                          Notifying {requestedDriverId ? driversList.find(d => d.id === requestedDriverId)?.name : driversList[0]?.name} of your pickup geolocation...
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                          Registered systems ID: {requestedDriverId ? driversList.find(d => d.id === requestedDriverId)?.id : driversList[0]?.id} ({requestedDriverId ? driversList.find(d => d.id === requestedDriverId)?.email : driversList[0]?.email})
                        </p>
                      </div>
                      
                      <span className="text-[9px] text-amber-600 font-mono animate-pulse">
                        Waiting for driver approval...
                      </span>
                    </div>
                  )}

                  {preBookingStep === "accepted" && (
                    <form onSubmit={handleProceedToPayment} className="flex flex-col gap-3">
                      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-col gap-1 shadow-sm">
                        <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-emerald-800 uppercase tracking-wider">
                          <span className="h-4 w-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[9px] shrink-0">✓</span>
                          <span>Pickup Accepted!</span>
                        </div>
                        <p className="text-[11px] text-slate-700 font-semibold leading-normal">
                          {requestedDriverId ? driversList.find(d => d.id === requestedDriverId)?.name : driversList[0]?.name} ({requestedDriverId ? driversList.find(d => d.id === requestedDriverId)?.email : driversList[0]?.email}) accepted your coordinate bounds!
                        </p>
                        <p className="text-[9px] text-slate-500 font-mono leading-none">
                          Vehicle code: {requestedDriverId ? driversList.find(d => d.id === requestedDriverId)?.vehicle : driversList[0]?.vehicle}
                        </p>
                      </div>

                      <div className="border bg-white rounded-xl p-3 border-slate-200 flex flex-col gap-2.5">
                        <span className="text-[9px] font-extrabold text-slate-400 block uppercase tracking-wider px-0.5">Step 2: Submit Booking Form</span>
                        
                        <div>
                          <label className="text-[9px] font-extrabold text-slate-500 uppercase block mb-1">Your Full Name</label>
                          <div className="relative">
                            <User className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                            <input
                              type="text"
                              required
                              value={bookingName}
                              onChange={(e) => setBookingName(e.target.value)}
                              placeholder="e.g. Stephen Jada"
                              className="w-full bg-white border border-slate-200 rounded-lg py-1.5 pl-8 pr-3 text-xs focus:ring-1 focus:ring-emerald-500 select-all"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-[9px] font-extrabold text-slate-500 uppercase block mb-1">Phone Number (For SMS Alerts)</label>
                          <div className="relative">
                            <Phone className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                            <input
                              type="tel"
                              required
                              value={bookingPhone}
                              onChange={(e) => setBookingPhone(e.target.value)}
                              placeholder="e.g. +250 788 123 456"
                              className="w-full bg-white border border-slate-300 rounded-lg py-1.5 pl-8 pr-3 text-xs focus:ring-1 focus:ring-emerald-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <button
                          type="submit"
                          className="w-full cursor-pointer bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-xs py-2.5 rounded-lg shadow-md transition-all uppercase tracking-wider flex items-center justify-center gap-2"
                        >
                          <span>Proceed to Pay {estimate ? `${estimate.price_rwf.toLocaleString()} RWF` : ""} ➔</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreBookingStep("initial")}
                          className="text-center text-[10px] font-extrabold text-slate-400 hover:text-slate-600 underline"
                        >
                          Choose Different Driver
                        </button>
                      </div>
                    </form>
                  )}

                  {preBookingStep === "paying" && (
                    <form onSubmit={handleConfirmReservation} className="flex flex-col gap-3 animate-fade-in">
                      <div className="bg-gradient-to-r from-emerald-950 to-slate-900 border border-emerald-500/40 rounded-xl p-3.5 text-white flex flex-col gap-2.5 shadow-md">
                        <div className="flex items-center gap-1.5 text-[9px] font-black tracking-widest text-emerald-400 uppercase font-mono">
                          <CreditCard className="h-4 w-4 text-emerald-450 animate-pulse" />
                          <span>Step 3: Secure Ride Pre-payment</span>
                        </div>
                        
                        <p className="text-[10px] text-slate-250 font-medium leading-relaxed">
                          Your Rwanda transit partner is awaiting details. Complete the fare payment profile for <strong className="text-emerald-300 font-extrabold">{estimate?.price_rwf.toLocaleString() || '1,200'} RWF</strong> below to dispatch the vehicle:
                        </p>

                        <div className="bg-slate-950/40 p-2 rounded border border-emerald-500/10 text-[9px] font-mono text-slate-300">
                          <div>Passenger Name: <strong className="text-white">{bookingName}</strong></div>
                          <div className="mt-0.5">Booking Contact: <strong className="text-white">{bookingPhone}</strong></div>
                        </div>

                        {/* Payment Selector */}
                        <div className="grid grid-cols-3 gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("momo");
                              if (!paymentPhone) setPaymentPhone(bookingPhone);
                            }}
                            className={`py-1.5 text-[9px] font-extrabold rounded cursor-pointer transition-all ${
                              paymentMethod === "momo" ? "bg-amber-500 text-slate-950 shadow-sm font-black" : "bg-transparent text-slate-400 hover:text-white"
                            }`}
                          >
                            MTN MoMo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("airtel");
                              if (!paymentPhone) setPaymentPhone(bookingPhone);
                            }}
                            className={`py-1.5 text-[9px] font-extrabold rounded cursor-pointer transition-all ${
                              paymentMethod === "airtel" ? "bg-rose-600 text-white shadow-sm font-black" : "bg-transparent text-slate-400 hover:text-white"
                            }`}
                          >
                            Airtel Money
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("cash")}
                            className={`py-1.5 text-[9px] font-extrabold rounded cursor-pointer transition-colors ${
                              paymentMethod === "cash" ? "bg-white text-slate-950 shadow-sm font-black" : "bg-transparent text-slate-400 hover:text-white"
                            }`}
                          >
                            Cash hand
                          </button>
                        </div>

                        {paymentMethod !== "cash" && (
                          <div className="flex flex-col gap-1 mt-1">
                            <span className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest font-mono">Mobile Money Wallet Number</span>
                            <div className="relative">
                              <Phone className="absolute left-2.5 top-2 h-3 w-3 text-slate-400" />
                              <input
                                type="tel"
                                required
                                value={paymentPhone || bookingPhone || ""}
                                onChange={(e) => setPaymentPhone(e.target.value)}
                                placeholder="e.g. +250 788 123 456"
                                className="w-full bg-slate-950 text-white border border-slate-800 rounded-lg py-1.5 pl-8 pr-2.5 text-xs outline-none focus:ring-1 focus:ring-emerald-500 font-medium"
                              />
                            </div>
                          </div>
                        )}
                        
                        <div className="text-[8px] text-slate-400 font-mono text-center uppercase tracking-widest mt-1">
                          ✓ SECURE FARE GATEWAY INTEGRATION
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <button
                          type="submit"
                          disabled={submittingBooking || paymentProcessing}
                          className="w-full cursor-pointer bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-300 text-slate-950 font-extrabold text-xs py-2.5 rounded-lg shadow-md transition-all uppercase tracking-wider flex items-center justify-center gap-2"
                        >
                          {paymentProcessing ? (
                            <>
                              <span className="h-4 w-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin"></span>
                              <span>Authorizing Mobile PIN...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-4 w-4 shrink-0 font-bold" />
                              <span>Pay & Confirm Booking ➔</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreBookingStep("accepted")}
                          className="text-center text-[10px] font-extrabold text-slate-400 hover:text-slate-600 underline"
                        >
                          ← Back to Passenger Details
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <div className="mt-auto border border-dashed border-slate-200 bg-slate-50 p-8 rounded-xl text-center flex flex-col items-center justify-center">
                  <MapPinOff className="h-8 w-8 text-slate-300 mb-2" />
                  <p className="text-[11px] font-bold text-slate-400 select-none">
                    Select Pickup and Destination bounds on map to compile pricing and reveal reservation form.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PUBLIC GUEST TRACKING VIEW (NO LOGIN REQUIRED) */}
          {activeTab === "track" && (
            <div className="flex flex-col flex-1">
              <div className="mb-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-semibold block">Public Portal</span>
                <h2 className="text-sm font-extrabold text-slate-900">Track Driver Telemetry</h2>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  View interactive real-time motor updates, ETA indices, and progress without authentications.
                </p>
              </div>

              {/* Ride Token input lookup */}
              <div className="flex gap-1.5 mb-4">
                <input
                  type="text"
                  placeholder="Enter Ride Token or Code"
                  value={trackingToken}
                  onChange={(e) => setTrackingToken(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-lg py-1.5 px-3 text-xs focus:ring-1 focus:ring-emerald-500 uppercase font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleExecuteTracking(trackingToken)}
                  disabled={loadingTracking || !trackingToken.trim()}
                  className="bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 text-white font-bold text-xs px-3 rounded-lg transition-colors cursor-pointer"
                >
                  {loadingTracking ? "Sourcing" : "Track"}
                </button>
              </div>

              {trackingError && (
                <div className="bg-rose-50 border border-rose-100 p-3 rounded-lg text-rose-800 text-[11px] font-medium leading-normal mb-4 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                  <div>
                    <h5 className="font-extrabold text-rose-950">Telecommunications Error</h5>
                    <p className="mt-0.5">{trackingError}</p>
                  </div>
                </div>
              )}

              {/* Live Track stream data card */}
              {trackedRide ? (
                <div className="flex flex-col flex-1">
                  
                  {/* Shareable Link Banner block */}
                  <div className="bg-emerald-50 border border-emerald-100 p-3.5 rounded-xl mb-4 text-emerald-950">
                    <div className="flex items-center justify-between mb-2 pb-2 border-b border-emerald-100">
                      <span className="text-[10px] font-extrabold uppercase text-emerald-900 tracking-wider">Public Share Link</span>
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-200/50 px-1.5 py-0.5 rounded font-mono select-all">
                        {trackedRide.id}
                      </span>
                    </div>
                    <p className="text-[10px] text-emerald-800 leading-normal mb-3">
                      Copy this tracking index URL. Anyone with this link can inspect live driver progress on this map with no login authentication.
                    </p>
                    <button
                      type="button"
                      onClick={handleShareTrackingLink}
                      className="w-full bg-emerald-500 hover:bg-emerald-600 text-slate-950 py-1.5 px-2 rounded-lg font-extrabold text-[10px] uppercase flex items-center justify-center gap-1.5 shadow transition-colors cursor-pointer"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                      <span>{copied ? "Link Copied" : "Copy Live Link"}</span>
                    </button>
                  </div>

                  {/* Active Ride Card */}
                  <div className="border border-slate-200 bg-white rounded-xl shadow-md p-4 flex flex-col gap-3 relative overflow-hidden">
                    
                    {/* Glowing pulsator indicator */}
                    <div className="absolute top-4 right-4 flex items-center gap-1.5">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                      </span>
                      <span className="text-[9px] font-extrabold font-mono text-emerald-600 uppercase tracking-widest">Live Connect</span>
                    </div>

                    <div className="flex flex-col">
                      <span className="text-[9px] text-slate-400 uppercase tracking-wider block">Ride Status</span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${getStatusBadge(trackedRide.status)}`}>
                          {trackedRide.status.replace(/_/g, " ")}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-100 p-2.5 rounded-lg mt-1 select-none">
                      <div className="border-r border-slate-200 pr-2">
                        <span className="text-[9px] text-slate-400 block uppercase">Driver Partner</span>
                        <span className="text-xs font-bold text-slate-800 block truncate">
                          {driversList.find(d => d.id === trackedRide.driver_id)?.name || "Partner Dispatched"}
                        </span>
                        <span className="text-[9px] text-slate-500 block truncate">
                          {driversList.find(d => d.id === trackedRide.driver_id)?.vehicle || "Coaster / Cab"}
                        </span>
                      </div>
                      <div className="pl-1">
                        <span className="text-[9px] text-slate-400 block uppercase font-medium">Telemetry ETA</span>
                        <div className="flex items-center gap-1 mt-0.5">
                          <Clock className="h-3.5 w-3.5 text-slate-500 mt-0.5" />
                          <span className="text-xs font-extrabold font-mono text-slate-800">
                            {trackedRide.eta_minutes} Min
                          </span>
                        </div>
                        <span className="text-[9px] block text-slate-400 mt-0.5">
                          {trackedRide.status === "en_route_to_pickup" ? 'to Pickup Area' : 'to Destination'}
                        </span>
                      </div>
                    </div>

                                   {/* Visual Pickup Countdown Progress tracker */}
                    {(trackedRide.status === "assigned" || trackedRide.status === "en_route_to_pickup") && (
                      <div className="bg-amber-50/60 border border-amber-200/60 rounded-xl p-3 mt-1.5 flex flex-col gap-2 shadow-inner">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-extrabold text-amber-900 uppercase tracking-wider block">🚗 Driver Arrival Watch</span>
                          <span className="text-[10px] font-extrabold font-mono text-amber-950 bg-amber-100 px-1.5 py-0.5 rounded">
                            {trackedRide.pickup_eta_minutes ?? trackedRide.eta_minutes} MINS AWAY
                          </span>
                        </div>
                        
                        <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                          <div 
                            className="bg-amber-500 h-full rounded-full transition-all duration-1000 animate-pulse" 
                            style={{ 
                              width: `${Math.min(100, Math.max(15, ((trackedRide.pickup_eta_minutes ?? 5) / 10) * 100))}%` 
                            }}
                          ></div>
                        </div>

                        <span className="text-[9px] text-slate-500 italic leading-snug">
                          Estimated time for partner to reach your current pickup coordinate.
                        </span>
                      </div>
                    )}

                    {/* Coordinates travel summary */}
                    <div className="space-y-2 mt-2">
                      <div className="flex items-start gap-2">
                        <div className="h-4.5 w-4.5 rounded-full bg-emerald-50 text-emerald-600 font-extrabold text-[9px] shrink-0 border border-emerald-200 flex items-center justify-center mt-0.5">P</div>
                        <div className="truncate">
                          <span className="text-[9px] uppercase text-slate-400 block leading-tight">Pickup ({trackedRide.province_pickup})</span>
                          <span className="text-[10px] font-medium text-slate-600 font-semibold">{trackedRide.pickup_lat.toFixed(4)}°N, {trackedRide.pickup_lon.toFixed(4)}°E</span>
                        </div>
                      </div>

                      <div className="flex items-start gap-2">
                        <div className="h-4.5 w-4.5 rounded-full bg-rose-50 text-rose-600 font-extrabold text-[9px] shrink-0 border border-rose-200 flex items-center justify-center mt-0.5">D</div>
                        <div className="truncate">
                          <span className="text-[9px] uppercase text-slate-400 block leading-tight font-medium">Destination ({trackedRide.province_dest})</span>
                          <span className="text-[10px] font-medium text-slate-600 font-semibold">{trackedRide.dest_lat.toFixed(4)}°N, {trackedRide.dest_lon.toFixed(4)}°E</span>
                        </div>
                      </div>
                    </div>

                    {/* Pricing summary */}
                    <div className="border-t border-slate-100 pt-3 mt-1 flex justify-between items-center bg-emerald-50/20 p-2 rounded-lg border border-dashed border-emerald-100">
                      <div>
                        <span className="text-[9px] text-slate-400 uppercase block font-medium">Passenger Name</span>
                        <span className="text-xs font-extrabold text-slate-800">{trackedRide.passenger_name}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] text-slate-400 uppercase block font-medium">Amount Due</span>
                        <span className="text-xs font-mono font-extrabold text-slate-900">{trackedRide.price_rwf.toLocaleString()} RWF</span>
                      </div>
                    </div>

                    {/* Interactive workflow segments */}
                    {trackedRide.status === "arrived_at_pickup" && trackedRide.is_paid && (
                      <div className="mt-3 bg-emerald-50 border border-emerald-250 rounded-xl p-3.5 flex flex-col gap-2.5 shadow-sm">
                        <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-emerald-800 uppercase tracking-wider font-sans">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 animate-pulse" />
                          <span>Pre-paid journey: driver arrived!</span>
                        </div>
                        
                        <p className="text-[11px] text-slate-700 font-semibold leading-relaxed">
                          Your transport partner is waiting. Since your journey was <span className="text-emerald-700 font-extrabold">fully pre-paid</span> via {trackedRide.payment_method === "momo" ? "MTN MoMo" : trackedRide.payment_method === "airtel" ? "Airtel Money" : "Cash"}, boarding is authenticated.
                        </p>

                        <div className="bg-emerald-950/5 p-2 rounded border border-emerald-250/30 text-[10px] text-emerald-900 font-bold flex items-center justify-center gap-1.5 animate-pulse">
                          <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                          <span>Automatically starting transit in a few seconds...</span>
                        </div>

                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const response = await fetch("/api/rides/update-status", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ rideId: trackedRide.id, status: "tripping" })
                              });
                              const data = await response.json();
                              if (data.success) {
                                setTrackedRide(data.ride);
                                showToast("Boarding Complete", "Journey underway now!", "success");
                              }
                            } catch (err) {
                              console.error(err);
                            }
                          }}
                          className="w-full cursor-pointer bg-emerald-500 hover:bg-emerald-600 text-slate-950 hover:text-white font-extrabold text-[11px] py-2 rounded-lg shadow transition-colors uppercase tracking-wider text-center"
                        >
                          Board & Start Transit Now ➔
                        </button>
                      </div>
                    )}

                    {trackedRide.status === "arrived_at_pickup" && !trackedRide.is_paid && (
                      <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex flex-col gap-3 shadow-sm">
                        <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-amber-800 uppercase tracking-wider">
                          <CreditCard className="h-4 w-4 text-amber-600 animate-pulse" />
                          <span>Driver waiting! Pay to start trip</span>
                        </div>
                        
                        <p className="text-[11px] text-slate-700 font-medium">
                          Your motor partner has arrived. Please complete the {trackedRide.price_rwf.toLocaleString()} RWF payment protocol to authenticate boarding state:
                        </p>

                        <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("momo");
                              if (!paymentPhone) setPaymentPhone(trackedRide.passenger_phone || "");
                            }}
                            className={`py-1.5 text-[10px] font-extrabold rounded cursor-pointer transition-all flex flex-col items-center justify-center gap-0.5 ${
                              paymentMethod === "momo" ? "bg-amber-500 text-slate-950 shadow-sm font-black" : "bg-white text-slate-600 hover:text-slate-900 font-bold"
                            }`}
                          >
                            <span>MTN MoMo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("airtel");
                              if (!paymentPhone) setPaymentPhone(trackedRide.passenger_phone || "");
                            }}
                            className={`py-1.5 text-[10px] font-extrabold rounded cursor-pointer transition-all flex flex-col items-center justify-center gap-0.5 ${
                              paymentMethod === "airtel" ? "bg-rose-600 text-white shadow-sm font-black" : "bg-white text-slate-600 hover:text-slate-900 font-bold"
                            }`}
                          >
                            <span>Airtel Money</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("cash")}
                            className={`py-1.5 text-[10px] font-extrabold rounded cursor-pointer transition-all flex flex-col items-center justify-center gap-0.5 ${
                              paymentMethod === "cash" ? "bg-slate-900 text-white shadow-sm font-black" : "bg-white text-slate-600 hover:text-slate-900 font-bold"
                            }`}
                          >
                            <span>Cash hand</span>
                          </button>
                        </div>

                        {paymentMethod !== "cash" && (
                          <div className="flex flex-col gap-1">
                            <span className="text-[9px] font-extrabold text-slate-500 uppercase">Mobile Money Wallet Number</span>
                            <input
                              type="tel"
                              value={paymentPhone || trackedRide.passenger_phone || ""}
                              onChange={(e) => setPaymentPhone(e.target.value)}
                              placeholder="e.g. +250 788 123 456"
                              className="w-full bg-white border border-slate-300 rounded-lg py-1.5 px-2.5 text-xs outline-none focus:ring-1 focus:ring-amber-500 font-semibold"
                            />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={handlePaymentSubmit}
                          disabled={paymentProcessing}
                          className="w-full cursor-pointer bg-emerald-500 hover:bg-emerald-600 text-slate-950 hover:text-white font-extrabold text-[11px] py-2.5 rounded-lg shadow transition-all uppercase tracking-wider flex items-center justify-center gap-2"
                        >
                          {paymentProcessing ? (
                            <>
                              <span className="h-3.5 w-3.5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin"></span>
                              <span>Awaiting PIN prompt...</span>
                            </>
                          ) : (
                            <>
                              <span>Authorize & Pay {trackedRide.price_rwf.toLocaleString()} RWF ➔</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {trackedRide.status === "tripping" && (
                      <div className="mt-3 bg-blue-50 border border-blue-100 rounded-xl p-3 flex flex-col gap-2.5 shadow-sm">
                        <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-blue-800 uppercase tracking-wider font-sans">
                          <Activity className="h-4 w-4 text-blue-600 animate-pulse" />
                          <span>Transit underway</span>
                        </div>
                        
                        <p className="text-[10px] text-slate-600 leading-normal font-medium">
                          You are currently on board with your transport partner. Follow real-time speed progress on the map frame.
                        </p>

                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">
                            <span>Route cover progress</span>
                            <span>{trackedRide.eta_minutes} mins left</span>
                          </div>
                          <div className="w-full bg-slate-200 rounded-full h-1 bg-blue-100 overflow-hidden">
                            <div className="bg-blue-600 h-full rounded-full animate-pulse transition-all duration-1000" style={{ width: "65%" }}></div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleFastForwardDestination}
                          className="w-full cursor-pointer bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-[10px] py-2 rounded-lg uppercase tracking-wider text-center transition-colors"
                        >
                          Mark destination reached 🏁
                        </button>
                      </div>
                    )}

                    {/* Paid Journey Receipt Wrapper */}
                    {(trackedRide.status === "tripping" || trackedRide.status === "completed") && (
                      <div className="mt-3 bg-gradient-to-r from-emerald-950 to-slate-900 border border-emerald-500/35 rounded-xl p-3.5 text-white flex flex-col gap-2.5 shadow-md relative overflow-hidden">
                        {/* Ticket background stamp pattern decoration */}
                        <div className="absolute right-[-15px] bottom-[-15px] opacity-10 select-none pointer-events-none">
                          <CheckCircle2 className="h-28 w-28 text-emerald-500" />
                        </div>
                        
                        <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
                          <div className="flex items-center gap-1.5">
                            <div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></div>
                            <span className="text-[9px] font-black tracking-widest text-emerald-400 uppercase font-mono">payment receipt voucher</span>
                          </div>
                          <span className="text-[8px] font-mono text-emerald-400 bg-emerald-950/70 py-0.5 px-2 rounded-full border border-emerald-500/30">
                            ✓ SECURE TRANSACTION
                          </span>
                        </div>

                        <div className="flex justify-between items-start my-1">
                          <div>
                            <span className="text-[8px] text-slate-400 uppercase tracking-widest font-bold font-mono">amount authorized & paid</span>
                            <div className="flex items-baseline gap-1 mt-0.5">
                              <span className="text-base font-black text-white tracking-tight">{trackedRide.price_rwf.toLocaleString()}</span>
                              <span className="text-[9px] uppercase font-mono text-emerald-300 font-extrabold">RWF</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="text-[8px] text-slate-400 uppercase tracking-widest font-bold font-mono">receipt code</span>
                            <p className="text-[9px] font-mono font-bold text-amber-300 mt-0.5 select-all">
                              MOMO-{trackedRide.id.split("-")[1] || "948"}-{trackedRide.tracking_token.substring(0, 5).toUpperCase()}
                            </p>
                          </div>
                        </div>

                        <div className="border-t border-dashed border-slate-700/60 pt-2.5 flex flex-col gap-1.5 text-[9px] font-mono text-slate-300">
                          <div className="flex justify-between">
                            <span className="text-slate-400">Payer Name:</span>
                            <span className="text-white font-extrabold">{trackedRide.passenger_name}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Payer Phone:</span>
                            <span className="text-white font-bold">{trackedRide.passenger_phone}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Gateway Provider:</span>
                            <span className="text-amber-400 font-extrabold uppercase">
                              {paymentMethod === "momo" ? "MTN Mobile Money" : paymentMethod === "airtel" ? "Airtel Rwanda" : "Cash payment handed"}
                            </span>
                          </div>
                          <div className="flex justify-between items-center bg-slate-800/50 p-1.5 rounded border border-slate-700/35 mt-1">
                            <span className="text-slate-400">Receipt Status:</span>
                            <span className="text-[9px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                              <span>● FULLY PAID & VERIFIED</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {trackedRide.status === "completed" && (
                      <div className="mt-3 bg-gradient-to-br from-emerald-50/70 to-teal-50/50 border border-emerald-100 rounded-xl p-4 flex flex-col gap-3 shadow-inner">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-800 uppercase tracking-wider">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span>Ride completed successfully!</span>
                        </div>

                        <p className="text-[11px] text-slate-600 leading-normal">
                          You have safely reached your destination. Please leave a rating and comment about your driver partner below:
                        </p>

                        <form onSubmit={handleReviewSubmit} className="flex flex-col gap-3">
                          {/* Star Interactive rating */}
                          <div className="flex flex-col gap-1 text-center justify-center items-center py-1">
                            <span className="text-[10px] font-extrabold text-slate-400 block uppercase tracking-wide">driver rating</span>
                            <div className="flex gap-1.5 mt-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  type="button"
                                  key={star}
                                  onClick={() => setReviewRating(star)}
                                  className="focus:outline-none focus:scale-110 active:scale-95 transition-transform cursor-pointer"
                                >
                                  <Star
                                    className={`h-6 w-6 transition-all ${
                                      star <= reviewRating
                                        ? "fill-amber-400 text-amber-500 scale-105"
                                        : "text-slate-300 hover:text-amber-300"
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                            <span className="text-[10px] font-extrabold text-amber-600 uppercase mt-1">
                              {reviewRating === 1 && "⚠️ Poor Service"}
                              {reviewRating === 2 && "Fair Travel"}
                              {reviewRating === 3 && "Average Ride"}
                              {reviewRating === 4 && "⭐ Highly Pleased"}
                              {reviewRating === 5 && "🥇 Exceptional Service!"}
                            </span>
                          </div>

                          {/* Tag selector pills */}
                          <div>
                            <span className="text-[9px] font-extrabold text-slate-400 block uppercase tracking-wide mb-1 px-0.5">Quick Review tags</span>
                            <div className="flex flex-wrap gap-1">
                              {[
                                "🛡️ Safe Driving",
                                "⏰ Arrived On Time",
                                "🚗 Clean & Sanitary",
                                "🗣️ Good Chat",
                                "💡 Helpful Guide"
                              ].map((tag) => {
                                const selected = reviewTags.includes(tag);
                                return (
                                  <button
                                    type="button"
                                    key={tag}
                                    onClick={() => {
                                      if (selected) {
                                        setReviewTags(prev => prev.filter(t => t !== tag));
                                      } else {
                                        setReviewTags(prev => [...prev, tag]);
                                      }
                                    }}
                                    className={`px-2 py-1 text-[9px] font-bold rounded-full transition-all border cursor-pointer ${
                                      selected
                                        ? "bg-slate-900 border-slate-900 text-white font-extrabold"
                                        : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                                    }`}
                                  >
                                    {tag}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Text input */}
                          <div className="flex flex-col gap-1">
                            <span className="text-[9px] font-extrabold text-slate-400 block uppercase tracking-wide">Write feedback notes</span>
                            <textarea
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              placeholder="Describe your travel experience in Kigali/Rwanda..."
                              rows={2}
                              className="w-full bg-white border border-slate-250 rounded-lg p-2 text-xs outline-none focus:ring-1 focus:ring-emerald-500 resize-none leading-relaxed font-medium"
                            ></textarea>
                          </div>

                          <button
                            type="submit"
                            disabled={submittingReview}
                            className="w-full cursor-pointer bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 text-white disabled:text-slate-400 font-extrabold text-[10px] py-2 px-3 rounded-lg uppercase tracking-wider text-center flex items-center justify-center gap-1.5"
                          >
                            {submittingReview ? (
                              <>
                                <span className="h-3 w-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                <span>Submitting...</span>
                              </>
                            ) : (
                              <>
                                <MessageSquare className="h-3.5 w-3.5" />
                                <span>Publish Review Feedback ➔</span>
                              </>
                            )}
                          </button>
                        </form>
                      </div>
                    )}

                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-slate-200 bg-slate-50 p-8 rounded-xl text-center flex flex-col items-center justify-center mt-[40px]">
                  <MapPinOff className="h-8 w-8 text-slate-300 mb-2" />
                  <p className="text-[11px] font-bold text-slate-400">
                    Enter an active ride token code or book above, and inspect real-time coordinates.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ADMIN/OPERATOR SIMULATION CONSOLE */}
          {activeTab === "operator" && (
            <div className="flex flex-col flex-1">
              <div className="mb-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 font-bold block">Developer Tools</span>
                <h2 className="text-sm font-extrabold text-slate-900">Ride Simulation Operator</h2>
                <p className="text-[11px] text-slate-500 leading-normal mt-1">
                  Inject override status triggers to test real-time SMS alert updates, geofence, and browser notifications instantly!
                </p>
              </div>

              {/* Reset memory button trigger */}
              <button
                type="button"
                onClick={resetEntireDb}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2 rounded-lg text-xs flex items-center justify-center gap-2 mb-4 cursor-pointer shadow-sm transition-colors border border-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reset All Active Rides (Clear Server Memory)</span>
              </button>

              <div className="border-b border-rose-100 pb-2 mb-3">
                <span className="text-[10px] font-extrabold text-slate-400 block uppercase">Manual Override Actions</span>
              </div>

              {trackedRide ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 shadow-inner">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-[11px] font-extrabold text-slate-800">Tracked: {trackedRide.id}</span>
                    <span className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded ${getStatusBadge(trackedRide.status)}`}>
                      {trackedRide.status}
                    </span>
                  </div>

                  <p className="text-[10px] text-slate-500 leading-normal leading-normal mb-3">
                    Click an override command node below to push state adjustments to the Express backend telemetry broadcast.
                  </p>

                  <div className="flex flex-col gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => triggerOperatorOverride(trackedRide.id, "arrived_at_pickup")}
                      className="cursor-pointer bg-amber-500 text-slate-950 font-bold hover:bg-amber-600 text-[10px] uppercase py-2.5 px-3 rounded-lg flex items-center justify-between transition-colors shadow-sm"
                    >
                      <span>1. Trigger Driver Arrival (Arrival push SMS)</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerOperatorOverride(trackedRide.id, "tripping")}
                      className="cursor-pointer bg-blue-600 text-white font-bold hover:bg-blue-700 text-[10px] uppercase py-2.5 px-3 rounded-lg flex items-center justify-between transition-colors shadow-sm"
                    >
                      <span>2. Passengers Boarded (Set Tripping Status)</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerOperatorOverride(trackedRide.id, "completed")}
                      className="cursor-pointer bg-emerald-600 text-white font-bold hover:bg-emerald-700 text-[10px] uppercase py-2.5 px-3 rounded-lg flex items-center justify-between transition-colors shadow-sm"
                    >
                      <span>3. Reach Destination (Complete Transaction)</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-slate-200 p-8 rounded-xl text-center text-[11px] font-bold text-slate-400 bg-slate-50">
                  Select, book or query a ride first to view real-time operator override controls.
                </div>
              )}

              {/* Active Drivers Overview */}
              <div className="mt-4 border-t border-slate-100 pt-4">
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 block uppercase mb-2">Motor Fleet Status Monitor ({driversList.length})</span>
                <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
                  {driversList.map(drv => {
                    const drvReviews = allReviews.filter(r => r.driverId === drv.id);
                    const avgRating = drvReviews.length > 0 
                      ? (drvReviews.reduce((sum, r) => sum + r.rating, 0) / drvReviews.length).toFixed(1)
                      : null;

                    return (
                      <div key={drv.id} className="text-[10px] font-bold border border-slate-200 rounded-lg p-2.5 bg-white shadow-sm flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-800 font-extrabold">{drv.name}</span>
                            <span className="text-[8px] font-mono text-slate-400 select-all font-medium">({drv.email})</span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="block text-[8px] text-slate-500 font-mono font-medium">{drv.vehicle}</span>
                            {avgRating && (
                              <span className="text-[8px] font-extrabold text-amber-600 bg-amber-50 border border-amber-200/50 px-1 rounded">
                                ★ {avgRating} ({drvReviews.length})
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`text-[8px] uppercase font-mono font-bold px-1.5 py-0.5 rounded ${drv.status === "idle" ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-rose-50 border border-rose-200 text-rose-700'}`}>
                          {drv.status}
                        </span>
                      </div>
                    );
                  })}
                  {driversList.length === 0 && (
                    <div className="text-[9px] text-slate-400 italic">Drivers server pipeline not active.</div>
                  )}
                </div>
              </div>

              {/* Recent Reviews section */}
              <div className="mt-4 border-t border-slate-100 pt-3">
                <span className="text-[10px] font-extrabold tracking-wider text-slate-400 block uppercase mb-2">passenger review log ({allReviews.length})</span>
                <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                  {allReviews.slice(0, 50).map((rev: any) => (
                    <div key={rev.id || Math.random()} className="text-[10px] bg-slate-50 border border-slate-100 p-2.5 rounded-lg">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-extrabold text-slate-800">{rev.passengerName}</span>
                        <div className="flex gap-0.5 text-amber-500 text-[9px] font-bold">
                          {"★".repeat(rev.rating)}
                        </div>
                      </div>
                      <span className="block text-[8px] text-slate-400 font-bold uppercase mb-1">
                        Driver: {driversList.find(d => d.id === rev.driverId)?.name || rev.driverId || "Unassigned"}
                      </span>
                      <p className="text-slate-600 leading-normal font-medium italic">"{rev.comment}"</p>
                    </div>
                  ))}
                  {allReviews.length === 0 && (
                    <div className="text-[9px] text-slate-400 italic py-1 text-center">No passenger ratings logged yet.</div>
                  )}
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Footer info brand indicator */}
        <div className="bg-slate-50 p-3 border-t border-slate-200 text-[10px] text-slate-400 flex items-center justify-between shrink-0 select-none">
          <div className="flex items-center gap-1 leading-none">
            <Activity className="h-3.5 w-3.5 text-emerald-500 animate-pulse mt-0.5" />
            <span className="font-extrabold text-slate-500">Telemetry Engine Live</span>
          </div>
          <span>v2.1 (Leaflet unauth)</span>
        </div>

      </div>

      {/* RIGHT SIDE MAP: Leaflet fully interactive unauthenticated map view */}
      <div className="flex-1 h-1/2 md:h-full relative overflow-hidden bg-slate-200">
        
        {/* Floating map controls overlay indicator */}
        <div className="absolute top-4 left-4 z-50 pointer-events-none select-none">
          <div className="bg-slate-950/80 backdrop-blur-sm text-white px-3 py-2 rounded-xl text-[10px] font-bold font-mono tracking-wider shadow-md flex items-center gap-1.5 border border-slate-800">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Unauthenticated Map of Rwanda Open</span>
          </div>
        </div>

        {/* The Leaflet Div Mount target container */}
        <div 
          id="map" 
          ref={mapContainerRef} 
          className="h-full w-full"
        />

        {/* Mini Legend overlay display corner */}
        <div className="absolute bottom-4 right-4 z-[400] bg-white/90 backdrop-blur-sm p-3.5 rounded-xl border border-slate-200 shadow-lg text-[10px] space-y-2 max-w-[140px] select-none">
          <span className="text-[9px] uppercase tracking-wider text-slate-400 font-extrabold block mb-1">Legend Marker</span>
          
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-emerald-500 border border-white shrink-0 shadow-sm"></span>
            <span className="font-bold text-slate-700">Pickup Location</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-rose-500 border border-white shrink-0 shadow-sm animate-pulse"></span>
            <span className="font-bold text-slate-700">Destination</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative h-3 w-3 leading-none shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 animate-ping opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-slate-900 border border-emerald-400 shadow-sm"></span>
            </div>
            <span className="font-bold text-slate-700">Moving Driver</span>
          </div>

          <div className="flex items-center gap-1.5 border-t border-slate-200 pt-2 text-[9px] text-slate-400 italic leading-snug">
            <span>Tap coordinates on map to pin markers.</span>
          </div>
        </div>

      </div>

    </div>
  );
}
