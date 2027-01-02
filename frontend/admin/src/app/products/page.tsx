"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useStaffSession } from "@/lib/staff-session";
import Link from "next/link";
import {
  Archive, ArrowDownUp, ArrowUpRight, Boxes, Check,
  Copy, Eye, Grid2X2, Image as ImageIcon, List, MoreHorizontal, Package,
  Pencil, Plus, Search, SlidersHorizontal, Tag, TrendingDown,
  TrendingUp, Trash2, X,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";

type ProductStatus = "Active" | "Draft";

type BulkProductRow = { rowNumber:number; name:string; category:string; price:string; slug:string; shortDescription:string; description:string; seoTitle:string; seoDescription:string; compareAtPrice:string; hasWarranty:string; warrantyDuration:string; warrantyTerms:string; specifications:string; errors:string[] };
const bulkHeaders = ["name","category","price","slug","shortDescription","description","seoTitle","seoDescription","compareAtPrice","hasWarranty","warrantyDuration","warrantyTerms","specifications"];
function parseCsv(text:string):string[][] {
  const rows:string[][]=[];let row:string[]=[];let cell="";let quoted=false;
  for(let i=0;i<text.length;i++){const char=text[i];if(quoted){if(char==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(char==='"'){quoted=false;}else{cell+=char;}}else if(char==='"'){quoted=true;}else if(char===","){row.push(cell);cell="";}else if(char==="\n"){row.push(cell);rows.push(row);row=[];cell="";}else if(char!=="\r"){cell+=char;}}
  row.push(cell);if(row.some(value=>value.trim()))rows.push(row);return rows;
}
function csvCell(value:string){return /[",\n\r]/.test(value)?'"'+value.replace(/"/g,'""')+'"':value;}


const variantFormSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Enter a variant name.").max(120, "Variant name must be 120 characters or fewer."),
  sku: z.string().trim().min(1, "Enter a SKU.").max(80, "SKU must be 80 characters or fewer."),
  price: z.number().finite().min(0, "Variant price cannot be negative."),
  compareAtPrice: z.number().finite().min(0).nullable(),
  costPrice: z.number().finite().min(0).nullable(),
  isActive: z.boolean(),
  hasWarranty: z.boolean().nullable(),
  warrantyDuration: z.number().int().positive().nullable(),
  warrantyTerms: z.string().max(2000),
  quantity: z.number().int().min(0, "Opening quantity cannot be negative."),
  reservedQuantity: z.number().int().min(0),
  quarantineQuantity: z.number().int().min(0),
  lowStockThreshold: z.number().int().min(0, "Low-stock threshold cannot be negative."),
}).superRefine((variant, context) => {
  if (variant.compareAtPrice !== null && variant.compareAtPrice <= variant.price) {
    context.addIssue({ code: "custom", path: ["compareAtPrice"], message: "Original price must exceed the selling price." });
  }
  if (variant.hasWarranty === true && (!variant.warrantyDuration || variant.warrantyDuration < 1)) {
    context.addIssue({ code: "custom", path: ["warrantyDuration"], message: "Enter a valid warranty duration." });
  }
});

const productFormSchema = z.object({
  name: z.string().trim().min(1, "Enter the product name.").max(180, "Product name must be 180 characters or fewer."),
  slug: z.string().trim().min(1, "A URL slug is required.").regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens only."),
  categoryId: z.string().uuid("Choose a valid product category."),
  shortDescription: z.string().max(320, "Short description must be 320 characters or fewer."),
  description: z.string().max(5000, "Description must be 5,000 characters or fewer."),
  seoTitle: z.string().max(70, "SEO title must be 70 characters or fewer."),
  seoDescription: z.string().max(180, "SEO description must be 180 characters or fewer."),
  price: z.string().trim().min(1, "Enter the selling price.").refine(value => /^\d+(?:\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value)), "Enter a valid price with up to two decimal places."),
  compareAtPrice: z.string().trim().refine(value => !value || (/^\d+(?:\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value))), "Enter a valid original price."),
  hasWarranty: z.boolean(),
  warrantyDuration: z.string().refine(value => !value || (/^\d+$/.test(value) && Number(value) > 0), "Warranty duration must be a positive whole number."),
  warrantyTerms: z.string().max(2000, "Warranty terms must be 2,000 characters or fewer."),
  specifications: z.array(z.object({ name: z.string().trim().min(1, "Enter a specification name.").max(80), value: z.string().trim().min(1, "Enter a specification value.").max(300) })).max(40),
  variants: z.array(variantFormSchema),
}).superRefine((value, context) => {
  if (value.hasWarranty && !value.warrantyDuration) {
    context.addIssue({ code: "custom", path: ["warrantyDuration"], message: "Enter the warranty duration in months." });
  }
});
type ProductFormValues = z.infer<typeof productFormSchema>;

const slugifyProductName = (value: string) => value.toLowerCase().trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
type VariantDraft = { id:string; inventoryId?:string; name:string; sku:string; price:number; compareAtPrice:number|null; costPrice:number|null; isActive:boolean; hasWarranty:boolean|null; warrantyDuration:number|null; warrantyTerms:string; quantity:number; reservedQuantity:number; quarantineQuantity:number; lowStockThreshold:number };
type Product = {
  id: string; name: string; sku: string; slug?: string; shortDescription?: string; description?: string; seoTitle?: string; seoDescription?: string; categoryId?: string; hasWarranty?: boolean; warrantyDuration?: number; warrantyTerms?: string; category: string; price: number; compareAtPrice?: number|null; promotionId?: string;
  specifications?: Array<{name:string;value:string}>; stock: number; status: ProductStatus; variants: number; image: string; images?: string[];
  updated: string; sales: number; isActive?: boolean; variantItems?: VariantDraft[]; imageAltTexts?: string[];
};
type CategoryOption = { id: string; name: string; isActive: boolean };
type ApiProduct = { id:string; name:string; slug:string; shortDescription:string|null; description:string|null; seoTitle:string|null; seoDescription:string|null; categoryId:string; category:{id:string;name:string}; basePrice:string|number; hasWarranty:boolean; warrantyDuration:number|null; warrantyTerms:string|null; isActive:boolean; updatedAt:string; specifications?:Array<{name:string;value:string}>; images?:Array<{url:string;altText?:string|null;isPrimary?:boolean}>; variants?:Array<{id:string;sku:string;name:string;price:string|number;isActive:boolean;hasWarranty:boolean|null;warrantyDuration:number|null;warrantyTerms:string|null;inventory?:{id:string;quantity:number;reservedQuantity:number;quarantineQuantity:number;lowStockThreshold:number}|null}> };
const mapApiProduct = (p:ApiProduct):Product => {
 const variants=(p.variants||[]).map(v=>({id:v.id,inventoryId:v.inventory?.id,name:v.name,sku:v.sku,price:Number(v.price),compareAtPrice:null,costPrice:null,isActive:v.isActive,hasWarranty:v.hasWarranty,warrantyDuration:v.warrantyDuration,warrantyTerms:v.warrantyTerms||"",quantity:v.inventory?.quantity??0,reservedQuantity:v.inventory?.reservedQuantity??0,quarantineQuantity:v.inventory?.quarantineQuantity??0,lowStockThreshold:v.inventory?.lowStockThreshold??0}));
 const images=(p.images||[]).sort((a,b)=>Number(!!b.isPrimary)-Number(!!a.isPrimary)).map(i=>i.url).filter(Boolean);
 const stock=variants.reduce((sum,v)=>sum+Math.max(0,v.quantity-v.reservedQuantity-v.quarantineQuantity),0);
 return {id:p.id,name:p.name,sku:variants[0]?.sku||"",slug:p.slug,shortDescription:p.shortDescription||"",description:p.description||"",seoTitle:p.seoTitle||"",seoDescription:p.seoDescription||"",categoryId:p.categoryId,category:p.category?.name||"Uncategorised",price:Number(p.basePrice),stock,status:p.isActive?"Active":"Draft",variants:variants.length,image:images[0]||"",images,updated:p.updatedAt,sales:0,isActive:p.isActive,hasWarranty:p.hasWarranty,warrantyDuration:p.warrantyDuration||undefined,warrantyTerms:p.warrantyTerms||undefined,specifications:p.specifications||[],variantItems:variants};
};

const initialProducts: Product[] = [];

const samplePromotions = [{id:"none",name:"No promotion"},{id:"summer-15",name:"Summer Sale · 15% off"},{id:"flash-5000",name:"Flash Sale · ₦5,000 off"},{id:"delivery",name:"Free delivery promotion"}];
const money = (value:number) => new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",minimumFractionDigits:0,maximumFractionDigits:2}).format(value);
function StatusPill({status}:{status:ProductStatus}) {
  const style = status==="Active" ? "bg-emerald-500/10 text-emerald-600" : status==="Draft" ? "bg-amber-500/10 text-amber-600" : "bg-muted text-muted-foreground";
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${style}`}><span className={`h-1.5 w-1.5 rounded-full ${status==="Active"?"bg-emerald-500":status==="Draft"?"bg-amber-500":"bg-muted-foreground"}`}/>{status}</span>;
}

function StockPill({stock}:{stock:number}) {
  const tone=stock===0?"bg-rose-500/10 text-rose-600":stock<=10?"bg-amber-500/10 text-amber-600":"bg-emerald-500/10 text-emerald-600";
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${tone}`}>{stock===0?"Out of stock":stock<=10?`Low stock · ${stock}`:`${stock} in stock`}</span>;
}

export default function ProductsPage() {
  const { request, staff } = useStaffSession();
  const canManage=!!staff?.permissions?.includes("products.manage")||!!staff?.roles?.some(role=>role.name==="BUSINESS_OWNER");
  const canManageCosts=!!staff?.permissions?.includes("products.cost.manage")||!!staff?.roles?.some(role=>role.name==="BUSINESS_OWNER");
  const [products,setProducts]=useState<Product[]>(initialProducts);
  const [categories,setCategories]=useState<CategoryOption[]>([]);
  const categoryOptions=categories.map(item=>item.name);
  const categoryChoices=["All categories",...categoryOptions];
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("All products");
  const [category,setCategory]=useState("All categories");
  const [categoryScope,setCategoryScope]=useState<string[]>([]);
  useEffect(()=>{ const params=new URLSearchParams(window.location.search); setCategoryScope(params.getAll("category")); setPage(1); },[]);
  const [sort,setSort]=useState("Recently updated");
  const [layout,setLayout]=useState<"grid"|"list">("list");
  const [stockFilter,setStockFilter]=useState("All stock");
  const [metricPeriod,setMetricPeriod]=useState("7 days");
  const [page,setPage]=useState(1);
  const [selectedImages,setSelectedImages]=useState<string[]>([]);
  const [selectedImageFiles,setSelectedImageFiles]=useState<(File|null)[]>([]);
  const [selectedImageAltTexts,setSelectedImageAltTexts]=useState<string[]>([]);
  const slugWasManuallyEdited = useRef(false);
  const productForm = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: "", slug: "", categoryId: "", shortDescription: "", description: "", seoTitle: "", seoDescription: "", price: "0",
      compareAtPrice: "", hasWarranty: false, warrantyDuration: "", warrantyTerms: "", specifications: [], variants: [],
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const { fields: specificationFields, append: appendSpecification, remove: removeSpecification } = useFieldArray({ control: productForm.control, name: "specifications" });
  const specificationDrafts = productForm.watch("specifications") || [];
  const { fields: variantFields, append: appendVariant, remove: removeVariant } = useFieldArray({
    control: productForm.control,
    name: "variants",
    keyName: "fieldKey",
  });
  const variantDrafts = productForm.watch("variants") || [];
  const updateVariantDraft = (id: string, patch: Partial<VariantDraft>) => {
    productForm.setValue("variants", productForm.getValues("variants").map(item => item.id === id ? { ...item, ...patch } : item), { shouldDirty: true, shouldValidate: productForm.formState.isSubmitted });
  };
  const watchedName = productForm.watch("name");
  const watchedPrice = Number(productForm.watch("price")) || 0;
  const watchedCompareAtPrice = Number(productForm.watch("compareAtPrice")) || null;
  const pageSize=6;
  const [selected,setSelected]=useState<Product|null>(null);
  const [editing,setEditing]=useState(false);
  const [notice,setNotice]=useState("");
  const [bulkOpen,setBulkOpen]=useState(false);
  const [bulkRows,setBulkRows]=useState<BulkProductRow[]>([]);
  const [bulkFileName,setBulkFileName]=useState("");
  const [bulkBusy,setBulkBusy]=useState(false);
  const [bulkProgress,setBulkProgress]=useState({done:0,total:0,failed:0});
  const [bulkResult,setBulkResult]=useState<string[]>([]);
  useEffect(() => {
    if (selected?.id === "NEW" && editing && !slugWasManuallyEdited.current) {
      productForm.setValue("slug", slugifyProductName(watchedName), { shouldValidate: productForm.formState.isSubmitted });
    }
  }, [watchedName, selected?.id, editing, productForm]);
  useEffect(()=>{let live=true;(async()=>{try{const [productResponse,categoryResponse]=await Promise.all([request("/api/v1/products/admin?page=1&limit=100"),request("/api/v1/categories/admin")]);if(!productResponse.ok)throw new Error("Unable to load products from the catalogue API.");if(!categoryResponse.ok)throw new Error("Unable to load product categories.");const productPayload=await productResponse.json();const categoryPayload=await categoryResponse.json();let rows=(productPayload.items||[]).map(mapApiProduct);const totalPages=productPayload.pagination?.totalPages||1;for(let pageNo=2;pageNo<=totalPages;pageNo++){const response=await request(`/api/v1/products/admin?page=${pageNo}&limit=100`);if(!response.ok)throw new Error("Unable to load the complete product catalogue.");const payload=await response.json();rows=rows.concat((payload.items||[]).map(mapApiProduct));}if(live){setProducts(rows);setCategories((categoryPayload.categories||[]).map((item: {id:string;name:string;isActive:boolean})=>({id:item.id,name:item.name,isActive:item.isActive})));}}catch(error){if(live)setNotice(error instanceof Error?error.message:"Unable to load catalogue data.");}finally{if(live)setLoading(false);}})();return()=>{live=false;};},[request]);

  const visible=useMemo(()=>{
    const q=search.trim().toLowerCase();
    const rows=products.filter(p=>(status==="All products"||(status==="Active"&&p.status==="Active")||(status==="Draft"&&p.status==="Draft"))&&
      (category==="All categories"||p.category===category)&&(categoryScope.length===0||categoryScope.includes(p.category))&&(stockFilter==="All stock"||(stockFilter==="Out of stock"&&p.stock===0)||(stockFilter==="Low stock"&&p.stock>0&&p.stock<=10)||(stockFilter==="In stock"&&p.stock>10))&&
      (!q||[p.name,p.sku,p.category,p.id].some(v=>v.toLowerCase().includes(q))));
    return rows.sort((a,b)=>sort==="Name A–Z"?a.name.localeCompare(b.name):sort==="Price: low to high"?a.price-b.price:sort==="Price: high to low"?b.price-a.price:sort==="Best selling"?b.sales-a.sales:b.updated.localeCompare(a.updated));
  },[products,search,status,category,categoryScope,sort,stockFilter]);
  const pageCount=Math.max(1,Math.ceil(visible.length/pageSize));
  const paginated=visible.slice((page-1)*pageSize,page*pageSize);

  const active=products.filter(p=>p.isActive).length;
  const totalStock=products.reduce((sum,p)=>sum+p.stock,0);
  const lowStock=products.filter(p=>p.stock>0&&p.stock<=10).length;

  function updateProduct(id:string,patch:Partial<Product>) { setProducts(current=>current.map(p=>p.id===id?{...p,...patch}:p)); }
  async function duplicateProduct(product:Product) { setNotice(`Duplicating “${product.name}” is not available through the product API yet. Create a new product instead.`); }
  async function archiveProduct(product:Product) { try{const response=await request(`/api/v1/products/${product.id}/status`,{method:"PATCH",body:JSON.stringify({isActive:false})});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||"Unable to deactivate product.");updateProduct(product.id,{status:"Draft",isActive:false});setNotice(`${product.name} deactivated.`);}catch(error){setNotice(error instanceof Error?error.message:"Unable to deactivate product.");} }
  function copySku(product:Product) { void navigator.clipboard?.writeText(product.sku);setNotice("SKU copied to clipboard."); }

  async function saveProduct(values: ProductFormValues){
    if(!selected)return;
    if(!canManage){setNotice("You do not have permission to manage products.");return;}
    const price = Number(values.price);
    const compareAtPrice = values.compareAtPrice ? Number(values.compareAtPrice) : null;
    if (compareAtPrice !== null && compareAtPrice <= price) {
      productForm.setError("compareAtPrice", { type: "validate", message: "Original price must be greater than the selling price." });
      return;
    }
    if(values.variants.some(variant=>!variant.name.trim()||!variant.sku.trim())){setNotice("Complete each variant name and SKU.");return;}
    setSaving(true);
    try{
      const body={categoryId:values.categoryId,name:values.name.trim(),slug:values.slug.trim(),shortDescription:values.shortDescription.trim(),description:values.description.trim(),seoTitle:values.seoTitle.trim(),seoDescription:values.seoDescription.trim(),specifications:values.specifications.map(item=>({name:item.name.trim(),value:item.value.trim()})).filter(item=>item.name&&item.value),basePrice:price.toFixed(2),hasWarranty:values.hasWarranty,...(values.hasWarranty?{warrantyDuration:Number(values.warrantyDuration),warrantyTerms:values.warrantyTerms.trim()||undefined}:{})};
      const isNew=selected.id==="NEW";
      const response=await request(isNew?"/api/v1/products":`/api/v1/products/${selected.id}`,{method:isNew?"POST":"PATCH",body:JSON.stringify(body)});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||!payload.product){
        if(response.status===409 && /slug/i.test(String(payload.message||""))) {
          productForm.setError("slug", { type: "server", message: "This URL slug is already in use. Choose a different slug." });
        }
        throw new Error(payload.message||"Unable to save product.");
      }
      const productId=payload.product.id as string;
      if (isNew) setSelected(mapApiProduct(payload.product as ApiProduct));
      if(!isNew&&selected.isActive!==undefined){
        const statusResponse=await request(`/api/v1/products/${productId}/status`,{method:"PATCH",body:JSON.stringify({isActive:selected.isActive})});
        const statusPayload=await statusResponse.json().catch(()=>({}));
        if(!statusResponse.ok)throw new Error(statusPayload.message||"Product details saved, but visibility could not be updated.");
      }
      const imageFiles = selectedImageFiles.filter((file): file is File => file !== null);
      if (imageFiles.length > 0) {
        const formData = new FormData();
        imageFiles.forEach(file => formData.append("images", file));
        const imageResponse = await request(`/api/v1/products/${productId}/images`, { method: "POST", body: formData });
        const imagePayload = await imageResponse.json().catch(() => ({}));
        if (!imageResponse.ok) throw new Error(imagePayload.message || "Product details were saved, but the images could not be uploaded.");
        setSelectedImageFiles([]);
      }
      const existingVariants=(isNew?[]:(selected.variantItems||[])) as VariantDraft[];
      const draftIds=new Set(values.variants.filter(variant=>existingVariants.some(existing=>existing.id===variant.id)).map(variant=>variant.id));
      for(const existing of existingVariants){
        if(!draftIds.has(existing.id)){
          const stillPresent=values.variants.some(variant=>variant.id===existing.id);
          if(!stillPresent){
            const removeResponse=await request(`/api/v1/product-variants/${existing.id}`,{method:"DELETE"});
            const removePayload=await removeResponse.json().catch(()=>({}));
            if(!removeResponse.ok)throw new Error(removePayload.message||`Unable to deactivate variant ${existing.sku}.`);
          }
        }
      }
      for(const variant of values.variants){
        const existing=existingVariants.find(item=>item.id===variant.id);
        let inventoryId=existing?.inventoryId;
        let savedQuantity=existing?.quantity??0;
        let savedThreshold=existing?.lowStockThreshold??5;
        if(existing){
          const changed=variant.name!==existing.name||variant.sku!==existing.sku||variant.price!==existing.price||variant.hasWarranty!==existing.hasWarranty||variant.warrantyDuration!==existing.warrantyDuration||variant.warrantyTerms!==existing.warrantyTerms;
          if(changed){
            const variantBody={name:variant.name.trim(),sku:variant.sku.trim(),price:variant.price.toFixed(2),hasWarranty:variant.hasWarranty,...(variant.hasWarranty===true?{warrantyDuration:variant.warrantyDuration,warrantyTerms:variant.warrantyTerms.trim()||undefined}:{})};
            const updateResponse=await request(`/api/v1/product-variants/${variant.id}`,{method:"PATCH",body:JSON.stringify(variantBody)});
            const updatePayload=await updateResponse.json().catch(()=>({}));
            if(!updateResponse.ok)throw new Error(updatePayload.message||`Unable to update variant ${variant.sku}.`);
          }
          if(variant.isActive!==existing.isActive){
            const statusResponse=await request(`/api/v1/product-variants/${variant.id}/status`,{method:"PATCH",body:JSON.stringify({isActive:variant.isActive})});
            const statusPayload=await statusResponse.json().catch(()=>({}));
            if(!statusResponse.ok)throw new Error(statusPayload.message||`Unable to update the status of variant ${variant.sku}.`);
          }
          if(canManageCosts&&variant.costPrice!==null){
            const costResponse=await request(`/api/v1/product-variants/${variant.id}/cost`,{method:"PATCH",body:JSON.stringify({costPrice:variant.costPrice.toFixed(2)})});
            const costPayload=await costResponse.json().catch(()=>({}));
            if(!costResponse.ok)throw new Error(costPayload.message||`Unable to update the cost of variant ${variant.sku}.`);
          }
        }else{
          const variantBody={productId,sku:variant.sku.trim(),name:variant.name.trim(),price:variant.price.toFixed(2),...(variant.hasWarranty!==null?{hasWarranty:variant.hasWarranty}:{}),...(variant.hasWarranty===true?{warrantyDuration:variant.warrantyDuration,warrantyTerms:variant.warrantyTerms.trim()||undefined}:{})};
          const createResponse=await request("/api/v1/product-variants",{method:"POST",body:JSON.stringify(variantBody)});
          const createPayload=await createResponse.json().catch(()=>({}));
          if(!createResponse.ok)throw new Error(createPayload.message||`Unable to create variant ${variant.sku}.`);
          const createdVariant=createPayload.variant as {id:string;inventory?:{id:string;quantity:number;lowStockThreshold:number}}|undefined;
          inventoryId=createdVariant?.inventory?.id;
          savedQuantity=createdVariant?.inventory?.quantity??0;
          savedThreshold=createdVariant?.inventory?.lowStockThreshold??5;
          if(canManageCosts&&variant.costPrice!==null&&createdVariant?.id){
            const costResponse=await request(`/api/v1/product-variants/${createdVariant.id}/cost`,{method:"PATCH",body:JSON.stringify({costPrice:variant.costPrice.toFixed(2)})});
            const costPayload=await costResponse.json().catch(()=>({}));
            if(!costResponse.ok)throw new Error(costPayload.message||`Variant ${variant.sku} was created, but its cost could not be saved.`);
          }
          if(!variant.isActive&&createdVariant?.id){
            const statusResponse=await request(`/api/v1/product-variants/${createdVariant.id}/status`,{method:"PATCH",body:JSON.stringify({isActive:false})});
            const statusPayload=await statusResponse.json().catch(()=>({}));
            if(!statusResponse.ok)throw new Error(statusPayload.message||`Variant ${variant.sku} was created, but could not be deactivated.`);
          }
        }
        if(inventoryId){
          const quantityDelta=variant.quantity-savedQuantity;
          if(quantityDelta!==0){
            const adjustmentResponse=await request("/api/v1/inventory/movements/adjustments",{
              method:"POST",
              body:JSON.stringify({
                inventoryId,
                direction:quantityDelta>0?"INCREASE":"DECREASE",
                quantity:Math.abs(quantityDelta),
                reason:"Opening stock recorded or corrected from the product form",
                reference:`PRODUCT-FORM-${productId}`,
              }),
            });
            const adjustmentPayload=await adjustmentResponse.json().catch(()=>({}));
            if(!adjustmentResponse.ok)throw new Error(adjustmentPayload.message||`Unable to save opening stock for ${variant.sku}.`);
          }
          if(variant.lowStockThreshold!==savedThreshold){
            const thresholdResponse=await request(`/api/v1/inventory/${inventoryId}/threshold`,{
              method:"PATCH",
              body:JSON.stringify({lowStockThreshold:variant.lowStockThreshold}),
            });
            const thresholdPayload=await thresholdResponse.json().catch(()=>({}));
            if(!thresholdResponse.ok)throw new Error(thresholdPayload.message||`Unable to save the low-stock threshold for ${variant.sku}.`);
          }
        }else{
          throw new Error(`Inventory record for variant ${variant.sku} was not returned. Product details were saved, but its inventory settings could not be saved.`);
        }
      }
      const detailResponse=await request(`/api/v1/products/admin/${productId}`);
      const detailPayload=await detailResponse.json().catch(()=>({}));
      if(!detailResponse.ok||!detailPayload.product)throw new Error(detailPayload.message||"Changes were saved, but the updated product could not be reloaded.");
      const saved=mapApiProduct(detailPayload.product as ApiProduct);
      setProducts(current=>isNew?[saved,...current]:current.map(item=>item.id===saved.id?saved:item));
      setSelected(null);
      setEditing(false);
      setNotice(isNew?"Product and variants created successfully.":"Product and variant changes saved successfully.");
    }catch(error){
      setNotice(error instanceof Error?error.message:"Unable to save product and variants.");
    }finally{setSaving(false);}
  }


  function downloadBulkTemplate(){
    const sample=["Wireless Headphones","Electronics","999.99","wireless-headphones","Wireless headphones with Bluetooth connectivity and USB-C charging.","Bluetooth headphones with USB-C charging.","Wireless Headphones with Bluetooth | ClickClickBuy","Shop wireless headphones with Bluetooth connectivity and USB-C charging at ClickClickBuy.","1299.99","false","","","Brand=SoundMax;Model=SM-WH500"];
    const csv=[bulkHeaders.join(","),sample.map(csvCell).join(",")].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));
    const link=document.createElement("a");link.href=url;link.download="clickclickbuy-product-import-template.csv";link.click();URL.revokeObjectURL(url);
  }
  async function loadBulkFile(file:File){
    setBulkFileName(file.name);setBulkResult([]);setBulkProgress({done:0,total:0,failed:0});
    const raw=parseCsv(await file.text());
    if(raw.length<2){setBulkRows([]);setNotice("The CSV file has no product rows.");return;}
    const headers=raw[0].map(value=>value.trim().toLowerCase());
    const missing=bulkHeaders.filter(header=>!headers.includes(header.toLowerCase()));
    if(missing.length){setBulkRows([]);setNotice("The CSV is missing required template columns: "+missing.join(", "));return;}
    const seenSlugs=new Set<string>();
    const rows=raw.slice(1).map((values,index)=>{
      const record=Object.fromEntries(headers.map((header,column)=>[header,values[column]??""])) as Record<string,string>;
      const name=(record.name||"").trim(),categoryName=(record.category||"").trim(),price=(record.price||"").trim();
      const slug=(record.slug||"").trim()||slugifyProductName(name);
      const shortDescription=(record.shortdescription||"").trim(),seoTitle=(record.seotitle||"").trim(),seoDescription=(record.seodescription||"").trim();
      const compareAtPrice=(record.compareatprice||"").trim(),hasWarranty=(record.haswarranty||"false").trim().toLowerCase();
      const warrantyDuration=(record.warrantyduration||"").trim(),warrantyTerms=(record.warrantyterms||"").trim();
      const errors:string[]=[];const matchedCategory=categories.find(item=>item.name.toLowerCase()===categoryName.toLowerCase());
      if(!name)errors.push("Product name is required.");if(name.length>180)errors.push("Product name exceeds 180 characters.");
      if(!matchedCategory)errors.push(categoryName?"Category not found; use an existing category name.":"Category is required.");else if(!matchedCategory.isActive)errors.push("Category is inactive.");
      if(!/^\d+(?:\.\d{1,2})?$/.test(price))errors.push("Enter a valid selling price (up to 2 decimals).");
      if(!slug||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))errors.push("Slug must use lowercase letters, numbers and hyphens.");
      if(compareAtPrice&&(!/^\d+(?:\.\d{1,2})?$/.test(compareAtPrice)||Number(compareAtPrice)<=Number(price)))errors.push("Original price must be greater than selling price.");
      if(shortDescription.length>320)errors.push("Short description exceeds 320 characters.");
      if(record.description&&record.description.length>5000)errors.push("Description exceeds 5,000 characters.");
      if(seoTitle.length>70)errors.push("SEO title exceeds 70 characters.");
      if(seoDescription.length>180)errors.push("SEO description exceeds 180 characters.");
      if(!["true","false","yes","no","1","0",""].includes(hasWarranty))errors.push("hasWarranty must be true or false.");
      const warrantyEnabled=["true","yes","1"].includes(hasWarranty);
      if(warrantyEnabled&&(!/^\d+$/.test(warrantyDuration)||Number(warrantyDuration)<1))errors.push("Warranty duration must be a positive whole number of months.");
      if(warrantyEnabled&&!warrantyTerms)errors.push("Warranty terms are required when warranty is enabled.");
      if(!warrantyEnabled&&(warrantyDuration||warrantyTerms))errors.push("Remove warranty duration and terms or enable hasWarranty.");
      if(seenSlugs.has(slug))errors.push("Duplicate slug in this file.");else if(slug)seenSlugs.add(slug);
      const specs=(record.specifications||"").split(";").filter(Boolean);
      if(specs.length>40)errors.push("Maximum 40 specifications per product.");
      if(specs.some(item=>!item.includes("=")||!item.split("=")[0].trim()||!item.split("=").slice(1).join("=").trim()))errors.push("Specifications must use Name=Value;Name=Value format.");
      return {rowNumber:index+2,name,category:matchedCategory?.name||categoryName,price,slug,shortDescription,description:(record.description||"").trim(),seoTitle,seoDescription,compareAtPrice,hasWarranty,warrantyDuration,warrantyTerms,specifications:record.specifications||"",errors};
    });
    setBulkRows(rows);
  }
  async function importBulkProducts(){
    if(!canManage||bulkBusy)return;const valid=bulkRows.filter(row=>row.errors.length===0);
    if(!valid.length){setNotice("There are no valid product rows to import.");return;}
    setBulkBusy(true);setBulkProgress({done:0,total:valid.length,failed:0});setBulkResult([]);
    const results:string[]=[];let failed=0;
    for(let index=0;index<valid.length;index++){
      const row=valid[index];const categoryOption=categories.find(item=>item.name.toLowerCase()===row.category.toLowerCase());
      const specifications=row.specifications.split(";").filter(Boolean).map(item=>{const separator=item.indexOf("=");return{name:item.slice(0,separator).trim(),value:item.slice(separator+1).trim()};});
      const warrantyEnabled=["true","yes","1"].includes(row.hasWarranty.toLowerCase());
      const body={categoryId:categoryOption?.id,name:row.name,slug:row.slug,shortDescription:row.shortDescription,description:row.description,seoTitle:row.seoTitle,seoDescription:row.seoDescription,specifications,basePrice:Number(row.price).toFixed(2),compareAtPrice:row.compareAtPrice?Number(row.compareAtPrice).toFixed(2):null,hasWarranty:warrantyEnabled,...(warrantyEnabled?{warrantyDuration:Number(row.warrantyDuration),warrantyTerms:row.warrantyTerms}:{})};
      try{const response=await request("/api/v1/products",{method:"POST",body:JSON.stringify(body)});const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.product)throw new Error(payload.message||"Import failed.");results.push("Row "+row.rowNumber+": imported "+row.name);}
      catch(error){failed++;results.push("Row "+row.rowNumber+": "+(error instanceof Error?error.message:"Import failed."));}
      setBulkProgress({done:index+1,total:valid.length,failed});
    }
    setBulkResult(results);setBulkBusy(false);
    try{const response=await request("/api/v1/products/admin?page=1&limit=100");const payload=await response.json();if(response.ok){let all=(payload.items||[]).map(mapApiProduct);for(let pageNo=2;pageNo<=(payload.pagination?.totalPages||1);pageNo++){const next=await request("/api/v1/products/admin?page="+pageNo+"&limit=100");const nextPayload=await next.json();if(next.ok)all=all.concat((nextPayload.items||[]).map(mapApiProduct));}setProducts(all);}}catch{/* Keep import results visible if refresh fails. */}
    setNotice("Bulk import finished: "+(valid.length-failed)+" imported, "+failed+" failed.");
  }

  const openDetails=(product:Product,edit=false)=>{
    const current={...product,isActive:product.isActive??product.status==="Active"};
    setSelected(current);
    slugWasManuallyEdited.current=true;
    productForm.reset({
      name: current.name || "", slug: current.slug || "", categoryId: current.categoryId || "",
      shortDescription: current.shortDescription || "", description: current.description || "", seoTitle: current.seoTitle || "", seoDescription: current.seoDescription || "", price: String(current.price ?? ""),
      compareAtPrice: current.compareAtPrice == null ? "" : String(current.compareAtPrice),
      hasWarranty: !!current.hasWarranty,
      warrantyDuration: current.warrantyDuration ? String(current.warrantyDuration) : "",
      warrantyTerms: current.warrantyTerms || "",
      specifications: current.specifications || [],
      variants: current.variantItems || [],
    });
    setSelectedImages(product.images?.length?product.images:(product.image?[product.image]:[]));
    setSelectedImageFiles([]);
    setSelectedImageAltTexts(product.images?.map(()=>product.name)||[]);
    
    setEditing(edit);
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 pb-12 pt-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Package size={14}/> Catalogue <span className="opacity-50">/</span><span className="text-foreground">Products</span></div>
          <h1 className="font-[family-name:var(--font-aftika-soft)] text-3xl font-bold tracking-tight">Products</h1>
          <p className="text-sm text-muted-foreground">Manage your products, variants, pricing and availability.</p>
        </div>
        {canManage&&<div className="flex flex-wrap gap-2"><button type="button" onClick={()=>{setBulkOpen(true);setBulkRows([]);setBulkResult([]);setBulkFileName("");}} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted"><Boxes size={16}/> Bulk import</button><button type="button" onClick={()=>{const fresh={id:"NEW",name:"",sku:"",slug:"",shortDescription:"",description:"",seoTitle:"",seoDescription:"",categoryId:"",hasWarranty:false,warrantyDuration:0,warrantyTerms:"",category:"",price:0,compareAtPrice:null,promotionId:"none",stock:0,status:"Draft" as const,variants:0,image:"",images:[],updated:"Just now",sales:0};setSelected(fresh);slugWasManuallyEdited.current=false;productForm.reset({name:"",slug:"",categoryId:"",shortDescription:"",description:"",seoTitle:"",seoDescription:"",price:"",compareAtPrice:"",hasWarranty:false,warrantyDuration:"",warrantyTerms:"",variants:[]});setSelectedImages([]);setSelectedImageFiles([]);setSelectedImageAltTexts([]);setEditing(true);}} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0D62F1] px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/15 transition-all hover:-translate-y-0.5 hover:bg-blue-700"><Plus size={17}/> Add product</button></div>}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={<Package size={17}/>} label="Total products" value={String(products.length)} trend="Live" positive detail="loaded from catalogue" period={metricPeriod} onPeriodChange={setMetricPeriod}/>
        <MetricCard icon={<Tag size={17}/>} label="Active products" value={String(active)} trend="Live" positive detail="currently active" period={metricPeriod} onPeriodChange={setMetricPeriod}/>
        <MetricCard icon={<Boxes size={17}/>} label="Total stock units" value={String(totalStock)} trend="Live" positive detail="available across variants" period={metricPeriod} onPeriodChange={setMetricPeriod}/>
        <MetricCard icon={<TrendingDown size={17}/>} label="Low stock alerts" value={String(lowStock)} trend="Live" positive={false} detail="1–10 available units" period={metricPeriod} onPeriodChange={setMetricPeriod}/>
      </section>

      <section className="space-y-5 rounded-2xl bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative min-w-0 flex-1 xl:max-w-[420px]">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/>
            <input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Search products, SKU or category..." className="h-11 w-full rounded-xl bg-muted/55 pl-10 pr-10 text-sm outline-none transition-all placeholder:text-muted-foreground focus:bg-muted focus:ring-2 focus:ring-[#0D62F1]/20"/>
            {search&&<button onClick={()=>setSearch("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X size={15}/></button>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={category} onValueChange={v=>{setCategory(v);setPage(1);}}>
              <SelectTrigger className="h-10 w-[172px] rounded-xl border-0 bg-muted/55 text-xs shadow-none focus:ring-2 focus:ring-[#0D62F1]/20"><SlidersHorizontal size={14}/><SelectValue placeholder="Category"/></SelectTrigger>
              <SelectContent className="rounded-xl border-0 shadow-xl">{categoryChoices.map(c=><SelectItem key={c} value={c} className="rounded-lg text-xs">{c}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="h-10 w-[184px] rounded-xl border-0 bg-muted/55 text-xs shadow-none focus:ring-2 focus:ring-[#0D62F1]/20"><ArrowDownUp size={14}/><SelectValue/></SelectTrigger>
              <SelectContent className="rounded-xl border-0 shadow-xl">{["Recently updated","Name A–Z","Price: low to high","Price: high to low","Best selling"].map(s=><SelectItem key={s} value={s} className="rounded-lg text-xs">{s}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex h-10 items-center rounded-xl bg-muted/55 p-1">
              <button type="button" aria-label="Grid view" title="Grid view" onClick={()=>setLayout("grid")} className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${layout==="grid"?"bg-background text-foreground shadow-sm":"text-muted-foreground hover:text-foreground"}`}><Grid2X2 size={16}/></button>
              <button type="button" aria-label="List view" title="List view" onClick={()=>setLayout("list")} className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${layout==="list"?"bg-background text-foreground shadow-sm":"text-muted-foreground hover:text-foreground"}`}><List size={17}/></button>
            </div>
          </div>
        </div>

        {categoryScope.length>0&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0D62F1]/10 px-4 py-3"><div className="flex min-w-0 items-start gap-3"><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0D62F1] text-white"><Tag size={15}/></span><div className="min-w-0"><p className="text-xs font-semibold text-foreground">Category filter applied</p><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{categoryScope.join(" · ")}</p></div></div><button type="button" onClick={()=>{setCategoryScope([]);setPage(1);window.history.replaceState(null,"",window.location.pathname);}} className="shrink-0 rounded-lg bg-[#0D62F1] px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700">Clear category filter</button></div>}
        <div className="flex flex-wrap items-center gap-2">
          {["All products","Active","Draft"].map(item=><button key={item} type="button" onClick={()=>{setStatus(item);setPage(1);}} className={`rounded-full px-4 py-2 text-xs font-semibold transition-all ${status===item?"bg-foreground text-background shadow-sm":"bg-muted/55 text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{item}<span className="ml-2 opacity-60">{item==="All products"?products.length:item==="Active"?active:products.filter(p=>p.status==="Draft").length}</span></button>)}
          <span className="ml-auto text-xs text-muted-foreground">{visible.length} products</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/20 p-2"><span className="px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Inventory</span>{(["All stock","In stock","Low stock","Out of stock"]).map(item=><button key={item} type="button" onClick={()=>{setStockFilter(item);setPage(1);}} className={"rounded-lg px-3 py-2 text-xs font-medium "+(stockFilter===item?"bg-background text-foreground shadow-sm":"text-muted-foreground hover:bg-muted/60")}>{item}</button>)}</div>
        {loading ? <div className="rounded-2xl bg-muted/20 py-16 text-center"><p className="text-sm text-muted-foreground">Loading catalogue…</p></div> : visible.length===0 ? <div className="rounded-2xl bg-muted/20 py-16 text-center"><Package className="mx-auto mb-3 text-muted-foreground" size={28}/><p className="font-semibold">{categoryScope.length>0?"No products assigned to this category yet":"No products found"}</p><p className="mt-1 text-sm text-muted-foreground">{categoryScope.length>0?"The local product preview has no matching category assignments.":"Try a different search or filter."}</p></div> : layout==="grid" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {paginated.map(product=><article key={product.id} className="group overflow-hidden rounded-2xl bg-background shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg">
              <div className="relative aspect-[4/3] overflow-hidden bg-muted/50">
                {product.image?<img src={product.image} alt={product.name} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"/>:<div className="flex h-full items-center justify-center"><ImageIcon className="text-muted-foreground" size={30}/></div>}
                <div className="absolute left-3 top-3"><StatusPill status={product.status}/></div>
                <div className="absolute right-3 top-3"><ProductMenu canManage={canManage} product={product} onView={()=>openDetails(product)} onEdit={()=>canManage&&openDetails(product,true)} onDuplicate={()=>duplicateProduct(product)} onArchive={()=>canManage&&archiveProduct(product)} onCopy={()=>copySku(product)}/></div>
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{product.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{product.sku}</p></div><p className="shrink-0 text-sm font-bold tabular-nums">{money(product.price)}</p></div>
                <div className="flex items-center justify-between gap-2"><span className="rounded-full bg-muted/70 px-2.5 py-1 text-[11px] text-muted-foreground">{product.category}</span><StockPill stock={product.stock}/></div>
              </div>
            </article>)}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead><tr className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground"><th className="px-3 py-3">Product</th><th className="px-3 py-3">Category</th><th className="px-3 py-3">Price</th><th className="px-3 py-3">Inventory</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Last updated</th><th className="px-3 py-3"/></tr></thead>
              <tbody>{paginated.map(product=><tr key={product.id} className="group transition-colors hover:bg-muted/25">
                <td className="px-3 py-3"><div className="flex items-center gap-3"><div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-muted/50"><img src={product.image} alt={product.name} className="h-full w-full object-cover"/></div><div className="min-w-0"><p className="max-w-[260px] truncate text-sm font-semibold">{product.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{product.sku} · {product.variants} variants</p></div></div></td>
                <td className="px-3 py-3 text-sm text-muted-foreground">{product.category}</td><td className="px-3 py-3 text-sm font-semibold tabular-nums">{money(product.price)}</td><td className="px-3 py-3"><StockPill stock={product.stock}/></td><td className="px-3 py-3"><StatusPill status={product.status}/></td><td className="px-3 py-3 text-xs text-muted-foreground">{product.updated}</td>
                <td className="px-3 py-3 text-right"><ProductMenu canManage={canManage} product={product} onView={()=>openDetails(product)} onEdit={()=>canManage&&openDetails(product,true)} onDuplicate={()=>duplicateProduct(product)} onArchive={()=>canManage&&archiveProduct(product)} onCopy={()=>copySku(product)}/></td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-xs text-muted-foreground">Showing {visible.length===0?0:(page-1)*pageSize+1}–{Math.min(page*pageSize,visible.length)} of {visible.length} products</span><div className="flex items-center gap-2"><button type="button" onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page===1} className="rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium disabled:opacity-40">Previous</button><span className="min-w-20 text-center text-xs tabular-nums text-muted-foreground">Page {page} of {pageCount}</span><button type="button" onClick={()=>setPage(p=>Math.min(pageCount,p+1))} disabled={page>=pageCount} className="rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium disabled:opacity-40">Next</button></div></div>
      </section>

      {notice&&<div role="status" className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm text-background shadow-xl"><Check size={16}/>{notice}<button onClick={()=>setNotice("")} className="ml-2 opacity-70 hover:opacity-100" aria-label="Dismiss"><X size={14}/></button></div>}

      <Sheet open={bulkOpen} onOpenChange={open=>{if(!bulkBusy)setBulkOpen(open);}}>
        <SheetContent side="right" className="w-full overflow-y-auto border-l border-border/60 bg-background sm:max-w-3xl">
          <SheetHeader><SheetTitle>Bulk product import</SheetTitle><SheetDescription>Import products from a CSV spreadsheet using the existing product catalogue rules.</SheetDescription></SheetHeader>
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/30 p-4"><div><p className="text-sm font-semibold">1. Download the template</p><p className="mt-1 text-xs text-muted-foreground">Use existing category names. Leave optional fields blank when they do not apply.</p></div><button type="button" onClick={downloadBulkTemplate} className="h-9 rounded-lg bg-background px-3 text-xs font-semibold shadow-sm hover:bg-muted">Download CSV template</button></div>
            <div className="space-y-2 rounded-xl border border-dashed border-border p-4"><p className="text-sm font-semibold">2. Upload completed CSV</p><input type="file" accept=".csv,text/csv" onChange={event=>{const file=event.target.files?.[0];if(file)void loadBulkFile(file);event.target.value="";}} className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-2 file:text-xs file:font-semibold file:text-foreground"/>{bulkFileName&&<p className="text-xs text-muted-foreground">Selected: {bulkFileName}</p>}</div>
            {bulkRows.length>0&&<section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">3. Review import preview</h3><p className="mt-1 text-xs text-muted-foreground">{bulkRows.length} product rows · {bulkRows.filter(row=>row.errors.length===0).length} ready · {bulkRows.filter(row=>row.errors.length>0).length} need attention</p></div><button type="button" disabled={bulkBusy||bulkRows.every(row=>row.errors.length>0)} onClick={()=>void importBulkProducts()} className="h-10 rounded-lg bg-[#0D62F1] px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{bulkBusy?"Importing…":"Import valid products"}</button></div>
              <div className="max-h-[45vh] space-y-2 overflow-auto">{bulkRows.map(row=><article key={row.rowNumber} className="rounded-xl bg-muted/30 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">Row {row.rowNumber} · {row.name||"Unnamed product"}</p><span className={row.errors.length?"text-[11px] font-semibold text-rose-600":"text-[11px] font-semibold text-emerald-600"}>{row.errors.length?row.errors.length+" issue(s)":"Ready"}</span></div><p className="mt-1 text-[11px] text-muted-foreground">{row.category||"No category"} · {row.price?money(Number(row.price)||0):"No price"} · {row.slug||"No slug"}</p>{row.errors.length>0&&<ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-rose-600">{row.errors.map(error=><li key={error}>{error}</li>)}</ul>}</article>)}</div>
            </section>}
            {bulkBusy&&<div className="rounded-xl bg-muted/30 p-4"><p className="text-xs font-semibold">Importing {bulkProgress.done} of {bulkProgress.total}</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#0D62F1] transition-all" style={{width:(bulkProgress.total?bulkProgress.done/bulkProgress.total*100:0)+"%"}}/></div><p className="mt-2 text-[11px] text-muted-foreground">{bulkProgress.failed} failed so far. Keep this window open until the import finishes.</p></div>}
            {bulkResult.length>0&&<section className="space-y-2"><h3 className="text-sm font-semibold">Import results</h3><div className="max-h-48 overflow-auto rounded-xl bg-muted/30 p-3">{bulkResult.map((result,index)=><p key={index} className="py-1 text-[11px] text-muted-foreground">{result}</p>)}</div></section>}
            <p className="text-[11px] leading-relaxed text-muted-foreground">Imports product name, category, slug, selling price, short and full descriptions, SEO title and description, specifications and warranty. Images, additional variants and opening inventory remain in the normal product editor.</p>
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={!!selected} onOpenChange={open=>{if(!open){setSelected(null);setEditing(false);}}}>
        <SheetContent side="right" className="w-full overflow-y-auto border-0 sm:max-w-[640px]">
          {selected&&<><SheetHeader className="pb-5 text-left"><SheetTitle className="font-[family-name:var(--font-aftika-soft)] text-xl">{editing?(selected.id==="NEW"?"Create product":"Edit product"):"Product details"}</SheetTitle><SheetDescription>{editing?"Edit catalogue details and save them to the backend.":"Review product information and catalogue performance."}</SheetDescription></SheetHeader>
            <div className="mx-auto w-full max-w-[600px] space-y-4 pb-6">
              {editing&&<section className="space-y-3 rounded-2xl bg-muted/25 p-4 sm:p-5"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">Product images</h3><p className="mt-1 text-xs text-muted-foreground">One primary image and up to three additional images.</p></div><span className="text-xs text-muted-foreground">{selectedImages.filter(Boolean).length}/4</span></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({length:4},(_,index)=><label key={index} className="relative flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-xl bg-muted/70 text-xs text-muted-foreground hover:bg-muted">{selectedImages[index]?<img src={selectedImages[index]} alt={selectedImageAltTexts[index]|| (index===0?"Main product image":"Additional product image")} className="h-full w-full object-cover"/>:<span className="flex flex-col items-center gap-2"><Plus size={20}/>{index===0?"Main image":"Image "+(index+1)}</span>}{selectedImages[index]&&<><span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-1 text-[9px] text-white">{index===0?"Primary":"Image "+(index+1)}</span><button type="button" onClick={event=>{event.preventDefault();setSelectedImages(current=>current.filter((image,i)=>i!==index));setSelectedImageFiles(current=>current.filter((file,i)=>i!==index));setSelectedImageAltTexts(current=>current.filter((alt,i)=>i!==index));}} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white" aria-label={"Remove image "+(index+1)}><X size={12}/></button></>}<input type="file" accept="image/*" className="sr-only" onChange={event=>{const file=event.target.files?.[0];if(file){const url=URL.createObjectURL(file);setSelectedImages(current=>{const next=[...current];next[index]=url;return next.slice(0,4);});setSelectedImageFiles(current=>{const next=[...current];next[index]=file;return next.slice(0,4);});setSelectedImageAltTexts(current=>{const next=[...current];next[index]=file.name.replace(/\.[^.]+$/,"");return next.slice(0,4);});}event.currentTarget.value="";}}/></label>)}</div>{selectedImages.some(Boolean)&&<div className="space-y-2">{selectedImages.map((image,index)=>image?<label key={index} className="block space-y-1 text-[11px] font-medium text-muted-foreground">Image {index+1} alt text<input value={selectedImageAltTexts[index]||""} onChange={e=>setSelectedImageAltTexts(current=>{const next=[...current];next[index]=e.target.value;return next;})} placeholder="Describe this image for accessibility" className="h-9 w-full rounded-lg bg-muted/60 px-3 text-xs font-normal text-foreground outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></label>:null)}</div>}</section>}
              {editing?<Form {...productForm}><form onSubmit={productForm.handleSubmit(saveProduct)} noValidate className="space-y-5">
                <section className="space-y-4 rounded-2xl bg-muted/20 p-4 sm:p-5">
                  <div><h3 className="text-sm font-semibold">Basic information</h3><p className="mt-1 text-xs text-muted-foreground"></p></div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField control={productForm.control} name="name" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>Product name</FormLabel><FormControl><input {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("name"); }} maxLength={180} placeholder="Enter product name" className="h-11 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><FormMessage className="text-[11px]"/></FormItem>}/>
                    <FormField control={productForm.control} name="slug" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>URL slug</FormLabel><FormControl><input {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("slug"); }} onChange={event=>{slugWasManuallyEdited.current=true;field.onChange(event.target.value.toLowerCase().replace(/\s+/g,"-"));}} maxLength={200} placeholder="product-url-slug" className="h-11 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><p className="text-[11px] font-normal text-muted-foreground"></p><FormMessage className="text-[11px]"/></FormItem>}/>
                    <FormField control={productForm.control} name="categoryId" render={({field})=><FormItem className="space-y-2 text-xs font-medium sm:col-span-2"><FormLabel className="flex items-center justify-between gap-2">Category<Link href="/categories" className="text-[11px] font-semibold text-[#0D62F1] hover:underline">Manage categories</Link></FormLabel><Select value={field.value||undefined} onValueChange={field.onChange}><FormControl><SelectTrigger onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("categoryId"); }} className="h-11 w-full rounded-xl border-0 bg-muted/60"><SelectValue placeholder="Choose a category"/></SelectTrigger></FormControl><SelectContent>{categories.filter(item=>item.isActive).map(item=><SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select><span className="text-[11px] font-normal text-muted-foreground"></span><FormMessage className="text-[11px]"/></FormItem>}/>
                    <details className="group sm:col-span-2 rounded-xl border border-border/60 bg-background/40 p-3"><summary className="cursor-pointer list-none text-xs font-semibold text-muted-foreground marker:hidden">Product descriptions & search visibility <span className="font-normal">(SEO / answer engines)</span><span className="float-right text-[#0D62F1] group-open:hidden">Add</span><span className="float-right hidden text-muted-foreground group-open:inline">Hide</span></summary><div className="pt-3"><FormField control={productForm.control} name="shortDescription" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>Short description · beneath product title</FormLabel><FormControl><textarea {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("shortDescription"); }} rows={2} maxLength={320} placeholder="Summarise what the product is, who it is for and its main benefit in 1–2 factual sentences." className="w-full resize-y rounded-xl bg-muted/60 px-3 py-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><p className="text-[10px] font-normal text-muted-foreground">Write a clear, self-contained summary using confirmed product details. Avoid keyword repetition.</p><FormMessage className="text-[11px]"/></FormItem>}/><FormField control={productForm.control} name="description" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>Full product description · Overview tab</FormLabel><FormControl><textarea {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("description"); }} rows={5} maxLength={5000} placeholder="Describe confirmed materials, features, uses, compatibility, included items and care instructions." className="w-full resize-y rounded-xl bg-muted/60 px-3 py-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><FormMessage className="text-[11px]"/></FormItem>}/><div className="grid gap-3 sm:grid-cols-2"><FormField control={productForm.control} name="seoTitle" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>SEO title · optional</FormLabel><FormControl><input {...field} maxLength={70} placeholder="Search result title" className="h-10 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><p className="text-[10px] font-normal text-muted-foreground">Up to 70 characters; keep it accurate and natural.</p><FormMessage className="text-[11px]"/></FormItem>}/><FormField control={productForm.control} name="seoDescription" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>SEO description · optional</FormLabel><FormControl><textarea {...field} rows={3} maxLength={180} placeholder="A concise, accurate search snippet for this product." className="w-full resize-y rounded-xl bg-muted/60 px-3 py-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><p className="text-[10px] font-normal text-muted-foreground">Up to 180 characters; summarise verified benefits and buying details.</p><FormMessage className="text-[11px]"/></FormItem>}/></div></div></details>
                  </div>
                </section>
                <section className="space-y-4 rounded-2xl bg-muted/20 p-4 sm:p-5"><div><h3 className="text-sm font-semibold">Pricing & promotion</h3><p className="mt-1 text-xs text-muted-foreground"></p></div><div className="grid gap-3 sm:grid-cols-2"><FormField control={productForm.control} name="price" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>Selling price (₦)</FormLabel><FormControl><input {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("price"); }} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" className="h-11 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><FormMessage className="text-[11px]"/></FormItem>}/><FormField control={productForm.control} name="compareAtPrice" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>Compare-at price (₦) · optional</FormLabel><FormControl><input {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("compareAtPrice"); }} type="number" min="0" step="0.01" inputMode="decimal" placeholder="Optional original price" className="h-11 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><FormMessage className="text-[11px]"/></FormItem>}/></div>{watchedCompareAtPrice!==null&&watchedCompareAtPrice>watchedPrice&&watchedPrice>0?<p className="text-xs text-emerald-600">Storefront preview: <span className="line-through text-muted-foreground">{money(watchedCompareAtPrice)}</span> <strong>{money(watchedPrice)}</strong> · {Math.round((1-watchedPrice/watchedCompareAtPrice)*100)}% off</p>:watchedCompareAtPrice!==null&&watchedCompareAtPrice>0?<p className="text-xs text-amber-600">Compare-at price must be greater than the selling price.</p>:null}<div className="space-y-2 border-t border-border/60 pt-3"><div><h4 className="text-xs font-semibold">Promotion assignment</h4><p className="mt-1 text-[11px] text-muted-foreground"></p></div><Select value={selected.promotionId||"none"} onValueChange={v=>setSelected({...selected,promotionId:v})}><SelectTrigger className="h-11 w-full rounded-xl border-0 bg-muted/60"><SelectValue placeholder="Choose a promotion"/></SelectTrigger><SelectContent>{samplePromotions.map(p=><SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select>{selected.promotionId==="summer-15"&&<p className="text-xs text-emerald-600">Sample promotion preview: {money(watchedPrice*0.85)} after 15% off.</p>}{selected.promotionId==="flash-5000"&&<p className="text-xs text-emerald-600">Sample promotion preview: {money(Math.max(0,watchedPrice-5000))} after ₦5,000 off.</p>}{selected.promotionId==="delivery"&&<p className="text-xs text-emerald-600">Sample promotion preview: free delivery · product price unchanged.</p>}<p className="text-[11px] text-muted-foreground"></p></div></section>
                <section className="space-y-4 rounded-2xl bg-muted/20 p-4 sm:p-5">
                  <FormField control={productForm.control} name="hasWarranty" render={({field})=><FormItem><div className="flex items-center justify-between gap-4"><div><FormLabel className="text-sm font-semibold">Warranty</FormLabel><p className="mt-1 text-xs font-normal text-muted-foreground"></p></div><button type="button" role="switch" aria-checked={field.value} onClick={()=>{field.onChange(!field.value);if(field.value){productForm.setValue("warrantyDuration","");productForm.setValue("warrantyTerms","");}}} className={"relative h-6 w-11 shrink-0 rounded-full transition-colors "+(field.value?"bg-[#0D62F1]":"bg-muted-foreground/30")}><span className={"absolute top-1 h-4 w-4 rounded-full bg-white transition-transform "+(field.value?"translate-x-6":"translate-x-1")}/></button></div></FormItem>}/>
                  {productForm.watch("hasWarranty")&&<div className="grid gap-4 sm:grid-cols-2"><FormField control={productForm.control} name="warrantyDuration" render={({field})=><FormItem className="space-y-2 text-xs font-medium"><FormLabel>Warranty duration (months)</FormLabel><FormControl><input {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("warrantyDuration"); }} type="number" min="1" step="1" placeholder="e.g. 12" className="h-11 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><FormMessage className="text-[11px]"/></FormItem>}/><FormField control={productForm.control} name="warrantyTerms" render={({field})=><FormItem className="space-y-2 text-xs font-medium sm:col-span-2"><FormLabel>Warranty terms</FormLabel><FormControl><textarea {...field} onBlur={() => { field.onBlur(); if (productForm.formState.isSubmitted) void productForm.trigger("warrantyTerms"); }} rows={3} maxLength={2000} placeholder="Describe what the warranty covers..." className="w-full resize-y rounded-xl bg-muted/60 px-3 py-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></FormControl><FormMessage className="text-[11px]"/></FormItem>}/></div>}
                  
                </section>
                <details className="group rounded-2xl border border-border/60 bg-muted/20 p-4 sm:p-5">
                  <summary className="cursor-pointer list-none text-sm font-semibold">Product specifications <span className="text-xs font-normal text-muted-foreground">· optional</span><span className="float-right text-xs font-medium text-[#0D62F1] group-open:hidden">Add</span><span className="float-right hidden text-xs font-medium text-muted-foreground group-open:inline">Hide</span></summary>
                  <div className="space-y-4 pt-4">
                  <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Product specifications</h3><p className="mt-1 text-xs text-muted-foreground">Add factual product attributes customers can compare.</p></div><button type="button" onClick={()=>appendSpecification({name:"",value:""})} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0D62F1]/10 px-3 text-xs font-semibold text-[#0D62F1] hover:bg-[#0D62F1]/15"><Plus size={14}/> Add specification</button></div>
                  {specificationDrafts.length===0?<p className="rounded-xl border border-dashed border-border/70 px-4 py-5 text-center text-xs text-muted-foreground">No specifications added. Add details such as brand, model, battery life or charging type.</p>:<div className="space-y-3">{specificationDrafts.map((item,index)=><div key={specificationFields[index]?.id||index} className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto]"><input value={item.name} onChange={event=>productForm.setValue(`specifications.${index}.name`,event.target.value,{shouldDirty:true,shouldValidate:productForm.formState.isSubmitted})} aria-label={`Specification ${index+1} name`} placeholder="Specification (e.g. Battery life)" className="h-10 rounded-xl bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/><input value={item.value} onChange={event=>productForm.setValue(`specifications.${index}.value`,event.target.value,{shouldDirty:true,shouldValidate:productForm.formState.isSubmitted})} aria-label={`Specification ${index+1} value`} placeholder="Value (e.g. Up to 12 hours)" className="h-10 rounded-xl bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/><button type="button" onClick={()=>removeSpecification(index)} aria-label={`Remove specification ${index+1}`} className="flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"><X size={16}/></button></div>)}</div>}
                  </div>
                </details>
                <section className="space-y-4 rounded-2xl bg-muted/20 p-4">
                  <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">Variants</h3><p className="mt-1 text-xs text-muted-foreground"></p></div><button type="button" onClick={()=>appendVariant({id:crypto.randomUUID(),name:"",sku:"",price:watchedPrice,compareAtPrice:null,costPrice:null,isActive:true,hasWarranty:null,warrantyDuration:null,warrantyTerms:"",quantity:0,reservedQuantity:0,quarantineQuantity:0,lowStockThreshold:5})} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0D62F1]/10 px-3 text-xs font-semibold text-[#0D62F1] hover:bg-[#0D62F1]/15"><Plus size={14}/> Add variant</button></div>
                  {variantDrafts.length===0?<div className="rounded-xl border border-dashed border-border/70 px-4 py-7 text-center"><Boxes className="mx-auto mb-2 text-muted-foreground" size={22}/><p className="text-sm font-medium">No variants added yet</p><p className="mt-1 text-xs text-muted-foreground"></p></div>:<div className="space-y-3">{variantDrafts.map((variant,index)=><article key={variantFields[index]?.fieldKey||variant.id} className="space-y-3 rounded-xl bg-background/75 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-xs font-semibold">{index+1}</span><span className="text-xs font-semibold">Variant {index+1}</span><span className={variant.isActive?"rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-600":"rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"}>{variant.isActive?"Active":"Inactive"}</span></div><button type="button" aria-label={"Remove variant "+(index+1)} onClick={()=>removeVariant(index)} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"><Trash2 size={14}/></button></div>
                    <div className="grid gap-3 sm:grid-cols-2"><PrototypeField id={`product-variant-${index}-name`} label="Variant name" value={variant.name} error={productForm.formState.errors.variants?.[index]?.name?.message} onChange={v=>updateVariantDraft(variant.id,{name:v})}/><PrototypeField id={`product-variant-${index}-sku`} label="SKU" value={variant.sku} error={productForm.formState.errors.variants?.[index]?.sku?.message} onChange={v=>updateVariantDraft(variant.id,{sku:v})}/><PrototypeField id={`product-variant-${index}-price`} label="Selling price (₦)" value={String(variant.price)} error={productForm.formState.errors.variants?.[index]?.price?.message} onChange={v=>updateVariantDraft(variant.id,{price:Number(v)||0})}/><PrototypeField id={`product-variant-${index}-compare-at-price`} label="Compare-at price (₦) · optional" value={variant.compareAtPrice==null?"":String(variant.compareAtPrice)} error={productForm.formState.errors.variants?.[index]?.compareAtPrice?.message} onChange={v=>updateVariantDraft(variant.id,{compareAtPrice:v.trim()===""?null:Number(v)||0})}/>{canManageCosts&&<PrototypeField id={`product-variant-${index}-cost-price`} label="Cost price (₦) · optional" value={variant.costPrice===null?"":String(variant.costPrice)} error={productForm.formState.errors.variants?.[index]?.costPrice?.message} onChange={v=>updateVariantDraft(variant.id,{costPrice:v===""?null:Number(v)||0})}/>}</div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">{variant.compareAtPrice!=null&&variant.compareAtPrice>variant.price&&variant.price>0?<span className="text-[11px] text-emerald-600"><span className="line-through text-muted-foreground">{money(variant.compareAtPrice)}</span> {money(variant.price)} · {Math.round((1-variant.price/variant.compareAtPrice)*100)}% off</span>:variant.compareAtPrice!=null?<span className="text-[11px] text-amber-600">Original price must exceed selling price</span>:null}<label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={variant.isActive} onChange={e=>updateVariantDraft(variant.id,{isActive:e.target.checked})} className="accent-[#0D62F1]"/> Variant is active</label><label className="flex items-center gap-2 text-xs text-muted-foreground">Warranty<select value={variant.hasWarranty===null?"inherit":variant.hasWarranty?"enabled":"disabled"} onChange={e=>updateVariantDraft(variant.id,{hasWarranty:e.target.value==="inherit"?null:e.target.value==="enabled"})} className="h-8 rounded-lg bg-muted/60 px-2 text-xs text-foreground"><option value="inherit">Use product setting</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></label></div>
                    {variant.hasWarranty===true&&<div className="grid gap-3 sm:grid-cols-2"><PrototypeField id={`product-variant-${index}-warranty-duration`} label="Variant warranty (months)" value={String(variant.warrantyDuration??"")} error={productForm.formState.errors.variants?.[index]?.warrantyDuration?.message} onChange={v=>updateVariantDraft(variant.id,{warrantyDuration:v===""?null:Number(v)||0})}/><label className="block space-y-2 text-xs font-medium sm:col-span-2">Variant warranty terms<textarea value={variant.warrantyTerms} onChange={e=>updateVariantDraft(variant.id,{warrantyTerms:e.target.value})} rows={2} className="w-full rounded-xl bg-muted/60 px-3 py-2.5 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></label></div>}
                    <div className="space-y-2 rounded-lg bg-muted/35 p-3"><div className="flex items-center gap-2"><Package size={14}/><span className="text-xs font-semibold">Initial inventory</span></div><div className="grid grid-cols-2 gap-3"><label className="block space-y-1.5 text-[11px] font-medium text-muted-foreground">{selected.id==="NEW"?"Opening quantity":"Available quantity"}<input type="number" min="0" value={selected.id==="NEW"?variant.quantity:Math.max(0,variant.quantity-variant.reservedQuantity-variant.quarantineQuantity)} readOnly={selected.id!=="NEW"} onChange={e=>updateVariantDraft(variant.id,{quantity:Math.max(0,Number(e.target.value)||0)})} className={"h-9 w-full rounded-lg px-2 text-sm font-normal text-foreground outline-none "+(selected.id==="NEW"?"bg-background focus:ring-2 focus:ring-[#0D62F1]/20":"cursor-not-allowed bg-muted/60 text-muted-foreground")}/></label><label className="block space-y-1.5 text-[11px] font-medium text-muted-foreground">Low-stock alert<input type="number" min="0" value={variant.lowStockThreshold} onChange={e=>updateVariantDraft(variant.id,{lowStockThreshold:Math.max(0,Number(e.target.value)||0)})} className="h-9 w-full rounded-lg bg-background px-2 text-sm font-normal text-foreground outline-none focus:ring-2 focus:ring-[#0D62F1]/20"/></label></div><p className="text-[10px] text-muted-foreground">{selected.id==="NEW"?"Initial stock will be assigned when the product is created.":"Stock quantities are read-only here. Use Inventory operations to record stock increases or decreases."}</p></div>
                  </article>)}</div>}
                </section>
                <section className="flex items-center justify-between gap-4 rounded-xl bg-muted/20 p-4"><div><h3 className="text-sm font-semibold">Product visibility</h3><p className="mt-1 text-xs text-muted-foreground"></p></div><label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={selected.isActive!==false} onChange={e=>setSelected({...selected,isActive:e.target.checked})} className="h-4 w-4 accent-[#0D62F1]"/> Active</label></section>
                <div className="space-y-2 pt-1"><button type="submit" disabled={saving||!canManage||productForm.formState.isSubmitting} className="h-11 w-full rounded-xl bg-[#0D62F1] text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{saving||productForm.formState.isSubmitting?"Saving…":"Save product"}</button><p className="text-center text-[11px] text-muted-foreground">Product details, variant opening stock and low-stock thresholds are saved to the catalogue.</p></div>
              </form></Form>:<>
                <section className="overflow-hidden rounded-2xl bg-muted/20">
                  <div className="grid gap-4 p-4 sm:grid-cols-[150px_minmax(0,1fr)] sm:items-center sm:p-5">
                    <div className="aspect-square overflow-hidden rounded-xl bg-muted/60">
                      {selected.image?<img src={selected.image} alt={selected.name} className="h-full w-full object-cover"/>:<div className="flex h-full items-center justify-center text-xs text-muted-foreground">No product image</div>}
                    </div>
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2"><StatusPill status={selected.status}/><span className="rounded-full bg-background/80 px-2.5 py-1 text-[10px] font-medium text-muted-foreground">{selected.category||"Uncategorised"}</span></div>
                      <div><h3 className="text-lg font-semibold leading-tight">{selected.name}</h3><p className="mt-1 text-xs text-muted-foreground">SKU: {selected.sku||"Not assigned"} <span className="px-1 opacity-50">·</span> Product ID: {selected.id}</p></div>
                      <div className="flex flex-wrap items-baseline gap-2"><span className="text-xl font-bold tabular-nums">{money(selected.price)}</span>{selected.compareAtPrice!=null&&selected.compareAtPrice>selected.price&&<><span className="text-sm text-muted-foreground line-through">{money(selected.compareAtPrice)}</span><span className="rounded-md bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-600">{Math.round((1-selected.price/selected.compareAtPrice)*100)}% off</span></>}</div>
                      {selected.promotionId&&selected.promotionId!=="none"&&<p className="text-xs text-muted-foreground">Promotion preview: <span className="font-medium text-foreground">{samplePromotions.find(p=>p.id===selected.promotionId)?.name||"Assigned promotion"}</span></p>}
                    </div>
                  </div>
                  {selected.images&&selected.images.length>1&&<div className="flex gap-2 overflow-x-auto border-t border-border/50 px-4 py-3">{selected.images.slice(0,4).map((image,index)=><img key={image+index} src={image} alt={selected.name+" image "+(index+1)} className="h-14 w-14 shrink-0 rounded-lg object-cover"/>)}</div>}
                </section>
                <section className="space-y-3">
                  <div><h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Catalogue performance</h4><p className="mt-1 text-[11px] text-muted-foreground">Summary of this product&apos;s current sample metrics.</p></div>
                  <div className="grid grid-cols-2 gap-3"><DetailMetric label="Available stock" value={String(selected.stock)}/><DetailMetric label="Variants" value={String(selected.variants)}/><DetailMetric label="Units sold" value={String(selected.sales)}/><DetailMetric label="Last updated" value={selected.updated}/></div>
                </section>
                <section className="space-y-3 rounded-xl bg-muted/25 p-4">
                  <h4 className="text-sm font-semibold">Product information</h4>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <div><p className="text-[11px] text-muted-foreground">Category</p><p className="mt-1 text-sm font-medium">{selected.category||"Not set"}</p></div>
                    <div><p className="text-[11px] text-muted-foreground">URL slug</p><p className="mt-1 break-all text-sm font-medium">{selected.slug||"Not set"}</p></div>
                    <div><p className="text-[11px] text-muted-foreground">Product status</p><p className="mt-1 text-sm font-medium">{selected.status}</p></div>
                    <div><p className="text-[11px] text-muted-foreground">Warranty</p><p className="mt-1 text-sm font-medium">{selected.hasWarranty?(`${selected.warrantyDuration||"—"} months`):"Not included"}</p></div>
                  </div>
                  {selected.description&&<div className="border-t border-border/60 pt-3"><p className="text-[11px] text-muted-foreground">Description</p><p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{selected.description}</p></div>}
                  {selected.hasWarranty&&selected.warrantyTerms&&<div className="border-t border-border/60 pt-3"><p className="text-[11px] text-muted-foreground">Warranty terms</p><p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{selected.warrantyTerms}</p></div>}
                </section>
                <section className="space-y-3 rounded-xl bg-muted/25 p-4">
                  <div className="flex items-center justify-between gap-3"><div><h4 className="text-sm font-semibold">Variants</h4><p className="mt-1 text-[11px] text-muted-foreground">Variant-level pricing and availability</p></div><span className="rounded-full bg-background px-2.5 py-1 text-xs font-semibold">{selected.variantItems?.length||selected.variants}</span></div>
                  {selected.variantItems?.length?selected.variantItems.map((variant,index)=><div key={variant.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 first:border-0 first:pt-0"><div className="min-w-0"><p className="text-sm font-medium">{variant.name||`Variant ${index+1}`}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{variant.sku||"No SKU"} · {variant.isActive?"Active":"Inactive"}</p></div><div className="text-right"><p className="text-sm font-semibold tabular-nums">{money(variant.price)}</p><p className="text-[11px] text-muted-foreground">{Math.max(0,variant.quantity-variant.reservedQuantity-variant.quarantineQuantity)} available</p></div></div>):<p className="border-t border-border/60 pt-3 text-xs text-muted-foreground">There are {selected.variants} variants in the catalogue. Variant-level records are not included in this sample preview.</p>}
                </section>
                <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-[11px] text-muted-foreground">Sample catalogue preview · values are not loaded from the backend.</p><p className="shrink-0 text-[11px] text-muted-foreground">Updated {selected.updated}</p></div>
                {canManage&&<button onClick={()=>setEditing(true)} className="h-11 w-full rounded-xl bg-[#0D62F1] text-sm font-semibold text-white hover:bg-blue-700"><Pencil className="mr-2 inline" size={15}/> Edit product</button>}
              </>}
            </div>
          </>}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function MetricCard({icon,label,value,trend,positive,detail,period,onPeriodChange}:{icon:React.ReactNode;label:string;value:string;trend:string;positive:boolean;detail:string;period:string;onPeriodChange:(period:string)=>void}) {
  const periodLabel=period==="7 days"?"Last 7 days":period==="30 days"?"Last 30 days":period==="12 months"?"Last 12 months":"All time";
  return <article className="group rounded-2xl bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
    <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted/70 text-muted-foreground">{icon}</span><span className="text-xs font-semibold tracking-wide text-muted-foreground">{label}</span></div>
      <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label={"Change "+label+" time range"} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><MoreHorizontal size={18}/></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-44 rounded-xl border-0 p-1.5 shadow-xl"><DropdownMenuLabel className="px-2 py-2 text-[11px] text-muted-foreground">Compare period</DropdownMenuLabel>{["7 days","30 days","12 months","All time"].map(option=><DropdownMenuItem key={option} onSelect={()=>onPeriodChange(option)} className="cursor-pointer rounded-lg text-xs">{period===option?"✓ ":""}{option==="7 days"?"Last 7 days":option==="30 days"?"Last 30 days":option==="12 months"?"Last 12 months":"All time"}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
    </div>
    <div className="mt-4 flex items-end justify-between gap-2"><p className="text-3xl font-bold tracking-tight tabular-nums">{value}</p><span className={"mb-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold "+(positive?"bg-emerald-500/10 text-emerald-600":"bg-amber-500/10 text-amber-600")}>{positive?<TrendingUp size={12}/>:<ArrowUpRight size={12}/>}{trend}</span></div>
    <p className="mt-2 text-[11px] text-muted-foreground">{detail} · {periodLabel}</p>
  </article>;
}
function ProductMenu({product,canManage,onView,onEdit,onDuplicate,onArchive,onCopy}:{product:Product;canManage:boolean;onView:()=>void;onEdit:()=>void;onDuplicate:()=>void;onArchive:()=>void;onCopy:()=>void}) {
  return <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label={`Actions for ${product.name}`} className="flex h-9 w-9 items-center justify-center rounded-xl bg-background/90 text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D62F1]/40"><MoreHorizontal size={18}/></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-52 rounded-xl border-0 p-1.5 shadow-xl"><DropdownMenuLabel className="px-2 py-2 text-[11px] text-muted-foreground">{product.name}</DropdownMenuLabel><DropdownMenuItem onSelect={onView} className="cursor-pointer gap-2 rounded-lg py-2 text-xs"><Eye size={14}/> View details</DropdownMenuItem>{canManage&&<DropdownMenuItem onSelect={onEdit} className="cursor-pointer gap-2 rounded-lg py-2 text-xs"><Pencil size={14}/> Edit product</DropdownMenuItem>}<DropdownMenuItem onSelect={onCopy} className="cursor-pointer gap-2 rounded-lg py-2 text-xs"><Copy size={14}/> Copy SKU</DropdownMenuItem>{canManage&&<DropdownMenuItem onSelect={onDuplicate} className="cursor-pointer gap-2 rounded-lg py-2 text-xs"><Copy size={14}/> Duplicate product</DropdownMenuItem>}{canManage&&<><DropdownMenuSeparator className="my-1"/><DropdownMenuItem onSelect={onArchive} disabled={!product.isActive} className="cursor-pointer gap-2 rounded-lg py-2 text-xs text-rose-600 focus:text-rose-600"><Archive size={14}/> Deactivate product</DropdownMenuItem></>}</DropdownMenuContent></DropdownMenu>;
}

function PrototypeField({id,label,value,onChange,error}:{id:string;label:string;value:string;onChange:(value:string)=>void;error?:string}) {
  const errorId = `${id}-error`;
  return <label htmlFor={id} className="block space-y-2 text-xs font-medium">{label}<input id={id} value={value} aria-invalid={!!error} aria-describedby={error?errorId:undefined} onChange={e=>onChange(e.target.value)} className="h-11 w-full rounded-xl bg-muted/60 px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[#0D62F1]/20 aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-rose-500"/>{error&&<span id={errorId} role="alert" className="block text-[11px] font-normal text-rose-600">{error}</span>}</label>;
}
function DetailMetric({label,value}:{label:string;value:string}) {
  return <div className="rounded-xl bg-muted/40 p-4"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-2 text-lg font-bold tabular-nums">{value}</p></div>;
}
