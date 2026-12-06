"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";

export type ProductOptionValueDraft = { id: string; value: string; label: string };
export type ProductOptionDraft = {
  id: string;
  name: string;
  isRequired: boolean;
  values: ProductOptionValueDraft[];
};
export type ProductCustomizationChoiceDraft = {
  id: string;
  label: string;
  value: string;
  priceAdjustment: string;
};
export type ProductCustomizationDraft = {
  id: string;
  name: string;
  type: "TEXT" | "SELECT" | "BOOLEAN";
  isRequired: boolean;
  isActive: boolean;
  priceAdjustment: string;
  minLength: string;
  maxLength: string;
  options: ProductCustomizationChoiceDraft[];
};
export type VariantOptionAssignmentDraft = {
  variantId: string;
  selections: { optionName: string; value: string }[];
};
export type ProductConfigurationDraft = {
  options: ProductOptionDraft[];
  customizations: ProductCustomizationDraft[];
  variants: VariantOptionAssignmentDraft[];
};

type VariantSummary = { id: string; name: string; sku: string };

const newId = () => crypto.randomUUID();

export default function ProductConfigurationEditor({
  value,
  variants,
  onChange,
}: {
  value: ProductConfigurationDraft;
  variants: VariantSummary[];
  onChange: (next: ProductConfigurationDraft) => void;
}) {
  const updateOption = (id: string, patch: Partial<ProductOptionDraft>) => {
    const options = value.options.map((option) => option.id === id ? { ...option, ...patch } : option);
    onChange({ ...value, options });
  };

  const addOption = () => {
    if (value.options.length >= 10) return;
    const option: ProductOptionDraft = {
      id: newId(),
      name: "",
      isRequired: true,
      values: [{ id: newId(), value: "", label: "" }],
    };
    onChange({ ...value, options: [...value.options, option] });
  };

  const removeOption = (id: string) => {
    const options = value.options.filter((option) => option.id !== id);
    const variantsNext = value.variants.map((assignment) => ({
      ...assignment,
      selections: assignment.selections.filter((selection) =>
        options.some((option) => option.name === selection.optionName),
      ),
    }));
    onChange({ ...value, options, variants: variantsNext });
  };

  const updateAssignment = (variantId: string, optionName: string, selectedValue: string) => {
    const current = value.variants.find((item) => item.variantId === variantId);
    const selections = current?.selections.filter((item) => item.optionName !== optionName) ?? [];
    if (selectedValue) selections.push({ optionName, value: selectedValue });
    const variantsNext = value.variants.filter((item) => item.variantId !== variantId);
    variantsNext.push({ variantId, selections });
    onChange({ ...value, variants: variantsNext });
  };

  const updateCustomization = (id: string, patch: Partial<ProductCustomizationDraft>) => {
    onChange({
      ...value,
      customizations: value.customizations.map((item) => item.id === id ? { ...item, ...patch } : item),
    });
  };

  const addCustomization = () => {
    if (value.customizations.length >= 20) return;
    onChange({
      ...value,
      customizations: [...value.customizations, {
        id: newId(),
        name: "",
        type: "TEXT",
        isRequired: false,
        isActive: true,
        priceAdjustment: "0",
        minLength: "",
        maxLength: "",
        options: [],
      }],
    });
  };

  const fieldClass = "h-10 w-full min-w-0 rounded-lg bg-muted/60 px-3 text-sm font-normal text-foreground outline-none focus:ring-2 focus:ring-[#0D62F1]/20";
  const labelClass = "block min-w-0 space-y-1.5 text-[11px] font-semibold text-muted-foreground";
  const selectClass = `${fieldClass} appearance-none cursor-pointer pr-9`;
  const SelectControl = ({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) => (
    <span className="relative block">
      <select {...props} className={`${selectClass} ${props.className ?? ""}`}>{children}</select>
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
    </span>
  );

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-2xl bg-muted/20 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Variant options</h3>
            <p className="mt-1 text-xs text-muted-foreground">Define choices such as size, colour or material, then assign a value to each variant.</p>
          </div>
          <button type="button" onClick={addOption} disabled={value.options.length >= 10} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0D62F1]/10 px-3 text-xs font-semibold text-[#0D62F1] hover:bg-[#0D62F1]/15 disabled:opacity-40"><Plus size={14}/> Add option</button>
        </div>
        {value.options.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center">
            <p className="text-sm font-medium">No option groups</p>
            <p className="mt-1 text-xs text-muted-foreground">Add options only when customers choose between stocked variants.</p>
          </div>
        ) : value.options.map((option, optionIndex) => (
          <article key={option.id} className="space-y-3 rounded-xl bg-background/80 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold">Option {optionIndex + 1}</span>
              <button type="button" onClick={() => removeOption(option.id)} aria-label="Remove option" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"><Trash2 size={14}/></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className={labelClass}>Option name<input className={fieldClass} maxLength={100} value={option.name} placeholder="e.g. Size" onChange={(event) => updateOption(option.id, { name: event.target.value })}/></label>
              <label className="flex h-10 items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={option.isRequired} onChange={(event) => updateOption(option.id, { isRequired: event.target.checked })} className="accent-[#0D62F1]"/> Required</label>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-muted-foreground">Values</span><button type="button" disabled={option.values.length >= 50} onClick={() => updateOption(option.id, { values: [...option.values, { id: newId(), value: "", label: "" }] })} className="text-[11px] font-semibold text-[#0D62F1] disabled:opacity-40">Add value</button></div>
              {option.values.map((item, valueIndex) => (
                <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_32px] gap-2">
                  <input aria-label="Option value" className={fieldClass} maxLength={120} value={item.value} placeholder="Value (e.g. small)" onChange={(event) => updateOption(option.id, { values: option.values.map((entry) => entry.id === item.id ? { ...entry, value: event.target.value } : entry) })}/>
                  <input aria-label="Option label" className={fieldClass} maxLength={120} value={item.label} placeholder="Label (e.g. Small)" onChange={(event) => updateOption(option.id, { values: option.values.map((entry) => entry.id === item.id ? { ...entry, label: event.target.value } : entry) })}/>
                  <button type="button" disabled={option.values.length <= 1} onClick={() => updateOption(option.id, { values: option.values.filter((entry) => entry.id !== item.id) })} aria-label={"Remove value " + (valueIndex + 1)} className="flex h-10 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-30"><Trash2 size={13}/></button>
                </div>
              ))}
            </div>
          </article>
        ))}
        {value.options.length > 0 && (
          <div className="space-y-3 border-t border-border/60 pt-4">
            <div><h4 className="text-xs font-semibold">Variant assignments</h4><p className="mt-1 text-[11px] text-muted-foreground">Every variant needs exactly one value for each option group.</p></div>
            {variants.length === 0 ? <p className="rounded-lg bg-muted/40 p-3 text-xs text-amber-600">Add product variants above before assigning option values.</p> : variants.map((variant) => (
              <div key={variant.id} className="space-y-2 rounded-lg bg-background/70 p-3">
                <div className="text-xs font-semibold">{variant.name || "Unnamed variant"} <span className="font-normal text-muted-foreground">· {variant.sku || "No SKU"}</span></div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {value.options.map((option) => {
                    const assigned = value.variants.find((item) => item.variantId === variant.id)?.selections.find((item) => item.optionName === option.name)?.value ?? "";
                    return <label key={option.id} className={labelClass}>{option.name || "Name the option"}
                      <SelectControl value={assigned} onChange={(event) => updateAssignment(variant.id, option.name, event.target.value)} disabled={!option.name || option.values.every((item) => !item.value)}>
                        <option value="">Choose value</option>
                        {option.values.filter((item) => item.value).map((item) => <option key={item.id} value={item.value}>{item.label || item.value}</option>)}
                      </select>
                    </label>;
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4 rounded-2xl bg-muted/20 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="text-sm font-semibold">Product customizations</h3><p className="mt-1 text-xs text-muted-foreground"></p></div>
          <button type="button" onClick={addCustomization} disabled={value.customizations.length >= 20} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0D62F1]/10 px-3 text-xs font-semibold text-[#0D62F1] hover:bg-[#0D62F1]/15 disabled:opacity-40"><Plus size={14}/> Add customization</button>
        </div>
        {value.customizations.length === 0 ? <div className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center"><p className="text-sm font-medium">No customizations</p></div> : value.customizations.map((item, index) => (
          <article key={item.id} className="space-y-3 rounded-xl bg-background/80 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold">Customization {index + 1}</span><button type="button" onClick={() => onChange({ ...value, customizations: value.customizations.filter((entry) => entry.id !== item.id) })} aria-label="Remove customization" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"><Trash2 size={14}/></button></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={labelClass}>Name<input className={fieldClass} maxLength={120} value={item.name} placeholder="e.g. Gift message" onChange={(event) => updateCustomization(item.id, { name: event.target.value })}/></label>
              <label className={labelClass}>Input type<SelectControl value={item.type} onChange={(event) => updateCustomization(item.id, { type: event.target.value as ProductCustomizationDraft["type"], options: event.target.value === "SELECT" ? (item.options.length ? item.options : [{ id: newId(), label: "", value: "", priceAdjustment: "0" }]) : [], minLength: event.target.value === "TEXT" ? item.minLength : "", maxLength: event.target.value === "TEXT" ? item.maxLength : "" })}><option value="TEXT">Text input</option><option value="SELECT">Select list</option><option value="BOOLEAN">Yes / No</option></SelectControl></label>
              <label className={labelClass}>Base price adjustment (₦)<input className={fieldClass} inputMode="decimal" value={item.priceAdjustment} onChange={(event) => updateCustomization(item.id, { priceAdjustment: event.target.value })}/></label>
              {item.type === "TEXT" ? <><label className={labelClass}>Minimum characters<input className={fieldClass} type="number" min="0" max="500" value={item.minLength} onChange={(event) => updateCustomization(item.id, { minLength: event.target.value })}/></label><label className={labelClass}>Maximum characters<input className={fieldClass} type="number" min="0" max="500" value={item.maxLength} onChange={(event) => updateCustomization(item.id, { maxLength: event.target.value })}/></label></> : null}
            </div>
            {item.type === "SELECT" && <div className="space-y-2 border-t border-border/60 pt-3"><div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-muted-foreground">Choices and price adjustments</span><button type="button" disabled={item.options.length >= 50} onClick={() => updateCustomization(item.id, { options: [...item.options, { id: newId(), label: "", value: "", priceAdjustment: "0" }] })} className="text-[11px] font-semibold text-[#0D62F1] disabled:opacity-40">Add choice</button></div>{item.options.map((choice) => <div key={choice.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_32px] gap-2"><input aria-label="Choice label" className={fieldClass} maxLength={120} value={choice.label} placeholder="Label" onChange={(event) => updateCustomization(item.id, { options: item.options.map((entry) => entry.id === choice.id ? { ...entry, label: event.target.value, value: entry.value || event.target.value } : entry) })}/><input aria-label="Choice value" className={fieldClass} maxLength={120} value={choice.value} placeholder="Value" onChange={(event) => updateCustomization(item.id, { options: item.options.map((entry) => entry.id === choice.id ? { ...entry, value: event.target.value } : entry) })}/><input aria-label="Choice price adjustment" className={fieldClass} inputMode="decimal" value={choice.priceAdjustment} placeholder="₦ adjustment" onChange={(event) => updateCustomization(item.id, { options: item.options.map((entry) => entry.id === choice.id ? { ...entry, priceAdjustment: event.target.value } : entry) })}/><button type="button" disabled={item.options.length <= 1} onClick={() => updateCustomization(item.id, { options: item.options.filter((entry) => entry.id !== choice.id) })} aria-label="Remove choice" className="flex h-10 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-30"><Trash2 size={13}/></button></div>)}</div>}
            <div className="flex flex-wrap items-center gap-4 border-t border-border/60 pt-3"><label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={item.isRequired} onChange={(event) => updateCustomization(item.id, { isRequired: event.target.checked })} className="accent-[#0D62F1]"/> Required</label><label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={item.isActive} onChange={(event) => updateCustomization(item.id, { isActive: event.target.checked })} className="accent-[#0D62F1]"/> Active</label></div>
          </article>
        ))}
      </section>
    </div>
  );
}
