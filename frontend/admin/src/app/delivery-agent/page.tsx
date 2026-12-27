"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDeliveryAgentSession } from "@/lib/delivery-agent-session";
import { isNativeDeliveryAgentApp, startNativeDeliveryTracking, updateNativeDeliveryTrackingNotification, stopNativeDeliveryTracking } from "@/lib/delivery-tracking-native";
import {
  ArrowLeft, ArrowRight, Bell, Camera, Check, CheckCircle2, BadgeCheck, Info, AlertTriangle,
  ChevronRight, ClipboardCheck, ClipboardList, Package, PackageCheck, Route,
  ShieldCheck, Truck, UserRound, X, Navigation, MapPin,
  LayoutDashboard, History as HistoryIcon, CircleUserRound, Warehouse, PhoneCall, PackageSearch,
  Plus, Upload, FileText, RefreshCw,
} from "lucide-react";

type AgentTab = "home" | "tasks" | "history" | "profile";
type AssignmentStatus = "offered" | "accepted" | "declined";
type DeliveryStatus = "accepted" | "picked-up" | "on-the-way" | "arrived" | "delivered";

type ApiAttempt = {
  id: string;
  status: string;
  attemptedAt: string;
  notes?: string | null;
};

type Job = {
  id: string;
  order: string;
  customer: string;
  phone: string;
  address: string;
  area: string;
  items: string;
  amount: string;
  window: string;
  distance: string;
  status: AssignmentStatus;
  backendStatus: string;
  updatedAt: string;
  packageStatus: string;
  attempts: ApiAttempt[];
};

type AgentNotification = {
  id: string;
  category: string;
  title: string;
  body: string;
  actionUrl: string | null;
  metadata?: { deliveryId?: string } | null;
  readAt: string | null;
  createdAt: string;
};
type HistoryOutcome = "delivered" | "unsuccessful" | "returned";
type HistoryFilter = "all" | HistoryOutcome;
type AgentVehicleProfile = {
  id: string;
  vehicleType: string;
  ownershipType: string;
  registrationNumber: string;
  make?: string | null;
  model?: string | null;
  verificationStatus: string;
  verificationNotes?: string | null;
  registrationDocumentPublicId?: string | null;
  insuranceDocumentPublicId?: string | null;
  roadworthinessDocumentPublicId?: string | null;
  isActive: boolean;
};


type AgentVehicleDocumentFiles = {
  registration: File | null;
  insurance: File | null;
  roadworthiness: File | null;
};

type AgentProfile = {
  agentCode?: string;
  availabilityStatus: "OFFLINE" | "AVAILABLE" | "ON_DELIVERY" | "UNAVAILABLE";
  phone?: string | null;
  photoUrl?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelationship?: string | null;
  deliveryAgentAccount?: { firstName?: string | null; lastName?: string | null; email?: string | null; status?: string | null };
  hubAssignments?: Array<{ hub?: { name?: string; address?: string | null; city?: string | null; state?: string | null } }>;
  vehicles?: AgentVehicleProfile[];
};

type ApiDelivery = {
  id: string;
  status: string;
  updatedAt: string;
  deliveredAt?: string | null;
  package?: {
    trackingNumber?: string | null;
    status?: string;
    items?: Array<{ quantity: number; orderItem?: { productName?: string; variantName?: string } }>;
    fulfillment?: { order?: {
      orderNumber?: string;
      customerName?: string | null;
      customerPhone?: string | null;
      totalAmount?: string | number | null;
      currency?: string | null;
      shippingAddress?: unknown;
    } };
  };
  attempts?: ApiAttempt[];
};

const activeBackendStatuses = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"];
const terminalBackendStatuses = ["DELIVERED", "FAILED", "CANCELLED", "RETURNED"];

const agentProfileFormSchema = z.object({
  phone: z.string().trim().refine((value) => !value || (value.length >= 7 && value.length <= 30), {
    message: "Phone number must be between 7 and 30 characters.",
  }),
  photoUrl: z.string().trim().refine((value) => !value || z.string().url().safeParse(value).success, {
    message: "Enter a valid profile photo URL.",
  }),
  emergencyContactName: z.string().trim().refine((value) => !value || (value.length >= 2 && value.length <= 160), {
    message: "Emergency contact name must be between 2 and 160 characters.",
  }),
  emergencyContactPhone: z.string().trim().refine((value) => !value || (value.length >= 7 && value.length <= 30), {
    message: "Emergency contact phone must be between 7 and 30 characters.",
  }),
  emergencyContactRelationship: z.string().trim().max(80, "Relationship must be 80 characters or fewer."),
});

type AgentProfileFormValues = z.infer<typeof agentProfileFormSchema>;

const agentVehicleFormSchema = z.object({
  vehicleType: z.enum(["MOTORCYCLE", "CAR", "VAN", "BICYCLE", "TRUCK", "OTHER"]),
  ownershipType: z.enum(["PERSONAL", "COMPANY", "LEASED", "OTHER"]),
  registrationNumber: z.string().trim().min(2, "Enter the vehicle registration number.").max(40, "Registration number must be 40 characters or fewer."),
  make: z.string().trim().max(100, "Make must be 100 characters or fewer."),
  model: z.string().trim().max(100, "Model must be 100 characters or fewer."),
});
type AgentVehicleFormValues = z.infer<typeof agentVehicleFormSchema>;

type NativeTrackingLifecycle = {
  deliveryId: string;
  sessionId: string | null;
  promise: Promise<void>;
};

// Keep native tracking independent of React's effect cleanup lifecycle.
let nativeTrackingLifecycle: NativeTrackingLifecycle | null = null;

function addressParts(value: unknown): { address: string; area: string } {
  if (typeof value === "string") return { address: value, area: "" };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { address: "Address not provided", area: "" };
  const item = value as Record<string, unknown>;
  const read = (...keys: string[]) => keys.map((key) => item[key]).find((entry) => typeof entry === "string" && entry.trim()) as string | undefined;
  const address = [read("addressLine1", "streetAddress", "street", "line1", "address", "formattedAddress"), read("addressLine2", "line2"), read("landmark")].filter(Boolean).join(", ") || "Address not provided";
  const area = [read("area", "neighborhood", "city", "town", "locality"), read("state"), read("country")].filter(Boolean).join(", ");
  return { address, area };
}

function mapDeliveryToJob(delivery: ApiDelivery): Job {
  const order = delivery.package?.fulfillment?.order;
  const destination = addressParts(order?.shippingAddress);
  const items = delivery.package?.items ?? [];
  const itemSummary = items.map((item) => `${item.quantity} × ${item.orderItem?.productName || item.orderItem?.variantName || "Item"}`).join(" · ");
  const amount = Number(order?.totalAmount);
  const currency = order?.currency || "NGN";
  const formattedAmount = Number.isFinite(amount)
    ? new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(amount)
    : "—";
  const backendStatus = delivery.status;
  return {
    id: delivery.id,
    order: order?.orderNumber || delivery.package?.trackingNumber || delivery.id,
    customer: order?.customerName || "Customer",
    phone: order?.customerPhone || "",
    address: destination.address,
    area: destination.area,
    items: itemSummary || "Package details unavailable",
    amount: formattedAmount,
    window: "Not specified",
    distance: "Not calculated",
    status: activeBackendStatuses.includes(backendStatus) ? "accepted" : "declined",
    backendStatus,
    updatedAt: delivery.deliveredAt || delivery.updatedAt,
    packageStatus: delivery.package?.status || "—",
    attempts: delivery.attempts ?? [],
  };
}

const stages: { id: DeliveryStatus; label: string; helper: string }[] = [
  { id: "accepted", label: "Assignment accepted", helper: "You have confirmed this delivery." },
  { id: "picked-up", label: "Package picked up", helper: "Confirm when the parcel is with you." },
  { id: "on-the-way", label: "On the way", helper: "Let the customer know you're on your way." },
  { id: "arrived", label: "Arrived at destination", helper: "You are at the customer's delivery address." },
  { id: "delivered", label: "Delivered", helper: "Capture proof of delivery to complete the job." },
];

export default function DeliveryAgentWorkspace() {
  const [tab, setTab] = useState<AgentTab>("home");
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [agentProfile, setAgentProfile] = useState<AgentProfile | null>(null);
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehicleError, setVehicleError] = useState("");
  const vehicleForm = useForm<AgentVehicleFormValues>({
    resolver: zodResolver(agentVehicleFormSchema),
    defaultValues: {
      vehicleType: "MOTORCYCLE",
      ownershipType: "PERSONAL",
      registrationNumber: "",
      make: "",
      model: "",
    },
    mode: "onBlur",
  });
  const [vehicleDocuments, setVehicleDocuments] = useState<AgentVehicleDocumentFiles>({
    registration: null,
    insurance: null,
    roadworthiness: null,
  });
  const profileForm = useForm<AgentProfileFormValues>({
    resolver: zodResolver(agentProfileFormSchema),
    defaultValues: {
      phone: "",
      photoUrl: "",
      emergencyContactName: "",
      emergencyContactPhone: "",
      emergencyContactRelationship: "",
    },
    mode: "onBlur",
  });
  const resetProfileForm = profileForm.reset;
  const profilePhotoUrl = profileForm.watch("photoUrl");
  const [apiError, setApiError] = useState("");
  const { request, account, signOut } = useDeliveryAgentSession();
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>("accepted");
  const [proofSaved, setProofSaved] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [hasSignature, setHasSignature] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const signatureCanvasRef = useRef<HTMLCanvasElement>(null);
  const isSigningRef = useRef(false);
  const [recipient, setRecipient] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<AgentNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState("");
  const [notice, setNotice] = useState("");
  const [gpsTrackingState, setGpsTrackingState] = useState<"inactive" | "starting" | "active" | "denied" | "unavailable" | "error">("inactive");
  const online = agentProfile?.availabilityStatus === "AVAILABLE" || agentProfile?.availabilityStatus === "ON_DELIVERY";
  const agentName = [agentProfile?.deliveryAgentAccount?.firstName ?? account?.firstName, agentProfile?.deliveryAgentAccount?.lastName ?? account?.lastName].filter(Boolean).join(" ") || "Delivery agent";
  const agentInitials = agentName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "DA";
  const assignedHub = agentProfile?.hubAssignments?.[0]?.hub;
  const hubName = assignedHub?.name || "No hub assigned";
  const hubAddress = [assignedHub?.address, assignedHub?.city, assignedHub?.state].filter(Boolean).join(", ") || "Hub address not available";
  const agentCode = agentProfile?.agentCode || account?.profile?.agentCode || "Not assigned";

  const activeJob = jobs.find((job) => job.id === activeJobId) ?? null;
  // Keep native GPS tracking aligned with the delivery currently being worked on.
  // When no delivery is open, retain a deterministic fallback to an in-progress job.
  const gpsDeliveryJob = (
    activeJob && activeBackendStatuses.includes(activeJob.backendStatus)
      ? activeJob
      : jobs.find((job) => activeBackendStatuses.includes(job.backendStatus))
  ) ?? null;
  const gpsDeliveryId = gpsDeliveryJob?.id ?? null;

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOpen(false);
    setCameraBusy(false);
  };

  const refreshNotifications = useCallback(async () => {
    setNotificationsLoading(true);
    try {
      const response = await request("/api/v1/delivery-agent-auth/notifications?page=1&pageSize=30");
      const payload = await response.json().catch(() => ({})) as {
        notifications?: AgentNotification[];
        unreadCount?: number;
        message?: string;
      };
      if (!response.ok) throw new Error(payload.message || "Unable to load notifications.");
      setNotifications(payload.notifications ?? []);
      setUnreadNotificationCount(payload.unreadCount ?? 0);
      setNotificationsError("");
    } catch (error) {
      setNotificationsError(error instanceof Error ? error.message : "Unable to load notifications.");
    } finally {
      setNotificationsLoading(false);
    }
  }, [request]);

  useEffect(() => {
    void refreshNotifications();
    const interval = window.setInterval(() => { void refreshNotifications(); }, 30000);
    return () => window.clearInterval(interval);
  }, [refreshNotifications]);

  useEffect(() => {
    let active = true;
    const loadWorkspace = async () => {
      setWorkspaceLoading(true);
      setApiError("");
      try {
        const [deliveriesResponse, profileResponse] = await Promise.all([
          request("/api/v1/deliveries/mine"),
          request("/api/v1/deliveries/agent-profile/me"),
        ]);
        const deliveriesPayload = await deliveriesResponse.json().catch(() => ({})) as { deliveries?: ApiDelivery[]; message?: string };
        if (!deliveriesResponse.ok) throw new Error(deliveriesPayload.message || "Unable to load your assigned deliveries.");
        const mapped = (deliveriesPayload.deliveries ?? []).map(mapDeliveryToJob);
        if (!active) return;
        setJobs(mapped);
        if (profileResponse.ok) {
          const profilePayload = await profileResponse.json().catch(() => ({})) as { profile?: AgentProfile };
          if (active) {
            const profile = profilePayload.profile ?? null;
            setAgentProfile(profile);
            resetProfileForm({
              phone: profile?.phone ?? account?.phone ?? "",
              photoUrl: profile?.photoUrl ?? "",
              emergencyContactName: profile?.emergencyContactName ?? "",
              emergencyContactPhone: profile?.emergencyContactPhone ?? "",
              emergencyContactRelationship: profile?.emergencyContactRelationship ?? "",
            });
          }
        } else {
          const profilePayload = await profileResponse.json().catch(() => ({})) as { message?: string };
          if (active) setApiError(profilePayload.message || "Your delivery-agent profile could not be loaded.");
        }
      } catch (error) {
        if (active) setApiError(error instanceof Error ? error.message : "Unable to load delivery operations.");
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    };
    void loadWorkspace();
    return () => { active = false; };
  }, [account?.phone, resetProfileForm, request]);

  useEffect(() => {
    if (!notice) return;
    const isUrgent = /unable|could not|denied|no camera|please choose|enter the recipient|add a delivery photo|capture the recipient|attention|declined/i.test(notice);
    const timeout = window.setTimeout(() => setNotice(""), isUrgent ? 8000 : 4800);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    // Do not stop a persisted Android tracking service while assignments load.
    if (workspaceLoading) return;

    if (isNativeDeliveryAgentApp()) {
      let mounted = true;

      if (!gpsDeliveryId) {
        const previous = nativeTrackingLifecycle;
        nativeTrackingLifecycle = null;
        setGpsTrackingState("inactive");

        if (previous) {
          void (async () => {
            await previous.promise.catch(() => undefined);
            await stopNativeDeliveryTracking();
            if (previous.sessionId) {
              await request(
                `/api/v1/delivery-agent-auth/tracking-sessions/${previous.sessionId}`,
                { method: "DELETE" },
              ).catch(() => undefined);
            }
          })();
        } else {
          void stopNativeDeliveryTracking();
        }

        return () => {
          mounted = false;
        };
      }

      const existing = nativeTrackingLifecycle;
      if (existing?.deliveryId === gpsDeliveryId) {
        setGpsTrackingState("starting");
        void existing.promise.then(async () => {
          if (!mounted || nativeTrackingLifecycle !== existing) return;
          await updateNativeDeliveryTrackingNotification({
            orderReference: gpsDeliveryJob?.order || gpsDeliveryId,
            deliveryStatus: gpsDeliveryJob?.backendStatus || "ASSIGNED",
          });
          if (mounted && nativeTrackingLifecycle === existing) {
            setGpsTrackingState("active");
          }
        }).catch((error) => {
          if (mounted) {
            setNotice(error instanceof Error
              ? `Android notification could not be refreshed: ${error.message}`
              : "Android notification could not be refreshed.");
          }
        });
        return () => {
          mounted = false;
        };
      }

      const lifecycle: NativeTrackingLifecycle = {
        deliveryId: gpsDeliveryId,
        sessionId: null,
        promise: Promise.resolve(),
      };
      nativeTrackingLifecycle = lifecycle;
      setGpsTrackingState("starting");

      lifecycle.promise = (async () => {
        if (existing) {
          await existing.promise.catch(() => undefined);
          if (nativeTrackingLifecycle !== lifecycle) return;
          await stopNativeDeliveryTracking();
          if (existing.sessionId) {
            await request(
              `/api/v1/delivery-agent-auth/tracking-sessions/${existing.sessionId}`,
              { method: "DELETE" },
            );
          }
        }

        const response = await request("/api/v1/delivery-agent-auth/tracking-sessions", {
          method: "POST",
          body: JSON.stringify({ deliveryId: gpsDeliveryId }),
        });
        const payload = await response.json().catch(() => ({})) as {
          session?: { id: string; token: string };
          message?: string;
        };

        if (!response.ok || !payload.session?.id || !payload.session.token) {
          throw new Error(payload.message || "Unable to start secure background tracking.");
        }

        lifecycle.sessionId = payload.session.id;

        if (nativeTrackingLifecycle !== lifecycle) {
          await request(
            `/api/v1/delivery-agent-auth/tracking-sessions/${lifecycle.sessionId}`,
            { method: "DELETE" },
          );
          return;
        }

        await startNativeDeliveryTracking(gpsDeliveryId, payload.session.token, {
          orderReference: gpsDeliveryJob?.order || gpsDeliveryId,
          deliveryStatus: gpsDeliveryJob?.backendStatus || "ASSIGNED",
        });
      })();

      void lifecycle.promise.then(() => {
        if (mounted && nativeTrackingLifecycle === lifecycle) {
          setGpsTrackingState("active");
        }
      }).catch(async (error) => {
        if (nativeTrackingLifecycle === lifecycle) {
          nativeTrackingLifecycle = null;
          if (lifecycle.sessionId) {
            await request(
              `/api/v1/delivery-agent-auth/tracking-sessions/${lifecycle.sessionId}`,
              { method: "DELETE" },
            ).catch(() => undefined);
          }
          await stopNativeDeliveryTracking().catch(() => undefined);
        }
        if (mounted) {
          setGpsTrackingState("error");
          setNotice(error instanceof Error ? error.message : "Background GPS tracking could not start.");
        }
      });

      // Android continues tracking when React checks or remounts this effect.
      return () => {
        mounted = false;
      };
    }

    if (!gpsDeliveryId) {
      setGpsTrackingState("inactive");
      return;
    }

    let mounted = true;
    let watchId: number | null = null;
    let lastSentAt = 0;
    setGpsTrackingState("starting");

    if (!navigator.geolocation) {
      setGpsTrackingState("unavailable");
      return () => {
        mounted = false;
      };
    }

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (!mounted) return;
        setGpsTrackingState("active");
        const now = Date.now();
        if (now - lastSentAt < 10000) return;
        lastSentAt = now;
        void request(`/api/v1/deliveries/${gpsDeliveryId}/location`, {
          method: "POST",
          body: JSON.stringify({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyM: position.coords.accuracy,
            heading: position.coords.heading,
            speedMps: position.coords.speed,
            recordedAt: new Date(position.timestamp).toISOString(),
          }),
        }).then(async (response) => {
          if (!response.ok && mounted) {
            const payload = await response.json().catch(() => ({})) as { message?: string };
            if (response.status !== 429) setGpsTrackingState("error");
            if (response.status !== 429) setNotice(payload.message || "GPS location could not be saved.");
          }
        }).catch(() => {
          if (mounted) setGpsTrackingState("error");
        });
      },
      (error) => {
        if (!mounted) return;
        setGpsTrackingState(error.code === error.PERMISSION_DENIED ? "denied" : "error");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );

    return () => {
      mounted = false;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, [activeJobId, gpsDeliveryId, gpsDeliveryJob?.order, gpsDeliveryJob?.backendStatus, request, workspaceLoading]);
  // The backend currently assigns deliveries directly; it has no separate offer/acceptance resource.
  const offered: Job[] = [];
  const accepted = jobs.filter((job) => job.status === "accepted");
  const history = jobs.filter((job) => terminalBackendStatuses.includes(job.backendStatus)).map((job) => {
    const outcome: HistoryOutcome = job.backendStatus === "DELIVERED" ? "delivered" : job.backendStatus === "RETURNED" ? "returned" : "unsuccessful";
    const latestAttempt = job.attempts[0];
    const reason = latestAttempt?.status?.replaceAll("_", " ").toLowerCase() || job.backendStatus.replaceAll("_", " ").toLowerCase();
    return {
      order: job.order, customer: job.customer, area: job.area || job.address,
      date: new Date(latestAttempt?.attemptedAt || job.updatedAt).toLocaleString(),
      outcome, reason, attempts: `${job.attempts.length || 0} attempt${job.attempts.length === 1 ? "" : "s"}`,
      note: latestAttempt?.notes || "No delivery-attempt note recorded.", packageStatus: job.packageStatus,
    };
  });
  const routeAssignmentCount = offered.length + accepted.length;
  const acceptedShare = routeAssignmentCount ? Math.round((accepted.length / routeAssignmentCount) * 100) : 0;
  const currentStage = stages.findIndex((stage) => stage.id === deliveryStatus);
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  }, []);

  const updateAgentAvailability = async () => {
    const nextStatus = online ? "OFFLINE" : "AVAILABLE";
    try {
      const response = await request("/api/v1/deliveries/agent-profile/me", {
        method: "PATCH",
        body: JSON.stringify({ availabilityStatus: nextStatus }),
      });
      const payload = await response.json().catch(() => ({})) as { profile?: AgentProfile; message?: string };
      if (!response.ok || !payload.profile) throw new Error(payload.message || "Unable to update availability.");
      setAgentProfile(payload.profile);
      setNotice(nextStatus === "AVAILABLE" ? "You are now available for delivery assignments." : "Your availability is now offline.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to update availability.");
    }
  };

  const refreshAgentVehicles = async () => {
    const response = await request("/api/v1/deliveries/agent-profile/me/vehicles");
    const payload = await response.json().catch(() => ({})) as { vehicles?: AgentVehicleProfile[]; message?: string };
    if (!response.ok) throw new Error(payload.message || "Unable to refresh registered vehicles.");
    setAgentProfile((current) => current ? { ...current, vehicles: payload.vehicles ?? [] } : current);
  };

  const registerAgentVehicle = async (values: AgentVehicleFormValues) => {
    setVehicleError("");
    const requiredDocuments: Array<keyof AgentVehicleDocumentFiles> = ["registration", "insurance", "roadworthiness"];
    for (const type of requiredDocuments) {
      const file = vehicleDocuments[type];
      if (!file) {
        setVehicleError(`Upload the ${type} document before submitting the vehicle.`);
        return;
      }
      if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
        setVehicleError("Vehicle documents must be PDF, JPEG, or PNG files.");
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setVehicleError("Each vehicle document must be 10 MB or smaller.");
        return;
      }
    }

    setVehicleSaving(true);
    let createdVehicleId: string | null = null;
    try {
      const response = await request("/api/v1/deliveries/agent-profile/me/vehicles", {
        method: "POST",
        body: JSON.stringify({
          vehicleType: values.vehicleType,
          ownershipType: values.ownershipType,
          registrationNumber: values.registrationNumber.trim(),
          make: values.make.trim() || null,
          model: values.model.trim() || null,
        }),
      });
      const payload = await response.json().catch(() => ({})) as { vehicle?: AgentVehicleProfile; message?: string };
      if (!response.ok || !payload.vehicle) {
        throw new Error(payload.message || "Unable to register this vehicle.");
      }
      createdVehicleId = payload.vehicle.id;

      for (const type of requiredDocuments) {
        const file = vehicleDocuments[type];
        if (!file) continue;
        const body = new FormData();
        body.append("document", file);
        const uploadResponse = await request(
          `/api/v1/deliveries/agent-profile/me/vehicles/${createdVehicleId}/documents/${type}`,
          { method: "POST", body },
        );
        const uploadPayload = await uploadResponse.json().catch(() => ({})) as { message?: string };
        if (!uploadResponse.ok) {
          throw new Error(uploadPayload.message || `Vehicle registered, but the ${type} document could not be uploaded. You can retry after refreshing.`);
        }
      }

      await refreshAgentVehicles();
      vehicleForm.reset();
      setVehicleDocuments({ registration: null, insurance: null, roadworthiness: null });
      setShowVehicleForm(false);
      setNotice("Vehicle registered and all documents submitted for operations verification.");
    } catch (error) {
      if (createdVehicleId) {
        try { await refreshAgentVehicles(); } catch { /* retain the original upload or registration error */ }
      }
      setVehicleError(error instanceof Error ? error.message : "Unable to register this vehicle.");
    } finally {
      setVehicleSaving(false);
    }
  };

  const uploadVehicleDocument = async (
    vehicleId: string,
    type: keyof AgentVehicleDocumentFiles,
    file: File,
  ) => {
    setVehicleError("");
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      setVehicleError("Vehicle documents must be PDF, JPEG, or PNG files.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setVehicleError("Vehicle documents must be 10 MB or smaller.");
      return;
    }
    const body = new FormData();
    body.append("document", file);
    try {
      const response = await request(
        `/api/v1/deliveries/agent-profile/me/vehicles/${vehicleId}/documents/${type}`,
        { method: "POST", body },
      );
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || `Unable to upload the ${type} document.`);
      await refreshAgentVehicles();
      setNotice(`${type[0].toUpperCase() + type.slice(1)} document uploaded successfully.`);
    } catch (error) {
      setVehicleError(error instanceof Error ? error.message : `Unable to upload the ${type} document.`);
    }
  };

  const resubmitAgentVehicle = async (vehicleId: string) => {
    setVehicleError("");
    try {
      const response = await request(`/api/v1/deliveries/agent-profile/me/vehicles/${vehicleId}/resubmit`, { method: "POST" });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to resubmit this vehicle.");
      await refreshAgentVehicles();
      setNotice("Vehicle resubmitted for operations verification.");
    } catch (error) {
      setVehicleError(error instanceof Error ? error.message : "Unable to resubmit this vehicle.");
    }
  };

  const saveAgentProfile = async (values: AgentProfileFormValues) => {
    // Treat any missing form value as an empty string at the API boundary.
    // This protects profile saves from stale/incomplete browser form state.
    const submittedValues = values ?? profileForm.getValues();
    const normalizedValues = {
      phone: String(submittedValues?.phone ?? "").trim() || null,
      photoUrl: String(submittedValues?.photoUrl ?? "").trim() || null,
      emergencyContactName: String(submittedValues?.emergencyContactName ?? "").trim() || null,
      emergencyContactPhone: String(submittedValues?.emergencyContactPhone ?? "").trim() || null,
      emergencyContactRelationship: String(submittedValues?.emergencyContactRelationship ?? "").trim() || null,
    };
    if (Object.values(normalizedValues).every((value) => value === null)) {
      profileForm.setError("root", {
        type: "manual",
        message: "Add at least one profile detail before saving.",
      });
      return;
    }
    try {
      const response = await request("/api/v1/deliveries/agent-profile/me", {
        method: "PATCH",
        body: JSON.stringify(normalizedValues),
      });
      const payload = await response.json().catch(() => ({})) as {
        profile?: AgentProfile;
        message?: string;
      };
      if (!response.ok || !payload.profile) throw new Error(payload.message || "Unable to save your profile.");
      setAgentProfile(payload.profile);
      resetProfileForm({
        phone: payload.profile.phone ?? account?.phone ?? "",
        photoUrl: payload.profile.photoUrl ?? "",
        emergencyContactName: payload.profile.emergencyContactName ?? "",
        emergencyContactPhone: payload.profile.emergencyContactPhone ?? "",
        emergencyContactRelationship: payload.profile.emergencyContactRelationship ?? "",
      });
      setNotice("Your delivery partner profile has been saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save your profile.");
    }
  };

  const updateJob = (id: string, status: AssignmentStatus) => {
    setJobs((current) => current.map((job) => job.id === id ? { ...job, status } : job));
  };

  const openJob = async (job: Job) => {
    // Read the current backend state before opening the job. The list can be
    // older than the delivery status already persisted by the operations API.
    try {
      const response = await request("/api/v1/deliveries/mine");
      const payload = await response.json().catch(() => ({})) as {
        deliveries?: ApiDelivery[];
        message?: string;
      };
      if (!response.ok) {
        throw new Error(payload.message || "Unable to refresh this delivery.");
      }

      const latestDelivery = (payload.deliveries ?? []).find(
        (delivery) => delivery.id === job.id,
      );
      if (!latestDelivery) {
        throw new Error("This delivery is no longer assigned to your account. Refresh your task list.");
      }

      const latestJob = mapDeliveryToJob(latestDelivery);
      setJobs((current) => current.map((item) => item.id === latestJob.id ? latestJob : item));
      setActiveJobId(latestJob.id);

      const stageByStatus: Record<string, DeliveryStatus> = {
        ASSIGNED: "accepted", PICKED_UP: "picked-up", IN_TRANSIT: "on-the-way",
        OUT_FOR_DELIVERY: "arrived", DELIVERED: "delivered",
      };
      setDeliveryStatus(stageByStatus[latestJob.backendStatus] || "accepted");
      setProofSaved(false);
      setPhotoPreview(null);
      setHasSignature(false);
      setRecipient(latestJob.customer);
      setDeliveryNote("");
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error
        ? `Could not refresh this delivery: ${error.message}`
        : "Could not refresh this delivery. Please try again.");
    }
  };

  const advanceStage = async () => {
    const next = stages[Math.min(currentStage + 1, stages.length - 1)].id;
    if (!activeJob) return;
    if (next === "delivered") {
      setDeliveryStatus(next);
      setNotice("Complete the delivery confirmation below to mark this delivery as delivered.");
      return;
    }
    const statusByStage: Partial<Record<DeliveryStatus, string>> = {
      "picked-up": "PICKED_UP", "on-the-way": "IN_TRANSIT", arrived: "OUT_FOR_DELIVERY",
    };
    const backendStatus = statusByStage[next];
    if (!backendStatus) return;
    try {
      const response = await request(`/api/v1/deliveries/${activeJob.id}/status`, {
        method: "PATCH", body: JSON.stringify({ status: backendStatus }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to update delivery status.");
      setJobs((current) => current.map((job) => job.id === activeJob.id ? { ...job, backendStatus, updatedAt: new Date().toISOString() } : job));

      // Push the confirmed backend status directly to Android instead of relying
      // only on the tracking effect to notice the React state change.
      if (isNativeDeliveryAgentApp() && nativeTrackingLifecycle?.deliveryId === activeJob.id) {
        try {
          await nativeTrackingLifecycle.promise;
          await updateNativeDeliveryTrackingNotification({
            orderReference: activeJob.order || activeJob.id,
            deliveryStatus: backendStatus,
          });
        } catch (notificationError) {
          setNotice(notificationError instanceof Error
            ? `Delivery progress was saved, but the phone notification could not be updated: ${notificationError.message}`
            : "Delivery progress was saved, but the phone notification could not be updated.");
          setDeliveryStatus(next);
          return;
        }
      }

      setDeliveryStatus(next);
      setNotice("Delivery progress saved and phone notification updated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to update delivery status.");
    }
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice("Camera access is unavailable. Open this page over HTTPS or localhost in a supported browser, or choose an existing photo.");
      return;
    }
    setCameraBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => setNotice("The camera could not be started. Check browser permissions and try again."));
        }
      });
    } catch (error) {
      const cameraError = error instanceof Error ? error.name : "";
      setNotice(cameraError === "NotAllowedError" ? "Camera permission was denied. Allow camera access in your browser settings and try again." : cameraError === "NotFoundError" ? "No camera was found on this device. You can choose an existing photo instead." : "Unable to open the camera. Check that another app is not using it, then try again.");
    } finally {
      setCameraBusy(false);
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setNotice("The camera is still starting. Please wait a moment and try again.");
      return;
    }
    const canvas = document.createElement("canvas");
    const maxWidth = 1600;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      setNotice("Could not capture the camera image. Please try again.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setPhotoPreview(canvas.toDataURL("image/jpeg", 0.88));
    if (photoInputRef.current) photoInputRef.current.value = "";
    stopCamera();
    setNotice("Photo captured. Review it before saving proof of delivery.");
  };

  const handlePhotoSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Please choose an image file for proof of delivery.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => setNotice("The selected photo could not be loaded. Please try again.");
    reader.readAsDataURL(file);
  };

  const getSignaturePoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * (canvas.width / bounds.width), y: (event.clientY - bounds.top) * (canvas.height / bounds.height) };
  };

  const startSignature = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = signatureCanvasRef.current;
    const point = getSignaturePoint(event);
    const context = canvas?.getContext("2d");
    if (!canvas || !point || !context) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#173b73";
    isSigningRef.current = true;
  };

  const drawSignature = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isSigningRef.current) return;
    const point = getSignaturePoint(event);
    const context = signatureCanvasRef.current?.getContext("2d");
    if (!point || !context) return;
    event.preventDefault();
    context.lineTo(point.x, point.y);
    context.stroke();
    setHasSignature(true);
  };

  const stopSignature = () => { isSigningRef.current = false; };

  const clearSignature = () => {
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const finishDelivery = async () => {
    if (!activeJob) return;
    if (!recipient.trim()) {
      setNotice("Enter the recipient's name before completing delivery.");
      return;
    }
    if (!photoPreview) {
      setNotice("Add a delivery photo before completing delivery.");
      return;
    }
    if (!hasSignature) {
      setNotice("Capture the recipient signature before completing delivery.");
      return;
    }
    try {
      const notes = [
        `Recipient: ${recipient.trim()}`,
        deliveryNote.trim() ? `Delivery note: ${deliveryNote.trim()}` : "",
      ].filter(Boolean).join("\n");
      const response = await request(`/api/v1/deliveries/${activeJob.id}/attempts`, {
        method: "POST", body: JSON.stringify({ status: "SUCCESSFUL", notes }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to complete this delivery.");
      setJobs((current) => current.map((job) => job.id === activeJob.id ? { ...job, backendStatus: "DELIVERED", status: "declined", updatedAt: new Date().toISOString() } : job));
      setProofSaved(true);
      setDeliveryStatus("delivered");
      setNotice("Delivery completed and recipient details saved. The photo and signature are still local to this device; evidence upload is not yet supported.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to complete this delivery.");
    }
  };

  const navItems: { id: AgentTab; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "Overview", icon: <LayoutDashboard size={19} strokeWidth={2} /> },
    { id: "tasks", label: "Assignments", icon: <ClipboardCheck size={19} strokeWidth={2} /> },
    { id: "history", label: "Delivery log", icon: <HistoryIcon size={19} strokeWidth={2} /> },
    { id: "profile", label: "My account", icon: <CircleUserRound size={19} strokeWidth={2} /> },
  ];

  return (
    <div id="delivery-agent-app" className="delivery-agent-workspace min-h-screen bg-[#f5f7fb] text-slate-900">
      {apiError && <div role="alert" className="mx-auto mt-3 max-w-6xl px-4 sm:px-6"><div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{apiError}</div></div>}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0d62f1] text-white"><Truck size={21} /></div>
            <div><p className="text-[15px] font-bold tracking-tight">ClickClickBuy</p><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-slate-400">Delivery partner</p></div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`hidden rounded-full px-3 py-1.5 text-[11px] font-semibold sm:inline-flex ${online ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}><span className={`mr-1.5 mt-1 h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`} />{online ? "Online" : "Offline"}</span>
            {gpsTrackingState !== "inactive" && <span role="status" className={`hidden rounded-full px-2.5 py-1.5 text-[10px] font-semibold sm:inline-flex ${gpsTrackingState === "active" ? "bg-emerald-50 text-emerald-700" : gpsTrackingState === "starting" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>{gpsTrackingState === "active" ? "GPS active" : gpsTrackingState === "starting" ? "GPS starting" : gpsTrackingState === "denied" ? "GPS permission denied" : gpsTrackingState === "unavailable" ? "GPS unavailable" : "GPS issue"}</span>}
            <button type="button" aria-label={`Open notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ""}`} aria-expanded={showNotifications} onClick={() => { const next = !showNotifications; setShowNotifications(next); if (next) void refreshNotifications(); }} className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"><Bell size={19} />{unreadNotificationCount > 0 && <span className="absolute -right-0.5 -top-0.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white">{unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}</span>}</button>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e7efff] text-xs font-bold text-[#0d62f1]">{agentInitials}</div>
          </div>
        </div>
        {showNotifications && (
          <div className="absolute right-4 top-[60px] z-50 w-[min(360px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_22px_60px_-24px_rgba(15,23,42,.35)]" role="dialog" aria-label="Notifications">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
              <div><p className="text-sm font-bold text-slate-900">Notifications</p><p className="mt-0.5 text-[10px] text-slate-500">Updates for your delivery shift</p></div>
              <button onClick={() => setShowNotifications(false)} aria-label="Close notifications" className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"><X size={16}/></button>
            </div>
            <div className="max-h-[min(60vh,440px)] overflow-y-auto p-2.5">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-[10px] font-semibold text-slate-500">{unreadNotificationCount} unread</p>
                {unreadNotificationCount > 0 && <button onClick={async () => {
                  const response = await request("/api/v1/delivery-agent-auth/notifications/read-all", { method: "PATCH" });
                  if (response.ok) { setNotifications((items) => items.map((item) => ({ ...item, readAt: new Date().toISOString() }))); setUnreadNotificationCount(0); }
                }} className="text-[10px] font-bold text-[#1767f5] hover:underline">Mark all read</button>}
              </div>
              {notificationsLoading && notifications.length === 0 ? (
                <p className="px-4 py-7 text-center text-xs text-slate-500">Loading notifications…</p>
              ) : notificationsError ? (
                <div className="rounded-xl bg-rose-50 px-4 py-5 text-center"><p className="text-xs text-rose-700">{notificationsError}</p><button onClick={() => void refreshNotifications()} className="mt-2 text-[10px] font-bold text-rose-700">Try again</button></div>
              ) : notifications.length ? (
                <div className="space-y-1">
                  {notifications.map((item) => <button key={item.id} onClick={async () => {
                    if (!item.readAt) {
                      const response = await request(`/api/v1/delivery-agent-auth/notifications/${item.id}/read`, { method: "PATCH" });
                      if (response.ok) {
                        setNotifications((items) => items.map((entry) => entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry));
                        setUnreadNotificationCount((count) => Math.max(0, count - 1));
                      }
                    }
                    setShowNotifications(false);
                    if (item.actionUrl?.startsWith("/delivery-agent")) {
                      const deliveryId = item.metadata?.deliveryId;
                      if (deliveryId) { setTab("tasks"); setActiveJobId(deliveryId); }
                    }
                  }} className={`w-full rounded-xl px-3 py-3 text-left transition hover:bg-slate-50 ${item.readAt ? "bg-white" : "bg-blue-50/70"}`}>
                    <div className="flex items-start gap-2.5"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.readAt ? "bg-slate-200" : "bg-[#1767f5]"}`} />
                      <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-slate-900">{item.title}</span><span className="mt-1 block text-[10px] leading-4 text-slate-600">{item.body}</span><span className="mt-1.5 block text-[9px] text-slate-400">{new Date(item.createdAt).toLocaleString()}</span></span>
                    </div>
                  </button>)}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 px-4 py-7 text-center"><span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-400 shadow-sm"><Bell size={18}/></span><p className="mt-2 text-xs font-semibold text-slate-800">You&apos;re all caught up</p><p className="mt-1 text-[10px] text-slate-500">Assignment and delivery-status updates will appear here.</p></div>
              )}
            </div>
            <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2.5"><p className="text-[9px] text-slate-400">Delivery operations updates</p></div>
          </div>
        )}
      </header>

      <div className="agent-workspace-layout mx-auto grid max-w-6xl grid-cols-1 gap-4 px-3 pb-20 pt-4 sm:gap-6 sm:px-6 sm:pt-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:pb-10">
        <aside className="agent-desktop-sidebar hidden lg:block">
          <div className="sticky top-24">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e7efff] text-sm font-bold text-[#0d62f1]">{agentInitials}</div><div className="min-w-0"><p className="truncate text-sm font-semibold">{agentName}</p><p className="text-[11px] text-slate-500">Delivery agent</p></div></div><button onClick={updateAgentAvailability} className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${online ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}><span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`} />{online ? "You're online" : "You're offline"}</button></div>
            <nav aria-label="Agent workspace sections" className="mt-5 space-y-1">{navItems.map((item) => <button key={item.id} onClick={() => { setTab(item.id); setActiveJobId(null); }} aria-current={tab === item.id ? "page" : undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${tab === item.id ? "bg-[#eaf1ff] text-[#0d62f1]" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}>{item.icon}{item.label}{item.id === "tasks" && <span className="ml-auto rounded-full bg-blue-100 px-2 py-0.5 text-[10px] text-blue-700">{offered.length + accepted.length}</span>}</button>)}</nav>
            <section aria-label="Shift overview" className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_-20px_rgba(15,23,42,.28)]">
              <div className="flex items-center justify-between"><h2 className="text-xs font-bold text-slate-900">Shift overview</h2><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-semibold ${online ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}><span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`}/>{online ? "On duty" : "Offline"}</span></div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div><p className="text-[10px] text-slate-500">New offers</p><p className="mt-1 text-xl font-bold tracking-tight text-slate-900">{offered.length}</p></div>
                <div><p className="text-[10px] text-slate-500">Active jobs</p><p className="mt-1 text-xl font-bold tracking-tight text-slate-900">{accepted.length}</p></div>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2"><p className="text-[10px] font-semibold text-slate-600">Route assignments</p><p className="text-[10px] font-bold text-[#173b73]">{accepted.length} of {routeAssignmentCount} accepted</p></div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#0d62f1]" style={{ width: `${acceptedShare}%` }}/></div>
                <p className="mt-2 text-[9px] leading-4 text-slate-400">Acceptance progress across your current assignments.</p>
              </div>
            </section>
          </div>
        </aside>

        <main id="agent-main-content" aria-label="Delivery agent workspace" tabIndex={-1} className="min-w-0 outline-none">
          {workspaceLoading ? (
            <section aria-label="Loading delivery workspace" aria-busy="true" className="agent-screen-enter space-y-5">
              <div className="h-5 w-32 animate-pulse rounded-lg bg-slate-200" />
              <div className="overflow-hidden rounded-[28px] bg-white p-5 shadow-sm ring-1 ring-slate-100">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 animate-pulse rounded-full bg-slate-200" />
                  <div className="flex-1 space-y-2"><div className="h-3 w-24 animate-pulse rounded bg-slate-200" /><div className="h-5 w-40 animate-pulse rounded bg-slate-200" /><div className="h-3 w-32 animate-pulse rounded bg-slate-100" /></div>
                  <div className="h-8 w-16 animate-pulse rounded-full bg-slate-100" />
                </div>
                <div className="mt-6 grid grid-cols-2 gap-3">{[0,1,2,3].map((item) => <div key={item} className="h-24 animate-pulse rounded-2xl bg-slate-100" />)}</div>
              </div>
              <div className="space-y-3"><div className="h-5 w-36 animate-pulse rounded bg-slate-200" /><div className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-100" /><div className="h-28 animate-pulse rounded-2xl bg-white ring-1 ring-slate-100" /></div>
              <p className="flex items-center justify-center gap-2 py-2 text-xs font-medium text-slate-400"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#1767f5]" />Preparing your delivery workspace…</p>
            </section>
          ) : (
            <>
          {activeJob ? (
            <div className="space-y-4">
              <button onClick={() => setActiveJobId(null)} className="flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft size={15} /> Back to my tasks</button>
              <section className="agent-map-enter relative isolate overflow-hidden rounded-[26px] bg-[#e8f0ec] shadow-[0_14px_34px_-22px_rgba(15,23,42,.45)] ring-1 ring-slate-200/70">
                <div className="absolute inset-0">
                  <svg viewBox="0 0 900 520" preserveAspectRatio="xMidYMid slice" className="h-full min-h-[310px] w-full" role="img" aria-label="Map preview will be available when live GPS is connected"><rect width="900" height="520" fill="#eaf1ed"/><path d="M-30 90 L220 160 L420 80 L650 150 L930 55 M-40 340 L180 270 L390 350 L610 270 L930 360 M100 -30 L180 540 M370 -20 L320 540 M690 -30 L760 550" stroke="#d5e3dc" strokeWidth="34" fill="none"/><path d="M-30 90 L220 160 L420 80 L650 150 L930 55 M-40 340 L180 270 L390 350 L610 270 L930 360 M100 -30 L180 540 M370 -20 L320 540 M690 -30 L760 550" stroke="#fff" strokeWidth="23" fill="none"/><text x="450" y="255" textAnchor="middle" fill="#64748b" fontSize="22" fontWeight="600">Live map will appear when GPS is enabled</text></svg>
                </div>
                <div className="relative flex min-h-[310px] flex-col justify-between p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-2"><span className="inline-flex items-center gap-2 rounded-full bg-white/95 px-3 py-2 text-[10px] font-bold text-slate-700 shadow-sm"><span className="h-2 w-2 animate-pulse rounded-full bg-amber-500"/> ROUTE OVERVIEW</span><button onClick={() => setNotice("Live GPS and map recentering will be enabled when location services are connected.")} aria-label="Recenter map" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#1767f5] shadow-md transition-transform hover:scale-105 active:scale-95"><Navigation size={17}/></button></div>
                  <div className="flex items-end justify-between gap-3"><div className="rounded-2xl bg-white/95 p-3 shadow-lg backdrop-blur"><p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Route distance</p><p className="mt-1 text-lg font-bold text-slate-900">{activeJob.distance}</p><p className="mt-0.5 text-[10px] text-slate-500">Map preview will be enabled with live GPS</p></div><div className="rounded-xl bg-white/95 px-3 py-2.5 text-[10px] font-semibold text-slate-700 shadow-md"><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-[#1767f5]"/> You <span className="mx-2 text-slate-300">·</span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-[#69359a]"/> Drop-off</div></div>
                </div>
              </section>
              <section className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100"><div className="flex items-center gap-2 text-[#1767f5]"><Warehouse size={15}/><p className="text-[9px] font-bold uppercase tracking-wider">Pickup hub</p></div><p className="mt-2 text-[11px] font-semibold text-slate-800">{hubName}</p><p className="mt-0.5 text-[10px] text-slate-500">{hubAddress}</p></div>
                <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100"><div className="flex items-center gap-2 text-[#69359a]"><MapPin size={15}/><p className="text-[9px] font-bold uppercase tracking-wider">Drop-off</p></div><p className="mt-2 text-[11px] font-semibold text-slate-800">{activeJob.address}</p><p className="mt-0.5 text-[10px] text-slate-500">{activeJob.area}</p></div>
              </section>
              <div className="rounded-2xl bg-[#10213f] p-5 text-white sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-blue-100">Active delivery</span><span className="text-xs text-blue-100/70">{activeJob.order}</span></div>
                <p className="mt-5 text-2xl font-bold">{activeJob.customer}</p><p className="mt-1 text-sm text-blue-100/70">{activeJob.address}, {activeJob.area}</p>
                <div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-white/10 p-3"><p className="text-[10px] text-blue-100/60">Delivery window</p><p className="mt-1 text-sm font-semibold">{activeJob.window}</p></div><div className="rounded-xl bg-white/10 p-3"><p className="text-[10px] text-blue-100/60">Distance</p><p className="mt-1 text-sm font-semibold">{activeJob.distance}</p></div></div>
                <div className="mt-4 flex gap-2">{activeJob.phone ? <a href={`tel:${activeJob.phone.replaceAll(" ", "")}`} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-3 py-3 text-xs font-semibold text-slate-900"><PhoneCall size={15} /> Call customer</a> : <span className="flex flex-1 items-center justify-center rounded-xl bg-white/80 px-3 py-3 text-[11px] text-slate-500">No phone number provided</span>}<button onClick={() => setNotice("Turn-by-turn navigation is unavailable in this workspace.")} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#286df0] px-3 py-3 text-xs font-semibold text-white"><Navigation size={15} /> Navigate</button></div>
              </div>

              <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5">
                <div className="flex items-center justify-between"><div><h2 className="text-sm font-bold">Delivery progress</h2><p className="mt-1 text-xs text-slate-500">Update each step as you complete it.</p></div><span className="text-xs font-semibold text-[#0d62f1]">{Math.max(currentStage + 1, 1)} of 5</span></div>
                <div className="mt-5 space-y-0">{stages.map((stage, index) => <div key={stage.id} className="relative flex gap-3 pb-5 last:pb-0"><div className="flex flex-col items-center"><div className={`z-10 flex h-7 w-7 items-center justify-center rounded-full ${index < currentStage ? "bg-emerald-500 text-white" : index === currentStage ? "bg-[#0d62f1] text-white" : "bg-slate-100 text-slate-400"}`}>{index < currentStage ? <Check size={14} /> : <span className="text-[10px] font-bold">{index + 1}</span>}</div>{index < stages.length - 1 && <div className={`absolute top-7 h-[calc(100%-28px)] w-px ${index < currentStage ? "bg-emerald-300" : "bg-slate-200"}`} />}</div><div className="min-w-0 flex-1"><p className={`text-xs font-semibold ${index <= currentStage ? "text-slate-900" : "text-slate-400"}`}>{stage.label}</p><p className="mt-1 text-[11px] text-slate-500">{stage.helper}</p></div>{index === currentStage && stage.id !== "delivered" && <button onClick={advanceStage} className="self-center rounded-lg bg-[#0d62f1] px-3 py-2 text-[10px] font-semibold text-white hover:bg-blue-700">Update</button>}</div>)}</div>
              </section>

              {deliveryStatus === "delivered" && <section className="agent-proof-enter rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5"><div className="flex items-center gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck size={19} /></div><div><h2 className="text-sm font-bold">Proof of delivery</h2><p className="text-[11px] text-slate-500">Record who received the package.</p></div></div><label className="mt-4 block text-xs font-semibold text-slate-700">Recipient name</label><input value={recipient} onChange={(event) => setRecipient(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100" /><label className="mt-4 block text-xs font-semibold text-slate-700">Delivery note (optional)</label><textarea value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} rows={2} placeholder="Add any delivery notes..." className="mt-1.5 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none transition focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100" /><div className="mt-4"><div className="flex items-center justify-between"><label className="text-xs font-semibold text-slate-700">Delivery photo</label>{photoPreview && <button onClick={() => { setPhotoPreview(null); if (photoInputRef.current) photoInputRef.current.value = ""; }} className="text-[10px] font-semibold text-rose-600">Remove photo</button>}</div><input ref={photoInputRef} type="file" accept="image/*" onChange={handlePhotoSelected} className="hidden" /><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" disabled={cameraBusy} onClick={startCamera} className="flex items-center justify-center gap-2 rounded-xl bg-[#1767f5] p-3 text-xs font-semibold text-white transition-all duration-200 hover:bg-blue-700 active:scale-[.98] disabled:opacity-60"><Camera size={16}/>{cameraBusy ? "Opening camera…" : photoPreview ? "Retake photo" : "Take photo"}</button><button type="button" onClick={() => photoInputRef.current?.click()} className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs font-semibold text-slate-600 transition-all duration-200 hover:border-blue-300 hover:bg-blue-50 active:scale-[.99]">Choose image</button></div>{photoPreview && <img src={photoPreview} alt="Delivery proof preview" className="mt-3 max-h-56 w-full rounded-xl border border-slate-200 object-contain" />}</div><div className="mt-4"><div className="flex items-center justify-between"><label className="text-xs font-semibold text-slate-700">Recipient signature</label>{hasSignature && <button onClick={clearSignature} className="text-[10px] font-semibold text-rose-600">Clear signature</button>}</div><p className="mt-1 text-[10px] text-slate-500">Ask the recipient to sign inside the box.</p><canvas ref={signatureCanvasRef} width={720} height={220} onPointerDown={startSignature} onPointerMove={drawSignature} onPointerUp={stopSignature} onPointerCancel={stopSignature} onPointerLeave={stopSignature} className="mt-2 h-32 w-full touch-none rounded-xl border border-dashed border-slate-300 bg-[#fbfcff] cursor-crosshair" aria-label="Recipient signature pad" /><p className="mt-1 text-[9px] text-slate-400">Use your finger or mouse to sign.</p></div><button onClick={finishDelivery} disabled={proofSaved} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0d62f1] px-4 py-3 text-xs font-semibold text-white shadow-[0_6px_16px_-8px_rgba(13,98,241,.8)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700 active:scale-[.99] disabled:bg-emerald-600">{proofSaved ? <><Check size={15} /> Delivery completed</> : "Confirm delivery completion"}</button></section>}
            </div>
          ) : tab === "home" ? (
            <div className="agent-screen-enter space-y-5 pb-2">
              <section
                  className="relative overflow-hidden rounded-[24px] p-4 text-white sm:rounded-[28px] sm:p-7 shadow-[0_18px_45px_-24px_rgba(29,100,230,.65)]"
                  style={{
                    backgroundImage:
                      "linear-gradient(to bottom right, #1767f5, #347cf7, #6aa8ff)",
                  }}
                >
                <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border-[28px] border-white/10" />
                <div className="pointer-events-none absolute -bottom-24 right-24 h-52 w-52 rounded-full border-[24px] border-white/10" />
                <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-white/70 bg-white/20 text-sm font-bold shadow-inner">{agentInitials}</div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-5 text-white/90">{greeting},</p>
                      <h1 className="mt-0.5 break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl">{agentName}</h1>
                      <p className="mt-1 text-xs leading-5 text-white/90">Your ClickClickBuy delivery operations</p>
                    </div>
                  </div>
                  <button onClick={updateAgentAvailability} className={`inline-flex w-fit shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-[11px] font-semibold shadow-sm transition-all duration-300 active:scale-95 ${online ? "border-white/30 bg-white text-emerald-700" : "border-white/30 bg-[#123d88]/40 text-white"}`}><span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500 animate-pulse" : "bg-white/60"}`} />{online ? "You're online" : "Go online"}</button>
                </div>
                <div className="relative mt-4 grid grid-cols-[1fr_auto] items-center gap-3 sm:mt-6 sm:items-end sm:gap-4">
                  <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-blue-100">Today&apos;s route</p><p className="mt-1 text-3xl font-bold tracking-tight">{routeAssignmentCount} <span className="text-base font-medium text-blue-100">assignments</span></p><p className="mt-1 max-w-[260px] text-xs leading-5 text-white/90">Monitor your assigned deliveries and track their progress.</p></div>
                  <div className="flex h-[64px] w-[64px] items-center justify-center rounded-full border-[5px] sm:h-[88px] sm:w-[88px] sm:border-[7px] border-white/25 bg-white/10">
                    <div className="text-center"><p className="text-xl font-bold">{acceptedShare}%</p><p className="text-[8px] font-semibold uppercase tracking-wider text-blue-100">Accepted</p></div>
                  </div>
                </div>
                <div className="relative mt-4 h-1.5 overflow-hidden sm:mt-5 sm:h-2 rounded-full bg-[#0d4dbb]/40"><div className="h-full rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,.65)] transition-all duration-700" style={{ width: `${acceptedShare}%` }} /></div>
                <div className="relative mt-3 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-blue-100 sm:mt-4 sm:gap-2"><span className="inline-flex items-center gap-1.5"><Package size={13}/> {accepted.length} assigned</span><span className="inline-flex items-center gap-1.5"><MapPin size={13}/> {hubName}</span></div>
              </section>

              <section aria-label="Today's delivery summary" className="grid grid-cols-3 gap-2 sm:gap-3">
                <article className="agent-stat-card rounded-xl bg-white p-2.5 shadow-[0_8px_26px_-18px_rgba(15,23,42,.28)] ring-1 ring-[#F4DCCE] sm:rounded-2xl sm:p-4">
                  <div className="agent-stat-icon agent-stat-icon-blue"><ClipboardCheck size={19} strokeWidth={2.25} aria-hidden="true"/></div>
                  <p className="mt-2 text-[10px] font-semibold text-slate-600 sm:mt-3">New offers</p><p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{offered.length}</p><p className="mt-0.5 text-[9px] text-slate-500">Awaiting response</p>
                </article>
                <article className="agent-stat-card rounded-2xl bg-white p-3.5 shadow-[0_8px_26px_-18px_rgba(15,23,42,.28)] ring-1 ring-[#F4DCCE] sm:p-4">
                  <div className="agent-stat-icon agent-stat-icon-orange"><BadgeCheck size={20} strokeWidth={2.25} aria-hidden="true"/></div>
                  <p className="mt-2 text-[10px] font-semibold text-slate-600 sm:mt-3">Active deliveries</p><p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{accepted.length}</p><p className="mt-0.5 text-[9px] font-semibold text-[#173B73]">Assigned and in progress</p>
                </article>
                <article className="agent-stat-card rounded-2xl bg-white p-3.5 shadow-[0_8px_26px_-18px_rgba(15,23,42,.28)] ring-1 ring-[#F4DCCE] sm:p-4">
                  <div className="agent-stat-icon agent-stat-icon-peach"><Route size={20} strokeWidth={2.25} aria-hidden="true"/></div>
                  <p className="mt-2 text-[10px] font-semibold text-slate-600 sm:mt-3">Completed</p><p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">{history.length}</p><p className="mt-0.5 text-[9px] text-slate-500">Recorded handovers</p>
                </article>
              </section>

              <section>
                <div className="mb-3 flex items-end justify-between gap-3"><div><h2 className="text-sm font-bold tracking-tight text-slate-900">Assignment offers</h2><p className="mt-1 text-[11px] text-slate-500">Deliveries are assigned directly by dispatch and appear in your active list.</p></div><button onClick={() => setTab("tasks")} className="shrink-0 text-[11px] font-semibold text-[#1767f5] transition-colors hover:text-blue-800">View all <ArrowRight size={12} className="ml-1 inline"/></button></div>
                {offered.length ? <div className="space-y-3">{offered.map((job, index) => <article key={job.id} style={{ animationDelay: `${index * 90}ms` }} className="agent-card-enter overflow-hidden rounded-[22px] bg-white shadow-[0_7px_24px_-18px_rgba(15,23,42,.35)] ring-1 ring-slate-100 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
                  <div className="flex items-center justify-between bg-[#edf4ff] px-4 py-2.5"><span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#1767f5]"><span className="h-1.5 w-1.5 rounded-full bg-[#1767f5] animate-pulse"/> NEW PICKUP</span><span className="text-[10px] font-semibold text-slate-400">{job.order}</span></div>
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#fff5dc] text-amber-600"><PackageSearch size={21} strokeWidth={2}/></div><div className="min-w-0 flex-1"><h3 className="text-sm font-bold text-slate-900">{job.customer}</h3><p className="mt-1 text-[11px] leading-5 text-slate-500">{job.address}, {job.area}</p></div><span className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{job.distance}</span></div>
                    <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#f7f9fc] p-3"><div><p className="text-[9px] font-medium uppercase tracking-wider text-slate-400">Package</p><p className="mt-1 text-[11px] font-semibold text-slate-700">{job.items}</p></div><div><p className="text-[9px] font-medium uppercase tracking-wider text-slate-400">Delivery window</p><p className="mt-1 text-[11px] font-semibold text-slate-700">{job.window}</p></div></div>
                    <div className="mt-4 flex gap-2"><button onClick={() => updateJob(job.id, "declined")} className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-3 text-[11px] font-semibold text-slate-500 transition-all duration-200 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 active:scale-[.98]">Decline</button><button onClick={() => { updateJob(job.id, "accepted"); openJob({ ...job, status: "accepted" }); }} className="flex-[1.4] rounded-xl bg-[#1767f5] px-3 py-3 text-[11px] font-semibold text-white shadow-[0_5px_12px_-6px_rgba(23,103,245,.8)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700 active:scale-[.98]">Accept assignment <ArrowRight size={13} className="ml-1 inline"/></button></div>
                  </div>
                </article>)}</div> : <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-100"><CheckCircle2 className="mx-auto text-emerald-500" /><p className="mt-2 text-sm font-semibold">You&apos;re all caught up</p><p className="mt-1 text-xs text-slate-500">Dispatch assignments appear in your active deliveries once assigned.</p></div>}
              </section>


            </div>
          ) : tab === "tasks" ? (
            <div className="agent-screen-enter space-y-5 pb-2">
              <div className="flex items-end justify-between gap-3">
                <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#1767f5]">Delivery assignments</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">My tasks</h1><p className="mt-1 text-xs text-slate-500">Review incoming offers and manage your assigned deliveries.</p></div>
                <div className="hidden h-11 w-11 items-center justify-center rounded-2xl bg-[#eaf1ff] text-[#1767f5] sm:flex"><Truck size={21}/></div>
              </div>

              <section className="grid grid-cols-2 gap-3">
                <div className="relative overflow-hidden rounded-2xl bg-[#69359a] p-4 text-white shadow-[0_12px_28px_-18px_rgba(105,53,154,.75)]"><div className="absolute -right-5 -top-7 h-24 w-24 rounded-full border-[13px] border-white/10"/><p className="relative text-[10px] font-medium text-white/75">Waiting for response</p><p className="relative mt-1 text-3xl font-bold">{offered.length}</p><p className="relative mt-1 text-[10px] text-white/75">New assignment offers</p></div>
                <div className="relative overflow-hidden rounded-2xl bg-[#1767f5] p-4 text-white shadow-[0_12px_28px_-18px_rgba(23,103,245,.75)]"><div className="absolute -right-5 -top-7 h-24 w-24 rounded-full border-[13px] border-white/10"/><p className="relative text-[10px] font-medium text-white/75">Assigned deliveries</p><p className="relative mt-1 text-3xl font-bold">{accepted.length}</p><p className="relative mt-1 text-[10px] text-white/75">Ready for your next step</p></div>
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-slate-900">Pending assignment offers</h2><p className="mt-1 text-[11px] text-slate-500">No separate offer workflow is currently provided by the delivery service.</p></div><span className="rounded-full bg-[#f1eafb] px-2.5 py-1 text-[10px] font-bold text-[#69359a]">{offered.length} pending</span></div>
                {offered.length ? <div className="space-y-3">{offered.map((job,index) => <article key={job.id} style={{animationDelay:`${index*90}ms`}} className="agent-card-enter overflow-hidden rounded-[22px] bg-white shadow-[0_7px_24px_-18px_rgba(15,23,42,.35)] ring-1 ring-slate-100 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
                  <div className="flex items-center justify-between bg-[#f3ecfa] px-4 py-2.5"><span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#69359a]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#8b4cba]"/> NEW DELIVERY REQUEST</span><span className="text-[10px] font-semibold text-slate-400">{job.order}</span></div>
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[.14em] text-slate-400">Delivery for</p><h3 className="mt-1 text-sm font-bold text-slate-900">{job.customer}</h3></div><span className="rounded-xl bg-[#f7f9fc] px-3 py-2 text-right"><span className="block text-[9px] uppercase tracking-wider text-slate-400">Route</span><span className="mt-0.5 block text-xs font-bold text-slate-800">{job.distance}</span></span></div>
                    <div className="mt-4 rounded-2xl bg-[#f8f9fc] p-3.5">
                      <div className="flex gap-3"><div className="flex w-5 shrink-0 flex-col items-center"><span className="mt-0.5 h-3 w-3 rounded-full border-[3px] border-[#1767f5] bg-white"/><span className="my-1 h-9 w-px border-l border-dashed border-slate-300"/><span className="h-3 w-3 rounded-full bg-[#69359a] ring-4 ring-[#eee5f6]"/></div><div className="min-w-0 flex-1 space-y-3"><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Pickup point</p><p className="mt-0.5 text-[11px] font-semibold text-slate-800">{hubName}</p><p className="mt-0.5 text-[10px] text-slate-500">{hubAddress}</p></div><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Drop-off address</p><p className="mt-0.5 text-[11px] font-semibold text-slate-800">{job.address}</p><p className="mt-0.5 text-[10px] text-slate-500">{job.area}</p></div></div></div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2"><div className="rounded-xl border border-slate-100 p-3"><p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Package</p><p className="mt-1 text-[11px] font-semibold text-slate-700">{job.items}</p></div><div className="rounded-xl border border-slate-100 p-3"><p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Delivery window</p><p className="mt-1 text-[11px] font-semibold text-slate-700">{job.window}</p></div></div>
                    <div className="mt-4 flex gap-2"><button onClick={() => updateJob(job.id,"declined")} className="flex-1 rounded-xl bg-[#fff0f0] px-3 py-3 text-[11px] font-bold text-[#df4545] transition-all duration-200 hover:bg-[#ffe3e3] active:scale-[.98]">Decline</button><button onClick={() => { updateJob(job.id,"accepted"); openJob({...job,status:"accepted"}); }} className="flex-[1.5] rounded-xl bg-[#13a538] px-3 py-3 text-[11px] font-bold text-white shadow-[0_5px_14px_-7px_rgba(19,165,56,.8)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#0e8d2e] active:scale-[.98]">Accept order <ArrowRight size={13} className="ml-1 inline"/></button></div>
                  </div>
                </article>)}</div> : <div className="rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-100"><CheckCircle2 className="mx-auto text-emerald-500" /><p className="mt-2 text-sm font-semibold text-slate-900">No assigned deliveries yet</p><p className="mt-1 text-xs text-slate-500">New delivery offers will appear here when dispatch assigns them.</p></div>}
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-slate-900">Active deliveries</h2><p className="mt-1 text-[11px] text-slate-500">Open a delivery to view details and update progress.</p></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-[#1767f5]">{accepted.length} active</span></div>
                {accepted.length ? <div className="space-y-2.5">{accepted.map((job,index) => <button key={job.id} onClick={() => openJob(job)} style={{animationDelay:`${index*70}ms`}} className="agent-card-enter group flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-[0_5px_20px_-16px_rgba(15,23,42,.3)] ring-1 ring-slate-100 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#eaf1ff] text-[#1767f5]"><PackageSearch size={20} strokeWidth={2}/></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-slate-900">{job.order}</p><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700">{job.backendStatus.replaceAll("_", " ")}</span></div><p className="mt-1 truncate text-[11px] text-slate-500">{job.customer} · {job.area}</p><p className="mt-1 text-[10px] font-medium text-slate-400">{job.window}</p></div><ChevronRight size={18} className="shrink-0 text-slate-300 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[#1767f5]"/></button>)}</div> : <div className="rounded-2xl bg-white p-4 text-xs text-slate-500 shadow-sm ring-1 ring-slate-100">No active deliveries are currently assigned to your account.</div>}
              </section>
            </div>
          ) : tab === "history" ? (
            <div className="agent-screen-enter space-y-5 pb-2">
              <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#1767f5]">Your delivery activity</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Delivery history</h1><p className="mt-1 text-xs text-slate-500">View completed deliveries, failed attempts and returned consignments.</p></div>
              <section className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-emerald-50 p-3"><p className="text-[9px] font-semibold text-emerald-700">Delivered</p><p className="mt-1 text-2xl font-bold text-emerald-800">{history.filter((item)=>item.outcome==="delivered").length}</p></div>
                <div className="rounded-2xl bg-amber-50 p-3"><p className="text-[9px] font-semibold text-amber-700">Unsuccessful</p><p className="mt-1 text-2xl font-bold text-amber-800">{history.filter((item)=>item.outcome==="unsuccessful").length}</p></div>
                <div className="rounded-2xl bg-blue-50 p-3"><p className="text-[9px] font-semibold text-blue-700">Returned</p><p className="mt-1 text-2xl font-bold text-blue-800">{history.filter((item)=>item.outcome==="returned").length}</p></div>
              </section>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {([{id:"all",label:"All",count:history.length},{id:"delivered",label:"Delivered",count:history.filter(x=>x.outcome==="delivered").length},{id:"unsuccessful",label:"Unsuccessful",count:history.filter(x=>x.outcome==="unsuccessful").length},{id:"returned",label:"Returned",count:history.filter(x=>x.outcome==="returned").length}] as {id:HistoryFilter;label:string;count:number}[]).map(filter=><button key={filter.id} onClick={()=>{setHistoryFilter(filter.id);setExpandedHistoryId(null);}} className={`shrink-0 rounded-full px-3.5 py-2 text-[10px] font-bold transition-all duration-200 active:scale-95 ${historyFilter===filter.id?"bg-[#1767f5] text-white shadow-md shadow-blue-200":"bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{filter.label} <span className={historyFilter===filter.id?"ml-1 text-blue-100":"ml-1 text-slate-400"}>{filter.count}</span></button>)}
              </div>
              <section className="space-y-3">
                {history.filter(item=>historyFilter==="all"||item.outcome===historyFilter).map((item,index)=>{
                  const expanded=expandedHistoryId===item.order;
                  const delivered=item.outcome==="delivered";
                  const returned=item.outcome==="returned";
                  const label=delivered?"Delivered":returned?"Returned":"Unsuccessful";
                  return <article key={item.order} style={{animationDelay:`${index*55}ms`}} className="agent-card-enter overflow-hidden rounded-[20px] bg-white shadow-[0_6px_22px_-18px_rgba(15,23,42,.35)] ring-1 ring-slate-100 transition-shadow duration-300 hover:shadow-md">
                    <button onClick={()=>setExpandedHistoryId(expanded?null:item.order)} aria-expanded={expanded} className="flex w-full items-center gap-3 p-4 text-left">
                      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${delivered?"bg-emerald-50 text-emerald-600":returned?"bg-blue-50 text-blue-600":"bg-amber-50 text-amber-600"}`}>{delivered?<CheckCircle2 size={20}/>:returned?<Package size={20}/>:<UserRound size={20}/>}</div>
                      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-slate-900">{item.order}</p><span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${delivered?"bg-emerald-50 text-emerald-700":returned?"bg-blue-50 text-blue-700":"bg-amber-50 text-amber-700"}`}>{label}</span></div><p className="mt-1 truncate text-[11px] font-semibold text-slate-700">{item.customer} · {item.area}</p><p className="mt-1 text-[10px] text-slate-400">{item.date}</p></div>
                      <ChevronRight size={17} className={`shrink-0 text-slate-300 transition-transform duration-300 ${expanded?"rotate-90 text-[#1767f5]":""}`}/>
                    </button>
                    <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${expanded?"grid-rows-[1fr] opacity-100":"grid-rows-[0fr] opacity-0"}`}><div className="overflow-hidden"><div className="border-t border-slate-100 bg-[#fafbfe] px-4 py-4">
                      <div className="grid grid-cols-2 gap-3"><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Outcome / reason</p><p className="mt-1 text-[11px] font-semibold text-slate-800">{item.reason}</p></div><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Attempts</p><p className="mt-1 text-[11px] font-semibold text-slate-800">{item.attempts}</p></div></div>
                      <div className="mt-3"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Agent notes</p><p className="mt-1 text-[11px] leading-5 text-slate-600">{item.note}</p></div>
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-white p-3 ring-1 ring-slate-100"><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Package status</p><p className="mt-1 text-[11px] font-semibold text-slate-800">{item.packageStatus}</p></div><span className={`h-2 w-2 rounded-full ${delivered?"bg-emerald-500":returned?"bg-blue-500":"bg-amber-500"}`}/></div>
                    </div></div></div>
                  </article>;
                })}
                {history.filter(item=>historyFilter==="all"||item.outcome===historyFilter).length===0&&<div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-100"><ClipboardList className="mx-auto text-slate-300"/><p className="mt-2 text-sm font-semibold text-slate-800">No records in this category</p><p className="mt-1 text-xs text-slate-500">Try another history filter.</p></div>}
              </section>
              <p className="text-center text-[9px] text-slate-400">ClickClickBuy delivery log · Assigned delivery records</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold">My account</h1>
                <p className="mt-1 text-xs text-slate-500">Manage your delivery partner profile and contact details.</p>
              </div>
              <section className="overflow-hidden rounded-[24px] bg-white shadow-[0_12px_34px_-24px_rgba(15,23,42,.28)] ring-1 ring-slate-200/70">
                <div className="space-y-6 p-5 sm:p-6">
                  <section>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div><h3 className="text-sm font-bold text-slate-900">Verified identity</h3><p className="mt-1 text-[11px] text-slate-500">Loaded from your delivery-agent account.</p></div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[9px] font-bold text-emerald-700"><ShieldCheck size={12}/> Protected</span>
                    </div>
                    <div className="agent-verified-identity-grid rounded-2xl border border-slate-100 p-3">
                      <div className="agent-verified-identity-item">
                        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Full name</p><p className="mt-1 truncate text-sm font-semibold text-slate-900">{agentName}</p></div>
                        <ShieldCheck size={16} className="shrink-0 text-slate-400"/>
                      </div>
                      <div className="agent-verified-identity-item">
                        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Email address</p><p className="mt-1 truncate text-sm font-semibold text-slate-900">{account?.email || agentProfile?.deliveryAgentAccount?.email || "Not provided"}</p></div>
                        <ShieldCheck size={16} className="shrink-0 text-slate-400"/>
                      </div>
                      <div className="agent-verified-identity-item">
                        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Agent ID</p><p className="mt-1 text-sm font-semibold text-slate-900">{agentCode}</p></div>
                        <ShieldCheck size={16} className="shrink-0 text-slate-400"/>
                      </div>
                    </div>
                    <p className="mt-2 text-[10px] leading-5 text-slate-500">Identity changes are managed by authorized ClickClickBuy operations staff. These details are not ordinary profile form fields.</p>
                  </section>
                  <Form {...profileForm}>
                  <form onSubmit={profileForm.handleSubmit(saveAgentProfile)} className="agent-profile-form space-y-5" noValidate>
                    <section>
                      <div className="mb-3"><h3 className="text-sm font-bold text-slate-900">Contact and profile details</h3><p className="mt-1 text-[11px] text-slate-500">Your existing information is loaded automatically. Update only what has changed.</p></div>
                      <div className="agent-profile-field-grid gap-4">
                        <FormField control={profileForm.control} name="phone" render={({ field }) => (
                          <FormItem className="grid gap-2 text-xs font-semibold text-slate-700">
                            <FormLabel className="text-xs font-semibold text-slate-700">Phone number</FormLabel>
                            <div className="agent-profile-input-shell"><FormControl><input {...field} onChange={(event) => { field.onChange(event); profileForm.clearErrors("root"); }} type="tel" placeholder="Phone number not provided" className="agent-profile-input h-11 w-full min-w-0 px-3 text-sm font-normal" /></FormControl><FormMessage /></div>
                          </FormItem>
                        )} />
                        <FormField control={profileForm.control} name="photoUrl" render={({ field }) => (
                          <FormItem className="grid gap-2 text-xs font-semibold text-slate-700">
                            <FormLabel className="text-xs font-semibold text-slate-700">Profile photo URL</FormLabel>
                            <div className="agent-profile-input-shell"><FormControl><input {...field} onChange={(event) => { field.onChange(event); profileForm.clearErrors("root"); }} type="url" placeholder="Add a photo URL" className="agent-profile-input h-11 w-full min-w-0 px-3 text-sm font-normal" /></FormControl><FormMessage /></div>
                          </FormItem>
                        )} />
                      </div>
                    </section>
                    <section className="border-t border-slate-100 pt-5">
                      <div className="mb-3"><h3 className="text-sm font-bold text-slate-900">Emergency contact</h3><p className="mt-1 text-[11px] text-slate-500">Who should operations contact if we cannot reach you?</p></div>
                      <div className="agent-profile-field-grid gap-4">
                        <FormField control={profileForm.control} name="emergencyContactName" render={({ field }) => (
                          <FormItem className="grid gap-2 text-xs font-semibold text-slate-700">
                            <FormLabel className="text-xs font-semibold text-slate-700">Contact name</FormLabel>
                            <div className="agent-profile-input-shell"><FormControl><input {...field} onChange={(event) => { field.onChange(event); profileForm.clearErrors("root"); }} placeholder="Not provided" className="agent-profile-input h-11 w-full min-w-0 px-3 text-sm font-normal" /></FormControl><FormMessage /></div>
                          </FormItem>
                        )} />
                        <FormField control={profileForm.control} name="emergencyContactPhone" render={({ field }) => (
                          <FormItem className="grid gap-2 text-xs font-semibold text-slate-700">
                            <FormLabel className="text-xs font-semibold text-slate-700">Contact phone</FormLabel>
                            <div className="agent-profile-input-shell"><FormControl><input {...field} onChange={(event) => { field.onChange(event); profileForm.clearErrors("root"); }} type="tel" placeholder="Not provided" className="agent-profile-input h-11 w-full min-w-0 px-3 text-sm font-normal" /></FormControl><FormMessage /></div>
                          </FormItem>
                        )} />
                        <FormField control={profileForm.control} name="emergencyContactRelationship" render={({ field }) => (
                          <FormItem className="grid min-w-0 gap-2 text-xs font-semibold text-slate-700">
                            <FormLabel className="text-xs font-semibold text-slate-700">Relationship</FormLabel>
                            <div className="agent-profile-input-shell"><FormControl><input {...field} onChange={(event) => { field.onChange(event); profileForm.clearErrors("root"); }} placeholder="e.g. Parent, spouse or sibling" className="agent-profile-input h-11 w-full min-w-0 px-3 text-sm font-normal" /></FormControl><FormMessage /></div>
                          </FormItem>
                        )} />
                      </div>
                    </section>
                    {profileForm.formState.errors.root?.message && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{profileForm.formState.errors.root.message}</p>}
                    <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[10px] leading-5 text-slate-500">Your verified name and email are managed by authorized operations staff.</p>
                      <button type="submit" disabled={profileForm.formState.isSubmitting} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1767f5] px-5 py-3 text-xs font-bold text-white shadow-[0_7px_18px_-10px_rgba(23,103,245,.9)] transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">{profileForm.formState.isSubmitting ? "Saving changes..." : "Save profile changes"} <ArrowRight size={14}/></button>
                    </div>
                  </form>
                  </Form>
                </div>
              </section>
              <button onClick={() => void signOut()} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-600">Sign out</button>
              <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200/70">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Registered vehicles</h2>
                    <p className="mt-1 text-[11px] text-slate-500">Register the vehicle you use for ClickClickBuy deliveries. Operations must verify it before it is approved.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">{agentProfile?.vehicles?.filter((vehicle) => vehicle.isActive).length ?? 0} active</span>
                    <button type="button" onClick={() => { setShowVehicleForm((value) => !value); setVehicleError(""); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#1767f5] px-3 py-2 text-[11px] font-bold text-white transition hover:bg-blue-700">
                      {showVehicleForm ? <X size={14}/> : <Plus size={14}/>}
                      {showVehicleForm ? "Close form" : "Register vehicle"}
                    </button>
                  </div>
                </div>

                {vehicleError && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{vehicleError}</p>}

                {showVehicleForm && (
                  <Form {...vehicleForm}>
                    <form onSubmit={vehicleForm.handleSubmit(registerAgentVehicle)} className="agent-vehicle-form mt-4 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-5">
                      <div>
                        <h3 className="text-sm font-semibold">Vehicle information</h3>
                        <p className="mt-1 text-xs text-slate-500">Enter the details exactly as they appear on the vehicle documents.</p>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <FormField control={vehicleForm.control} name="vehicleType" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Vehicle type</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger className="h-11 w-full rounded-xl border border-slate-200 bg-white text-slate-900 shadow-none focus-visible:border-[#0D62F1] focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"><SelectValue placeholder="Choose vehicle type"/></SelectTrigger></FormControl>
                              <SelectContent className="agent-vehicle-select-content border-slate-200 bg-white text-slate-900">
                                <SelectItem value="MOTORCYCLE">Motorcycle</SelectItem><SelectItem value="CAR">Car</SelectItem><SelectItem value="VAN">Van</SelectItem><SelectItem value="BICYCLE">Bicycle</SelectItem><SelectItem value="TRUCK">Truck</SelectItem><SelectItem value="OTHER">Other</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage/>
                          </FormItem>
                        )}/>
                        <FormField control={vehicleForm.control} name="ownershipType" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Ownership</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger className="h-11 w-full rounded-xl border border-slate-200 bg-white text-slate-900 shadow-none focus-visible:border-[#0D62F1] focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"><SelectValue placeholder="Choose ownership"/></SelectTrigger></FormControl>
                              <SelectContent className="agent-vehicle-select-content border-slate-200 bg-white text-slate-900">
                                <SelectItem value="PERSONAL">Personally owned</SelectItem><SelectItem value="COMPANY">Company owned</SelectItem><SelectItem value="LEASED">Leased</SelectItem><SelectItem value="OTHER">Other</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage/>
                          </FormItem>
                        )}/>
                        <FormField control={vehicleForm.control} name="registrationNumber" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Registration number</FormLabel>
                            <FormControl><Input {...field} onChange={(event) => field.onChange(event.target.value.toUpperCase())} maxLength={40} placeholder="e.g. KTN 123 XY" className="h-11 rounded-xl border border-slate-200 bg-white text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:border-[#0D62F1] focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl>
                            <FormMessage/>
                          </FormItem>
                        )}/>
                        <FormField control={vehicleForm.control} name="make" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Make</FormLabel>
                            <FormControl><Input {...field} maxLength={100} placeholder="e.g. Honda" className="h-11 rounded-xl border border-slate-200 bg-white text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:border-[#0D62F1] focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl>
                            <FormMessage/>
                          </FormItem>
                        )}/>
                        <FormField control={vehicleForm.control} name="model" render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel>Model</FormLabel>
                            <FormControl><Input {...field} maxLength={100} placeholder="e.g. CG 125" className="h-11 rounded-xl border border-slate-200 bg-white text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:border-[#0D62F1] focus-visible:ring-2 focus-visible:ring-[#0D62F1]/20"/></FormControl>
                            <FormMessage/>
                          </FormItem>
                        )}/>
                      </div>
                      <div className="space-y-3 border-t border-slate-200 pt-4">
                        <div><h3 className="text-sm font-semibold">Required vehicle documents</h3><p className="mt-1 text-xs text-slate-500">PDF, JPG or PNG. Maximum 10 MB per file.</p></div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {([
                            ["registration", "Vehicle registration document"],
                            ["insurance", "Insurance certificate"],
                            ["roadworthiness", "Roadworthiness certificate"],
                          ] as const).map(([type, label]) => (
                            <div key={type} className="space-y-2 text-sm">
                              <label htmlFor={`vehicle-document-${type}`} className="text-sm font-medium leading-none">{label} <span className="text-destructive">*</span></label>
                              <label htmlFor={`vehicle-document-${type}`} className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 text-sm text-slate-600 transition hover:border-blue-400 hover:bg-slate-50">
                                <Upload size={14}/><span className="min-w-0 truncate">{vehicleDocuments[type]?.name || "Choose document"}</span>
                              </label>
                              <input id={`vehicle-document-${type}`} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" onChange={(event) => setVehicleDocuments((current) => ({ ...current, [type]: event.target.files?.[0] ?? null }))}/>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                        <Button type="button" onClick={() => { setShowVehicleForm(false); setVehicleError(""); }} disabled={vehicleSaving} className="border border-slate-200 bg-white text-slate-700 shadow-none hover:bg-slate-50">Cancel</Button>
                        <Button type="submit" disabled={vehicleSaving} className="bg-[#0D62F1] text-white hover:bg-[#0b55d1]">
                          {vehicleSaving ? <><RefreshCw size={14} className="mr-2 animate-spin"/> Registering and uploading…</> : <><Upload size={14} className="mr-2"/> Submit vehicle for verification</>}
                        </Button>
                      </div>
                    </form>
                  </Form>
                )}

                {agentProfile?.vehicles?.length ? (
                  <div className="mt-4 divide-y divide-slate-100">
                    {agentProfile.vehicles.map((vehicle) => (
                      <div key={vehicle.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">{[vehicle.make, vehicle.model].filter(Boolean).join(" ") || vehicle.vehicleType.replaceAll("_", " ")}</p>
                          <p className="mt-1 text-[10px] text-slate-500">{vehicle.registrationNumber} · {vehicle.ownershipType.replaceAll("_", " ").toLowerCase()}</p>
                          <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-500">
                            <span className={vehicle.registrationDocumentPublicId ? "text-emerald-700" : "text-amber-700"}>Registration {vehicle.registrationDocumentPublicId ? "uploaded" : "missing"}</span>
                            <span className={vehicle.insuranceDocumentPublicId ? "text-emerald-700" : "text-amber-700"}>Insurance {vehicle.insuranceDocumentPublicId ? "uploaded" : "missing"}</span>
                            <span className={vehicle.roadworthinessDocumentPublicId ? "text-emerald-700" : "text-amber-700"}>Roadworthiness {vehicle.roadworthinessDocumentPublicId ? "uploaded" : "missing"}</span>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {([
                              ["registration", "Registration"],
                              ["insurance", "Insurance"],
                              ["roadworthiness", "Roadworthiness"],
                            ] as const).map(([type, label]) => (
                              <label key={type} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700">
                                <Upload size={11}/> {vehicle[({ registration: "registrationDocumentPublicId", insurance: "insuranceDocumentPublicId", roadworthiness: "roadworthinessDocumentPublicId" } as const)[type]] ? `Replace ${label}` : `Upload ${label}`}
                                <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadVehicleDocument(vehicle.id, type, file); event.target.value = ""; }}/>
                              </label>
                            ))}
                          </div>
                          {vehicle.verificationStatus === "REJECTED" && vehicle.verificationNotes && <p className="mt-2 text-[11px] text-red-700">Operations feedback: {vehicle.verificationNotes}</p>}
                          {vehicle.verificationStatus === "REJECTED" && <button type="button" onClick={() => void resubmitAgentVehicle(vehicle.id)} className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-800"><RefreshCw size={12}/> Resubmit for review</button>}
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${vehicle.verificationStatus === "VERIFIED" ? "bg-emerald-50 text-emerald-700" : vehicle.verificationStatus === "REJECTED" ? "bg-rose-50 text-rose-700" : vehicle.verificationStatus === "EXPIRED" ? "bg-slate-100 text-slate-700" : "bg-amber-50 text-amber-700"}`}>{vehicle.verificationStatus.replaceAll("_", " ")}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">No vehicle has been registered on this profile. Select “Register vehicle” to add one.</p>
                )}
              </section>
            </div>
          )}
            </>
          )}
        </main>
      </div>

      <nav aria-label="Primary agent navigation" className="agent-mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur lg:hidden"><div className="mx-auto grid max-w-lg grid-cols-4 items-stretch">{navItems.map((item) => <button key={item.id} onClick={() => { setTab(item.id); setActiveJobId(null); }} aria-current={tab === item.id ? "page" : undefined} className={`agent-mobile-nav-item relative flex min-w-0 w-full flex-col items-center justify-center gap-1 rounded-xl px-0 py-1.5 text-[9px] font-semibold ${tab === item.id ? "text-[#0d62f1]" : "text-slate-500"}`}>{item.icon}<span className="whitespace-nowrap">{item.label}</span>{item.id === "tasks" && <span className="absolute right-2 top-0 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] leading-none text-white">{offered.length + accepted.length}</span>}</button>)}</div></nav>
      {notice && (() => {
        const isError = /unable|could not|denied|no camera|please choose|enter the recipient|add a delivery photo|capture the recipient/i.test(notice);
        const isSuccess = /accepted|captured|saved/i.test(notice);
        const isWarning = /declined|attention|before proceeding/i.test(notice);
        const tone = isError
          ? { shell: "border-rose-200 bg-white", icon: "bg-rose-50 text-rose-700", title: "Action needed", body: "text-slate-700" }
          : isSuccess
            ? { shell: "border-emerald-200 bg-white", icon: "bg-emerald-50 text-emerald-700", title: "Update confirmed", body: "text-slate-700" }
            : isWarning
              ? { shell: "border-amber-200 bg-white", icon: "bg-amber-50 text-amber-700", title: "Please note", body: "text-slate-700" }
              : { shell: "border-blue-200 bg-white", icon: "bg-blue-50 text-[#0d62f1]", title: "Shift update", body: "text-slate-700" };
        return (
          <div key={notice} role={isError ? "alert" : "status"} aria-live={isError ? "assertive" : "polite"} className={`agent-notice-toast fixed bottom-[calc(env(safe-area-inset-bottom)+88px)] left-4 right-4 z-[60] flex items-start gap-3 rounded-2xl border px-3.5 py-3.5 shadow-[0_16px_44px_-18px_rgba(15,23,42,.35)] sm:bottom-6 sm:left-auto sm:right-6 sm:w-[min(400px,calc(100vw-48px))] ${tone.shell}`}>
            <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>{isError ? <AlertTriangle size={18}/> : isSuccess ? <CheckCircle2 size={18}/> : isWarning ? <AlertTriangle size={18}/> : <Info size={18}/>}</span>
            <div className="min-w-0 flex-1"><p className="text-[11px] font-bold tracking-wide text-slate-900">{tone.title}</p><p className={`mt-1 text-xs leading-[1.55] ${tone.body}`}>{notice}</p></div>
            <button onClick={() => setNotice("")} aria-label="Dismiss notification" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={15}/></button>
          </div>
        );
      })()}
      {cameraOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Take delivery photo"><div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl"><div className="flex items-center justify-between px-4 py-3"><div><p className="text-sm font-bold text-slate-900">Take delivery photo</p><p className="text-[10px] text-slate-500">Position the package clearly in the frame.</p></div><button onClick={stopCamera} aria-label="Close camera" className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"><X size={18}/></button></div><div className="relative aspect-[4/3] bg-black"><video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover"/><div className="pointer-events-none absolute inset-5 rounded-2xl border border-white/50"/></div><div className="flex items-center justify-center gap-3 p-4"><button onClick={stopCamera} className="rounded-xl border border-slate-200 px-5 py-3 text-xs font-semibold text-slate-600">Cancel</button><button onClick={capturePhoto} className="flex items-center gap-2 rounded-xl bg-[#1767f5] px-6 py-3 text-xs font-bold text-white shadow-lg transition-transform active:scale-95"><Camera size={16}/> Capture photo</button></div></div></div>}
      <div className="mx-auto hidden max-w-6xl px-6 pb-5 text-center text-[10px] text-slate-400 lg:block">Connected to ClickClickBuy delivery operations</div>
    </div>
  );
}