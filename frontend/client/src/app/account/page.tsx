"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bell, ChevronRight, CircleUserRound, ClipboardList, CreditCard,
  Headset, Heart, LogOut, MapPin, Package, RotateCcw, ShieldCheck, ShoppingBag,
  ShoppingBasket, Truck, UserRound, Wallet, Gift, Plus, Trash2,
  MessageSquare, CheckCircle2, FileText, Settings2, Star,
} from "lucide-react";
import {
  DemoCustomer, logoutDemoCustomer,
} from "@/lib/demo-account";
import { ApiError, apiRequest, clearAuthTokens, hasAuthSession, restoreAuthSession } from "@/lib/api/client";
import ReturnsPanel from "@/components/ReturnsPanel";
import useCartStore from "@/stores/cartStore";

type CustomerProfileResponse = {
  user: { id: string; firstName: string; lastName: string; email: string; phone: string | null; createdAt: string };
};
type LiveOrder = {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: number | string;
  currency: string;
  createdAt: string;
  items: Array<{ id: string; productName: string; quantity: number; variantName: string | null; productVariant: { product: { id: string; slug: string } } }>;
  payments: Array<{ id: string; provider: string; status: string; amount: number | string; currency: string; paidAt: string | null; createdAt: string }>;
  fulfillment: null | { status: string; startedAt: string | null; completedAt: string | null; packages: Array<{ id: string; trackingNumber: string | null; status: string; delivery: null | { status: string; shippedAt: string | null; deliveredAt: string | null } }> };
};
type CustomerOrdersResponse = { orders: LiveOrder[]; pagination: { page: number; limit: number; total: number; totalPages: number } };
type WishlistProduct = { id:string; name:string; slug:string; basePrice:string; image:{url:string;altText:string|null}|null; isAvailable:boolean; variants:Array<{id:string;name:string;price:string;isAvailable:boolean}> };
type CustomerWishlistResponse = { wishlist: { items: Array<{ id:string; addedAt:string; product:WishlistProduct }>; itemCount:number } };
type CustomerWarrantyResponse = { claims:Array<{id:string;claimNumber:string;status:string;issue:string;description:string|null;quantity:number;submittedAt:string;resolvedAt:string|null;orderItem:{productName:string;variantName:string|null;sku:string|null;order:{id:string;orderNumber:string}}}>; pagination:{total:number;page:number;limit:number;totalPages:number} };
type CustomerNotificationsResponse = { notifications:Array<{id:string;category:string;title:string;body:string;actionUrl:string|null;readAt:string|null;createdAt:string}>; unreadCount:number; pagination:{total:number;page:number;pageSize:number;totalPages:number} };
type CustomerNotificationPreferencesResponse = { preferences:Array<{category:string;inAppEnabled:boolean;emailEnabled:boolean;mandatory:{inApp:boolean;email:boolean}}> };
type CustomerReviewsResponse = { reviews:Array<{id:string;productId:string;rating:number;title:string|null;comment:string;status:string;createdAt:string;updatedAt:string;product:{name:string;slug:string}}> };
type CustomerAddress = {id:string;label:string;fullName:string;phone:string;address:string;city:string;state:string;postalCode:string;nearestLandmark:string|null;isDefault:boolean};
type ChatConversation = {id:string;status:string;lastMessageAt:string;createdAt:string};
type ChatMessage = {id:string;senderType:string;content:string;createdAt:string;senderAgent?:{firstName:string;lastName:string}|null};

const sections=[
 {id:"overview",label:"Overview",icon:CircleUserRound},
 {id:"orders",label:"My Orders",icon:ClipboardList},
 {id:"payments",label:"Payments & Wallet",icon:Wallet},
 {id:"addresses",label:"Addresses",icon:MapPin},
 {id:"saved",label:"Saved Items",icon:Heart},
 {id:"returns",label:"Returns & Refunds",icon:RotateCcw},
 {id:"warranty",label:"Warranty",icon:ShieldCheck},
 {id:"reviews",label:"My Reviews",icon:Star},
 {id:"rewards",label:"Rewards",icon:Gift},
 {id:"notifications",label:"Notifications",icon:Bell},
 {id:"support",label:"Help & Support",icon:Headset},
 {id:"settings",label:"Account Settings",icon:Settings2},
];
const tabs=[{id:"all",label:"All Orders"},{id:"processing",label:"In progress"},{id:"shipped",label:"Shipped"},{id:"delivered",label:"Delivered"},{id:"cancelled",label:"Cancelled"}] as const;
type Tab=typeof tabs[number]["id"];
const group=(s:string):Tab=>s==="CANCELLED"?"cancelled":s==="COMPLETED"||s==="FULFILLED"?"delivered":s==="PARTIALLY_FULFILLED"?"shipped":"processing";
const statusLabel=(s:string)=>s==="COMPLETED"||s==="FULFILLED"?"Delivered":s==="PARTIALLY_FULFILLED"?"Partially delivered":s==="CANCELLED"?"Cancelled":"Processing";
const money=(n:number|string,currency="NGN")=>new Intl.NumberFormat("en-NG",{style:"currency",currency,maximumFractionDigits:0}).format(Number(n));
const date=(s:string)=>new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"short",year:"numeric"}).format(new Date(s));

export default function AccountPage(){
 const [customer,setCustomer]=useState<DemoCustomer|null>(null),[section,setSection]=useState("overview"),[tab,setTab]=useState<Tab>("all"),[ready,setReady]=useState(false),[accountMenuOpen,setAccountMenuOpen]=useState(false);
 const [liveOrders,setLiveOrders]=useState<LiveOrder[]>([]),[ordersTotal,setOrdersTotal]=useState(0),[wishlistCount,setWishlistCount]=useState(0),[accountError,setAccountError]=useState("");
 const [liveWishlist,setLiveWishlist]=useState<WishlistProduct[]>([]),[warrantyClaims,setWarrantyClaims]=useState<CustomerWarrantyResponse["claims"]>([]),[notifications,setNotifications]=useState<CustomerNotificationsResponse["notifications"]>([]),[unreadCount,setUnreadCount]=useState(0),[notificationPreferences,setNotificationPreferences]=useState<CustomerNotificationPreferencesResponse["preferences"]>([]),[customerReviews,setCustomerReviews]=useState<CustomerReviewsResponse["reviews"]>([]);
 const [addresses,setAddresses]=useState<CustomerAddress[]>([]),[notice,setNotice]=useState("");
 const [reviewsLoadState,setReviewsLoadState]=useState<"loading"|"loaded"|"error">("loading");
 const [chatConversation,setChatConversation]=useState<ChatConversation|null>(null),[chatMessages,setChatMessages]=useState<ChatMessage[]>([]),[chatInput,setChatInput]=useState(""),[chatLoading,setChatLoading]=useState(false);
 const [addressForm,setAddressForm]=useState({label:"",fullName:"",phone:"",address:"",city:"",state:"",postalCode:"",nearestLandmark:"",isDefault:false});
 const [showAddressForm,setShowAddressForm]=useState(false);
 const [profileForm,setProfileForm]=useState({firstName:"",lastName:"",email:"",phone:""});
 const loadCart=useCartStore((state)=>state.loadCart);
 useEffect(()=>{
  let active=true;
  const requestedSection=new URLSearchParams(window.location.search).get("section");
  if(requestedSection&&sections.some(x=>x.id===requestedSection))setSection(requestedSection);

  const initializeAccount=async()=>{
    if(await restoreAuthSession()){
      try{
        const response=await apiRequest<CustomerProfileResponse>("/auth/me",{authenticated:true});
        if(!active)return;
        const user=response.user;
        const liveCustomer:DemoCustomer={id:user.id,firstName:user.firstName,lastName:user.lastName,email:user.email,phone:user.phone??"",createdAt:user.createdAt};
        setCustomer(liveCustomer);
        setProfileForm({firstName:liveCustomer.firstName,lastName:liveCustomer.lastName,email:liveCustomer.email,phone:""});
        const [orderResult,wishlistResult,warrantyResult,notificationResult,preferenceResult,reviewResult,addressResult,chatResult]=await Promise.allSettled([
          apiRequest<CustomerOrdersResponse>("/orders?page=1&limit=50",{authenticated:true}),
          apiRequest<CustomerWishlistResponse>("/wishlist",{authenticated:true}),
          apiRequest<CustomerWarrantyResponse>("/warranty-claims?page=1&limit=50",{authenticated:true}),
          apiRequest<CustomerNotificationsResponse>("/notifications?page=1&pageSize=50",{authenticated:true}),
          apiRequest<CustomerNotificationPreferencesResponse>("/notifications/preferences",{authenticated:true}),
          apiRequest<CustomerReviewsResponse>("/reviews/mine?page=1&limit=50",{authenticated:true}),
          apiRequest<{addresses:CustomerAddress[]}>("/customer/addresses",{authenticated:true}),
          apiRequest<{data:{items:ChatConversation[];nextCursor:string|null}}>("/chat/conversations?limit=20",{authenticated:true}),
        ]);
        if(!active)return;
        if(orderResult.status==="fulfilled"){
          setLiveOrders(orderResult.value.orders??[]);
          setOrdersTotal(orderResult.value.pagination?.total??orderResult.value.orders?.length??0);
        }else{
          setNotice("Your profile loaded, but order history is temporarily unavailable. Please refresh to try again.");
        }
        if(wishlistResult.status==="fulfilled"){
          const items=wishlistResult.value.wishlist?.items??[];
          setLiveWishlist(items.map(item=>item.product));
          setWishlistCount(wishlistResult.value.wishlist?.itemCount??items.length);
        }else setNotice("Your saved items are temporarily unavailable.");
        if(warrantyResult.status==="fulfilled")setWarrantyClaims(warrantyResult.value.claims??[]);
        if(notificationResult.status==="fulfilled"){
          setNotifications(notificationResult.value.notifications??[]);
          setUnreadCount(notificationResult.value.unreadCount??0);
        }
        if(preferenceResult.status==="fulfilled")setNotificationPreferences(preferenceResult.value.preferences??[]);
        if(reviewResult.status==="fulfilled"){
          setCustomerReviews(reviewResult.value.reviews??[]);
          setReviewsLoadState("loaded");
        }else setReviewsLoadState("error");
        if(addressResult.status==="fulfilled")setAddresses(addressResult.value.addresses??[]);
        if(chatResult.status==="fulfilled"&&chatResult.value.data.items.length){
          const conversation=chatResult.value.data.items[0];
          setChatConversation(conversation);
          try{
            const messages=await apiRequest<{data:{items:ChatMessage[];nextCursor:string|null}}>(`/chat/conversations/${conversation.id}/messages?limit=50`,{authenticated:true});
            if(active)setChatMessages(messages.data.items??[]);
          }catch{
            if(active)setNotice("Your support conversation is temporarily unavailable. You can still use the rest of your account.");
          }
        }
      }catch(error){
        if(!active)return;
        if(error instanceof ApiError && (error.status===401 || error.status===403)) clearAuthTokens();
        setCustomer(null);
        setAccountError(error instanceof Error ? error.message : "Your account could not be loaded. Please sign in again.");
      }
    }else{
      setCustomer(null);
    }
    if(active)setReady(true);
  };
  void initializeAccount();
  return()=>{active=false};
},[]);
 const orders=liveOrders,transactions=orders.flatMap(order=>order.payments.map(payment=>({...payment,orderNumber:order.orderNumber}))).sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime());
 const filtered=useMemo(()=>tab==="all"?orders:orders.filter(o=>group(o.status)===tab),[tab,orders]);
 const activeOrder=orders.find(o=>["PENDING","CONFIRMED","PROCESSING","PARTIALLY_FULFILLED","FULFILLED"].includes(o.status));
 const unread=unreadCount,totalSaved=wishlistCount;
 const signOut=async()=>{try{await apiRequest("/auth/logout",{method:"POST",credentials:"include"});}catch{}finally{clearAuthTokens();logoutDemoCustomer();window.location.assign("/login")}};
 const go=(s:string)=>{setSection(s);setNotice("");setAccountMenuOpen(false);};
 async function reloadCustomerReviews(){
  setReviewsLoadState("loading");
  try{
   const response=await apiRequest<CustomerReviewsResponse>("/reviews/mine?page=1&limit=50",{authenticated:true});
   setCustomerReviews(response.reviews??[]);
   setReviewsLoadState("loaded");
  }catch{
   setReviewsLoadState("error");
  }
 }
 async function removeSavedItem(productId:string){try{const response=await apiRequest<CustomerWishlistResponse>(`/wishlist/${productId}`,{method:"DELETE",authenticated:true});const items=response.wishlist?.items??[];setLiveWishlist(items.map(item=>item.product));setWishlistCount(response.wishlist?.itemCount??items.length);setNotice("Saved item removed.");}catch(error){setNotice(error instanceof Error?error.message:"Unable to remove this saved item.");}}
 async function moveSavedItemToCart(product:WishlistProduct){
  const variant=product.variants.find(item=>item.isAvailable);
  if(!variant){setNotice("This product has no available variant to add to your cart.");return;}
  try{
   await apiRequest(`/wishlist/${product.id}/move-to-cart`,{method:"POST",authenticated:true,body:{productVariantId:variant.id,quantity:1}});
   await loadCart();
   const response=await apiRequest<CustomerWishlistResponse>("/wishlist",{authenticated:true});
   const items=response.wishlist?.items??[];
   setLiveWishlist(items.map(item=>item.product));
   setWishlistCount(response.wishlist?.itemCount??items.length);
   setNotice("Product moved to your cart.");
  }catch(error){setNotice(error instanceof Error?error.message:"Unable to move this product to your cart.");}
 }
 async function markNotificationRead(id:string){try{const response=await apiRequest<{notification:CustomerNotificationsResponse["notifications"][number]}>(`/notifications/${id}/read`,{method:"PATCH",authenticated:true});setNotifications(items=>items.map(item=>item.id===id?response.notification:item));setUnreadCount(count=>Math.max(0,count-(notifications.find(item=>item.id===id&&!item.readAt)?1:0)));}catch(error){setNotice(error instanceof Error?error.message:"Unable to update notification.");}}
 async function markAllNotificationsRead(){try{await apiRequest("/notifications/read-all",{method:"PATCH",authenticated:true});setNotifications(items=>items.map(item=>({...item,readAt:item.readAt??new Date().toISOString()})));setUnreadCount(0);}catch(error){setNotice(error instanceof Error?error.message:"Unable to mark notifications as read.");}}
 async function updateNotificationPreference(category:string,inAppEnabled:boolean){try{const response=await apiRequest<{preference:CustomerNotificationPreferencesResponse["preferences"][number]}>(`/notifications/preferences/${category}`,{method:"PUT",authenticated:true,body:{inAppEnabled}});setNotificationPreferences(items=>items.map(item=>item.category===category?response.preference:item));setNotice("Notification preference updated.");}catch(error){setNotice(error instanceof Error?error.message:"Unable to update notification preference.");}}
 async function ensureChatConversation(){if(chatConversation)return chatConversation;const response=await apiRequest<{data:{conversation:ChatConversation}}>("/chat/conversations",{method:"POST",authenticated:true});setChatConversation(response.data.conversation);setChatMessages([]);return response.data.conversation;}
 async function sendSupportMessage(e:FormEvent){e.preventDefault();const content=chatInput.trim();if(!content||chatLoading)return;setChatLoading(true);try{const conversation=await ensureChatConversation();const response=await apiRequest<{data:{message:ChatMessage}}>(`/chat/conversations/${conversation.id}/messages`,{method:"POST",authenticated:true,body:{content,clientMessageId:crypto.randomUUID()}});setChatMessages(items=>[...items,response.data.message]);setChatInput("");const refreshed=await apiRequest<{data:{items:ChatMessage[];nextCursor:string|null}}>(`/chat/conversations/${conversation.id}/messages?limit=50`,{authenticated:true});setChatMessages(refreshed.data.items??[]);}catch(error){setNotice(error instanceof Error?error.message:"Your message could not be sent. Please try again.");}finally{setChatLoading(false);}}
 async function requestSupportHandoff(){if(!chatConversation)return;setChatLoading(true);try{const response=await apiRequest<{data:{conversation:ChatConversation}}>(`/chat/conversations/${chatConversation.id}/handoff`,{method:"POST",authenticated:true});setChatConversation(response.data.conversation);const refreshed=await apiRequest<{data:{items:ChatMessage[];nextCursor:string|null}}>(`/chat/conversations/${chatConversation.id}/messages?limit=50`,{authenticated:true});setChatMessages(refreshed.data.items??[]);setNotice("Your request for a human support agent has been recorded.");}catch(error){setNotice(error instanceof Error?error.message:"Unable to request a support agent.");}finally{setChatLoading(false);}}
 async function submitAddress(e:FormEvent){e.preventDefault();try{const response=await apiRequest<{address:CustomerAddress}>("/customer/addresses",{method:"POST",authenticated:true,body:addressForm});const refreshed=await apiRequest<{addresses:CustomerAddress[]}>("/customer/addresses",{authenticated:true});setAddresses(refreshed.addresses??[response.address]);setShowAddressForm(false);setAddressForm({label:"",fullName:customer?.firstName+" "+customer?.lastName,phone:"",address:"",city:"",state:"",postalCode:"",nearestLandmark:"",isDefault:false});setNotice("Delivery address saved to your account.");}catch(error){setNotice(error instanceof Error?error.message:"Unable to save address.");}}
 async function setDefaultAddress(address:CustomerAddress){try{const response=await apiRequest<{address:CustomerAddress}>(`/customer/addresses/${address.id}`,{method:"PATCH",authenticated:true,body:{label:address.label,fullName:address.fullName,phone:address.phone,address:address.address,city:address.city,state:address.state,postalCode:address.postalCode,...(address.nearestLandmark?{nearestLandmark:address.nearestLandmark}:{}),isDefault:true}});setAddresses(items=>items.map(item=>({...item,isDefault:item.id===response.address.id})));setNotice("Default delivery address updated.");}catch(error){setNotice(error instanceof Error?error.message:"Unable to update default address.");}}
 async function removeAddress(id:string){try{await apiRequest(`/customer/addresses/${id}`,{method:"DELETE",authenticated:true});const response=await apiRequest<{addresses:CustomerAddress[]}>("/customer/addresses",{authenticated:true});setAddresses(response.addresses??[]);setNotice("Delivery address removed.");}catch(error){setNotice(error instanceof Error?error.message:"Unable to remove address.");}}
 async function submitProfile(e:FormEvent){e.preventDefault();if(!customer)return;try{const response=await apiRequest<CustomerProfileResponse>("/customer/profile",{method:"PATCH",authenticated:true,body:{firstName:profileForm.firstName,lastName:profileForm.lastName,...(profileForm.phone.trim()?{phone:profileForm.phone.trim()}: {})}});const user=response.user;const next={...customer,firstName:user.firstName,lastName:user.lastName,phone:user.phone??""};setCustomer(next);setProfileForm({...profileForm,...next,phone:""});setNotice("Your profile has been updated.");}catch(error){setNotice(error instanceof Error?error.message:"Profile update failed. Please try again.");}}

 if(!ready)return <div className="account-page"><div className="account-state"><span className="account-spinner"/><p>Opening your account…</p></div></div>;
 if(!customer)return <div className="account-page"><div className="account-auth-required"><CircleUserRound size={42}/><h2>Welcome to your ClickClickBuy account</h2><p>{accountError||"Sign in to view your orders, saved items and account details."}</p><Link href="/login">Sign In</Link><small>New to ClickClickBuy? <Link href="/register">Create an account</Link></small></div></div>;
 const statusPill=(o:LiveOrder)=><span className={`account-status account-status--${group(o.status)}`}>{statusLabel(o.status)}</span>;
 const orderRow=(o:LiveOrder)=>{const reviewableOrder=(o.status==="FULFILLED"||o.status==="COMPLETED")&&o.payments.some(payment=>payment.status==="SUCCESS");const paid=o.payments.some(payment=>payment.status==="SUCCESS");const packageCount=o.fulfillment?.packages.length??0;const packages=o.fulfillment?.packages??[];const hasDelivered=packages.some(pkg=>Boolean(pkg.delivery?.deliveredAt));const hasShipped=packages.some(pkg=>Boolean(pkg.delivery?.shippedAt));const progress=o.status==="CANCELLED"?"Order cancelled":o.status==="COMPLETED"||hasDelivered?"Delivered":hasShipped?"Handed to courier":o.fulfillment?.completedAt?"Fulfilment completed":packageCount>0?"Package created":o.fulfillment?.startedAt?"Being prepared":paid?"Payment received":"Awaiting payment";return <article className="account-order-card account-order-card--full" key={o.id}><div className="account-order-card__identity"><strong>{o.orderNumber}</strong><time>{date(o.createdAt)}</time><small>{o.items.reduce((n,i)=>n+i.quantity,0)} items · {o.items.length} products</small></div><div className="account-order-card__products">{o.items.slice(0,3).map(i=><div className="account-order-product account-order-product--image" key={i.id} title={i.productName}><Package size={22}/></div>)}{o.items.length>3&&<span className="account-order-more">+{o.items.length-3} more</span>}</div><div className="account-order-card__status">{statusPill(o)}<small>{progress}</small><small>{paid?"Payment received":"No successful payment recorded"}{packageCount>0?" · "+packageCount+" package"+(packageCount===1?"":"s"):""}</small></div><div className="account-order-card__total"><strong>{money(o.totalAmount,o.currency)}</strong><Link href={`/account/orders/${encodeURIComponent(o.id)}`}>Order details <ChevronRight size={13}/></Link></div>{reviewableOrder&&<div className="account-order-card__review-links">{o.items.map(item=><Link key={item.id} href={`/products/${item.productVariant.product.slug}#product-reviews`}>Review {item.productName} <ChevronRight size={13}/></Link>)}</div>}</article>;};
 return <div className="account-page"><div className="account-page__layout">
  <aside className="account-sidebar" aria-label="Account navigation"><div className="account-sidebar__heading"><ShoppingBag size={19}/><strong>My Account</strong></div><button type="button" className="account-mobile-menu-trigger" aria-expanded={accountMenuOpen} aria-controls="account-section-navigation" onClick={()=>setAccountMenuOpen(v=>!v)}><span><span className="account-mobile-menu-current">CURRENT SECTION</span><strong>{sections.find(item=>item.id===section)?.label??"Overview"}</strong></span><ChevronRight size={18} className={accountMenuOpen?"is-open":""}/></button><nav id="account-section-navigation" className={accountMenuOpen?"is-mobile-open":""}>{sections.map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>go(id)} className={`account-sidebar__link ${section===id?"is-active":""}`} aria-current={section===id?"page":undefined}><Icon size={18}/><span>{label}</span>{id==="notifications"&&<b className="account-nav-count">{unread}</b>}</button>)}</nav><button type="button" className="account-sidebar__link account-sidebar__signout" onClick={signOut}><LogOut size={18}/><span>Sign Out</span></button></aside>
  <main className="account-content">
   {notice&&<div className="account-demo-notice" role="status"><CheckCircle2 size={16}/>{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss">×</button></div>}
   {section==="overview"&&<>
    <div className="account-welcome"><div><p className="account-welcome__eyebrow">YOUR CLICKCLICKBUY ACCOUNT</p><h2>Welcome back, {customer.firstName}</h2><p>Your shopping, orders and account details — all in one place.</p><div className="account-welcome-actions"><button onClick={()=>go("orders")}>Track an order <ChevronRight size={14}/></button><Link href="/products">Continue shopping <ChevronRight size={14}/></Link></div></div><div className="account-welcome__avatar"><UserRound size={27}/></div></div>
    <div className="account-profile-strip"><div><span>Signed in as</span><strong>{customer.email}</strong></div><div><span>Member since</span><strong>{new Intl.DateTimeFormat("en-NG",{month:"long",year:"numeric"}).format(new Date(customer.createdAt))}</strong></div><span className="account-demo-tag">Live account</span></div>
    <div className="account-summary-grid">
     <button onClick={()=>go("orders")} className="account-summary-card"><span className="account-summary-icon is-blue"><Package size={21}/></span><span>Total orders</span><strong>{ordersTotal}</strong><small>Order history <ChevronRight size={13}/></small></button>
     <button onClick={()=>go("orders")} className="account-summary-card"><span className="account-summary-icon is-amber"><Truck size={21}/></span><span>Orders in progress</span><strong>{orders.filter(o=>["PENDING","CONFIRMED","PROCESSING","PARTIALLY_FULFILLED","FULFILLED"].includes(o.status)).length}</strong><small>Track purchases <ChevronRight size={13}/></small></button>
     <button onClick={()=>go("orders")} className="account-summary-card"><span className="account-summary-icon is-green"><CheckCircle2 size={21}/></span><span>Delivered</span><strong>{orders.filter(o=>o.status==="COMPLETED").length}</strong><small>Past deliveries <ChevronRight size={13}/></small></button>
     <button onClick={()=>go("saved")} className="account-summary-card"><span className="account-summary-icon is-rose"><Heart size={21}/></span><span>Saved items</span><strong>{totalSaved}</strong><small>Your wishlist <ChevronRight size={13}/></small></button>
    </div>
    {activeOrder?<section className="account-tracking-panel"><div className="account-tracking-heading"><div><span className="account-section-kicker">YOUR ACTIVE ORDER</span><h3>{activeOrder.orderNumber} · {activeOrder.items.map(i=>i.productName).join(", ")}</h3><p>{money(activeOrder.totalAmount,activeOrder.currency)} · {activeOrder.fulfillment?.status??"Awaiting fulfilment update"}</p></div>{statusPill(activeOrder)}</div><div className="account-tracking-footer"><span><Package size={15}/>{activeOrder.fulfillment?.packages?.length??0} fulfilment packages</span><Link href={`/account/orders/${encodeURIComponent(activeOrder.id)}`}>View order details <ChevronRight size={14}/></Link></div></section>:<section className="account-tracking-panel account-no-active"><Package size={23}/><strong>No orders currently in progress</strong><span>Your active delivery updates will appear here after checkout.</span><Link href="/products">Explore products</Link></section>}
    <div className="account-overview-columns"><section className="account-overview-panel"><div className="account-panel-heading"><div><h3>Recent purchases</h3><p>Products and order status</p></div><button onClick={()=>go("orders")}>View all <ChevronRight size={14}/></button></div>{orders.slice(0,3).map(o=><div className="account-recent-order account-recent-order--detailed" key={o.id}><div className="account-recent-order__product"><span className="account-product-thumb"><Package size={20}/></span><div><strong>{o.items.map(i=>i.productName).join(", ")}</strong><span>{o.orderNumber} · {date(o.createdAt)} · {o.items.reduce((n,i)=>n+i.quantity,0)} items</span></div></div><div className="account-recent-order__meta">{statusPill(o)}<strong>{money(o.totalAmount,o.currency)}</strong><Link href={`/account/orders/${encodeURIComponent(o.id)}`}>Details <ChevronRight size={12}/></Link></div></div>)}</section>
    <section className="account-overview-panel"><div className="account-panel-heading"><div><h3>Quick access</h3><p>Help and manage your account</p></div></div><div className="account-quick-links"><button onClick={()=>go("addresses")}><MapPin size={18}/><span>Manage addresses</span><ChevronRight size={15}/></button><button onClick={()=>go("saved")}><Heart size={18}/><span>Saved items</span><ChevronRight size={15}/></button><button onClick={()=>go("payments")}><Wallet size={18}/><span>Payment history</span><ChevronRight size={15}/></button><button onClick={()=>go("support")}><Headset size={18}/><span>Customer support</span><ChevronRight size={15}/></button><Link href="/products"><ShoppingBasket size={18}/><span>Continue shopping</span><ChevronRight size={15}/></Link></div></section></div>
    <section className="account-overview-panel"><div className="account-panel-heading"><div><h3>Explore ClickClickBuy</h3><p>Discover products and current offers in the storefront</p></div><Link href="/products">Browse products <ChevronRight size={14}/></Link></div><Link href="/products" className="account-quick-link">Continue shopping <ChevronRight size={14}/></Link></section>
    <section className="account-reassurance"><div><ShieldCheck size={21}/><strong>Need a hand with an order?</strong><span>Get help with payments, delivery, returns or product issues.</span></div><button onClick={()=>go("support")}>Visit Help & Support <ChevronRight size={14}/></button></section><section className="account-overview-panel"><div className="account-panel-heading"><div><h3>Explore ClickClickBuy</h3><p>Discover products and current offers in the storefront</p></div><Link href="/products">Browse products <ChevronRight size={14}/></Link></div><Link href="/products" className="account-quick-link">Continue shopping <ChevronRight size={14}/></Link></section>
   </>}
   {section==="orders"&&<section className="account-feature-page"><div className="account-content__heading"><div><h2>My Orders</h2><p>Every purchase, with its payment and delivery status.</p></div><span className="account-order-count">{ordersTotal} orders</span></div><div className="account-order-tabs" role="tablist" aria-label="Filter orders">{tabs.map(t=><button key={t.id} role="tab" aria-selected={tab===t.id} onClick={()=>setTab(t.id)}>{t.label}</button>)}</div>{filtered.length? <div className="account-order-list">{filtered.map(orderRow)}</div>:<div className="account-feature-empty"><Package size={28}/><strong>{ordersTotal===0?"You haven’t placed an order yet":"No orders in this category"}</strong><span>{ordersTotal===0?"Your completed purchases will appear here with payment, fulfilment and delivery progress.":"Try another order filter to see your purchases."}</span><Link href="/products">Browse products</Link></div>}</section>}
   {section==="payments"&&<section className="account-feature-page"><h2>Payments & Wallet</h2><p>Payment records returned with your authenticated order history.</p><div className="account-wallet-summary"><div><Wallet size={22}/><span>Successful payments</span><strong>{money(transactions.filter(t=>t.status==="SUCCESS").reduce((n,t)=>n+Number(t.amount),0))}</strong></div><div><CreditCard size={22}/><span>Recorded transactions</span><strong>{transactions.length}</strong></div></div><h3 className="account-subheading">Transaction history</h3><div className="account-table-wrap"><table className="account-data-table"><thead><tr><th>Payment</th><th>Order</th><th>Date</th><th>Provider</th><th>Amount</th><th>Status</th></tr></thead><tbody>{transactions.map(t=><tr key={t.id}><td>{t.id}</td><td>{t.orderNumber}</td><td>{date(t.createdAt)}</td><td>{t.provider}</td><td>{money(t.amount,t.currency)}</td><td><span className={`account-status account-status--${t.status==="SUCCESS"?"delivered":t.status==="PENDING"?"processing":"cancelled"}`}>{t.status.replaceAll("_"," ")}</span></td></tr>)}</tbody></table></div><p className="account-demo-caption">These are payment records associated with your own orders. Refund information is not inferred from payment status.</p></section>}
   {section==="addresses"&&<section className="account-feature-page"><div className="account-content__heading"><div><h2>Delivery addresses</h2><p>Manage delivery addresses saved securely to your customer account.</p></div><button className="account-primary-button" onClick={()=>setShowAddressForm(v=>!v)}><Plus size={15}/> Add address</button></div><div className="account-address-grid">{addresses.map(address=><article className="account-address-card" key={address.id}><div className="account-address-top"><strong>{address.label}</strong>{address.isDefault&&<span className="account-default-tag">Default address</span>}{!address.isDefault&&<button onClick={()=>void setDefaultAddress(address)}>Set default</button>}<button onClick={()=>void removeAddress(address.id)} aria-label={"Delete "+address.label+" address"}><Trash2 size={15}/></button></div><b>{address.fullName}</b><span>{address.phone}</span><span>{address.address}</span><span>{address.city}, {address.state} {address.postalCode}</span>{address.nearestLandmark&&<span>Landmark: {address.nearestLandmark}</span>}</article>)}</div>{showAddressForm&&<form className="account-form-card" onSubmit={submitAddress}><h3>Add a delivery address</h3><div className="account-form-grid"><label>Address label<input required value={addressForm.label} onChange={e=>setAddressForm({...addressForm,label:e.target.value})} placeholder="Home, Office..."/></label><label>Recipient name<input required value={addressForm.fullName} onChange={e=>setAddressForm({...addressForm,fullName:e.target.value})}/></label><label>Phone number<input required value={addressForm.phone} onChange={e=>setAddressForm({...addressForm,phone:e.target.value})}/></label><label>Street address<input required value={addressForm.address} onChange={e=>setAddressForm({...addressForm,address:e.target.value})}/></label><label>Nearest landmark (optional)<input value={addressForm.nearestLandmark} onChange={e=>setAddressForm({...addressForm,nearestLandmark:e.target.value})}/></label><label>City<input required value={addressForm.city} onChange={e=>setAddressForm({...addressForm,city:e.target.value})}/></label><label>State<input required value={addressForm.state} onChange={e=>setAddressForm({...addressForm,state:e.target.value})}/></label><label>Postal code<input required value={addressForm.postalCode} onChange={e=>setAddressForm({...addressForm,postalCode:e.target.value})}/></label></div><label className="account-check-label"><input type="checkbox" checked={addressForm.isDefault} onChange={e=>setAddressForm({...addressForm,isDefault:e.target.checked})}/> Set as default address</label><div className="account-form-actions"><button type="button" onClick={()=>setShowAddressForm(false)}>Cancel</button><button className="account-primary-button">Save address</button></div></form>}{addresses.length===0&&!showAddressForm&&<div className="account-feature-empty"><MapPin size={28}/><strong>No delivery addresses saved</strong><span>Add an address to make future checkout faster.</span></div>}</section>}
   {section==="saved"&&<section className="account-feature-page"><h2>Saved Items</h2><p>Keep products you love close by. Remove items or continue shopping.</p><div className="account-saved-grid">{liveWishlist.map(product=><article className="account-saved-card" key={product.id}><div className="account-saved-art">{product.image?.url?<Image src={product.image.url} alt={product.image.altText??product.name} width={130} height={110} unoptimized/>:<Package size={34}/>}</div><strong>{product.name}</strong><span>{money(product.basePrice)}</span><span>{product.isAvailable?"In stock":"Currently unavailable"}</span><Link href={`/products/${product.slug}`}>View product</Link><button disabled={!product.variants.some(variant=>variant.isAvailable)} onClick={()=>void moveSavedItemToCart(product)}><ShoppingBag size={14}/> Move to cart</button><button onClick={()=>void removeSavedItem(product.id)}><Heart size={14} fill="currentColor"/> Remove from saved</button></article>)}</div>{liveWishlist.length===0&&<div className="account-feature-empty"><Heart size={28}/><strong>Your wishlist is empty</strong><Link href="/products">Discover products</Link></div>}<p className="account-demo-caption">Saved products are loaded from your authenticated wishlist. Wishlist alerts are not currently supported by the backend.</p></section>}
   {section==="returns"&&<ReturnsPanel/>}
   {section==="warranty"&&<section className="account-feature-page"><h2>Warranty</h2><p>Your warranty claims and their latest status.</p><div className="account-policy-callout"><ShieldCheck size={22}/><div><strong>Keep your proof of purchase</strong><span>Warranty eligibility depends on the purchased item and its active coverage period.</span></div></div>{warrantyClaims.length?<div className="account-order-list">{warrantyClaims.map(claim=><article className="account-ticket-card" key={claim.id}><div><strong>{claim.claimNumber} · {claim.orderItem.productName}</strong><span>{claim.orderItem.order.orderNumber} · Qty {claim.quantity} · {claim.issue}</span><small>Submitted {date(claim.submittedAt)}{claim.resolvedAt?" · Resolved "+date(claim.resolvedAt):""}</small>{claim.description&&<p>{claim.description}</p>}</div><span className="account-status account-status--processing">{claim.status.replaceAll("_"," ")}</span></article>)}</div>:<div className="account-feature-empty"><ShieldCheck size={28}/><strong>No warranty claims yet</strong><span>When you submit a claim for an eligible delivered purchase, it will appear here.</span></div>}</section>}
   {section==="reviews"&&<section className="account-feature-page"><div className="account-content__heading"><div><h2>My Reviews</h2><p>Your submitted product reviews and their moderation status.</p></div><button type="button" className="account-primary-button" onClick={()=>void reloadCustomerReviews()} disabled={reviewsLoadState==="loading"}>{reviewsLoadState==="loading"?"Refreshing…":"Refresh reviews"}</button></div>{reviewsLoadState==="loading"?<div className="account-feature-empty"><span className="account-spinner"/><strong>Loading your reviews</strong><span>Retrieving reviews from your customer account.</span></div>:reviewsLoadState==="error"?<div className="account-feature-empty"><Star size={28}/><strong>We couldn&apos;t load your reviews</strong><span>Your reviews have not been assumed to be empty. Please try again.</span><button type="button" className="account-primary-button" onClick={()=>void reloadCustomerReviews()}>Try again</button></div>:customerReviews.length?<div className="account-saved-reviews">{customerReviews.map(item=><article className="account-ticket-card" key={item.id}><div><strong>{item.product.name} · {item.rating}/5 stars</strong>{item.title&&<b>{item.title}</b>}<span>{item.comment}</span><small>Submitted {date(item.createdAt)}</small><Link href={"/products/"+item.product.slug+"#product-reviews"}>View product and update review <ChevronRight size={13}/></Link></div><span className={`account-status account-status--${item.status==="APPROVED"?"delivered":item.status==="REJECTED"?"cancelled":"processing"}`}>{item.status.replaceAll("_"," ")}</span></article>)}</div>:<div className="account-feature-empty"><Star size={28}/><strong>You haven&apos;t submitted any reviews yet</strong><span>After an eligible order has been fully delivered, you can submit a review from the product page. Once submitted, it will appear here with its moderation status.</span><Link href="/products">Browse products</Link></div>}<p className="account-demo-caption">Only reviews submitted by your account are shown here. Pending reviews remain private until approved.</p></section>}
   {section==="rewards"&&<section className="account-feature-page"><h2>Rewards</h2><p>ClickClickBuy does not currently have an active customer loyalty programme.</p><div className="account-feature-empty"><Gift size={30}/><strong>Rewards are not available yet</strong><span>No points, tiers, referral credits or redemption balances are being issued. This section will show your real balance once the programme is launched.</span></div></section>}
   {section==="notifications"&&<section className="account-feature-page"><div className="account-content__heading"><div><h2>Notifications</h2><p>Your account and shopping updates.</p></div>{unread>0&&<button className="account-primary-button" onClick={()=>void markAllNotificationsRead()}>Mark all as read</button>}</div>{notifications.length?notifications.map(item=><article className="account-notification-row" key={item.id}><span className="account-notification-dot" style={{opacity:item.readAt?0.35:1}}/><div><strong>{item.title}</strong><p>{item.body}</p><small>{item.category} · {date(item.createdAt)}{item.readAt?" · Read":" · Unread"}</small>{!item.readAt&&<button onClick={()=>void markNotificationRead(item.id)}>Mark as read</button>}{item.actionUrl&&<Link href={item.actionUrl}>View details</Link>}</div></article>):<div className="account-feature-empty"><Bell size={28}/><strong>You&apos;re all caught up</strong><span>New account and order updates will appear here.</span></div>}<h3 className="account-subheading">In-app notification preferences</h3>{notificationPreferences.map(pref=><label className="account-check-label" key={pref.category}><input type="checkbox" checked={pref.inAppEnabled} disabled={pref.mandatory.inApp} onChange={e=>void updateNotificationPreference(pref.category,e.target.checked)}/>{pref.category.replaceAll("_"," ")}{pref.mandatory.inApp?" · Required":""}</label>)}<p className="account-demo-caption">Some security, payment and refund notifications are mandatory and cannot be disabled.</p></section>}
   {section==="support"&&<section className="account-feature-page"><h2>Help & Support</h2><p>Chat with ClickClickBuy customer care. You can ask the assistant for help or request a human agent.</p><div className="account-support-options"><Link href="/help"><FileText size={20}/><strong>Help Centre</strong><span>Browse help information</span></Link><Link href="/delivery-information"><Truck size={20}/><strong>Delivery information</strong><span>Understand delivery options</span></Link><Link href="/returns-policy"><RotateCcw size={20}/><strong>Returns policy</strong><span>Review return conditions</span></Link></div><div className="account-form-card"><h3>Customer support conversation</h3><div className="account-chat-thread">{chatMessages.map(message=><article className="account-ticket-card" key={message.id}><div><strong>{message.senderType==="CUSTOMER"?"You":message.senderType==="AGENT"?(message.senderAgent?.firstName??"Support")+" "+(message.senderAgent?.lastName??""):"ClickClickBuy"}</strong><span>{message.content}</span><small>{date(message.createdAt)}</small></div></article>)}</div><form onSubmit={sendSupportMessage}><label>Your message<textarea required rows={3} value={chatInput} onChange={e=>setChatInput(e.target.value)} placeholder="Tell us how we can help..." /></label><div className="account-form-actions"><button className="account-primary-button" disabled={chatLoading||!chatInput.trim()}><MessageSquare size={15}/> {chatLoading?"Sending...":"Send message"}</button>{chatConversation&&chatConversation.status==="BOT_ACTIVE"&&<button type="button" onClick={()=>void requestSupportHandoff()} disabled={chatLoading}>Talk to a person</button>}</div></form></div></section>}
   {section==="settings"&&<section className="account-feature-page"><h2>Account Settings</h2><p>Update the profile details connected to your customer account. Your email address cannot be changed here.</p><form className="account-form-card" onSubmit={submitProfile}><div className="account-form-grid"><label>First name<input required value={profileForm.firstName} onChange={e=>setProfileForm({...profileForm,firstName:e.target.value})}/></label><label>Last name<input required value={profileForm.lastName} onChange={e=>setProfileForm({...profileForm,lastName:e.target.value})}/></label><label>Email address<input type="email" value={profileForm.email} readOnly aria-readonly="true"/></label><label>Phone number<input value={profileForm.phone} onChange={e=>setProfileForm({...profileForm,phone:e.target.value})} placeholder={customer.phone?("Current: "+customer.phone+" — enter a new number to change it"):"Enter a phone number"}/></label></div><button className="account-primary-button">Save profile</button></form><div className="account-policy-callout"><ShieldCheck size={20}/><div><strong>Account security</strong><span>Password changes, multi-factor authentication and session management will be added with the secure account service.</span></div></div></section>}
  </main></div></div>;
}
