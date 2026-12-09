"use client";

import { useRef, useState } from "react";
import { Bike, Car, Truck, Plus, Upload, FileText, CheckCircle2, Clock3, AlertTriangle, Pencil, X, ShieldCheck, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type VehicleKind = "Motorcycle" | "Car" | "Van" | "Bicycle" | "Truck" | "Other";
type Ownership = "Personal" | "Company" | "Leased" | "Other";
type DocumentKind = "Registration" | "Insurance" | "Roadworthiness";
type VehicleDocument = { name: string; fileName?: string; uploadedAt?: string };
type Vehicle = {
  id: string;
  type: VehicleKind;
  make: string;
  model: string;
  year: string;
  colour: string;
  registration: string;
  ownership: Ownership;
  status: "Verified" | "Pending review" | "Rejected";
  expiry: string;
  documents: Record<DocumentKind, VehicleDocument>;
  reviewNotes?: string;
};

const initialVehicles: Vehicle[] = [
  {
    id: "VH-001",
    type: "Motorcycle",
    make: "Honda",
    model: "CB125F",
    year: "2023",
    colour: "Black",
    registration: "ABC-482-KJ",
    ownership: "Personal",
    status: "Verified",
    expiry: "18 Jun 2027",
    documents: {
      Registration: { name: "Vehicle registration", fileName: "honda-registration.pdf", uploadedAt: "Uploaded 08 Dec 2026" },
      Insurance: { name: "Insurance certificate", fileName: "insurance-certificate.pdf", uploadedAt: "Uploaded 08 Dec 2026" },
      Roadworthiness: { name: "Roadworthiness certificate", fileName: "roadworthiness.pdf", uploadedAt: "Uploaded 08 Dec 2026" },
    },
  },
  {
    id: "VH-002",
    type: "Van",
    make: "Toyota",
    model: "Hiace",
    year: "2021",
    colour: "White",
    registration: "ABC-913-LG",
    ownership: "Company",
    status: "Pending review",
    expiry: "02 Feb 2027",
    documents: {
      Registration: { name: "Vehicle registration", fileName: "toyota-registration.pdf", uploadedAt: "Uploaded 09 Dec 2026" },
      Insurance: { name: "Insurance certificate" },
      Roadworthiness: { name: "Roadworthiness certificate", fileName: "roadworthiness-2026.pdf", uploadedAt: "Uploaded 09 Dec 2026" },
    },
  },
  {
    id: "VH-003",
    type: "Motorcycle",
    make: "Bajaj",
    model: "Boxer 150",
    year: "2020",
    colour: "Red",
    registration: "ABC-515-JB",
    ownership: "Personal",
    status: "Rejected",
    expiry: "30 Nov 2026",
    reviewNotes: "The insurance certificate has expired. Upload a current certificate before resubmitting this vehicle.",
    documents: {
      Registration: { name: "Vehicle registration", fileName: "bajaj-registration.pdf", uploadedAt: "Uploaded 07 Dec 2026" },
      Insurance: { name: "Insurance certificate", fileName: "insurance-expired.pdf", uploadedAt: "Uploaded 07 Dec 2026" },
      Roadworthiness: { name: "Roadworthiness certificate", fileName: "inspection.pdf", uploadedAt: "Uploaded 07 Dec 2026" },
    },
  },
];

const documentKinds: DocumentKind[] = ["Registration", "Insurance", "Roadworthiness"];

function VehicleIcon({ type }: { type: VehicleKind }) {
  if (type === "Motorcycle" || type === "Bicycle") return <Bike size={21} />;
  if (type === "Van" || type === "Truck") return <Truck size={21} />;
  return <Car size={21} />;
}

function statusStyle(status: Vehicle["status"]) {
  if (status === "Verified") return "bg-emerald-50 text-emerald-700";
  if (status === "Rejected") return "bg-rose-50 text-rose-700";
  return "bg-amber-50 text-amber-700";
}

export default function VehicleManagementPreview() {
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [selectedId, setSelectedId] = useState("VH-001");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ type: "Motorcycle" as VehicleKind, make: "", model: "", year: "2026", colour: "", registration: "", ownership: "Personal" as Ownership, expiry: "" });
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const selected = vehicles.find((vehicle) => vehicle.id === selectedId) ?? vehicles[0];
  const verifiedCount = vehicles.filter((vehicle) => vehicle.status === "Verified").length;

  const openNew = () => {
    setEditingId(null);
    setForm({ type: "Motorcycle", make: "", model: "", year: "2026", colour: "", registration: "", ownership: "Personal", expiry: "" });
    setShowForm(true);
  };

  const openEdit = (vehicle: Vehicle) => {
    setEditingId(vehicle.id);
    setForm({ type: vehicle.type, make: vehicle.make, model: vehicle.model, year: vehicle.year, colour: vehicle.colour, registration: vehicle.registration, ownership: vehicle.ownership, expiry: vehicle.expiry });
    setShowForm(true);
  };

  const saveVehicle = () => {
    if (!form.make.trim() || !form.model.trim() || !form.registration.trim()) {
      setNotice("Add the make, model and registration number to continue.");
      return;
    }
    if (editingId) {
      setVehicles((current) => current.map((vehicle) => vehicle.id === editingId ? { ...vehicle, ...form, registration: form.registration.toUpperCase(), status: vehicle.status === "Rejected" ? "Rejected" : "Pending review" } : vehicle));
      setSelectedId(editingId);
      setNotice("Vehicle details updated. Verification is required again after a change.");
    } else {
      const id = `VH-${String(vehicles.length + 1).padStart(3, "0")}`;
      const vehicle: Vehicle = { id, ...form, registration: form.registration.toUpperCase(), status: "Pending review", documents: { Registration: { name: "Vehicle registration" }, Insurance: { name: "Insurance certificate" }, Roadworthiness: { name: "Roadworthiness certificate" } } };
      setVehicles((current) => [...current, vehicle]);
      setSelectedId(id);
      setNotice("Vehicle details added. Submission will be available when the delivery service is connected.");
    }
    setShowForm(false);
  };

  const handleFile = (vehicleId: string, kind: DocumentKind, file?: File) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setNotice("Choose a document smaller than 10 MB.");
      return;
    }
    const allowed = ["application/pdf", "image/jpeg", "image/png"];
    if (!allowed.includes(file.type)) {
      setNotice("Use a PDF, JPG or PNG document.");
      return;
    }
    setVehicles((current) => current.map((vehicle) => vehicle.id === vehicleId ? { ...vehicle, documents: { ...vehicle.documents, [kind]: { name: kind, fileName: file.name, uploadedAt: "Selected in this session" } }, status: vehicle.status === "Rejected" ? "Rejected" : "Pending review" } : vehicle));
    setNotice(`${kind} document selected. It has not been uploaded.`);
  };

  const resubmitVehicle = (vehicle: Vehicle) => {
    const missing = documentKinds.filter((kind) => !vehicle.documents[kind].fileName);
    if (missing.length) {
      setNotice(`Add the ${missing.join(", ")} document${missing.length > 1 ? "s" : ""} before resubmitting.`);
      return;
    }
    setVehicles((current) => current.map((item) => item.id === vehicle.id
      ? { ...item, status: "Pending review" }
      : item));
    setNotice("Vehicle resubmitted. It is back in the verification queue.");
  };

  const removeVehicle = (vehicle: Vehicle) => {
    setVehicles((current) => current.filter((item) => item.id !== vehicle.id));
    const next = vehicles.find((item) => item.id !== vehicle.id);
    setSelectedId(next?.id ?? "");
    setNotice("Vehicle removed from this session.");
  };

  return (
    <section className="mt-6 space-y-5">
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-bold text-slate-900">My vehicles</h2><p className="mt-1 text-xs text-slate-500">Manage the vehicles you use for ClickClickBuy deliveries.</p></div>
          <button onClick={openNew} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0d62f1] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#0b55d0]"><Plus size={15}/> Add vehicle</button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Registered vehicles</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{vehicles.length}</p></div>
          <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200/70"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Verified</p><p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600">{verifiedCount}</p></div>
          <div className="col-span-2 rounded-2xl bg-white p-4 ring-1 ring-slate-200/70 sm:col-span-1"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Awaiting review</p><p className="mt-2 text-2xl font-bold tabular-nums text-amber-600">{vehicles.filter((vehicle) => vehicle.status === "Pending review").length}</p></div>
        </div>
      </div>

      {vehicles.length === 0 ? (
        <div className="rounded-2xl bg-white px-6 py-12 text-center ring-1 ring-slate-200/70"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#0d62f1]"><Truck size={22}/></span><h3 className="mt-3 text-sm font-bold text-slate-900">No vehicles added yet</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">Add the vehicle you use for deliveries and provide its required documents for verification.</p><button onClick={openNew} className="mt-4 rounded-xl bg-[#0d62f1] px-4 py-2.5 text-xs font-bold text-white">Add your first vehicle</button></div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(250px,.82fr)_minmax(0,1.45fr)]">
          <div className="space-y-3">
            {vehicles.map((vehicle) => (
              <button key={vehicle.id} onClick={() => setSelectedId(vehicle.id)} className={`w-full rounded-2xl bg-white p-4 text-left ring-1 transition ${selectedId === vehicle.id ? "ring-2 ring-[#0d62f1] shadow-[0_10px_28px_-22px_rgba(13,98,241,.65)]" : "ring-slate-200/70 hover:ring-slate-300"}`}>
                <div className="flex items-start gap-3"><span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${selectedId === vehicle.id ? "bg-blue-50 text-[#0d62f1]" : "bg-slate-100 text-slate-600"}`}><VehicleIcon type={vehicle.type}/></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-slate-900">{vehicle.make} {vehicle.model}</span><span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${statusStyle(vehicle.status)}`}>{vehicle.status}</span></span><span className="mt-1 block text-[11px] text-slate-500">{vehicle.type} · {vehicle.year}</span><span className="mt-2 block font-mono text-[11px] font-semibold tracking-wide text-slate-700">{vehicle.registration}</span></span></div>
              </button>
            ))}
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 p-4"><p className="text-[11px] font-semibold text-slate-700">Verification reminder</p><p className="mt-1 text-[10px] leading-5 text-slate-500">Keep registration, insurance and roadworthiness documents current. Editing a verified vehicle sends it for review again.</p></div>
          </div>

          {selected && <div className="min-w-0 rounded-2xl bg-white p-4 shadow-[0_8px_28px_-22px_rgba(15,23,42,.35)] ring-1 ring-slate-200/70 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eaf1ff] text-[#0d62f1]"><VehicleIcon type={selected.type}/></span><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold text-slate-900">{selected.make} {selected.model}</h3><span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${statusStyle(selected.status)}`}>{selected.status}</span></div><p className="mt-1 text-[11px] text-slate-500">{selected.type} · {selected.year} · {selected.colour || "Colour not specified"}</p></div></div>
              <div className="flex items-center gap-1"><button onClick={() => openEdit(selected)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"><Pencil size={13}/> Edit</button><button onClick={() => removeVehicle(selected)} aria-label="Remove vehicle" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14}/></button></div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-3">
              <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Registration</p><p className="mt-1 font-mono text-xs font-bold text-slate-800">{selected.registration}</p></div>
              <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Ownership</p><p className="mt-1 text-xs font-semibold text-slate-800">{selected.ownership}</p></div>
              <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Document expiry</p><p className="mt-1 text-xs font-semibold text-slate-800">{selected.expiry || "Not provided"}</p></div>
            </div>
            <div className="mt-5 flex items-center justify-between gap-3"><div><h4 className="text-xs font-bold text-slate-900">Vehicle documents</h4><p className="mt-1 text-[10px] text-slate-500">PDF, JPG or PNG · maximum 10 MB per file</p></div><span className="text-[10px] font-semibold text-slate-400">{documentKinds.filter((kind) => selected.documents[kind].fileName).length}/3 added</span></div>
            <div className="mt-3 space-y-2">
              {documentKinds.map((kind) => {
                const document = selected.documents[kind];
                const hasFile = Boolean(document.fileName);
                const inputKey = `${selected.id}-${kind}`;
                return <div key={kind} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${hasFile ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-400"}`}>{hasFile ? <CheckCircle2 size={17}/> : <FileText size={17}/>}</span>
                  <div className="min-w-0 flex-1"><p className="text-[11px] font-semibold text-slate-800">{kind === "Registration" ? "Vehicle registration" : kind === "Insurance" ? "Insurance certificate" : "Roadworthiness certificate"}</p><p className="mt-0.5 truncate text-[10px] text-slate-400">{document.fileName || "No document added"}{document.uploadedAt ? ` · ${document.uploadedAt}` : ""}</p></div>
                  <input ref={(node) => { fileRefs.current[inputKey] = node; }} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden" onChange={(event) => handleFile(selected.id, kind, event.target.files?.[0])}/>
                  <button onClick={() => fileRefs.current[inputKey]?.click()} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 text-[10px] font-bold text-slate-700 transition hover:bg-blue-50 hover:text-[#0d62f1]"><Upload size={12}/>{hasFile ? "Replace" : "Add document"}</button>
                </div>;
              })}
            </div>
            {selected.status === "Rejected" && <div className="mt-4 space-y-3 rounded-xl bg-rose-50 p-3 text-rose-800"><div className="flex gap-2"><AlertTriangle size={15} className="mt-0.5 shrink-0"/><div><p className="text-xs font-bold">Changes required before approval</p><p className="mt-1 text-[11px] leading-5">{selected.reviewNotes || "Review the documents and replace any items that did not meet the requirements."}</p></div></div><button onClick={() => resubmitVehicle(selected)} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0d62f1] px-4 text-xs font-bold text-white transition hover:bg-[#0b55d0]"><ShieldCheck size={15}/> Resubmit for review</button><p className="text-[10px] leading-4 text-rose-700">All three supporting documents must be present. Your previous review outcome remains on record.</p></div>}
            {selected.status === "Pending review" && <div className="mt-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-amber-800"><Clock3 size={15} className="mt-0.5 shrink-0"/><p className="text-[10px] leading-5">Your vehicle is awaiting an operations review. You can still update its details or replace a document.</p></div>}
            {selected.status === "Verified" && <div className="mt-4 flex gap-2 rounded-xl bg-emerald-50 p-3 text-emerald-800"><ShieldCheck size={15} className="mt-0.5 shrink-0"/><p className="text-[10px] leading-5">This vehicle has been verified and is available for delivery assignments.</p></div>}
          </div>}
        </div>
      )}

      {notice && <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-[11px] text-blue-800"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss message"><X size={14}/></button></div>}

      {showForm && <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="vehicle-form-title" className="my-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[26px] bg-white p-4 shadow-[0_28px_90px_-28px_rgba(15,23,42,.55)] ring-1 ring-white/70 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#eef4ff] via-white to-[#fff3e9] p-4 sm:p-5"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0d62f1] shadow-sm"><Truck size={19}/></span><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#0d62f1]">Vehicle profile</p><h3 id="vehicle-form-title" className="mt-1 text-lg font-bold text-slate-900">{editingId ? "Edit vehicle" : "Add a vehicle"}</h3><p className="mt-1 text-xs text-slate-500">Maintain accurate vehicle and registration details for verification.</p></div></div><button onClick={() => setShowForm(false)} aria-label="Close form" className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500"><X size={17}/></button></div>
          <div className="mt-5 rounded-2xl bg-slate-50/80 p-4 sm:p-5"><div className="mb-4 flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-[#0d62f1]"><Truck size={16}/></span><div><p className="text-xs font-bold text-slate-800">Vehicle information</p><p className="text-[10px] text-slate-500">Enter details exactly as they appear on the registration.</p></div></div><div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="mb-1.5 block text-[10px] font-semibold text-slate-600">Vehicle type</label><Select value={form.type} onValueChange={(value) => setForm({ ...form, type: value as VehicleKind })}><SelectTrigger className="h-11 w-full rounded-xl border-slate-200 bg-white text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] focus:ring-4 focus:ring-blue-100"><SelectValue placeholder="Choose vehicle type"/></SelectTrigger><SelectContent className="z-[150]">{["Motorcycle","Car","Van","Bicycle","Truck","Other"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <label className="text-[10px] font-semibold text-slate-600">Make<input value={form.make} onChange={(event) => setForm({ ...form, make: event.target.value })} placeholder="e.g. Honda" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] outline-none transition placeholder:text-slate-400 focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100"/></label>
            <label className="text-[10px] font-semibold text-slate-600">Model<input value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} placeholder="e.g. CB125F" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] outline-none transition placeholder:text-slate-400 focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100"/></label>
            <label className="text-[10px] font-semibold text-slate-600">Year<input value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} placeholder="2024" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] outline-none transition placeholder:text-slate-400 focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100"/></label>
            <label className="text-[10px] font-semibold text-slate-600">Colour<input value={form.colour} onChange={(event) => setForm({ ...form, colour: event.target.value })} placeholder="e.g. Black" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] outline-none transition placeholder:text-slate-400 focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100"/></label>
            <label className="text-[10px] font-semibold text-slate-600 sm:col-span-2">Registration number<input value={form.registration} onChange={(event) => setForm({ ...form, registration: event.target.value.toUpperCase() })} placeholder="ABC-123-XY" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm uppercase tracking-wide text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] outline-none transition placeholder:text-slate-400 focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100"/></label>
            <div><label className="mb-1.5 block text-[10px] font-semibold text-slate-600">Ownership</label><Select value={form.ownership} onValueChange={(value) => setForm({ ...form, ownership: value as Ownership })}><SelectTrigger className="h-11 w-full rounded-xl border-slate-200 bg-white text-sm shadow-[0_1px_2px_rgba(15,23,42,.04)] focus:ring-4 focus:ring-blue-100"><SelectValue placeholder="Choose ownership"/></SelectTrigger><SelectContent className="z-[150]">{["Personal","Company","Leased","Other"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
            <label className="text-[10px] font-semibold text-slate-600">Document expiry<input value={form.expiry} onChange={(event) => setForm({ ...form, expiry: event.target.value })} placeholder="e.g. 18 Jun 2027" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,.04)] outline-none transition placeholder:text-slate-400 focus:border-[#0d62f1] focus:ring-4 focus:ring-blue-100"/></label>
          </div></div>
          <div className="mt-4 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button onClick={() => setShowForm(false)} className="h-10 rounded-xl px-4 text-xs font-semibold text-slate-500 hover:bg-slate-50">Cancel</button><button onClick={saveVehicle} className="h-10 rounded-xl bg-[#0d62f1] px-5 text-xs font-bold text-white hover:bg-[#0b55d0]">{editingId ? "Save changes" : "Add vehicle"}</button></div>
        </div>
      </div>}

      <p className="text-center text-[10px] text-slate-400">Vehicle details and document selections are not submitted until the live service is connected.</p>
    </section>
  );
}
